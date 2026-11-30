using System;
using System.IO;
using System.Linq;
using Microsoft.Win32;
using OLeaf.Setup;
class RegistrationTests {
 static int n;static void Check(bool b,string message){if(!b)throw new Exception(message);n++;Console.WriteLine("PASS "+message);}
 static void Main(){string parent=@"Software\TTKPRODUCTIONS\OLeaf-Registration-Test-"+Guid.NewGuid().ToString("N"),target=Path.Combine(Path.GetTempPath(),"registered-oleaf-a"),other=Path.Combine(Path.GetTempPath(),"registered-oleaf-b");var scopes=new[]{new RegistrationScope(RegistryHive.CurrentUser,RegistryView.Registry64,parent),new RegistrationScope(RegistryHive.CurrentUser,RegistryView.Registry32,parent)};var reg=new InstallRegistration(scopes);try{
  using(var k=Registry.CurrentUser.CreateSubKey(parent+"\\OLeaf")){k.SetValue("DisplayName","OLeaf");k.SetValue("InstallLocation",target);k.SetValue("DisplayVersion","0.5.8");}
  using(var k=Registry.CurrentUser.CreateSubKey(parent+"\\old-nsis-b")){k.SetValue("DisplayName","OLeaf 0.4.0");k.SetValue("DisplayIcon","\""+Path.Combine(other,"OLeaf.exe")+"\",0");k.SetValue("DisplayVersion","0.4.0");k.SetValue("UninstallString","legacy flags");}
  reg.Preflight(other);reg.Register(other,"1.0.0");using(var k=Registry.CurrentUser.OpenSubKey(parent+"\\old-nsis-b")){Check((string)k.GetValue("DisplayVersion")=="1.0.0","selected legacy registration updates in place");Check(((string)k.GetValue("UninstallString")).Contains("/target \""+other+"\""),"legacy uninstall command matches new stub and exact target");}
  using(var k=Registry.CurrentUser.OpenSubKey(parent+"\\OLeaf"))Check((string)k.GetValue("DisplayVersion")=="0.5.8","other installation registration is preserved");
  using(var k=Registry.CurrentUser.OpenSubKey(parent))Check(k.GetSubKeyNames().Length==2,"no duplicate entry is created when updating another target");
  reg.Register(target,"1.0.0");using(var k=Registry.CurrentUser.OpenSubKey(parent+"\\OLeaf"))Check(k!=null&&(string)k.GetValue("DisplayVersion")=="1.0.0","registry view aliases never delete primary entry");
  string third=Path.Combine(Path.GetTempPath(),"registered-oleaf-c");reg.Register(third,"1.0.0");using(var k=Registry.CurrentUser.OpenSubKey(parent))Check(k.GetSubKeyNames().Length==3,"new third target receives independent registration");
  reg.Unregister(other);using(var k=Registry.CurrentUser.OpenSubKey(parent+"\\old-nsis-b"))Check(k==null,"uninstall removes exact legacy registration");using(var k=Registry.CurrentUser.OpenSubKey(parent+"\\OLeaf"))Check(k!=null,"uninstall does not remove another install registration");
  Console.WriteLine("TOTAL "+n);
 }finally{Registry.CurrentUser.DeleteSubKeyTree(parent,false);}}
}
