using System.Diagnostics;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;

namespace Luodai;
record MediaInfo(int w=0,int h=0,double duration=0,string? image=null,int[]? wave=null);
static class Media{
    static SemaphoreSlim workers=new(3);
    static readonly string? ff=Projects.Executable("ffmpeg.exe") ??
        (File.Exists(Path.Combine(AppContext.BaseDirectory,"ffmpeg.exe")) ? Path.Combine(AppContext.BaseDirectory,"ffmpeg.exe") : null);
    public static async Task<MediaInfo> Preview(Item i){
        await workers.WaitAsync();
        try{
            var key=Library.Hash(i.id+i.stamp);
            string cache=Path.Combine(Library.Cache,key+".json");
            try{if(File.Exists(cache))return JsonSerializer.Deserialize<MediaInfo>(await File.ReadAllBytesAsync(cache))!;}catch{}
            MediaInfo? m=null;
            if(i.type=="image" && i.ext is "jpg" or "jpeg" or "png" or "gif" or "bmp" or "ico" or "tiff" or "tif"){
                try{
                    using var stream=Library.OpenRead(i.path);
                    using var img=Image.FromStream(stream,false,false);
                    if(img.Width*(long)img.Height>80000000)throw new InvalidDataException();
                    if(img.PropertyIdList.Contains(274)){
                        int o=img.GetPropertyItem(274)?.Value?[0]??0;
                        if(o==6)img.RotateFlip(RotateFlipType.Rotate90FlipNone);
                        if(o==3)img.RotateFlip(RotateFlipType.Rotate180FlipNone);
                        if(o==8)img.RotateFlip(RotateFlipType.Rotate270FlipNone);
                    }
                    var factor=Math.Min(1,Math.Min(640d/img.Width,620d/img.Height));
                    using var thumb=new Bitmap(Math.Max(1,(int)(img.Width*factor)),Math.Max(1,(int)(img.Height*factor)));
                    using(var g=Graphics.FromImage(thumb)){
                        g.Clear(Color.FromArgb(242,241,237));
                        g.InterpolationMode=InterpolationMode.HighQualityBicubic;
                        g.DrawImage(img,0,0,thumb.Width,thumb.Height);
                    }
                    using var mem=new MemoryStream();
                    thumb.Save(mem,ImageFormat.Jpeg);
                    m=new(img.Width,img.Height,0,"data:image/jpeg;base64,"+Convert.ToBase64String(mem.ToArray()));
                }catch{}
            }
            if(m==null && ff!=null && i.ext!="svg"){
                m=await Generate(i, i.type=="video");
                if(i.type=="video" && m.image==null)m=await Generate(i,false);
            }
            if(m==null)return new();
            try{
                if(m.image!=null||m.wave!=null){
                    Directory.CreateDirectory(Library.Cache);
                    await File.WriteAllBytesAsync(cache, JsonSerializer.SerializeToUtf8Bytes(m));
                }
            }catch{}
            return m;
        }finally{workers.Release();}
    }
    static async Task<MediaInfo> Generate(Item i,bool seek){
        using var p=new Process();
        var si=p.StartInfo;si.FileName=ff!; si.UseShellExecute=false;si.CreateNoWindow=true;si.RedirectStandardOutput=true;si.RedirectStandardError=true;
        void Args(params string[] args){foreach(string a in args)si.ArgumentList.Add(a);}
        Args("-hide_banner","-nostdin","-v","info","-nostats","-protocol_whitelist","file,pipe","-format_whitelist","mov,matroska,webm,avi,mpeg,mpegts,mp3,wav,ogg,flac,aac,image2,webp_pipe,png_pipe,bmp_pipe,jpeg_pipe,tiff_pipe,gif,ico","-threads","2");
        if(seek)Args("-ss","1.5");
        Args("-i",i.path);
        bool sound=i.type=="audio";
        if(sound)Args("-vn","-t","1800","-ac","1","-ar","600","-f","s16le","pipe:1");
        else Args("-an","-vf","scale=640:560:force_original_aspect_ratio=decrease","-frames:v","1","-threads","1","-c:v","mjpeg","-q:v","3","-f","image2pipe","pipe:1");
        p.Start();
        using var data=new MemoryStream();
        using var timeout=new CancellationTokenSource(16000);
        using var kill=timeout.Token.Register(()=>{try{p.Kill(true);}catch{}});
        var log=p.StandardError.ReadToEndAsync();
        await Task.WhenAll(p.StandardOutput.BaseStream.CopyToAsync(data),p.WaitForExitAsync(),log);
        var output=await log;
        var duration=Regex.Match(output,@"Duration:\s*(\d+):(\d+):([\d.]+)");
        double length=duration.Success?int.Parse(duration.Groups[1].Value)*3600+int.Parse(duration.Groups[2].Value)*60+double.Parse(duration.Groups[3].Value,CultureInfo.InvariantCulture):0;
        var dim=Regex.Match(output,@"Video: [^\r\n]*?\b(\d{2,5})x(\d{2,5})\b");
        int w=dim.Success?int.Parse(dim.Groups[1].Value):0,h=dim.Success?int.Parse(dim.Groups[2].Value):0;
        if(output.Contains("rotation of 90")||output.Contains("rotation of -90")) (w,h)=(h,w);
        byte[] raw=data.ToArray();
        if(sound && raw.Length>0){
            var wave=new int[100];
            int n=raw.Length/2;
            for(int j=0;j<n;j++){
                int a=j*wave.Length/n;
                wave[a]=Math.Max(wave[a], Math.Abs((int)BitConverter.ToInt16(raw,j*2)));
            }
            double max=Math.Max(1,wave.Max());
            return new(0,0,length,null,wave.Select(v=>Math.Max(2,(int)(Math.Pow(v/max,0.78)*100))).ToArray());
        }
        return new(w,h,length,raw.Length>100?"data:image/jpeg;base64,"+Convert.ToBase64String(raw):null);
    }
    public static void Prune(){
        try{
            if(!Directory.Exists(Library.Cache))return;
            long total=0;
            foreach(var f in new DirectoryInfo(Library.Cache).EnumerateFiles("*.json").OrderByDescending(f=>f.LastWriteTimeUtc)){
                if(!Regex.IsMatch(f.Name,@"^[0-9A-F]{32}\.json$"))continue;
                total+=f.Length;
                if(total>180*1024*1024||f.LastWriteTimeUtc<DateTime.UtcNow.AddDays(-40))f.Delete();
            }
        }catch{}
    }
}
