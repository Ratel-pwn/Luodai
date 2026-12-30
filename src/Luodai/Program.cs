using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Diagnostics;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Luodai;
static class Program{
 [STAThread] static void Main(){
    ApplicationConfiguration.Initialize();
    using var mutex=new Mutex(true,"Local\\Luodai-"+Library.Hash(Library.Home.ToUpperInvariant()),out var first);
    if(!first){Window.BringBack();return;}
    try{Application.Run(new Window());}
    catch(Exception e){MessageBox.Show("启动失败，请检查文件夹权限与 WebView2 运行环境。\n"+e.Message,"落袋");}
 }
}
partial class Window:Form{
 [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr hwnd,int id,uint mod,uint key);
 [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr hwnd,int id);
 [DllImport("user32.dll")] static extern bool ReleaseCapture();
 [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h,int msg,IntPtr w,IntPtr l);
 [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h,int cmd);
 [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr hwnd);
 [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h,int which,ref int val,int len);
 public static void BringBack(){
    foreach(var p in Process.GetProcessesByName(Process.GetCurrentProcess().ProcessName)){
        try{
            if(p.Id==Environment.ProcessId||p.MainModule?.FileName!=Environment.ProcessPath)continue;
            var h=p.MainWindowHandle;if(IsIconic(h))ShowWindow(h,9);SetForegroundWindow(h);return;
        }catch{}
    }
 }
 const string Origin="https://app.luodai.invalid/";
 readonly WebView2 web=new(){Dock=DockStyle.Fill,DefaultBackgroundColor=Color.FromArgb(250,250,248),AllowExternalDrop=false};
 Settings state;
 bool recovered,ready;
 string key="";
 Dictionary<string,Item> items=[];
 CancellationTokenSource? packing;
 readonly SemaphoreSlim serial=new(1);
 bool maximized=>WindowState==FormWindowState.Maximized;
 public Window(){
    state=Library.Read(out recovered);
    Text="落袋";BackColor=Color.FromArgb(232,232,228);StartPosition=FormStartPosition.CenterScreen;
    Icon=Icon.ExtractAssociatedIcon(Environment.ProcessPath!);
    var area=Screen.FromPoint(Cursor.Position).WorkingArea;
    double scale=DeviceDpi/96d;
    Size=new Size((int)Math.Min(area.Width*.94,1376*scale),(int)Math.Min(area.Height*.92,879*scale));
    MinimumSize=new Size((int)Math.Min(860*scale,area.Width),(int)Math.Min(585*scale,area.Height));
    Controls.Add(web);
    Shown+=async(_,_)=>await Start();
    Activated+=(_,_)=>{if(ready)Emit(new{eventName="activated"});};
    Resize+=(_,_)=>{if(ready)Emit(new{eventName="size",maximized});};
    FormClosing+=(_,e)=>{
        if(packing!=null){e.Cancel=true;Emit(new{eventName="busy"});return;}
        if(key!="")UnregisterHotKey(Handle,17);ready=false;
    };
 }
 protected override void WndProc(ref Message m){
    if(m.Msg==0x83 && m.WParam!=IntPtr.Zero && !DesignMode){
        if(IsHandleCreated&&IsZoomed(Handle)){
           var r=Screen.FromHandle(Handle).WorkingArea;
           Marshal.WriteInt32(m.LParam,0,r.Left);Marshal.WriteInt32(m.LParam,4,r.Top);Marshal.WriteInt32(m.LParam,8,r.Right);Marshal.WriteInt32(m.LParam,12,r.Bottom);
        }
        m.Result=IntPtr.Zero;return;
    }
    if(m.Msg==0x312){
        if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;
        Activate();SetForegroundWindow(Handle); if(ready)Emit(new{eventName="focus"});return;
    }
    base.WndProc(ref m);
 }
 void Hotkey(){
    if(key!="" && !state.hotkey){UnregisterHotKey(Handle,17);key="";}
    if(key=="" && state.hotkey){
        foreach(var candidate in new[]{Keys.D,Keys.J}){
            if(RegisterHotKey(Handle,17,0x4003,(uint)candidate)){key=candidate.ToString();break;}
        }
    }
 }
 async Task Start(){
    try{
        int corner=2;DwmSetWindowAttribute(Handle,33,ref corner,4);
        var folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Luodai","WebView");
        var env=await CoreWebView2Environment.CreateAsync(null,folder);
        await web.EnsureCoreWebView2Async(env);
        var core=web.CoreWebView2;
        var p=core.Settings;
        p.AreDefaultContextMenusEnabled=false;p.AreDevToolsEnabled=false;p.IsZoomControlEnabled=false;
        p.IsStatusBarEnabled=false;p.IsBuiltInErrorPageEnabled=true;p.AreBrowserAcceleratorKeysEnabled=false;
        p.IsPasswordAutosaveEnabled=false;p.IsGeneralAutofillEnabled=false;p.IsNonClientRegionSupportEnabled=true;
        core.NavigationStarting+=(_,e)=>e.Cancel=e.Uri!=Origin;
        core.NewWindowRequested+=(_,e)=>e.Handled=true;
        core.PermissionRequested+=(_,e)=>e.State=CoreWebView2PermissionState.Deny;
        core.DownloadStarting+=(_,e)=>e.Cancel=true;
        core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
        core.WebResourceRequested+=Resource;
        core.WebMessageReceived+=MessageReceived;
        Hotkey();_=Task.Run(Media.Prune);
        core.Navigate(Origin);
    }catch(Exception e){MessageBox.Show("无法加载窗口。请检查 Microsoft Edge WebView2 运行环境。\n"+e.Message,"落袋");Close();}
 }
 void Resource(object? _,CoreWebView2WebResourceRequestedEventArgs e){
    var env=web.CoreWebView2.Environment;
    try{
        var uri=new Uri(e.Request.Uri);
        if(!e.Request.Uri.StartsWith(Origin,StringComparison.Ordinal))throw new Exception();
        string path=uri.AbsolutePath.Trim('/');
        if(path.StartsWith("file/")){
            var f=items[path[5..]];
            if(!Library.Current(f))throw new Exception();
            string mime=f.ext switch{
                "jpg" or "jpeg"=>"image/jpeg","gif"=>"image/gif","png"=>"image/png","bmp"=>"image/bmp","svg"=>"image/svg+xml",
                "webp"=>"image/webp","avif"=>"image/avif","ico"=>"image/x-icon",
                "mp4" or "m4v" or "mov"=>"video/mp4","webm" or "mkv"=>"video/webm","mp3"=>"audio/mpeg","m4a"=>"audio/mp4",
                "wav"=>"audio/wav","ogg" or "opus"=>"audio/ogg","flac"=>"audio/flac","aac"=>"audio/aac",_=>throw new Exception()
            };
            string headers="Content-Type: "+mime+"\r\nX-Content-Type-Options: nosniff\r\nCache-Control: no-store\r\nContent-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src data:\r\nAccept-Ranges: bytes\r\n";
            var match=Regex.Match(e.Request.Headers.Contains("Range")?e.Request.Headers.GetHeader("Range"):"",@"^bytes=(\d+)-(\d*)");
            if(match.Success){
                long start=long.Parse(match.Groups[1].Value);
                long end=Math.Min(f.size-1,start+4194303);
                if(match.Groups[2].Success && long.TryParse(match.Groups[2].Value,out var requested)) end=Math.Min(end,requested);
                if(start>end){e.Response=env.CreateWebResourceResponse(null,416,"Range Not Satisfiable","Content-Range: bytes */"+f.size);return;}
                byte[] b=new byte[end-start+1];
                using(var stream=Library.OpenRead(f.path)){stream.Position=start;stream.ReadExactly(b);}
                e.Response=env.CreateWebResourceResponse(new MemoryStream(b),206,"Partial Content",headers+$"Content-Range: bytes {start}-{end}/{f.size}\r\nContent-Length: {b.Length}");
            }else{
                e.Response=env.CreateWebResourceResponse(Library.OpenRead(f.path),200,"OK",headers+"Content-Length: "+f.size);
            }
            return;
        }
        if(path=="")path="index.html";
        var content=Assembly.GetExecutingAssembly().GetManifestResourceStream(path)??throw new Exception();
        var type=path.EndsWith(".js")?"text/javascript":path.EndsWith(".css")?"text/css":path.EndsWith(".html")?"text/html":"text/plain";
        e.Response=env.CreateWebResourceResponse(content,200,"OK","Content-Type: "+type+"; charset=utf-8\r\nCache-Control: no-store\r\nContent-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self'; connect-src 'self'; frame-src 'none'; base-uri 'none'; form-action 'none'");
    }catch{e.Response=env.CreateWebResourceResponse(null,404,"Not Found","");}
 }
 void Emit(object msg){if(!IsDisposed && !web.IsDisposed)web.CoreWebView2?.PostWebMessageAsJson(JsonSerializer.Serialize(msg));}
 async void MessageReceived(object? _,CoreWebView2WebMessageReceivedEventArgs e){
    if(e.Source!=Origin)return;
    int call=0;
    try{
        using var json=JsonDocument.Parse(e.WebMessageAsJson);
        var root=json.RootElement;
        call=root.GetProperty("call").GetInt32();
        var op=root.GetProperty("op").GetString()!;
        var arg=root.GetProperty("arg");
        if(op is "win" or "drag" or "open" or "folder" or "pick" or "zip" or "board-add" or "board-link" or "board-open" or "board-folder" or "board-item")await Task.Delay(1);
        object? data=await Run(op,arg);
        if(!IsDisposed)Emit(new{call,data});
    }catch(Exception ex){if(!IsDisposed)Emit(new{call,error=ex.Message});}
 }
}
