using System;
using System.IO;
using System.Reflection;
class CleanupTests {
 static void Main(string[] args){
  string target=Path.GetFullPath(args[1]);Directory.CreateDirectory(target);string file=Path.Combine(target,"Uninstall OLeaf.exe");File.WriteAllText(file,"owned cleanup fixture");
  var assembly=Assembly.LoadFile(Path.GetFullPath(args[0]));var method=assembly.GetType("OLeaf.Setup.SetupRuntime").GetMethod("ScheduleStubRemoval",BindingFlags.NonPublic|BindingFlags.Static);method.Invoke(null,new object[]{file,target});
  if(args.Length>2 && args[2]=="replace")File.WriteAllText(file,"changed file must be retained");
 }
}
