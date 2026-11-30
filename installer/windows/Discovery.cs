using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Web.Script.Serialization;
using Microsoft.Win32;

namespace OLeaf.Setup {
 public sealed class ExistingInstallation {
  public string Target {get;set;} public string Version {get;set;}
  public override string ToString(){return "OLeaf "+Version+" · "+Target;}
 }
 public static class InstallDiscovery {
  public static int CompareVersions(string left,string right){
   Func<string,Version> parse=s=>{Version v;if(s==null||!Version.TryParse(s.Split('-')[0],out v))throw new IOException("Não foi possível conferir a versão do OLeaf existente.");return v;};
   var a=parse(left);var b=parse(right);return new Version(a.Major,a.Minor,Math.Max(0,a.Build),Math.Max(0,a.Revision)).CompareTo(new Version(b.Major,b.Minor,Math.Max(0,b.Build),Math.Max(0,b.Revision)));
  }
  public static ExistingInstallation Probe(string target){
   target=SafePaths.Target(target);if(!Directory.Exists(target))return null;SafePaths.NoLinks(target);
   var receipt=InstallerCore.ReadReceipt(target);string receiptVersion=receipt==null?null:receipt.Version;
   if(receiptVersion!=null)CompareVersions(receiptVersion,receiptVersion);
   if(!File.Exists(Path.Combine(target,"OLeaf.exe")))return receiptVersion==null?null:new ExistingInstallation{Target=target,Version=receiptVersion};
   SafePaths.NoLinks(target);string file=Path.Combine(target,"resources","app","package.json");
   if(!File.Exists(file))return receiptVersion==null?null:new ExistingInstallation{Target=target,Version=receiptVersion};SafePaths.NoLinks(file);
   string version=null;
   try{if(new FileInfo(file).Length<=65536){var data=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(File.ReadAllText(file));if(data!=null&&data.ContainsKey("name")&&data.ContainsKey("main")&&data.ContainsKey("version")&&(data["name"] as string)=="oleaf"&&(data["main"] as string)=="preview.cjs"){version=data["version"] as string;CompareVersions(version,version);}}}
   catch(Exception ex){if(!(ex is ArgumentException||ex is InvalidOperationException||ex is IOException||ex is UnauthorizedAccessException))throw;version=null;}
   if(version==null)return receiptVersion==null?null:new ExistingInstallation{Target=target,Version=receiptVersion};
   return new ExistingInstallation {Target=target,Version=receiptVersion!=null&&CompareVersions(receiptVersion,version)>0?receiptVersion:version};
  }
  public static List<ExistingInstallation> FromCandidates(IEnumerable<string> paths){
   var result=new List<ExistingInstallation>();var seen=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
   foreach(string path in paths)if(!String.IsNullOrWhiteSpace(path))try{var item=Probe(path);if(item!=null&&seen.Add(item.Target))result.Add(item);}catch(Exception ex){if(!(ex is IOException||ex is UnauthorizedAccessException||ex is ArgumentException||ex is InvalidOperationException))throw;}
   return result;
  }
  public static string IconDirectory(string value){
   if(String.IsNullOrWhiteSpace(value))return null;value=value.Trim();
   if(value.StartsWith("\"")){int end=value.IndexOf('"',1);if(end<0)return null;value=value.Substring(1,end-1);}else{int comma=value.LastIndexOf(',');if(comma>0)value=value.Substring(0,comma);}
   return Path.IsPathRooted(value)&&String.Equals(Path.GetFileName(value),"OLeaf.exe",StringComparison.OrdinalIgnoreCase)?Path.GetDirectoryName(value):null;
  }
  public static List<ExistingInstallation> Current(){
   var paths=new List<string>();
   foreach(var hive in new[]{RegistryHive.CurrentUser,RegistryHive.LocalMachine})foreach(var view in new[]{RegistryView.Registry64,RegistryView.Registry32})try{
    using(var key=RegistryKey.OpenBaseKey(hive,view))using(var uninstall=key.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall"))if(uninstall!=null)foreach(string name in uninstall.GetSubKeyNames())using(var item=uninstall.OpenSubKey(name)){
     string display=item==null?null:item.GetValue("DisplayName") as string;if(display==null||!(display=="OLeaf"||display.StartsWith("OLeaf ",StringComparison.OrdinalIgnoreCase)))continue;
     paths.Add(item.GetValue("InstallLocation") as string);paths.Add(IconDirectory(item.GetValue("DisplayIcon") as string));
    }
   }catch(Exception ex){if(!(ex is System.Security.SecurityException||ex is UnauthorizedAccessException||ex is IOException))throw;}
   string local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
   paths.Add(Path.Combine(local,"Programs","OLeaf"));paths.Add(Path.Combine(local,"OLeaf"));
   paths.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"OLeaf"));paths.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),"OLeaf"));
   return FromCandidates(paths);
  }
  public static void Resolve(SetupOptions options){
   if(options.Uninstall||options.TargetSpecified)return;var found=Current();
   if(found.Count>1&&options.Quiet)throw new IOException("Há mais de uma instalação do OLeaf. Informe /target para escolher qual atualizar.");
   if(found.Count>0)options.Target=found[0].Target;
  }
 }
}
