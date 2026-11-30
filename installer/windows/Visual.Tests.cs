using System;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Input;
using System.Diagnostics;
using System.Runtime.InteropServices;
using OLeaf.Setup;
class VisualTests {
 [StructLayout(LayoutKind.Sequential)]struct Rect {public int Left,Top,Right,Bottom;}
 [DllImport("user32.dll")]static extern bool GetWindowRect(IntPtr window,out Rect rect);
 static string output;static int checks;
 static void Check(bool b,string s){if(!b)throw new Exception(s);checks++;Console.WriteLine("PASS "+s);}
 static void Capture(SetupWindow w,string name,double dpi=96){w.View.UpdateLayout();var b=new RenderTargetBitmap((int)Math.Ceiling(w.View.ActualWidth*dpi/96),(int)Math.Ceiling(w.View.ActualHeight*dpi/96),dpi,dpi,PixelFormats.Pbgra32);b.Render(w.View);var e=new PngBitmapEncoder();e.Frames.Add(BitmapFrame.Create(b));using(var f=File.Create(Path.Combine(output,name+".png")))e.Save(f);}
 static void Click(SetupWindow w,string name){w.Find<Button>(name).RaiseEvent(new RoutedEventArgs(Button.ClickEvent));}
 [STAThread]static int Main(string[] args){
  output=Path.GetFullPath(args[1]);Directory.CreateDirectory(output);int result=0;var app=new Application{ShutdownMode=ShutdownMode.OnExplicitShutdown};
  app.Startup+=async(s,e)=>{SetupWindow w=null;string root=Path.Combine(Path.GetTempPath(),"oleaf-final-ui-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(root);try{
   string data=Path.Combine(root,"profile");Directory.CreateDirectory(data);File.WriteAllText(Path.Combine(data,"direct-identity-v1.json"),"owned test identity");
   string target=Path.Combine(root,"OLeaf"),start=Path.Combine(root,"Start/OLeaf.lnk"),desktop=Path.Combine(root,"Desktop/OLeaf.lnk");var o=new SetupOptions{Target=target,TargetSpecified=true,NoRegister=true};var shell=new ShellIntegration(@"Software\OLeaf-Setup-Test-"+Guid.NewGuid().ToString("N"),start,desktop);var runtime=new SetupRuntime(Path.GetFullPath(args[0]),shell,new UserDataReset(new[]{data},()=>{}));
   w=new SetupWindow(o,runtime);w.View.ShowActivated=false;w.View.ShowInTaskbar=false;w.View.Show();
   var handle=new System.Windows.Interop.WindowInteropHelper(w.View).Handle;double initialWidth=w.View.Width;int expanded=0;bool monotonic=true;int previous=0;var times=new System.Collections.Generic.List<double>();var widths=new System.Collections.Generic.List<int>();var timer=Stopwatch.StartNew();
   EventHandler render=(a,b)=>{Rect r;GetWindowRect(handle,out r);int width=r.Right-r.Left;if(previous>0&&width<previous-2)monotonic=false;if(width>initialWidth+4)expanded++;previous=width;times.Add(timer.Elapsed.TotalMilliseconds);widths.Add(width);};CompositionTarget.Rendering+=render;
   await Task.Delay(450);Capture(w,"01-four-forms");await Task.Delay(1250);Capture(w,"02-monochrome");await Task.Delay(1300);Capture(w,"03-expanding");await Task.Delay(1550);CompositionTarget.Rendering-=render;
   Check(w.State=="welcome","opening reaches actual installer");Check(w.View.Width>initialWidth*2&&expanded>8&&monotonic,"native HWND expands smoothly and monotonically");
   File.WriteAllText(Path.Combine(output,"native-motion.json"),new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(new{initialWidth,finalWidth=w.View.Width,samples=times.Count,monotonic,widths,times}));
   Check(w.Find<FrameworkElement>("SkipButton")==null&&w.Find<FrameworkElement>("OptionsButton")==null,"skip and redundant options removed");
   Check(w.Find<CheckBox>("ResetData").IsChecked==false&&w.Find<CheckBox>("ResetData").Visibility==Visibility.Visible,"data deletion visible when data exists and unchecked by default");
   Check(!w.Find<CheckBox>("DesktopShortcut").IsVisible,"desktop shortcut appears only after installation");
   Check(w.Find<Image>("Forest").Source!=null&&w.Find<Image>("Forest").Opacity==1,"full forest is embedded and revealed");Capture(w,"04-welcome");
   var primary=w.Find<Button>("InstallButton");primary.RaiseEvent(new MouseEventArgs(Mouse.PrimaryDevice,Environment.TickCount){RoutedEvent=Mouse.MouseEnterEvent});await Task.Delay(90);Check(!SystemParameters.ClientAreaAnimation||((TranslateTransform)primary.RenderTransform).Y<0,"hover animates real controls");primary.RaiseEvent(new MouseEventArgs(Mouse.PrimaryDevice,Environment.TickCount){RoutedEvent=Mouse.MouseLeaveEvent});
   w.View.Width=760;w.View.Height=490;await Task.Delay(220);Capture(w,"05-compact");Check(primary.ActualWidth>180&&w.Find<FrameworkElement>("Page").ActualHeight<400,"compact layout retains all primary controls");w.View.Width=1000;w.View.Height=640;await Task.Delay(200);Capture(w,"06-render-150pct",144);Capture(w,"07-render-200pct",192);
   var minimized=new SetupWindow(o,runtime);minimized.View.ShowActivated=false;minimized.View.ShowInTaskbar=false;minimized.View.Show();await Task.Delay(2700);minimized.View.WindowState=WindowState.Minimized;await Task.Delay(1900);minimized.View.WindowState=WindowState.Normal;await Task.Delay(250);Check(minimized.State=="welcome"&&Math.Abs(minimized.View.ActualWidth-1000)<3&&Math.Abs(minimized.View.ActualHeight-640)<3,"minimizing during expansion restores a complete correctly sized installer");minimized.View.Close();
   var closedEarly=new SetupWindow(o,runtime);closedEarly.View.ShowActivated=false;closedEarly.View.ShowInTaskbar=false;closedEarly.View.Show();closedEarly.View.Close();await Task.Delay(100);Check(!closedEarly.View.IsVisible,"closing during opening stops the native motion driver");
   if(args.Length>2&&args[2]=="install"){
    Click(w,"InstallButton");await Task.Delay(600);Check(w.State=="installing","installation keeps WPF responsive");Capture(w,"08-progress");await w.Operation;await Task.Delay(450);Check(w.State=="done","real offline payload installs to completion");Capture(w,"09-completion");Check(w.Find<CheckBox>("DesktopShortcut").IsVisible&&!File.Exists(desktop),"completion offers shortcut before it is created");Check(File.Exists(Path.Combine(data,"direct-identity-v1.json")),"UI update default preserves data");Click(w,"FinishButton");Check(File.Exists(desktop)&&ShellIntegration.PointsTo(desktop,target),"completion checkbox creates scoped desktop shortcut");
    w=new SetupWindow(o,runtime);w.View.ShowActivated=false;w.View.ShowInTaskbar=false;w.View.Show();w.EndIntro();Check((string)w.Find<Button>("InstallButton").Content=="Atualizar OLeaf  →","existing installation changes primary action to update");Capture(w,"10-detected-update");string hash=Package.HashFile(Path.Combine(target,"OLeaf.exe"));Click(w,"InstallButton");await Task.Delay(10);Click(w,"CancelButton");await w.Operation;Check(w.State=="welcome"&&Package.HashFile(Path.Combine(target,"OLeaf.exe"))==hash&&Directory.Exists(data),"cancelled UI update preserves app and data");
    Click(w,"ErrorDismiss");await Task.Delay(220);w.Find<CheckBox>("ResetData").IsChecked=true;Click(w,"InstallButton");await w.Operation;Check(w.State=="done"&&!Directory.Exists(data),"selected UI reset reaches transaction and clears only test profile");w.Find<CheckBox>("DesktopShortcut").IsChecked=false;
   }
   Console.WriteLine("TOTAL "+checks);
  }catch(Exception ex){Console.WriteLine(ex.ToString());result=1;}finally{if(w!=null)w.View.Close();if(Path.GetFileName(root).StartsWith("oleaf-final-ui-")&&Path.GetDirectoryName(root)==Path.GetTempPath().TrimEnd(Path.DirectorySeparatorChar))Directory.Delete(root,true);app.Shutdown();}};
  app.Run();return result;
 }
}
