using System.IO.Compression;
using Luodai;

static void Check(bool ok, string label)
{
    if (!ok) throw new InvalidOperationException(label);
    Console.WriteLine("PASS  " + label);
}

var temp = Directory.CreateTempSubdirectory("luodai-smoke-");
string Put(string relativePath)
{
    var path = Path.GetFullPath(relativePath, temp.FullName);
    Directory.CreateDirectory(Path.GetDirectoryName(path)!);
    File.WriteAllText(path, "sample");
    return path;
}

try
{
    Library.Data = Path.Combine(temp.FullName, "data");
    var state = Library.Read(out var recovered);
    Check(!recovered && state.sources.Count == 0 && new BoardConfig().folders.Count == 0,
        "A new install has no local paths");

    string root = Path.Combine(temp.FullName, "videos");
    var src = new Source("demo", "Films", root, "film", "videos");
    var video = Put("videos/First/Export/cut.mp4");
    var subtitle = Put("videos/First/cut.srt");
    Put("videos/First/cache/ignore.mp4");
    Put("videos/First/.hidden/ignore.mp4");
    Put("videos/Second/cover.jpg");
    Put("videos/loose.mp4");
    Scan ScanNow() => Library.Index([src], []);
    var initial = ScanNow();
    Check(initial.errors.Count == 0 && initial.files.Select(x => x.path).ToHashSet().SetEquals([video, subtitle]),
        "Video discovery keeps nested videos and sidecars, skips unrelated files");
    Put("videos/Second/cut.mp4");
    var next = ScanNow();
    Check(next.files.Length == 4 && next.files.Count(x => x.type == "video") == 2,
        "A second project appears on refresh");
    Check(Library.Index([src with { enabled = false }], []).files.Length == 0, "Source switch");

    var clip = next.files.Single(x => x.path == video);
    var note = new Note(clip.id, clip.stamp, "保留停顿", 4.25, 42.8, 69.3, clip.name, video);
    state.notes.Add(note);
    state.sources.Add(src);
    Library.Save(state);
    state.notes[0] = note with { text = "修改文字" };
    Library.Save(state);
    var saved = Library.Read(out recovered);
    Check(!recovered && saved.notes.Single() == state.notes[0] && saved.sources.Single() == src,
        "Persist text edits without losing time or coordinates");

    var archive = Path.Combine(temp.FullName, "delivery.zip");
    await Library.Pack(next.files.Where(x => x.type == "video").ToArray(), archive, _ => {}, default);
    using (var zip = ZipFile.OpenRead(archive))
        Check(zip.Entries.Select(x => x.FullName).ToHashSet().SetEquals(["cut.mp4", "cut (2).mp4"]),
            "Duplicate file names are disambiguated without including local paths");
    File.AppendAllText(video, "changed");
    Check(!Library.Current(clip) && Library.Read(out _).notes.Single().stamp == clip.stamp,
        "Changing a file invalidates its old version, preserving the annotation");
    Put("projects/Example/package.json");
    var (dev, errors) = await Projects.Discover([new("root", Path.Combine(temp.FullName, "projects"), "root")]);
    Check(errors.Count == 0 && dev.Single().name == "Example", "Development project discovery");
}
finally
{
    temp.Delete(recursive: true);
}
