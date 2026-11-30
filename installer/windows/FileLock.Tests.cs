using System;
using System.IO;
class FileLockTest {
 static void Main(string[] args){using(var stream=new FileStream(args[0],FileMode.Open,FileAccess.Read,FileShare.None)){File.WriteAllText(args[1],"ready");Console.ReadLine();}}
}
