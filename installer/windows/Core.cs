using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Collections.Generic;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Threading;
using System.Web.Script.Serialization;

namespace OLeaf.Setup {
    public sealed class FileRecord { public string Hash { get; set; } public long Size { get; set; } }
    public sealed class Package {
        public string Version { get; set; }
        public string Archive { get; set; }
        public long UnpackedBytes { get; set; }
        public Dictionary<string, FileRecord> Files { get; set; }
        public void Validate() {
            Version parsed;
            if (!System.Version.TryParse(Version, out parsed) || Files == null || Files.Count == 0) throw new InvalidDataException("Pacote inválido.");
            var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var item in Files) {
                SafePaths.Under(Path.GetTempPath(), item.Key);
                if (!names.Add(item.Key) || item.Value == null || item.Value.Size < 0 || item.Value.Hash == null || !System.Text.RegularExpressions.Regex.IsMatch(item.Value.Hash, "^[a-f0-9]{64}$")) throw new InvalidDataException("Manifesto inválido.");
            }
            foreach (string required in new[]{"OLeaf.exe", "resources/app/package.json", "resources/app/web/preview.html"}) if (!Files.ContainsKey(required)) throw new InvalidDataException("Pacote incompleto: " + required);
        }
        public void Verify(string directory, CancellationToken token) {
            Validate();
            var actual = SafePaths.Files(directory);
            if (actual.Count != Files.Count) throw new InvalidDataException("O pacote contém arquivos inesperados.");
            foreach (var item in Files) {
                token.ThrowIfCancellationRequested();
                string file = SafePaths.Under(directory, item.Key);
                if (!File.Exists(file) || new FileInfo(file).Length != item.Value.Size || HashFile(file) != item.Value.Hash) throw new InvalidDataException("Verificação de integridade falhou: " + item.Key);
            }
            var metadata = new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(File.ReadAllText(Path.Combine(directory,"resources/app/package.json")));
            if ((string)metadata["name"] != "oleaf" || (string)metadata["main"] != "preview.cjs" || (string)metadata["version"] != Version) throw new InvalidDataException("Versão do aplicativo não corresponde ao pacote.");
        }
        public static string HashFile(string path) { using(var input=File.OpenRead(path)) using(var sha=SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(input)).Replace("-", "").ToLowerInvariant(); }
    }
    public static class SafePaths {
        public static string Under(string root, string relative) {
            if (String.IsNullOrWhiteSpace(relative) || relative.IndexOf('\\') >= 0 || Path.IsPathRooted(relative)) throw new InvalidDataException("Caminho inválido no pacote.");
            foreach (string part in relative.Split('/')) {
                string stem = part.Split('.')[0].ToUpperInvariant();
                if (part.Length == 0 || part == "." || part == ".." || part.EndsWith(".") || part.EndsWith(" ") || part.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || new[]{"CON","PRN","AUX","NUL","COM1","COM2","COM3","COM4","COM5","COM6","COM7","COM8","COM9","LPT1","LPT2","LPT3","LPT4","LPT5","LPT6","LPT7","LPT8","LPT9"}.Contains(stem)) throw new InvalidDataException("Caminho inválido no pacote.");
            }
            string full = Path.GetFullPath(Path.Combine(root, relative.Replace('/',Path.DirectorySeparatorChar)));
            if (!full.StartsWith(Path.GetFullPath(root).TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("Caminho fora da pasta do aplicativo.");
            return full;
        }
        public static void NoLinks(string path) {
            for (string current=Path.GetFullPath(path); !String.IsNullOrEmpty(current); current=Path.GetDirectoryName(current)) {
                if ((Directory.Exists(current) || File.Exists(current)) && (File.GetAttributes(current) & FileAttributes.ReparsePoint) != 0) throw new IOException("Escolha uma pasta sem links ou redirecionamentos.");
            }
        }
        public static string Target(string path) {
            if (String.IsNullOrWhiteSpace(path) || !Path.IsPathRooted(path) || path.StartsWith("\\\\")) throw new IOException("Escolha uma pasta local válida.");
            string full=Path.GetFullPath(path).TrimEnd('\\');
            if (full.Length < 4 || full.Length > 160) throw new IOException("Escolha uma pasta com caminho mais curto.");
            foreach (Environment.SpecialFolder kind in new[]{Environment.SpecialFolder.Windows,Environment.SpecialFolder.System,Environment.SpecialFolder.ApplicationData,Environment.SpecialFolder.UserProfile,Environment.SpecialFolder.DesktopDirectory,Environment.SpecialFolder.MyDocuments,Environment.SpecialFolder.LocalApplicationData,Environment.SpecialFolder.ProgramFiles,Environment.SpecialFolder.ProgramFilesX86}) {
                string denied=Environment.GetFolderPath(kind).TrimEnd('\\');
                if (denied.Length>0 && (String.Equals(full,denied,StringComparison.OrdinalIgnoreCase) || ((kind==Environment.SpecialFolder.Windows || kind==Environment.SpecialFolder.System || kind==Environment.SpecialFolder.ApplicationData) && full.StartsWith(denied+"\\",StringComparison.OrdinalIgnoreCase)))) throw new IOException("Esta pasta é reservada. Escolha uma pasta exclusiva para o OLeaf.");
            }
            NoLinks(full);
            return full;
        }
        public static List<string> Files(string directory) {
            var result = new List<string>();
            Walk(directory,"",result); return result;
        }
        static void Walk(string root,string relative,List<string> result) {
            string here=relative.Length==0?root:Under(root,relative); NoLinks(here);
            foreach(string entry in Directory.GetFileSystemEntries(here)) {
                if ((File.GetAttributes(entry)&FileAttributes.ReparsePoint)!=0) throw new IOException("A pasta contém um link. Nenhum arquivo foi alterado.");
                string rel=relative.Length==0?Path.GetFileName(entry):relative+"/"+Path.GetFileName(entry);
                if(Directory.Exists(entry)) Walk(root,rel,result); else { Under(root,rel); result.Add(rel); }
            }
        }
    }
    public sealed class InstallReceipt {
        public string Product {get;set;}
        public string Version {get;set;}
        public string Target {get;set;}
        public Dictionary<string,FileRecord> Files {get;set;}
    }
    public sealed class InstallerCore {
        public const string ReceiptName = ".oleaf-install.json";
        readonly Action<Package,string,CancellationToken,Action<int,string>> extract;
        readonly Action<string> fault;
        public string Warning {get;private set;}
        public InstallerCore(Action<Package,string,CancellationToken,Action<int,string>> extractor, Action<string> injectFault = null) { extract=extractor;fault=injectFault; }
        static void Step(Action<string> f,string label) { if(f!=null) f(label); }
        public static void EnsureNotRunning(string target) {
            string exe=Path.Combine(target,"OLeaf.exe");
            foreach (var process in Process.GetProcessesByName("OLeaf")) using(process) {
                try { if(String.Equals(process.MainModule.FileName,exe,StringComparison.OrdinalIgnoreCase)) throw new IOException("O OLeaf está aberto. Feche pela bandeja → Sair e tente novamente."); }
                catch(System.ComponentModel.Win32Exception) { throw new IOException("Não foi possível verificar o OLeaf aberto. Feche o aplicativo e tente novamente."); }
                catch(InvalidOperationException) { }
            }
            if(File.Exists(exe)) using(var locked=new FileStream(exe,FileMode.Open,FileAccess.Read,FileShare.None)) { }
        }
        public static InstallReceipt ReadReceipt(string target) {
            string file=Path.Combine(target,ReceiptName);
            if(!File.Exists(file)) return null;
            SafePaths.NoLinks(file);if(new FileInfo(file).Length>8*1024*1024)throw new IOException("Registro de instalação grande demais.");
            var receipt=new JavaScriptSerializer {MaxJsonLength=8*1024*1024}.Deserialize<InstallReceipt>(File.ReadAllText(file));
            if(receipt==null || receipt.Product!="OLeaf" || receipt.Files==null || !String.Equals(Path.GetFullPath(receipt.Target),target,StringComparison.OrdinalIgnoreCase)) throw new IOException("Registro de instalação inválido.");
            foreach(var f in receipt.Files) SafePaths.Under(target,f.Key);
            if(!receipt.Files.ContainsKey("OLeaf.exe")) throw new IOException("Registro incompleto.");
            return receipt;
        }
        static bool LegacyReserved(string name,Package incoming){
            if(incoming.Files.ContainsKey(name)&&(name.StartsWith("resources/app/web/",StringComparison.OrdinalIgnoreCase)||name.StartsWith("locales/",StringComparison.OrdinalIgnoreCase)||name.StartsWith("LICENSES/",StringComparison.OrdinalIgnoreCase)))return true;
            if(incoming.Files.ContainsKey(name)&&name.StartsWith("resources/app/preview",StringComparison.OrdinalIgnoreCase)&&name.EndsWith(".cjs",StringComparison.OrdinalIgnoreCase)&&name.LastIndexOf('/')==13)return true;
            if(new[]{"resources/app/build/icon.png","resources/app/build/icon.ico","resources/app/build/oleaf.svg","resources/app/tray-preload.cjs","resources/app/tray-renderer.js","resources/app/tray.html","resources/app/tray.css","FONTE-E-LICENCAS.txt"}.Contains(name,StringComparer.OrdinalIgnoreCase))return true;
            if(new[]{"dxcompiler.dll","dxil.dll","version"}.Contains(name,StringComparer.OrdinalIgnoreCase))return true;
            return new[]{"OLeaf.exe","Uninstall OLeaf.exe","chrome_100_percent.pak","chrome_200_percent.pak","d3dcompiler_47.dll","ffmpeg.dll","icudtl.dat","libEGL.dll","libGLESv2.dll","resources.pak","snapshot_blob.bin","v8_context_snapshot.bin","vk_swiftshader.dll","vk_swiftshader_icd.json","vulkan-1.dll","LICENSE","LICENSE.electron.txt","LICENSES.chromium.html","VILA_ATTRIBUTION.md","THIRD_PARTY_NOTICES.md","resources/app/package.json","resources/app/vila-config.json","resources/app/oleaf.ico","resources/app/oleaf.png","resources/app/bin/vila-audio-router.exe"}.Contains(name,StringComparer.OrdinalIgnoreCase);
        }
        static HashSet<string> ExistingOwned(string target,Package incoming) {
            var set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if(!Directory.Exists(target) || Directory.GetFileSystemEntries(target).Length==0) return set;
            var receipt=ReadReceipt(target);
            if(receipt!=null) foreach(string name in receipt.Files.Keys) set.Add(name);
            else {
                string metadata=Path.Combine(target,"resources/app/package.json"), manifest=Path.Combine(target,"release-manifest.json");
                if(!File.Exists(Path.Combine(target,"OLeaf.exe")) || !File.Exists(metadata)) throw new IOException("Esta pasta já contém outros arquivos. Escolha uma pasta vazia ou uma instalação do OLeaf.");
                var app=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(File.ReadAllText(metadata));
                if(!app.ContainsKey("name") || (string)app["name"]!="oleaf" || !app.ContainsKey("main") || (string)app["main"]!="preview.cjs") throw new IOException("Esta pasta não pertence ao OLeaf.");
                if(File.Exists(manifest)){
                    var previous=new JavaScriptSerializer {MaxJsonLength=8*1024*1024}.Deserialize<Dictionary<string,object>>(File.ReadAllText(manifest));
                    if(!previous.ContainsKey("files")) throw new IOException("Manifesto da instalação anterior inválido.");
                    foreach(string name in ((Dictionary<string,object>)previous["files"]).Keys) { SafePaths.Under(target,name); if(!name.StartsWith("Codigo-fonte/",StringComparison.OrdinalIgnoreCase)) set.Add(name); }
                }else{
                    // Repair recognized unpacked releases with a missing manifest.
                    // Never infer ownership of the entire destination directory.
                    foreach(string name in SafePaths.Files(target))if(LegacyReserved(name,incoming))set.Add(name);
                }
                set.Add("Uninstall OLeaf.exe"); set.Add("release-manifest.json");
            }
            set.Add(ReceiptName); return set;
        }
        public void Install(Package package,string requestedTarget,CancellationToken token,Action<int,string> progress,UserDataReset reset=null) {
            package.Validate(); string target=SafePaths.Target(requestedTarget);
            var previous=ExistingOwned(target,package); EnsureNotRunning(target);
            if(File.Exists(Path.Combine(target,"resources/app.asar"))&&!previous.Contains("resources/app.asar"))throw new IOException("Esta instalação contém um pacote ASAR sem manifesto de posse. A pasta foi preservada; use uma instalação OLeaf reconhecida.");
            var installed=InstallDiscovery.Probe(target);
            var receiptVersion=ReadReceipt(target);
            string previousVersion=installed==null?null:installed.Version;
            if(receiptVersion!=null&&(previousVersion==null||InstallDiscovery.CompareVersions(receiptVersion.Version,previousVersion)>0))previousVersion=receiptVersion.Version;
            if(previousVersion!=null&&InstallDiscovery.CompareVersions(previousVersion,package.Version)>0)throw new IOException("Já existe uma versão mais nova do OLeaf ("+previousVersion+"). Esta instalação não fará downgrade.");
            if(Directory.Exists(target)) foreach(string name in SafePaths.Files(target)) if(!previous.Contains(name) && package.Files.ContainsKey(name)) throw new IOException("Um arquivo pessoal usa um nome necessário ao aplicativo: "+name+". Mova esse arquivo antes de atualizar.");
            string parent=Path.GetDirectoryName(target); Directory.CreateDirectory(parent);
            var drive=new DriveInfo(Path.GetPathRoot(parent));
            if(drive.AvailableFreeSpace < package.UnpackedBytes + 64L*1024*1024) throw new IOException("Não há espaço livre suficiente para instalar o OLeaf.");
            string id=Guid.NewGuid().ToString("N"), stage=Path.Combine(parent,".oleaf-stage-"+id), backup=Path.Combine(parent,".oleaf-backup-"+id);
            bool movedOld=false,committed=false;
            Directory.CreateDirectory(stage);
            try {
                token.ThrowIfCancellationRequested(); progress(10,"Conferindo o pacote offline…");
                extract(package,stage,token,progress); package.Verify(stage,token);
                if(Directory.Exists(target)) foreach(string name in SafePaths.Files(target)) if(!previous.Contains(name) && !package.Files.ContainsKey(name)) {
                    token.ThrowIfCancellationRequested(); string to=SafePaths.Under(stage,name); Directory.CreateDirectory(Path.GetDirectoryName(to));File.Copy(SafePaths.Under(target,name),to,false);
                }
                var receipt=new InstallReceipt {Product="OLeaf",Version=package.Version,Target=target,Files=package.Files};
                File.WriteAllText(Path.Combine(stage,ReceiptName),new JavaScriptSerializer {MaxJsonLength=8*1024*1024}.Serialize(receipt),new UTF8Encoding(false));
                token.ThrowIfCancellationRequested(); EnsureNotRunning(target); progress(96,"Finalizando com segurança…");
                token.ThrowIfCancellationRequested();
                if(reset!=null)reset.Prepare();
                token.ThrowIfCancellationRequested();
                if(Directory.Exists(target)) {Directory.Move(target,backup);movedOld=true;}
                Step(fault,"after-backup");
                Directory.Move(stage,target);committed=true;
                progress(100,"Seu espaço está pronto.");
            } catch(Exception original) {
                var failures=new List<Exception>();
                if(!committed && movedOld)try{if(!Directory.Exists(target))Directory.Move(backup,target);else throw new IOException("A versão anterior foi mantida em "+backup+".");}catch(Exception ex){failures.Add(ex);}
                // Profile restoration is independent of restoring the program directory.
                if(!committed && reset!=null)try{reset.Rollback();}catch(Exception ex){failures.Add(ex);}
                if(failures.Count>0){failures.Insert(0,original);throw new IOException("Não foi possível concluir a restauração automática. As cópias de segurança foram preservadas. "+String.Join(" ",failures.Select(e=>e.Message)),new AggregateException(failures));}
                throw;
            } finally {
                DeleteOwnedTemporary(stage,parent,".oleaf-stage-");
                if(committed) try {DeleteOwnedTemporary(backup,parent,".oleaf-backup-");} catch(Exception ex) {if(!(ex is IOException || ex is UnauthorizedAccessException))throw;Warning="OLeaf instalado. A cópia de segurança da versão anterior foi mantida em "+backup+".";}
                if(committed && reset!=null){reset.Commit();if(reset.Warning!=null)Warning=reset.Warning;}
            }
        }
        static void DeleteOwnedTemporary(string path,string parent,string prefix) {
            if(!String.Equals(Path.GetDirectoryName(Path.GetFullPath(path)),Path.GetFullPath(parent),StringComparison.OrdinalIgnoreCase) || !Path.GetFileName(path).StartsWith(prefix,StringComparison.Ordinal) || Path.GetFileName(path).Length!=prefix.Length+32) throw new IOException("Pasta temporária inesperada.");
            if(Directory.Exists(path)) { SafePaths.Files(path);Directory.Delete(path,true); }
        }
        public void Uninstall(string requestedTarget,Action<int,string> progress,string deferredExecutable=null) {
            string target=SafePaths.Target(requestedTarget);var receipt=ReadReceipt(target);
            if(receipt==null) throw new IOException("Não há uma instalação registrada do OLeaf nesta pasta.");
            if(deferredExecutable!=null && !String.Equals(Path.GetFullPath(deferredExecutable),Path.Combine(target,"Uninstall OLeaf.exe"),StringComparison.OrdinalIgnoreCase)) throw new IOException("Executável de desinstalação inválido.");
            SafePaths.Files(target);EnsureNotRunning(target);
            // Preflight locks before removing anything. Never enumerate/remove the user's profile.
            foreach(string name in receipt.Files.Keys) {string f=SafePaths.Under(target,name);if(!String.Equals(f,deferredExecutable,StringComparison.OrdinalIgnoreCase)&&File.Exists(f)) using(var check=new FileStream(f,FileMode.Open,FileAccess.ReadWrite,FileShare.None)) {}}
            int current=0;
            foreach(string name in receipt.Files.Keys) { string file=SafePaths.Under(target,name);if(!String.Equals(file,deferredExecutable,StringComparison.OrdinalIgnoreCase)&&File.Exists(file)) File.Delete(file);progress(++current*95/receipt.Files.Count,"Removendo os arquivos do aplicativo…"); }
            File.Delete(Path.Combine(target,ReceiptName)); RemoveEmptyDirectories(target);progress(100,"OLeaf removido. Seu perfil e suas salas foram mantidos.");
        }
        static void RemoveEmptyDirectories(string path) { foreach(string child in Directory.GetDirectories(path)) RemoveEmptyDirectories(child);if(Directory.GetFileSystemEntries(path).Length==0)Directory.Delete(path); }
    }
}
