using System.Diagnostics;
using System.Text.Json;
using System.Text;

namespace Luodai;
partial class Window{
    BoardConfig board=BoardConfig.Read();
    Dictionary<string,Dev> devs=[];
    Dictionary<string,Inspection> inspected=[];
    static string ReadArg(JsonElement a,string key)=>a.TryGetProperty(key,out var p)?p.GetString()??"":"";
    static string SafePath(string root,string relative){
        if(Path.IsPathRooted(relative)||relative.Contains(':'))throw new IOException("文件路径无效");
        string full=Path.GetFullPath(Path.Combine(root,relative));
        if(!full.StartsWith(Path.TrimEndingDirectorySeparator(root)+"\\",StringComparison.OrdinalIgnoreCase))throw new IOException("文件已离开工作树");
        var ptr=root;
        foreach(var part in Path.GetRelativePath(root,full).Split('\\')){
            if(part.Equals(".git",StringComparison.OrdinalIgnoreCase))throw new IOException("此路径不可用");
            ptr=Path.Combine(ptr,part);
            if((Directory.Exists(ptr)||File.Exists(ptr))&&(File.GetAttributes(ptr)&FileAttributes.ReparsePoint)!=0)throw new IOException("请从原始目录打开链接项");
        }
        return full;
    }
    static void Editor(string root,string? path=null){
        if(Projects.Code==null)throw new IOException("未找到 VS Code，请从目录打开或将 Code 加入 PATH");
        var start=new ProcessStartInfo(Projects.Code){UseShellExecute=false};
        if(path!=null)start.ArgumentList.Add("--reuse-window");
        start.ArgumentList.Add(path??root);
        Process.Start(start);
    }
    static void ShowFolder(string dir){
        var si=new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows),"explorer.exe")){UseShellExecute=false};
        si.ArgumentList.Add(dir);Process.Start(si);
    }
    void LinkFiles(string id,IEnumerable<string> paths){
        foreach(string p in paths){
            if(!Library.Supported(new FileInfo(p)))throw new IOException("不支持此类型或文件已不可用："+Path.GetFileName(p));
        }
        foreach(string p in paths){
            if(!board.links.Any(x=>x.project==id&&StringComparer.OrdinalIgnoreCase.Equals(x.path,p)))board.links.Add(new(id,p));
        }
        board.Save();
    }
    async Task<object?> BoardAction(string op,JsonElement a){
        string id=ReadArg(a,"id"),tid=ReadArg(a,"tree");
        if(op=="board-init")return new {board,editor=Projects.Code!=null,git=Projects.Git!=null};
        if(op=="board-list"){
            var roots=board.folders.ToArray();
            var (entries,errors)=await Task.Run(()=>Projects.Discover(roots));
            devs=entries.ToDictionary(x=>x.id);
            return new {entries,errors};
        }
        if(op=="board-save"){
            var posted=a.Deserialize<BoardConfig>()!;
            posted.links=board.links;posted.folders=board.folders;posted.Save();board=posted;
            return true;
        }
        if(op=="board-add"){
            string kind=ReadArg(a,"kind");
            if(kind is not ("dev" or "root" or "doc" or "media" or "videos"))throw new IOException("未知项目类型");
            using var dialog=new FolderBrowserDialog{Description=kind switch{
                "root"=>"自动发现该文件夹及两层子目录里的工程",
                "videos"=>"选择视频总目录，每个含视频的一级子目录对应一个项目",
                _=>"选择项目文件夹"
            },UseDescriptionForTitle=true,ShowNewFolderButton=true};
            var input=ReadArg(a,"dir").Trim().Trim('"');
            if(string.IsNullOrWhiteSpace(input)){
                if(dialog.ShowDialog(this)!=DialogResult.OK)return null;
                input=dialog.SelectedPath;
            }
            if(!Path.IsPathFullyQualified(input)||input.Replace('/','\\').StartsWith(@"\\")||!Directory.Exists(input))throw new IOException("请输入有效的本地文件夹路径");
            string dir=Path.TrimEndingDirectorySeparator(Path.GetFullPath(input));
            if(dir.StartsWith(@"\\")||dir.Length<=3||dir.Equals(Library.Home,StringComparison.OrdinalIgnoreCase)||dir.StartsWith(Library.Home+"\\",StringComparison.OrdinalIgnoreCase)
                ||(File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0)throw new IOException("请选用本地项目的实际目录");
            if(board.folders.Any(x=>dir.Equals(x.path,StringComparison.OrdinalIgnoreCase)&&x.kind==kind))throw new IOException("已添加该目录");
            if(kind=="videos"){
                if(state.sources.Any(s=>s.path.Equals(dir,StringComparison.OrdinalIgnoreCase)))throw new IOException("此目录已在文件来源中，请先检查现有来源");
                if(board.folders.Any(f=>(f.kind=="media"||f.kind=="doc")&&dir.Equals(f.path,StringComparison.OrdinalIgnoreCase)))
                    throw new IOException("此目录已作为单个项目添加，请先从项目与自动发现中移除");
                var next=JsonSerializer.Deserialize<Settings>(JsonSerializer.Serialize(state))!;
                string name=Path.GetFileName(dir);
                if(name.Equals("videos",StringComparison.OrdinalIgnoreCase)&&!state.sources.Any(s=>s.name=="本地视频"))name="本地视频";
                var source=new Source(Guid.NewGuid().ToString("N"),name,dir,"film","videos");
                next.sources.Add(source);
                Persist(next);
                return new{sources=state.sources,added=source};
            }
            if((kind=="media"||kind=="doc")&&state.sources.Any(s=>s.mode=="videos"&&dir.Equals(s.path,StringComparison.OrdinalIgnoreCase)))
                throw new IOException("此目录已用于自动发现视频项目，请选择其中一个项目文件夹");
            var added=new ProjectFolder("p"+Projects.Id(dir+":"+kind),dir,kind);
            board.folders.Add(added);board.Save();
            return new{folders=board.folders,added,selected=kind=="dev"?Projects.Id(dir):added.id};
        }
        if(op=="board-remove"){
            board.folders.RemoveAll(s=>s.id==id);board.Save();return board.folders;
        }
        if(op=="board-link"){
            using var dlg=new OpenFileDialog{Title="关联本地资料",Multiselect=true,CheckFileExists=true,Filter=Library.Picker};
            if(dlg.ShowDialog(this)!=DialogResult.OK)return null;
            LinkFiles(id,dlg.FileNames);return board.links;
        }
        if(op=="board-unlink"){
            board.links.RemoveAll(x=>x.project==id&&x.path==ReadArg(a,"path"));board.Save();return board.links;
        }
        if(op=="board-folder"){
            string dir=ReadArg(a,"path");
            if(!board.folders.Any(x=>x.path==dir)&&!items.Values.Any(x=>Path.GetDirectoryName(x.path)==dir||x.path.StartsWith(dir+"\\",StringComparison.OrdinalIgnoreCase)&&state.sources.Any(s=>s.id==x.source&&dir.StartsWith(s.path+"\\",StringComparison.OrdinalIgnoreCase))))throw new IOException("目录不在当前来源内");
            if(!Directory.Exists(dir))throw new IOException("目录已移走");ShowFolder(dir);return true;
        }
        if(!devs.TryGetValue(id,out var dev))throw new IOException("请刷新项目目录");
        var tree=dev.trees.FirstOrDefault(t=>t.id==tid)??throw new IOException("工作树已移走，请刷新");
        if(op=="board-info"){
            var data=await Task.Run(()=>Projects.Inspect(tree,dev.git));
            inspected[tid]=data;return data;
        }
        if(!tree.exists||!Directory.Exists(tree.path))throw new IOException("工作目录不可用");
        if(op=="board-open"){
            switch(ReadArg(a,"with")){
                case "code":Editor(tree.path);break;
                case "dir":ShowFolder(tree.path);break;
                case "term":var info=new ProcessStartInfo(Projects.Shell){WorkingDirectory=tree.path,UseShellExecute=true};info.ArgumentList.Add("-NoLogo");info.ArgumentList.Add("-NoProfile");Process.Start(info);break;
            }
            return true;
        }
        if(!inspected.TryGetValue(tid,out var snap))throw new IOException("请刷新工作树状态");
        string rel=ReadArg(a,"file");
        var change=snap.changes.FirstOrDefault(c=>c.path==rel);
        if(change==null&&!snap.docs.Contains(rel))throw new IOException("请刷新文件列表");
        string file=SafePath(tree.path,rel);
        if(op=="board-item"){
            string action=ReadArg(a,"with");
            if(!File.Exists(file)&&!Directory.Exists(file))throw new IOException("文件已移走或删除");
            if(action=="code")Editor(tree.path,file);
            if(action=="link"&&snap.docs.Contains(rel)){LinkFiles(tid,[file]);return board.links;}
            return true;
        }
        if(op=="board-diff"&&change!=null){
            if(change.sensitive)throw new IOException("该文件可能包含私密配置，请在本地编辑器中查看");
            if(change.status=="??"){
                if(Directory.Exists(file))throw new IOException("未跟踪的目录，请在 VS Code 中查看");
                using var stream=Library.OpenRead(file);
                var data=new byte[Math.Min(120000,stream.Length)];
                await stream.ReadExactlyAsync(data);
                if(data.Contains((byte)0))throw new IOException("此文件无法以文本形式预览");
                return new{unstaged=Encoding.UTF8.GetString(data)+(data.Length<stream.Length?"\n…":""),
                    staged="",untracked=true};
            }
            var input=new List<string>{"diff","--no-ext-diff","--no-textconv","--no-color","--no-renames","--unified=3","--",rel};
            if(change.prior!=null){SafePath(tree.path,change.prior);input.Add(change.prior);}
            string work="",cached="";
            if(change.status[1]!=' ')work=await Projects.Run(tree.path,input.ToArray());
            if(change.status[0]!=' '){input.Insert(1,"--cached");cached=await Projects.Run(tree.path,input.ToArray());}
            static string Trim(string s)=>s.Length>180000?s[..180000]+"\n… 仅显示前 18 万字符":s;
            return new{unstaged=Trim(work),staged=Trim(cached),untracked=false};
        }
        throw new IOException("操作不可用");
    }
}
