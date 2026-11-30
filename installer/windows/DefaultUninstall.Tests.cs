using System;
using System.Reflection;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Threading;
class DefaultUninstallTests {
 [STAThread] static int Main(string[] args){
  bool checkedMode=false;Exception failure=null;var assembly=Assembly.LoadFile(System.IO.Path.GetFullPath(args[0]));
  var timer=new DispatcherTimer {Interval=TimeSpan.FromMilliseconds(15)};timer.Tick+=(s,e)=>{var view=Application.Current==null?null:Application.Current.MainWindow;if(view==null)return;timer.Stop();try{view.ShowInTaskbar=false;view.Left=-2200;view.Top=0;var title=(TextBlock)view.FindName("WelcomeTitle");if(title.Text!="Desinstalar o OLeaf")throw new Exception("Wrong default mode");var button=(Button)view.FindName("InstallButton");if(!button.Content.ToString().Contains("Desinstalar"))throw new Exception("Wrong default action");checkedMode=true;}catch(Exception ex){failure=ex;}finally{view.Close();}};timer.Start();
  // /relocated only bypasses the parent stub. No explicit /uninstall or /target is supplied.
  int result=(int)assembly.GetType("OLeaf.Setup.Program").GetMethod("Main").Invoke(null,new object[]{new[]{"/relocated"}});
  if(failure!=null){Console.WriteLine(failure);return 1;}if(!checkedMode||result!=2)return 1;Console.WriteLine("PASS installed uninstaller defaults to uninstall UI and closing preserves app");return 0;
 }
}
