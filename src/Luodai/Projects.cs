using System.Diagnostics;
using System.Text.Json;
using System.Text;
using System.Text.RegularExpressions;
using System.Collections.Concurrent;

namespace Luodai;
record ProjectFolder(string id,string path,string kind);
record ProjectLink(string project,string path);
record ProjectTodo(string id,string project,string tree,string label,string text,bool done,long time,string name,string path);
record ProjectMeta(string id,string name,bool favorite,string tree,long touched,string alias="",bool hidden=false);
class BoardConfig{
    public List<ProjectFolder> folders{get;set;}= [];
    public List<ProjectLink> links{get;set;}=[];
    public List<ProjectTodo> tasks{get;set;}=[];
    public List<ProjectMeta> prefs{get;set;}=[];
    public string selected{get;set;}="";
    public string filter{get;set;}="dev";
    public static readonly string FileName=Path.Combine(Library.Data,"项目.json");
    public static BoardConfig Read(){
        if(!File.Exists(FileName))return new();
        try{return JsonSerializer.Deserialize<BoardConfig>(File.ReadAllBytes(FileName))??throw new InvalidDataException();}
        catch{
            File.Copy(FileName,FileName+"."+DateTime.UtcNow.Ticks+".bak");
            try{return JsonSerializer.Deserialize<BoardConfig>(File.ReadAllBytes(FileName+".bak"))??new();}
            catch{throw new IOException("项目记录和备份无法读取，已保留原件。");}
        }
    }
    public void Save(){
        Directory.CreateDirectory(Library.Data);
        File.WriteAllBytes(FileName+".tmp",JsonSerializer.SerializeToUtf8Bytes(this));
        if(File.Exists(FileName))File.Replace(FileName+".tmp",FileName,FileName+".bak");
        else File.Move(FileName+".tmp",FileName);
    }
    public Source[] Sources()=>folders.Where(s=>s.kind is "doc" or "media").Select(f=>new Source(f.id,Path.GetFileName(f.path),f.path,"folder","project")).ToArray();
}
record Space(string id,string path,string label,string head,bool exists,bool main,long time);
record Dev(string id,string name,string path,string parent,string tech,bool git,Space[] trees,long time,string? issue);
record Change(string status,string path,string? prior,bool sensitive);
record CommitLine(string hash,long time,string subject);
record Inspection(string branch,string head,string tracking,int ahead,int behind,Change[] changes,CommitLine[] log,string[] docs,string? issue);
static class Projects{
    public static string Id(string path)=>Library.Hash(Path.TrimEndingDirectorySeparator(path).ToUpperInvariant());
    static readonly string[] Markers={"package.json","project.godot","Cargo.toml","go.mod","pyproject.toml","pom.xml","CMakeLists.txt","build.gradle","project.config.json","pubspec.yaml","ProjectSettings\\ProjectVersion.txt"};
    static readonly string[] Tech={"Node.js","Godot","Rust","Go","Python","Java","C++","Gradle","小程序","Flutter","Unity"};
    static readonly HashSet<string> Omit=new(StringComparer.OrdinalIgnoreCase){
        "Account","node_modules","vendor","dist","build","target","cache","__pycache__","tools-local","venv","bin","obj","Library","out","temp","tmp","Packages","落袋数据"
    };
    internal static string? Executable(string name){
        foreach(var loc in (Environment.GetEnvironmentVariable("PATH")??"").Split(';')){
            var root=loc.Trim(' ','"');
            if(!Path.IsPathFullyQualified(root)||root.StartsWith(@"\\")||root.Contains('%'))continue;
            string path;try{path=Path.GetFullPath(Path.Combine(root,name));}catch{continue;}
            if(File.Exists(path))return path;
        }
        return null;
    }
    public static readonly string? Git=Executable("git.exe");
    public static readonly string? Code=Executable("Code.exe")??Executable(@"..\Code.exe");
    public static readonly string Shell=Path.Combine(Environment.SystemDirectory,@"WindowsPowerShell\v1.0\powershell.exe");
    static bool Local(string path)=>Path.IsPathFullyQualified(path)&&!path.StartsWith(@"\\")&&path.Length>3;
    static long Time(string file)=>Math.Max(0,new DateTimeOffset(File.GetLastWriteTimeUtc(file)).ToUnixTimeMilliseconds());
    static string Short(string s)=>s[..Math.Min(s.Length,9)];
    static bool Ignore(DirectoryInfo d)=>d.Name.StartsWith('.')||Omit.Contains(d.Name)||d.FullName.Equals(Library.Home,StringComparison.OrdinalIgnoreCase)
        ||(d.Attributes&(FileAttributes.ReparsePoint|FileAttributes.Hidden|FileAttributes.System|FileAttributes.Offline))!=0;
    static Space MainTree(string path,bool git){
        string meta=Path.Combine(path,".git"),head="",label=git?"Git":"本地目录";
        long time=Time(path);
        if(git&&Directory.Exists(meta)){
            string headPath=Path.Combine(meta,"HEAD");
            time=Math.Max(time,Math.Max(Time(headPath),Time(Path.Combine(meta,"logs","HEAD"))));
            try{
                if(new FileInfo(headPath).Length<4096){
                    var value=File.ReadAllText(headPath).Trim();
                    if(value.StartsWith("ref: refs/heads/"))label=value[16..];
                    else if(Regex.IsMatch(value,"^[a-f0-9]{40,64}$")){head=Short(value);label="游离 HEAD · "+head;}
                }
            }catch{}
        }
        return new(Id(path),path,label,head,Directory.Exists(path),true,time);
    }
    public static async Task<string> Run(string path,params string[] args){
        if(Git==null)throw new IOException("未找到 Git，请检查 PATH");
        using var proc=new Process();
        var si=proc.StartInfo;
        si.FileName=Git;si.UseShellExecute=false;si.CreateNoWindow=true;
        si.RedirectStandardOutput=true;si.RedirectStandardError=true;
        si.StandardOutputEncoding=new UTF8Encoding(false);si.StandardErrorEncoding=Encoding.UTF8;
        foreach(string s in new[]{"--no-optional-locks","--no-pager","--no-lazy-fetch","--literal-pathspecs","-c","core.fsmonitor=false","-c","core.untrackedCache=false","-c","color.ui=false","-c","core.quotePath=false","-c","log.showSignature=false","-C",path}.Concat(args))si.ArgumentList.Add(s);
        si.Environment["GIT_TERMINAL_PROMPT"]="0";si.Environment["GIT_OPTIONAL_LOCKS"]="0";si.Environment["LC_ALL"]="C";
        foreach(string k in new[]{"GIT_DIR","GIT_WORK_TREE","GIT_INDEX_FILE","GIT_COMMON_DIR","GIT_OBJECT_DIRECTORY","GIT_EXTERNAL_DIFF"})si.Environment.Remove(k);
        proc.Start();
        using var cancel=new CancellationTokenSource(11000);
        using var reg=cancel.Token.Register(()=>{try{proc.Kill(true);}catch{}});
        var error=proc.StandardError.ReadToEndAsync();
        var sb=new StringBuilder();var buf=new char[16384];
        int n;
        while((n=await proc.StandardOutput.ReadAsync(buf.AsMemory()))>0){
            if(sb.Length+n>6000000){try{proc.Kill(true);}catch{}throw new IOException("Git 输出超过 600 万字符，请在编辑器查看");}
            sb.Append(buf,0,n);
        }
        await proc.WaitForExitAsync();var err=await error;
        if(cancel.IsCancellationRequested)throw new IOException("Git 读取超时，请刷新重试");
        if(proc.ExitCode!=0){
            if(err.Contains("dubious ownership"))throw new IOException("Git 拒绝读取此目录，所有权未受信任");
            if(err.Contains("does not have any commits")||err.Contains("bad default revision"))return "";
            throw new IOException("Git 无法读取此工作树，请在终端检查");
        }
        return sb.ToString();
    }
    static async Task<Space[]> GetSpaces(string root,Space main){
        var listing=await Run(root,"worktree","list","--porcelain","-z");
        var result=new List<Space>();
        foreach(string block in listing.Split("\0\0",StringSplitOptions.RemoveEmptyEntries)){
            var lines=block.Split('\0',StringSplitOptions.RemoveEmptyEntries);
            if(lines.Length==0||!lines[0].StartsWith("worktree "))continue;
            var dir=lines[0][9..].Replace('/','\\');
            if(!Local(dir))continue;
            dir=Path.GetFullPath(dir);
            var hash=Short(lines.FirstOrDefault(l=>l.StartsWith("HEAD "))?[5..]??"");
            var label=lines.FirstOrDefault(l=>l.StartsWith("branch refs/heads/"))?[18..]??("游离 HEAD · "+hash);
            bool primary=Id(dir)==main.id;
            bool exists=Directory.Exists(dir)&&(Directory.Exists(Path.Combine(dir,".git"))||File.Exists(Path.Combine(dir,".git")));
            result.Add(new(Id(dir),dir,label,hash,exists,primary,primary?main.time:Time(dir)));
        }
        if(!result.Any(s=>s.main))result.Insert(0,main);
        return result.OrderByDescending(s=>s.main).ThenByDescending(s=>s.exists).ThenByDescending(s=>s.time).ToArray();
    }
    public static async Task<(Dev[] entries,List<string> errors)> Discover(ProjectFolder[] folders){
        var found=new Dictionary<string,Dev>();var issues=new List<string>();
        void Check(DirectoryInfo d,int depth,bool direct){
            try{
                if(!direct&&Ignore(d))return;
                var path=d.FullName;
                bool repo=Directory.Exists(Path.Combine(path,".git"))||File.Exists(Path.Combine(path,".git"));

                int marker=Array.FindIndex(Markers,m=>File.Exists(Path.Combine(path,m)));
                string tech=marker<0?"":Tech[marker];
                if(tech==""&&d.Exists&&(d.EnumerateFiles("*.sln").Any()||d.EnumerateFiles("*.csproj").Any()))tech=".NET";
                if(repo||direct||tech!=""){
                    var t=MainTree(path,repo);
                    found.TryAdd(t.id,new(t.id,d.Name,path,d.Parent?.Name??"",tech,repo,[t],t.time,d.Exists?null:"目录不可用"));
                }
                if(depth>0&&!repo&&!direct&&d.Exists)foreach(var sub in d.EnumerateDirectories())Check(sub,depth-1,false);
            }catch{if(issues.Count<20)issues.Add(d.FullName+" 无法读取");}
        }
        foreach(var f in folders){
            if(f.kind=="dev")Check(new DirectoryInfo(f.path),0,true);
            if(f.kind=="root"){
                if(!Directory.Exists(f.path)){issues.Add(f.path+" 目录不可用");continue;}
                Check(new DirectoryInfo(f.path),2,false);
            }
        }
        var list=found.Values.ToArray();
        await Parallel.ForEachAsync(Enumerable.Range(0,list.Length),new ParallelOptions{MaxDegreeOfParallelism=3},async (i,ct)=>{
            var d=list[i];
            if(!d.git||(!Directory.Exists(Path.Combine(d.path,".git","worktrees"))&&!File.Exists(Path.Combine(d.path,".git"))))return;
            try{
                var spaces=await GetSpaces(d.path,d.trees[0]);
                list[i]=d with{trees=spaces,time=spaces.Max(s=>s.time)};
            }catch(Exception e){list[i]=d with{issue=e.Message};}
        });
        var additional=list.Where(p=>Directory.Exists(Path.Combine(p.path,".git"))).SelectMany(p=>p.trees.Where(t=>!t.main)).Select(s=>s.id).ToHashSet();
        return(list.Where(p=>!additional.Contains(p.id)||folders.Any(s=>s.kind=="dev"&&Id(s.path)==p.id)).OrderByDescending(p=>p.time).ThenBy(p=>p.name).ToArray(),issues);
    }

    static readonly Regex Sensitive=new(@"(?i)(^|[/\\])(\.env($|\.)|\.npmrc|\.netrc|\.ssh|\.git[/\\]|credentials?|private[-_.]?key|passwords?|id_rsa|secrets?|tokens?|auth\.json|密钥|私钥)|\.(pem|pfx|key|p12|kdbx)$");
    public static async Task<Inspection> Inspect(Space tree,bool repo){
        string branch=tree.label,head=tree.head,track="";int ahead=0,behind=0;
        var files=new List<Change>();var commits=new List<CommitLine>();var docs=new List<string>();
        string? issue=null;
        if(!tree.exists||!Directory.Exists(tree.path))issue="目录不可用";
        else if(repo){
            try{
                var lines=(await Run(tree.path,"status","--porcelain=v1","-z","-b","--untracked-files=normal","--ignore-submodules=none")).Split('\0',StringSplitOptions.RemoveEmptyEntries);
                if(lines.Length==0||!lines[0].StartsWith("## "))throw new IOException("未读取到分支信息");
                var b=lines[0][3..].Split("...",2);
                branch=b[0].Replace("No commits yet on ","").Replace("HEAD (no branch)","游离 HEAD");
                track=b.Length>1?b[1].Split(" [")[0]:"";
                if(b.Length>1){int.TryParse(Regex.Match(b[1],@"ahead (\d+)").Groups[1].Value,out ahead);int.TryParse(Regex.Match(b[1],@"behind (\d+)").Groups[1].Value,out behind);}
                for(int i=1;i<lines.Length;i++){
                    string s=lines[i];if(s.Length<4)continue;
                    string xy=s[..2],path=s[3..];
                    string? before=(xy.Contains('R')||xy.Contains('C'))&&i+1<lines.Length?lines[++i]:null;
                    files.Add(new(xy,path,before,Sensitive.IsMatch(path)||(before!=null&&Sensitive.IsMatch(before))));
                }
                foreach(var line in (await Run(tree.path,"log","-10","--format=%h%x09%ct%x09%s")).Split('\n',StringSplitOptions.RemoveEmptyEntries)){
                    var x=line.TrimEnd('\r').Split('\t',3);
                    if(x.Length==3&&long.TryParse(x[1],out long ts))commits.Add(new(x[0],ts*1000,x[2]));
                }
                head=commits.FirstOrDefault()?.hash??"";
            }catch(Exception ex){issue=ex.Message;}
        }
        if(tree.exists){
            try{
                var root=new DirectoryInfo(tree.path);
                IEnumerable<FileInfo> Documents(DirectoryInfo dir,int depth){
                    if(Ignore(dir))yield break;
                    foreach(var f in dir.EnumerateFiles()){
                        if(Library.Supported(f)&&!Sensitive.IsMatch(f.Name)&&Library.IsDoc(f))yield return f;
                    }
                    if(depth>0)foreach(var child in dir.EnumerateDirectories()){
                        if(depth==3&&child.Name.ToLowerInvariant() is not ("docs" or "doc" or "documentation" or "文档" or "文章" or "方案" or "设计文档"))continue;
                        foreach(var f in Documents(child,depth-1))yield return f;
                    }
                }
                docs=Documents(root,3).Take(3500).OrderByDescending(f=>f.LastWriteTimeUtc).Select(f=>Path.GetRelativePath(root.FullName,f.FullName)).Take(160).ToList();
            }catch{}
        }
        return new(branch,head,track,ahead,behind,files.ToArray(),commits.ToArray(),docs.ToArray(),issue);
    }
}
