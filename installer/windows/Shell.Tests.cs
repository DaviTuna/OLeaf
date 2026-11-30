using System;
using System.IO;
using Microsoft.Win32;
using OLeaf.Setup;
using System.Collections.Generic;
using System.Web.Script.Serialization;
class ShellTests {
 static int n;
 static void Check(bool b,string text){if(!b)throw new Exception(text);n++;Console.WriteLine("PASS "+text);}
 [STAThread] static void Main(){
  string id=Guid.NewGuid().ToString("N"),key=@"Software\TTKPRODUCTIONS\OLeaf-Setup-Tests\"+id,root=Path.Combine(Path.GetTempPath(),"oleaf-shell-test-"+id),target=Path.Combine(root,"app"),other=Path.Combine(root,"other");Directory.CreateDirectory(target);Directory.CreateDirectory(other);
  string start=Path.Combine(root,"Start.lnk"),desktop=Path.Combine(root,"Desktop.lnk");var shell=new ShellIntegration(key+"\\OLeaf",start,desktop);
  try {
   using(var legacy=Registry.CurrentUser.CreateSubKey(key+"\\old-nsis")){legacy.SetValue("DisplayName","OLeaf");legacy.SetValue("InstallLocation",target);}
   using(var legacy=Registry.CurrentUser.CreateSubKey(key+"\\unrelated")){legacy.SetValue("DisplayName","OLeaf");legacy.SetValue("InstallLocation",other);}
   shell.Register(target,"1.0.0");using(var current=Registry.CurrentUser.OpenSubKey(key+"\\OLeaf")){Check((string)current.GetValue("DisplayVersion")=="1.0.0","registration carries exact release");Check(((string)current.GetValue("UninstallString")).Contains("/target \""+target+"\""),"uninstaller command quotes exact target");}
   using(var old=Registry.CurrentUser.OpenSubKey(key+"\\old-nsis"))Check(old==null,"matching legacy registration retired");
   using(var old=Registry.CurrentUser.OpenSubKey(key+"\\unrelated"))Check(old!=null,"another installation registration retained");
   bool refused=false;try{shell.Register(other,"1.0.1");}catch(IOException){refused=true;}Check(refused,"fixed registration refuses a different target");
   shell.CreateShortcuts(target,true);Check(File.Exists(start)&&File.Exists(desktop),"native start/desktop shortcuts created");Check(ShellIntegration.PointsTo(start,target),"shortcut targets installed executable");
   shell.Unregister(other);using(var current=Registry.CurrentUser.OpenSubKey(key+"\\OLeaf"))Check(current!=null,"unregister refuses another target");
   shell.DeleteShortcuts(other);Check(File.Exists(start)&&File.Exists(desktop),"uninstall preserves another target shortcuts");
   shell.DeleteShortcuts(target);Check(!File.Exists(start)&&!File.Exists(desktop),"owned shortcuts removed");
   shell.Unregister(target);using(var current=Registry.CurrentUser.OpenSubKey(key+"\\OLeaf"))Check(current==null,"owned uninstall registration removed");
   File.WriteAllText(Path.Combine(target,"OLeaf.exe"),"test executable");var entries=new Dictionary<string,FileRecord>{{"OLeaf.exe",new FileRecord {Hash=Package.HashFile(Path.Combine(target,"OLeaf.exe")),Size=15}}};
   File.WriteAllText(Path.Combine(target,InstallerCore.ReceiptName),new JavaScriptSerializer().Serialize(new InstallReceipt{Product="OLeaf",Version="1.0.0",Target=target,Files=entries}));
   shell.Register(target,"1.0.0");shell.CreateShortcuts(target,true);File.SetAttributes(start,FileAttributes.ReadOnly);
   var runtime=new SetupRuntime(typeof(SetupRuntime).Assembly.Location,shell);runtime.UninstallAsync(new SetupOptions{Target=target},(p,s)=>{}).GetAwaiter().GetResult();
   Check(!File.Exists(Path.Combine(target,"OLeaf.exe"))&&runtime.Warning!=null,"shell cleanup failure truthfully reports removal with warning");File.SetAttributes(start,FileAttributes.Normal);shell.DeleteShortcuts(target);
   Console.WriteLine("TOTAL "+n);
  }finally {Registry.CurrentUser.DeleteSubKeyTree(key,false);if(Path.GetDirectoryName(root)==Path.GetTempPath().TrimEnd('\\')&&Path.GetFileName(root)=="oleaf-shell-test-"+id)Directory.Delete(root,true);}
 }
}
