using System;
using System.IO;
using Microsoft.Win32;
using System.Runtime.InteropServices;
namespace OLeaf.Setup {
 public sealed class ShellIntegration {
  readonly string registryPath;
  readonly string[] shortcuts;
  readonly InstallRegistration registration;
  public ShellIntegration(string key=null,string start=null,string desktop=null){registryPath=key??@"Software\Microsoft\Windows\CurrentVersion\Uninstall\OLeaf";registration=key==null?new InstallRegistration():null;shortcuts=new[]{start??Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),"OLeaf.lnk"),desktop??Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),"OLeaf.lnk")};}
  public void Preflight(string target){if(registration!=null){registration.Preflight(target);return;}using(var key=Registry.CurrentUser.OpenSubKey(registryPath,true))if(key!=null&&!String.Equals(key.GetValue("InstallLocation") as string,target,StringComparison.OrdinalIgnoreCase))throw new IOException("Já existe outra pasta registrada para o OLeaf.");}
  public void Register(string target,string version){
   if(registration!=null){registration.Register(target,version);return;}
   using(var old=Registry.CurrentUser.OpenSubKey(registryPath))if(old!=null&&!String.Equals(old.GetValue("InstallLocation") as string,target,StringComparison.OrdinalIgnoreCase))throw new IOException("Já existe outra pasta registrada para o OLeaf. O registro anterior foi mantido.");
   using(var key=Registry.CurrentUser.CreateSubKey(registryPath)){
    key.SetValue("DisplayName","OLeaf");key.SetValue("DisplayVersion",version);key.SetValue("Publisher","TTKPRODUCTIONS");key.SetValue("InstallLocation",target);key.SetValue("DisplayIcon",Path.Combine(target,"OLeaf.exe"));
    key.SetValue("UninstallString",SetupRuntime.Quote(Path.Combine(target,"Uninstall OLeaf.exe"))+" /uninstall /target "+SetupRuntime.Quote(target));
    key.SetValue("QuietUninstallString",SetupRuntime.Quote(Path.Combine(target,"Uninstall OLeaf.exe"))+" /quiet /uninstall /target "+SetupRuntime.Quote(target));key.SetValue("NoModify",1,RegistryValueKind.DWord);key.SetValue("NoRepair",1,RegistryValueKind.DWord);
   }
   // Retire a previous NSIS registration only when product AND exact target match.
   string parent=registryPath.Substring(0,registryPath.LastIndexOf('\\')),own=registryPath.Substring(registryPath.LastIndexOf('\\')+1);
   using(var folder=Registry.CurrentUser.OpenSubKey(parent,true))foreach(string name in folder.GetSubKeyNames())if(name!=own){bool matches;using(var old=folder.OpenSubKey(name))matches=old!=null && (old.GetValue("DisplayName") as string)=="OLeaf" && String.Equals(old.GetValue("InstallLocation") as string,target,StringComparison.OrdinalIgnoreCase);if(matches)folder.DeleteSubKeyTree(name,false);}
  }
  public void Unregister(string target){if(registration!=null){registration.Unregister(target);return;}using(var key=Registry.CurrentUser.OpenSubKey(registryPath))if(key==null || !String.Equals(key.GetValue("InstallLocation") as string,target,StringComparison.OrdinalIgnoreCase))return;Registry.CurrentUser.DeleteSubKeyTree(registryPath,false);}
  public void CreateShortcuts(string target,bool desktop){for(int i=0;i<(desktop?2:1);i++){
   string file=shortcuts[i];if(File.Exists(file)&&!PointsTo(file,target))continue;SafePaths.NoLinks(file);Directory.CreateDirectory(Path.GetDirectoryName(file));
   dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));dynamic link=shell.CreateShortcut(file);
   try{link.TargetPath=Path.Combine(target,"OLeaf.exe");link.WorkingDirectory=target;link.Description="OLeaf — Sua tela. Sua companhia.";link.IconLocation=Path.Combine(target,"OLeaf.exe")+",0";link.Save();}finally{Marshal.FinalReleaseComObject(link);Marshal.FinalReleaseComObject(shell);}
  }}
  public void DeleteShortcuts(string target){foreach(string file in shortcuts)if(File.Exists(file)&&PointsTo(file,target)){SafePaths.NoLinks(file);File.Delete(file);}}
  public static bool PointsTo(string file,string target){SafePaths.NoLinks(file);dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));dynamic link=shell.CreateShortcut(file);try{return String.Equals((string)link.TargetPath,Path.Combine(target,"OLeaf.exe"),StringComparison.OrdinalIgnoreCase);}finally{Marshal.FinalReleaseComObject(link);Marshal.FinalReleaseComObject(shell);}}
 }
}
