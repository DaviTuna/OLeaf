using System;
using System.IO;
using System.Text;
using System.Reflection;
using System.IO.Compression;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Web.Script.Serialization;
using Microsoft.Win32;

namespace OLeaf.Setup {
    public sealed class SetupOptions {
        public string Target = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs","OLeaf");
        public bool Quiet, Uninstall, NoRegister, NoShortcuts, Relocated, TargetSpecified, ResetData;
        public string Report;
        public string DeferredExecutable;
        public static SetupOptions Parse(string[] args) {
            var o=new SetupOptions();
            for(int i=0;i<args.Length;i++) switch(args[i].ToLowerInvariant()) {
                case "/quiet": o.Quiet=true;break;
                case "/uninstall":o.Uninstall=true;break;
                case "/no-register":o.NoRegister=true;break;
                case "/no-shortcuts":o.NoShortcuts=true;break;
                case "/reset-data":o.ResetData=true;break;
                case "/relocated":o.Relocated=true;break;
                case "/defer-exe":if(++i>=args.Length)throw new ArgumentException("Informe o executável original.");o.DeferredExecutable=args[i];break;
                case "/target":if(++i>=args.Length)throw new ArgumentException("Informe a pasta de instalação.");o.Target=args[i];o.TargetSpecified=true;break;
                case "/report":if(++i>=args.Length)throw new ArgumentException("Informe o caminho do relatório.");o.Report=args[i];break;
                default:throw new ArgumentException("Opção desconhecida: "+args[i]);
            }
            o.Target=SafePaths.Target(o.Target);return o;
        }
    }
    public sealed class SetupRuntime {
        public readonly string ImagePath;
        public string Warning {get;private set;}
        const string RegPath=@"Software\Microsoft\Windows\CurrentVersion\Uninstall\OLeaf";
        readonly ShellIntegration integration;
        readonly UserDataReset userData;
        public SetupRuntime(string image,ShellIntegration shell = null,UserDataReset data=null) {ImagePath=Path.GetFullPath(image);integration=shell??new ShellIntegration();userData=data??new UserDataReset();}
        public bool HasUserData {get{return userData.HasData;}}
        public void FinishShortcuts(SetupOptions options,bool desktop){if(!options.NoShortcuts&&desktop)integration.CreateShortcuts(options.Target,true);}
        public static Stream Resource(string name) {var s=typeof(SetupRuntime).Assembly.GetManifestResourceStream(name);if(s==null)throw new IOException("Recurso ausente: "+name);return s;}
        static void ExtractResource(string name,string to) {using(var input=Resource(name))using(var output=new FileStream(to,FileMode.CreateNew,FileAccess.Write,FileShare.None)){if(name=="7za.exe"){using(var inflate=new GZipStream(input,CompressionMode.Decompress))inflate.CopyTo(output);}else input.CopyTo(output);}}
        public Package Metadata() {using(var reader=new StreamReader(Resource("payload.json")))return new JavaScriptSerializer {MaxJsonLength=8*1024*1024}.Deserialize<Package>(reader.ReadToEnd());}
        public static string Quote(string s) {if(s.IndexOf('"')>=0 || s.EndsWith("\\"))throw new IOException("Caminho de comando inválido.");return "\""+s+"\"";}
        public async Task InstallAsync(SetupOptions options,bool desktop,CancellationToken token,Action<int,string> progress) {
            await Task.Run(()=> {
                string temp=Path.Combine(Path.GetTempPath(),"oleaf-setup-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(temp);
                try {
                    var package=Metadata();package.Validate();InstallerCore.EnsureNotRunning(options.Target);
                    if(!options.NoRegister)integration.Preflight(options.Target);
                    string archive=Path.Combine(temp,"application.7z"),seven=Path.Combine(temp,"7za.exe");
                    ReadPayload(archive,token,progress);ExtractResource("7za.exe",seven);package.Archive=archive;
                    var core=new InstallerCore((p,target,ct,notify)=>ExtractArchive(seven,p.Archive,target,ct,notify));
                    core.Install(package,options.Target,token,progress,options.ResetData?userData:null);
                    Warning=core.Warning;
                    // Installation is committed. Optional shell integration failure must not claim rollback.
                    try {if(!options.NoRegister)integration.Register(options.Target,package.Version);if(!options.NoShortcuts)integration.CreateShortcuts(options.Target,desktop);} catch(Exception ex) {Warning="O aplicativo foi instalado. Não foi possível criar todos os atalhos: "+ex.Message;}
                } finally {try{CleanTemporary(temp,"oleaf-setup-");}catch(Exception ex){if(!(ex is IOException || ex is UnauthorizedAccessException))throw;Warning="Os arquivos temporários não puderam ser removidos: "+temp;}}
            });
        }
        void ReadPayload(string archive,CancellationToken token,Action<int,string> progress) {
            using(var input=new FileStream(ImagePath,FileMode.Open,FileAccess.Read,FileShare.Read)) {
                if(input.Length<64)throw new InvalidDataException("Instalador incompleto. Use o arquivo Setup original.");
                input.Seek(-64,SeekOrigin.End);var reader=new BinaryReader(input,Encoding.UTF8,true);
                long offset=reader.ReadInt64(),length=reader.ReadInt64();byte[] expected=reader.ReadBytes(32),magic=reader.ReadBytes(16);
                if(Encoding.ASCII.GetString(magic)!="OLEAF-OFFLINE-1!" || offset<1024 || length<32 || offset>input.Length-64 || length!=input.Length-64-offset || BitConverter.ToString(expected).Replace("-","").ToLowerInvariant()!=BuildConfig.PayloadHash)throw new InvalidDataException("Instalador incompleto ou alterado. Nenhum arquivo do aplicativo foi modificado.");
                input.Position=offset;byte[] buffer=new byte[1024*1024];long copied=0;
                using(var output=new FileStream(archive,FileMode.CreateNew,FileAccess.Write,FileShare.None))using(var sha=SHA256.Create()) {
                    while(copied<length) {token.ThrowIfCancellationRequested();int count=input.Read(buffer,0,(int)Math.Min(buffer.Length,length-copied));if(count==0)throw new EndOfStreamException();output.Write(buffer,0,count);sha.TransformBlock(buffer,0,count,null,0);copied+=count;progress((int)(copied*8/length)+2,"Conferindo os arquivos offline…");}
                    sha.TransformFinalBlock(new byte[0],0,0);if(!System.Linq.Enumerable.SequenceEqual(sha.Hash,expected))throw new InvalidDataException("O instalador está corrompido. Nenhum arquivo do aplicativo foi modificado.");
                }
            }
        }
        static void ExtractArchive(string seven,string archive,string target,CancellationToken token,Action<int,string> progress) {
            using(var process=new Process {StartInfo=new ProcessStartInfo(seven,"x "+Quote(archive)+" -o"+Quote(target)+" -y -bsp1 -bso0 -bse1 -mmt=1") {UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true,WorkingDirectory=Path.GetDirectoryName(seven)}}) {
                process.Start();
                using(token.Register(()=>{try{if(!process.HasExited)process.Kill();}catch(InvalidOperationException){} })) {
                    var error=process.StandardError.ReadToEndAsync();string line="";int character,last=-1;
                    while((character=process.StandardOutput.Read())!=-1) {
                        if(character=='\r'||character=='\n'||character=='%') {
                            var match=System.Text.RegularExpressions.Regex.Match(line,@"(\d+)\s*$");int pct;
                            if(match.Success && Int32.TryParse(match.Groups[1].Value,out pct) && pct>=0 && pct<=100 && pct!=last) {last=pct;progress(12+pct*80/100,"Preparando o seu espaço…");}
                            line="";
                        } else if(line.Length<512 && character!='\b')line+=(char)character;
                    }
                    process.WaitForExit();token.ThrowIfCancellationRequested();string message=error.GetAwaiter().GetResult();
                    if(process.ExitCode!=0)throw new IOException("Não foi possível extrair o pacote offline. "+message.Trim());
                }
            }
        }
        public Task UninstallAsync(SetupOptions options,Action<int,string> progress) {return Task.Run(()=> {
            new InstallerCore(null).Uninstall(options.Target,progress,options.DeferredExecutable);
            try{if(!options.NoRegister)integration.Unregister(options.Target);if(!options.NoShortcuts)integration.DeleteShortcuts(options.Target);}catch(Exception ex){Warning="OLeaf removido. Não foi possível remover todos os atalhos/registro: "+ex.Message;}
        });}
        static void CleanTemporary(string path,string prefix) {
            if(Path.GetDirectoryName(Path.GetFullPath(path))!=Path.GetTempPath().TrimEnd('\\') || !Path.GetFileName(path).StartsWith(prefix) || Path.GetFileName(path).Length!=prefix.Length+32)throw new IOException("Pasta temporária inválida.");
            if(Directory.Exists(path)) {SafePaths.Files(path);Directory.Delete(path,true);}
        }
        public static int? RelocateUninstaller(SetupOptions options,string exe) {
            if(!options.Uninstall || options.Relocated || !Path.GetFullPath(exe).StartsWith(options.Target+"\\",StringComparison.OrdinalIgnoreCase))return null;
            if(!String.Equals(Path.GetFullPath(exe),Path.Combine(options.Target,"Uninstall OLeaf.exe"),StringComparison.OrdinalIgnoreCase))throw new IOException("Use o desinstalador registrado do OLeaf.");
            string folder=Path.Combine(Path.GetTempPath(),"oleaf-uninstall-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(folder);string copy=Path.Combine(folder,"OLeaf-Uninstall.exe");File.Copy(exe,copy);
            string arguments="/uninstall /relocated /target "+Quote(options.Target)+" /defer-exe "+Quote(exe)+(options.Quiet?" /quiet":"")+(options.NoRegister?" /no-register":"")+(options.NoShortcuts?" /no-shortcuts":"")+(options.Report!=null?" /report "+Quote(options.Report):"");
            int exit;
            try {using(var child=Process.Start(new ProcessStartInfo(copy,arguments) {UseShellExecute=false,CreateNoWindow=options.Quiet})) {child.WaitForExit();exit=child.ExitCode;}}
            finally {try{CleanTemporary(folder,"oleaf-uninstall-");}catch(Exception ex){if(!(ex is IOException || ex is UnauthorizedAccessException))throw;}}
            if(exit==0)ScheduleStubRemoval(exe,options.Target);
            return exit;
        }
        static void ScheduleStubRemoval(string exe,string target) {
            string escaped=exe.Replace("'","''"),escapedTarget=target.Replace("'","''"),hash=Package.HashFile(exe);
            string script="$ErrorActionPreference='Stop'; try{$parent=[Diagnostics.Process]::GetProcessById("+Process.GetCurrentProcess().Id+");if(!$parent.WaitForExit(30000)){exit 1};$parent.Dispose()}catch [ArgumentException] {}; $p='"+escaped+"'; $t='"+escapedTarget+"'; if([IO.Path]::GetFullPath($p) -ne [IO.Path]::Combine([IO.Path]::GetFullPath($t),'Uninstall OLeaf.exe')){exit 1}; for($i=0;$i -lt 12;$i++){try{if(![IO.File]::Exists($p)){break}; $walk=$t; while($walk){if([IO.File]::GetAttributes($walk) -band [IO.FileAttributes]::ReparsePoint){exit 1};$walk=[IO.Path]::GetDirectoryName($walk)}; $stream=[IO.File]::OpenRead($p);$sha=[Security.Cryptography.SHA256]::Create();try{$actual=[BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-','')}finally{$stream.Dispose();$sha.Dispose()}; if($actual -ne '"+hash+"'){exit 1}; [IO.File]::Delete($p); if([IO.Directory]::GetFileSystemEntries($t).Length -eq 0){[IO.Directory]::Delete($t)};break}catch{[Threading.Thread]::Sleep(200)}}";
            string encoded=Convert.ToBase64String(Encoding.Unicode.GetBytes(script));
            using(var helper=Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System),"WindowsPowerShell/v1.0/powershell.exe"),"-NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand "+encoded){UseShellExecute=false,CreateNoWindow=true})) { }
        }
    }
}
