using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Collections.Generic;
using System.Security.Cryptography;
using Microsoft.Win32;
namespace OLeaf.Setup {
 public sealed class RegistrationScope {
  public readonly RegistryHive Hive;public readonly RegistryView View;public readonly string Parent;
  public RegistrationScope(RegistryHive hive,RegistryView view,string parent){Hive=hive;View=view;Parent=parent;}
 }
 public sealed class InstallRegistration {
  sealed class Entry {public RegistrationScope Scope;public string Name;}
  readonly RegistrationScope[] scopes;
  public InstallRegistration(RegistrationScope[] known=null){const string parent=@"Software\Microsoft\Windows\CurrentVersion\Uninstall";scopes=known??new[]{new RegistrationScope(RegistryHive.CurrentUser,RegistryView.Registry64,parent),new RegistrationScope(RegistryHive.CurrentUser,RegistryView.Registry32,parent),new RegistrationScope(RegistryHive.LocalMachine,RegistryView.Registry64,parent),new RegistrationScope(RegistryHive.LocalMachine,RegistryView.Registry32,parent)};}
  static bool SameTarget(RegistryKey key,string target){string display=key.GetValue("DisplayName") as string,value=key.GetValue("InstallLocation") as string;try{if(String.IsNullOrWhiteSpace(value))value=InstallDiscovery.IconDirectory(key.GetValue("DisplayIcon") as string);return display!=null&&(display=="OLeaf"||display.StartsWith("OLeaf ",StringComparison.OrdinalIgnoreCase))&&value!=null&&String.Equals(Path.GetFullPath(value).TrimEnd('\\'),target.TrimEnd('\\'),StringComparison.OrdinalIgnoreCase);}catch(ArgumentException){return false;}}
  List<Entry> Matches(string target){var result=new List<Entry>();var seen=new HashSet<string>();foreach(var scope in scopes)using(var hive=RegistryKey.OpenBaseKey(scope.Hive,scope.View))using(var parent=hive.OpenSubKey(scope.Parent))if(parent!=null)foreach(string name in parent.GetSubKeyNames())using(var key=parent.OpenSubKey(name))if(key!=null&&SameTarget(key,target)){
   string id=scope.Hive+"|"+scope.View+"|"+scope.Parent+"|"+name;if(seen.Add(id))result.Add(new Entry{Scope=scope,Name=name});
  }return result;}
  Entry Destination(string target,List<Entry> matches){if(matches.Count>0)return matches[0];var scope=scopes[0];string name="OLeaf";using(var hive=RegistryKey.OpenBaseKey(scope.Hive,scope.View))using(var key=hive.OpenSubKey(scope.Parent+"\\"+name))if(key!=null&&!SameTarget(key,target)){using(var hash=SHA256.Create())name+="-"+BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(target.ToUpperInvariant()))).Replace("-","").Substring(0,16);}return new Entry{Scope=scope,Name=name};}
  public void Preflight(string target){var matches=Matches(target);var entry=Destination(target,matches);var all=new List<Entry>(matches);if(!all.Any(e=>e.Scope==entry.Scope&&e.Name==entry.Name))all.Add(entry);
   foreach(var e in all)using(var hive=RegistryKey.OpenBaseKey(e.Scope.Hive,e.Scope.View)){using(var key=hive.OpenSubKey(e.Scope.Parent+"\\"+e.Name,true)){if(key!=null&&!SameTarget(key,target))throw new IOException("O registro desta pasta pertence a outra instalação.");}using(var parent=hive.OpenSubKey(e.Scope.Parent,true)){if(parent==null)using(var software=hive.OpenSubKey("Software",true)){if(software==null)throw new UnauthorizedAccessException("Sem permissão para atualizar o registro do OLeaf.");}}}
  }
  public void Register(string target,string version){Preflight(target);var matches=Matches(target);if(matches.Count==0)matches.Add(Destination(target,matches));foreach(var entry in matches)using(var hive=RegistryKey.OpenBaseKey(entry.Scope.Hive,entry.Scope.View))using(var key=hive.CreateSubKey(entry.Scope.Parent+"\\"+entry.Name)){
   key.SetValue("DisplayName","OLeaf");key.SetValue("DisplayVersion",version);key.SetValue("Publisher","TTKPRODUCTIONS");key.SetValue("InstallLocation",target);key.SetValue("DisplayIcon",Path.Combine(target,"OLeaf.exe"));key.SetValue("UninstallString",SetupRuntime.Quote(Path.Combine(target,"Uninstall OLeaf.exe"))+" /uninstall /target "+SetupRuntime.Quote(target));key.SetValue("QuietUninstallString",SetupRuntime.Quote(Path.Combine(target,"Uninstall OLeaf.exe"))+" /quiet /uninstall /target "+SetupRuntime.Quote(target));key.SetValue("NoModify",1);key.SetValue("NoRepair",1);
   }
   // Views may alias the same physical HKCU key. Update every owned entry in
   // place; deleting an apparent duplicate could delete the primary entry too.
  }
  public void Unregister(string target){foreach(var entry in Matches(target))using(var hive=RegistryKey.OpenBaseKey(entry.Scope.Hive,entry.Scope.View))hive.DeleteSubKeyTree(entry.Scope.Parent+"\\"+entry.Name,false);}
 }
}
