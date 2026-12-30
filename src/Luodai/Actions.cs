using System.Diagnostics;
using System.Text.Json;

namespace Luodai;
partial class Window{
 Item? lastZip;
 Item Lookup(string id){
    if(!items.TryGetValue(id,out var item)||!Library.Current(item))throw new IOException("文件有变化或已移走，请刷新后再试");
    return item;
 }
 Item[] Selected(JsonElement arg){
    var arr=arg.Deserialize<Choice[]>()!;
    if(arr.Length==0)throw new InvalidOperationException("请先选择文件");
    return arr.Select(c=>{var i=Lookup(c.id); if(c.stamp!=i.stamp)throw new IOException(i.name+" 已改动，请重新选择");return i;}).DistinctBy(x=>x.id).ToArray();
 }
 async Task<Scan> ScanNow(){
    await serial.WaitAsync();
    try{
        var src=state.sources.Concat(board.Sources()).ToArray();
        var links=board.links.ToArray();
        var data=await Task.Run(()=>Library.Index(src,links));
        items=data.files.ToDictionary(x=>x.id);return data;
    }finally{serial.Release();}
 }
 void Persist(Settings next){Library.Save(next);state=next;Hotkey();}
 async Task<object?> Run(string op,JsonElement a){
    if(op.StartsWith("board-",StringComparison.Ordinal))return await BoardAction(op,a);
    switch(op){
      case "init":{
        ready=true;
        // A one-time handoff can select an indexed version, never an arbitrary path.
        var resume=Environment.GetCommandLineArgs() is [_, "--resume-review", var id, var stamp, var seconds]
            ? new{id,stamp,seconds} : null;
        return new{state,key,recovered,maximized,resume};
      }
      case "scan":return await ScanNow();
      case "save":{
        var next=a.Deserialize<Settings>()!;
        next.sources=state.sources;
        Persist(next);return key;
      }
      case "pick":{
        using var fd=new FolderBrowserDialog{Description="选择作品目录",UseDescriptionForTitle=true,ShowNewFolderButton=false};
        if(fd.ShowDialog(this)!=DialogResult.OK)return null;
        string path=Path.TrimEndingDirectorySeparator(fd.SelectedPath);
        if(path.StartsWith(@"\\")||Path.GetPathRoot(path)==path||path.Equals(Library.Home,StringComparison.OrdinalIgnoreCase)||path.StartsWith(Library.Home+"\\",StringComparison.OrdinalIgnoreCase))throw new IOException("请选择独立的本地作品目录");
        if(state.sources.Any(s=>s.path.Equals(path,StringComparison.OrdinalIgnoreCase)))throw new IOException("此目录已经在来源中");
        var next=a.Deserialize<Settings>()!;next.sources=[..state.sources,new Source(Guid.NewGuid().ToString("N"),Path.GetFileName(path),path,"folder")];
        Persist(next);return state.sources;
      }
      case "sources":{
        var list=a.Deserialize<Source[]>()!;
        var options=state.sources.ToDictionary(x=>x.id);
        var next=JsonSerializer.Deserialize<Settings>(JsonSerializer.Serialize(state))!;
        next.sources=list.Select(s=>options[s.id] with{enabled=s.enabled}).ToList();
        Persist(next);return state.sources;
      }
      case "thumb":{var f=Lookup(a.GetString()!);return await Task.Run(()=>Media.Preview(f));}
      case "text":{var f=Lookup(a.GetString()!);return await Task.Run(()=>Library.ReadDocument(f));}
      case "open":{
        var file=Selected(a).Single();
        if(file.ext is "html" or "htm")throw new IOException("请从文件所在文件夹打开网页");
        Process.Start(new ProcessStartInfo(file.path){UseShellExecute=true,Verb="open"});break;
      }
      case "folder":{
        var file=Lookup(a.GetString()!);Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"..","explorer.exe"),"/select,\""+file.path+"\""){UseShellExecute=true});break;
      }
      case "check":Selected(a);break;
      case "string":Clipboard.SetDataObject(a.GetString()!,true,5,60);break;
      case "copyzip":{
        if(lastZip==null||lastZip.path!=a.GetString()||!Library.Current(lastZip))throw new IOException("压缩包已移动或修改");
        var data=new DataObject();data.SetData(DataFormats.FileDrop,new string[]{lastZip.path});
        Clipboard.SetDataObject(data,true,5,60);break;
      }
      case "copy": case "drag":{
        var paths=Selected(a).Select(i=>i.path).ToArray();
        var data=new DataObject();data.SetData(DataFormats.FileDrop,paths);
        data.SetData("Preferred DropEffect",new MemoryStream(new byte[]{1,0,0,0}));
        if(op=="drag")web.DoDragDrop(data,DragDropEffects.Copy);
        else Clipboard.SetDataObject(data,true,5,60);
        break;
      }
      case "cancel":packing?.Cancel();break;
      case "zip":{
        if(packing!=null)throw new IOException("正在打包");
        var files=Selected(a);
        using var dialog=new SaveFileDialog{Title="保存交付包",FileName="交付-"+DateTime.Now.ToString("yyyyMMdd-HHmm"),DefaultExt="zip",Filter="ZIP 压缩包|*.zip",OverwritePrompt=false};
        if(dialog.ShowDialog(this)!=DialogResult.OK)return null;
        using var cts=new CancellationTokenSource();packing=cts;
        try{
            string path=dialog.FileName;
            if(!path.EndsWith(".zip",StringComparison.OrdinalIgnoreCase))path+=".zip";
            await Task.Run(()=>Library.Pack(files,path,n=>BeginInvoke(new Action(()=>Emit(new{eventName="progress",n}))),cts.Token));
            var info=new FileInfo(path);
            lastZip=new("",path,info.Name,"","zip","other","",info.Length,0,Library.Stamp(info));
            return path;
        }catch(OperationCanceledException){return null;}
        finally{packing=null;}
      }
      case "win":{
        var cmd=a.GetString()!;
        switch(cmd){
          case "close":Close();break;
          case "min":WindowState=FormWindowState.Minimized;break;
          case "max":WindowState=maximized?FormWindowState.Normal:FormWindowState.Maximized;break;
          default:if(int.TryParse(cmd,out int edge)&&edge>=10&&edge<=17&&!maximized){ReleaseCapture();SendMessage(Handle,161,(IntPtr)edge,IntPtr.Zero);}break;
        }break;
      }
    }
    return null;
 }
}
