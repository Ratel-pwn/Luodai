using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using System.IO.Compression;

namespace Luodai;

record Source(string id, string name, string path, string icon, string mode="folder", bool enabled=true);
record Item(string id,string path,string name,string dir,string ext,string type,string source,long size,long time,string stamp);
record Scan(Item[] files,Dictionary<string,string> errors);
record Choice(string id,string name,string stamp,string path,string? source=null);
record Note(string id,string stamp,string text,double? time=null,double? x=null,double? y=null,string? name=null,string? path=null);
class Settings {
    public List<Source> sources {get;set;} = [];
    public List<Choice> pins {get;set;} = [];
    public List<Choice> bag {get;set;} = [];
    public List<Note> notes {get;set;} = [];
    public bool hotkey {get;set;} = true;
    public string view {get;set;} = "grid";
}
static class Library {
    public static string Home=AppContext.BaseDirectory.TrimEnd('\\');
    public static string Data=Path.Combine(Home,"落袋数据");
    public static string StateFile=>Path.Combine(Data,"偏好和记录.json");
    public static string Cache=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Luodai","thumbs1");
    public static string Hash(string s)=>Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(s)))[..32];
    public static Settings Read(out bool recovered){
        recovered=false;
        if(!File.Exists(StateFile))return new();
        try{return JsonSerializer.Deserialize<Settings>(File.ReadAllBytes(StateFile))??throw new InvalidDataException();}
        catch{
            recovered=true;
            File.Copy(StateFile,StateFile+"."+DateTime.Now.Ticks+".bak");
            try{return JsonSerializer.Deserialize<Settings>(File.ReadAllBytes(StateFile+".bak"))??new();}
            catch{return new();}
        }
    }
    public static void Save(Settings state){
        Directory.CreateDirectory(Data);
        string tmp=StateFile+".tmp";
        File.WriteAllBytes(tmp,JsonSerializer.SerializeToUtf8Bytes(state));
        if(File.Exists(StateFile))File.Replace(tmp,StateFile,StateFile+".bak");
        else File.Move(tmp,StateFile);
    }
    static readonly Dictionary<string,string> Types=new();
    static Library(){
        void Set(string type,string extensions){foreach(var e in extensions.Split(' '))Types[e]=type;}
        Set("image","jpg jpeg png webp gif avif bmp tif tiff ico heic svg");
        Set("video","mp4 m4v mov webm mkv avi mpeg mpg");
        Set("audio","wav mp3 m4a flac ogg aac opus");
        Set("doc","doc docx xls xlsx csv pdf ppt pptx md txt srt ass vtt rtf html htm epub odp ods odt");
        Set("other","zip rar 7z psd ai blend glb fbx obj aep fig skp");
    }
    static readonly HashSet<string> Ignore=new(StringComparer.OrdinalIgnoreCase){
      "node_modules","__pycache__","bower_components","$RECYCLE.BIN","System Volume Information","playwright","test-results","落袋数据","target","obj","venv","vendor","dist-cache","cache"
    };
    static bool Skip(DirectoryInfo d)=>d.Name.StartsWith('.')||Ignore.Contains(d.Name)||d.FullName.Equals(Home,StringComparison.OrdinalIgnoreCase)
        ||(d.Attributes&(FileAttributes.Hidden|FileAttributes.System|FileAttributes.ReparsePoint))!=0;
    static readonly Regex GuidFolder=new(@"^[0-9a-f]{8}-[0-9a-f-]{27}$", RegexOptions.IgnoreCase);
    static readonly Regex Sensitive=new(@"^(?:auth|credentials?|secrets?|passwords?|private[-_.]?key|token|cookies?)(?:$|[-_. ])|(?:营业执照|身份证|密钥|私钥|密码本)",RegexOptions.IgnoreCase);
    public static string Stamp(FileInfo f)=>f.Length+"-"+f.LastWriteTimeUtc.Ticks;
    public static bool Current(Item i){
        try{var f=new FileInfo(i.path);return f.Exists && (f.Attributes&FileAttributes.ReparsePoint)==0 && Stamp(f)==i.stamp;}catch{return false;}
    }
    public static string Picker=>"可关联的文档、影音和成品|"+string.Join(";",Types.Keys.Select(k=>"*."+k));
    public static bool Supported(FileInfo f)=>f.Exists && Types.ContainsKey(f.Extension.TrimStart('.').ToLowerInvariant())&&!f.Name.StartsWith('.')&&!f.Name.StartsWith('~')&&!Sensitive.IsMatch(f.Name)
        &&(f.Attributes&(FileAttributes.Hidden|FileAttributes.System|FileAttributes.ReparsePoint|FileAttributes.Offline))==0;
    public static bool IsDoc(FileInfo f)=>Types.GetValueOrDefault(f.Extension.TrimStart('.').ToLowerInvariant())=="doc";
    public static Scan Index(Source[] sources,ProjectLink[] links){
        var results=new Dictionary<string,Item>();
        var errors=new Dictionary<string,string>();
        foreach(var src in sources.Where(s=>s.enabled)){
            var baseDir=new DirectoryInfo(src.path);
            if(!baseDir.Exists){errors[src.id]="目录不可用"; continue;}
            int skipped=0;
            // Probe first so an image-only directory cannot exhaust the file budget.
            bool HasVideo(DirectoryInfo d,int depth){
                try{
                    if(Skip(d))return false;
                    foreach(var f in d.EnumerateFiles()){
                        if(Types.GetValueOrDefault(f.Extension.TrimStart('.').ToLowerInvariant())!="video")continue;
                        try{if(Supported(f))return true;}catch{skipped++;}
                    }
                    if(depth<24)foreach(var child in d.EnumerateDirectories())
                        if(HasVideo(child,depth+1))return true;
                }catch{skipped++;}
                return false;
            }
            void Walk(DirectoryInfo d,int depth,int limit,string rel){
                if(results.Count>=50000){errors[src.id]="已到 50,000 份文件上限，请缩小范围";return;}
                try{
                    if(Skip(d))return;
                    foreach(var f in d.EnumerateFiles()){
                        try{
                            var ext=f.Extension.TrimStart('.').ToLowerInvariant();
                            if(!Types.TryGetValue(ext,out var type) || f.Name.StartsWith('.') || f.Name.StartsWith('~') || Sensitive.IsMatch(f.Name)
                            ||(f.Attributes&(FileAttributes.Hidden|FileAttributes.System|FileAttributes.ReparsePoint|FileAttributes.Offline))!=0) continue;
                            if(src.mode=="reports" && ext is not ("xlsx" or "docx" or "pdf" or "pptx" or "csv"))continue;
                            if((src.mode=="wall"||src.mode=="codex")&&f.Name.Equals("README.md",StringComparison.OrdinalIgnoreCase))continue;
                            string id=Hash(f.FullName.ToUpperInvariant());
                            results.TryAdd(id,new(id,f.FullName,f.Name,rel,ext,type,src.id,f.Length,new DateTimeOffset(f.LastWriteTimeUtc).ToUnixTimeMilliseconds(),Stamp(f)));
                            if(results.Count>=50000){errors[src.id]="已到 50,000 份文件上限，请缩小范围";break;}
                        }catch{skipped++;}
                    }
                    if(depth<limit)foreach(var sub in d.EnumerateDirectories()){
                        if(results.Count>=50000)break;
                        var name=GuidFolder.IsMatch(sub.Name)?"":sub.Name;
                        Walk(sub,depth+1,limit,string.IsNullOrEmpty(name)?rel:string.IsNullOrEmpty(rel)?name:rel+" / "+name);
                    }
                }catch{skipped++;}
            }
            try{
                if(src.mode=="videos"){
                    if(Skip(baseDir)){errors[src.id]="目录不可用";continue;}
                    foreach(var project in baseDir.EnumerateDirectories()){
                        if(results.Count>=50000){errors[src.id]="已到 50,000 份文件上限，请缩小范围";break;}
                        if(HasVideo(project,1))Walk(project,1,24,project.Name);
                    }
                }else if(src.mode=="codex"){
                    foreach(var day in baseDir.EnumerateDirectories("????-??-??").OrderByDescending(x=>x.Name)){
                        if(Skip(day))continue;
                        foreach(var thread in day.EnumerateDirectories()){
                            if(Skip(thread))continue;
                            var output=new DirectoryInfo(Path.Combine(thread.FullName,"outputs"));
                            if(output.Exists)Walk(output,0,4,"");
                        }
                    }
                } else if(src.mode=="wall"){
                    foreach(var sub in baseDir.EnumerateDirectories().Where(p=>p.Name is "壁纸短片" or "宣传视频"))Walk(sub,0,1,sub.Name);
                } else Walk(baseDir,0,src.mode=="reports"?2:24,"");
            }catch{skipped++;}
            if(skipped>0)errors.TryAdd(src.id,$"{skipped} 项无法读取");
        }
        foreach(var link in links){
            try{
                var f=new FileInfo(link.path);
                if(!Supported(f))continue;
                string id=Projects.Id(f.FullName);
                var ext=f.Extension[1..].ToLowerInvariant();
                results.TryAdd(id,new(id,f.FullName,f.Name,f.Directory?.Name??"",ext,Types[ext],"links",f.Length,new DateTimeOffset(f.LastWriteTimeUtc).ToUnixTimeMilliseconds(),Stamp(f)));
            }catch{}
        }
        return new(results.Values.OrderByDescending(x=>x.time).ThenBy(x=>x.name).ToArray(),errors);
    }

    public static FileStream OpenRead(string path)=>new(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete);
    public static object ReadDocument(Item i){
        using var stream=OpenRead(i.path);
        string Clip(string s)=>s.Length>16000?s[..16000]+"…":s;
        if(i.ext is "md" or "csv" or "txt" or "vtt" or "srt" or "ass" or "html" or "htm"){
            using var r=new StreamReader(stream,Encoding.UTF8,true);
            char[] buf=new char[16001];
            int n=r.ReadBlock(buf,0,buf.Length);
            return new {text=Clip(new string(buf,0,n))};
        }
        if(i.ext is "docx" or "xlsx" or "pptx" or "zip"){
            using var zip=new ZipArchive(stream,ZipArchiveMode.Read);
            if(i.ext=="zip")return new {text=string.Join("\n",zip.Entries.Take(300).Select(e=>e.FullName))+(zip.Entries.Count>300?"\n…":"")};
            XDocument? Xml(string file){
                var entry=zip.GetEntry(file);
                if(entry==null||entry.Length>12000000)return null;
                using var reader=System.Xml.XmlReader.Create(entry.Open(),new(){DtdProcessing=System.Xml.DtdProcessing.Prohibit,XmlResolver=null,MaxCharactersInDocument=12000000,CloseInput=true});
                return XDocument.Load(reader);
            }
            static string Join(XElement e)=>string.Concat(e.Descendants().Where(a=>a.Name.LocalName=="t").Select(a=>a.Value));
            if(i.ext=="xlsx"){
                var shared=Xml("xl/sharedStrings.xml")?.Descendants().Where(x=>x.Name.LocalName=="si").Select(Join).ToArray()??[];
                var sheet=Xml("xl/worksheets/sheet1.xml");
                if(sheet==null)return new {text=""};
                var rows=new List<string[]>();
                foreach(var row in sheet.Descendants().Where(e=>e.Name.LocalName=="row").Take(80)){
                    var values=new string[32];
                    int next=0;
                    foreach(var cell in row.Elements().Where(e=>e.Name.LocalName=="c")){
                        var reference=cell.Attribute("r")?.Value??"";
                        int col=0;foreach(char c in reference.TakeWhile(char.IsAsciiLetterUpper)) col=col*26+(c-'A'+1);
                        if(col>0) next=col-1;
                        if(next>=32||next<0)break;
                        string v=cell.Elements().FirstOrDefault(e=>e.Name.LocalName=="v")?.Value??Join(cell);
                        if(cell.Attribute("t")?.Value=="s"&&int.TryParse(v,out var ix))v=shared.ElementAtOrDefault(ix)??"";
                        values[next++]=v.Length>500?v[..500]+"…":v;
                    }
                    rows.Add(values.Take(next).ToArray());
                }
                return new {rows};
            }
            string Paragraphs(XDocument? doc)=>doc==null?"":string.Join("\n",doc.Descendants().Where(x=>x.Name.LocalName=="p").Take(600).Select(Join).Where(s=>s.Length>0));
            if(i.ext=="docx")return new {text=Clip(Paragraphs(Xml("word/document.xml")))};
            return new {text=Clip(string.Join("\n\n",Enumerable.Range(1,20).Select(n=>Paragraphs(Xml($"ppt/slides/slide{n}.xml")))).Trim())};
        }
        return new {text=""};
    }
    public static async Task Pack(Item[] files,string target,Action<int> progress,CancellationToken cancel){
        if(File.Exists(target))throw new IOException("已有同名压缩包，请换一个名称");
        string tmp=target+"."+Guid.NewGuid().ToString("N")+".part";
        try{
            long done=0,total=Math.Max(1,files.Sum(x=>x.size));
            var names=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            using(var outFile=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write,FileShare.None))
            using(var zip=new ZipArchive(outFile,ZipArchiveMode.Create,false,Encoding.UTF8)){
                var buffer=new byte[1024*1024];int last=-1;
                foreach(var file in files){
                    cancel.ThrowIfCancellationRequested();
                    string name=file.name;
                    for(int n=2;!names.Add(name);n++)name=$"{Path.GetFileNameWithoutExtension(file.name)} ({n}){Path.GetExtension(file.name)}";
                    using var input=new FileStream(file.path,FileMode.Open,FileAccess.Read,FileShare.Read);
                    if(!Current(file))throw new IOException(file.name+" 已更改，请重新加入");
                    var entry=zip.CreateEntry(name,file.type=="doc"?CompressionLevel.Fastest:CompressionLevel.NoCompression);
                    var modified=File.GetLastWriteTime(file.path);
                    if(modified.Year>=1980&&modified.Year<=2107)entry.LastWriteTime=modified;
                    using var dest=entry.Open();
                    int nread;
                    while((nread=await input.ReadAsync(buffer,cancel))>0){
                        await dest.WriteAsync(buffer.AsMemory(0,nread),cancel);done+=nread;
                        int pct=(int)(100.0*done/total);
                        if(pct!=last){last=pct;progress(pct);}
                    }
                }
            }
            cancel.ThrowIfCancellationRequested();
            File.Move(tmp,target);
        }finally{if(File.Exists(tmp))File.Delete(tmp);}
    }
}
