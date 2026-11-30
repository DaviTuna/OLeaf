using System;
using System.IO;
using System.Text;
using System.Collections.Generic;
using System.Threading;
using System.Diagnostics;
using System.Security.Cryptography;
using OLeaf.Setup;

class CoreTests {
    static int count;
    static string root;
    static void Check(bool b, string message) { if (!b) throw new Exception(message); count++; Console.WriteLine("PASS " + message); }
    static void Refuses(Action a, string message) { try { a(); } catch { Check(true, message); return; } throw new Exception("Did not refuse: " + message); }
    static string Hash(string p) { using (var s = File.OpenRead(p)) using (var h = SHA256.Create()) return BitConverter.ToString(h.ComputeHash(s)).Replace("-", "").ToLowerInvariant(); }
    static void FileAt(string path, string contents) { Directory.CreateDirectory(Path.GetDirectoryName(path)); File.WriteAllText(path, contents); }
    static Package Fixture(string version) {
        string dir = Path.Combine(root, "fixture-" + Guid.NewGuid().ToString("N"));
        FileAt(Path.Combine(dir, "OLeaf.exe"), "binary " + version);
        FileAt(Path.Combine(dir, "resources/app/package.json"), "{\"name\":\"oleaf\",\"main\":\"preview.cjs\",\"version\":\"" + version + "\"}");
        FileAt(Path.Combine(dir, "resources/app/web/preview.html"), "local renderer");
        var m = new Dictionary<string, FileRecord>(StringComparer.OrdinalIgnoreCase);
        foreach (string f in Directory.GetFiles(dir, "*", SearchOption.AllDirectories)) m.Add(f.Substring(dir.Length + 1).Replace('\\','/'), new FileRecord { Hash = Hash(f), Size = new FileInfo(f).Length });
        return new Package { Version = version, Files = m, Archive = dir, UnpackedBytes = 1024 };
    }
    static Action<Package,string,CancellationToken,Action<int,string>> Copy = (p, target, token, progress) => {
        foreach (var f in p.Files) { token.ThrowIfCancellationRequested(); string to = SafePaths.Under(target, f.Key); Directory.CreateDirectory(Path.GetDirectoryName(to)); File.Copy(SafePaths.Under(p.Archive, f.Key), to); }
        progress(80, "fixture");
    };
    static InstallerCore Core(Action<string> fault = null) { return new InstallerCore(Copy, fault); }
    static void Main(string[] args) {
        root = Path.Combine(Path.GetTempPath(), "oleaf-core-tests-" + Guid.NewGuid().ToString("N")); Directory.CreateDirectory(root);
        try {
            foreach (string bad in new[]{ "../escape", "/absolute", "C:/escape", "foo/../../escape", "foo:ads", "foo//x", "foo\\x", "foo/CON", "foo/trailing.", "foo/trailing " }) Refuses(()=>SafePaths.Under(root, bad), "reject package path " + bad);
            Refuses(()=>SafePaths.Target(Path.GetPathRoot(root)), "reject volume root");
            Refuses(()=>SafePaths.Target(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData)), "reject profile root");
            var p = Fixture("1.0.0"); string dest = Path.Combine(root, "installed");
            string untouchedProfile = Path.Combine(root, "profile/rooms.json"); FileAt(untouchedProfile, "profile must survive");
            Core().Install(p, dest, CancellationToken.None, (v,s)=>{});
            Check(File.ReadAllText(Path.Combine(dest,"OLeaf.exe")) == "binary 1.0.0", "clean install verified bytes");
            Check(File.Exists(Path.Combine(dest,InstallerCore.ReceiptName)), "install creates ownership receipt");
            Check(!Directory.GetDirectories(root,".oleaf-stage-*").Length.Equals(1), "staging cleaned after success");
            FileAt(Path.Combine(dest,"personal-notes.txt"),"keep me");
            var collision=Fixture("1.0.9");string collided=Path.Combine(collision.Archive,"personal-notes.txt");FileAt(collided,"package must not overwrite user");collision.Files.Add("personal-notes.txt",new FileRecord {Hash=Hash(collided),Size=new FileInfo(collided).Length});
            Refuses(()=>Core().Install(collision,dest,CancellationToken.None,(v,s)=>{}),"new package name colliding with unknown file refused");
            Check(File.ReadAllText(Path.Combine(dest,"personal-notes.txt"))=="keep me","colliding user file never overwritten");
            var p2 = Fixture("1.0.1"); Core().Install(p2,dest,CancellationToken.None,(v,s)=>{});
            Check(File.ReadAllText(Path.Combine(dest,"OLeaf.exe")) == "binary 1.0.1", "upgrade replaces app");
            Check(File.ReadAllText(Path.Combine(dest,"personal-notes.txt")) == "keep me", "upgrade preserves unknown files");
            Refuses(()=>Core(stage=>{ if(stage=="after-backup") throw new IOException("injected rename failure"); }).Install(p2,dest,CancellationToken.None,(v,s)=>{}), "injected commit failure surfaces");
            Check(File.ReadAllText(Path.Combine(dest,"OLeaf.exe")) == "binary 1.0.1", "commit failure restores previous install");
            var canceled = new CancellationTokenSource(); canceled.Cancel(); Refuses(()=>Core().Install(p2,dest,canceled.Token,(v,s)=>{}),"canceled install stops");
            Check(File.ReadAllText(Path.Combine(dest,"OLeaf.exe")) == "binary 1.0.1", "cancel preserves previous version");
            var broken = Fixture("1.0.2"); File.AppendAllText(Path.Combine(broken.Archive,"OLeaf.exe"),"corrupt");
            Refuses(()=>Core().Install(broken,dest,CancellationToken.None,(v,s)=>{}),"corrupt staged file rejected");
            Check(File.ReadAllText(Path.Combine(dest,"OLeaf.exe")) == "binary 1.0.1", "corrupt payload leaves install untouched");
            string unrelated = Path.Combine(root,"unrelated"); FileAt(Path.Combine(unrelated,"important.txt"),"important"); Refuses(()=>Core().Install(p,unrelated,CancellationToken.None,(v,s)=>{}),"unrelated nonempty folder refused");
            Check(File.ReadAllText(Path.Combine(unrelated,"important.txt")) == "important", "unrelated contents preserved");
            using (var locked = new FileStream(Path.Combine(dest,"OLeaf.exe"),FileMode.Open,FileAccess.Read,FileShare.None)) Refuses(()=>Core().Install(p,dest,CancellationToken.None,(v,s)=>{}),"locked application refused before mutation");
            Check(File.ReadAllText(Path.Combine(dest,"OLeaf.exe")) == "binary 1.0.1", "locked application keeps version");
            File.SetAttributes(Path.Combine(dest,"OLeaf.exe"),FileAttributes.ReadOnly);var cleanup=Core();cleanup.Install(p2,dest,CancellationToken.None,(v,s)=>{});
            Check(File.ReadAllText(Path.Combine(dest,"OLeaf.exe"))=="binary 1.0.1" && cleanup.Warning!=null,"readonly backup cleanup is successful install with warning");
            foreach(string folder in Directory.GetDirectories(root,".oleaf-backup-*")){foreach(string f in Directory.GetFiles(folder,"*",SearchOption.AllDirectories))File.SetAttributes(f,FileAttributes.Normal);Directory.Delete(folder,true);}
            Core().Uninstall(dest,(v,s)=>{});
            Check(!File.Exists(Path.Combine(dest,"OLeaf.exe")), "uninstall removes owned app");
            Check(File.ReadAllText(Path.Combine(dest,"personal-notes.txt")) == "keep me", "uninstall preserves unknown file");
            Check(File.ReadAllText(untouchedProfile) == "profile must survive", "profile never touched");
            Refuses(()=>Core().Uninstall(unrelated,(v,s)=>{}),"uninstall requires owned receipt");
            var malformed = Fixture("1.0.0"); malformed.Files.Add("../outside", new FileRecord {Hash=new string('a',64),Size=1}); Refuses(()=>Core().Install(malformed,Path.Combine(root,"bad"),CancellationToken.None,(v,s)=>{}),"unsafe manifest refused");
            Check(Directory.GetDirectories(root,".oleaf-stage-*").Length==0, "no leaked staging folders");
            Check(Directory.GetDirectories(root,".oleaf-backup-*").Length==0, "no leaked backups");
            Console.WriteLine("TOTAL " + count);
        } finally { if (Path.GetDirectoryName(root)==Path.GetTempPath().TrimEnd(Path.DirectorySeparatorChar) && Path.GetFileName(root).StartsWith("oleaf-core-tests-")) Directory.Delete(root,true); }
    }
}
