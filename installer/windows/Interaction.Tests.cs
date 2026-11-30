using System;
using System.IO;
using System.Reflection;
using System.Diagnostics;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using OLeaf.Setup;
class InteractionTests {
 static int checks;static string output;
 static void Check(bool condition,string label){if(!condition)throw new Exception(label);checks++;Console.WriteLine("PASS "+label);}
 static void Capture(SetupWindow w,string name){w.View.UpdateLayout();var bmp=new RenderTargetBitmap((int)Math.Ceiling(w.View.ActualWidth),(int)Math.Ceiling(w.View.ActualHeight),96,96,PixelFormats.Pbgra32);bmp.Render(w.View);var png=new PngBitmapEncoder();png.Frames.Add(BitmapFrame.Create(bmp));using(var file=File.Create(Path.Combine(output,name+".png")))png.Save(file);}
 static void HoverEvent(Button b,RoutedEvent kind){b.RaiseEvent(new MouseEventArgs(Mouse.PrimaryDevice,Environment.TickCount){RoutedEvent=kind});}
 static void Press(Button b,RoutedEvent kind){b.RaiseEvent(new MouseButtonEventArgs(Mouse.PrimaryDevice,Environment.TickCount,MouseButton.Left){RoutedEvent=kind});}
 static void Click(SetupWindow w,string name){w.Find<Button>(name).RaiseEvent(new RoutedEventArgs(Button.ClickEvent));}
 [STAThread]static int Main(string[] args){
  output=Path.GetFullPath(args[1]);Directory.CreateDirectory(output);int exit=0;
  var app=new Application{ShutdownMode=ShutdownMode.OnExplicitShutdown};
  app.Startup+=async(s,e)=>{SetupWindow w=null;Process fixture=null;string fixtureDir=null;try{
   var options=new SetupOptions{Target=Path.Combine(Path.GetTempPath(),"oleaf-interactions-"+Guid.NewGuid().ToString("N")),TargetSpecified=true,NoRegister=true,NoShortcuts=true};
   w=new SetupWindow(options,new SetupRuntime(Path.GetFullPath(args[0]),null,new UserDataReset(new string[0],()=>{})));
   w.View.ShowActivated=false;w.View.ShowInTaskbar=false;w.View.Show();w.EndIntro();await Task.Delay(160);
   Check(w.Find<CheckBox>("ResetData").IsChecked==false,"reset remains opt-in");
   var button=w.Find<Button>("InstallButton");button.ApplyTemplate();
   var glow=button.Template.FindName("Glow",button) as FrameworkElement;
   Check(glow!=null,"buttons have a separate visible light surface");
   double before=glow.Opacity;HoverEvent(button,Mouse.MouseEnterEvent);await Task.Delay(240);
   Check(!(SystemParameters.ClientAreaAnimation&&!SystemParameters.HighContrast)||glow.Opacity>before+.2,"hover changes rendered light intensity");
   Check(!(SystemParameters.ClientAreaAnimation&&!SystemParameters.HighContrast)||((TranslateTransform)button.RenderTransform).Y<=-1.7,"hover lifts the real button");
   Capture(w,"01-real-hover");
   var surface=(FrameworkElement)button.Template.FindName("Surface",button);var scale=surface.RenderTransform as ScaleTransform;
   Check(scale!=null,"button pressure has its own transform");
   Press(button,UIElement.PreviewMouseLeftButtonDownEvent);await Task.Delay(140);
   Check(!(SystemParameters.ClientAreaAnimation&&!SystemParameters.HighContrast)||scale.ScaleX<.98,"press visibly compresses the control");Capture(w,"02-real-press");
   Press(button,UIElement.PreviewMouseLeftButtonUpEvent);HoverEvent(button,Mouse.MouseLeaveEvent);await Task.Delay(320);
   Check(Math.Abs(scale.ScaleX-1)<.001&&Math.Abs(((TranslateTransform)button.RenderTransform).Y)<.01,"release restores scale and position");
   button.RaiseEvent(new KeyEventArgs(Keyboard.PrimaryDevice,PresentationSource.FromVisual(w.View),Environment.TickCount,Key.Enter){RoutedEvent=Keyboard.PreviewKeyDownEvent});await Task.Delay(120);
   button.RaiseEvent(new KeyboardFocusChangedEventArgs(Keyboard.PrimaryDevice,Environment.TickCount,button,w.Find<Button>("BrowseButton")){RoutedEvent=Keyboard.LostKeyboardFocusEvent});await Task.Delay(240);
   Check(!(SystemParameters.ClientAreaAnimation&&!SystemParameters.HighContrast)||Math.Abs(scale.ScaleX-1)<.001,"losing focus during Enter activation releases the pressed state");
   var ambient=w.Find<FrameworkElement>("AmbientLight");
   Check(ambient!=null,"forest includes a native ambient-light layer");
   double start=ambient.Opacity;await Task.Delay(450);
   Check(!(SystemParameters.ClientAreaAnimation&&!SystemParameters.HighContrast)||Math.Abs(ambient.Opacity-start)>.0005,"ambient light actually evolves after the opening");
   var error=typeof(SetupWindow).GetMethod("Error",BindingFlags.Instance|BindingFlags.NonPublic,null,new[]{typeof(string)},null);
   error.Invoke(w,new object[]{"O OLeaf está aberto. Feche pela bandeja → Sair e tente novamente."});await Task.Delay(400);
   var title=w.Find<TextBlock>("ErrorTitle");Check(title!=null&&title.Text=="OLeaf ainda está aberto","app-open failure uses the approved contextual heading");
   var card=w.Find<FrameworkElement>("NoticeCard");Check(card.ActualHeight<320&&card.ActualWidth<450,"notice is compact and sized to its content");
   Check(!w.Find<FrameworkElement>("Page").IsEnabled,"modal blocks actions behind it");
   Check(w.Find<Button>("ErrorRetry").IsVisible,"recoverable failure offers a retry action");Capture(w,"03-real-open-warning");
   w.View.RaiseEvent(new KeyEventArgs(Keyboard.PrimaryDevice,PresentationSource.FromVisual(w.View),Environment.TickCount,Key.Escape){RoutedEvent=Keyboard.PreviewKeyDownEvent});await Task.Delay(260);
   Check(w.View.IsVisible&&!w.Find<FrameworkElement>("ErrorPanel").IsVisible,"Escape dismisses the notice without exiting setup");
   Check(w.Find<FrameworkElement>("Page").IsEnabled,"dismissal restores the page");
   bool originalOperationRetried=false;
   var ownRetry=typeof(SetupWindow).GetMethod("Error",BindingFlags.Instance|BindingFlags.NonPublic,null,new[]{typeof(string),typeof(Action)},null);
   ownRetry.Invoke(w,new object[]{"A pasta escolhida não está disponível.",(Action)(()=>originalOperationRetried=true)});
   await Task.Delay(280);Click(w,"ErrorRetry");await Task.Delay(260);
   Check(originalOperationRetried&&w.State=="welcome","retry repeats its originating action instead of starting another operation");
   Click(w,"LicenseButton");await Task.Delay(350);
   Check(w.Find<FrameworkElement>("ErrorPanel").IsVisible&&w.Find<TextBlock>("ErrorTitle").Text=="Fontes e licenças","licenses use the same themed dialog instead of a system box");Capture(w,"04-real-licenses");
   Click(w,"ErrorDismiss");await Task.Delay(260);
   var brand=w.Find<FrameworkElement>("StudioCredit");var license=w.Find<FrameworkElement>("LicenseButton");
   var bp=brand.TransformToAncestor(w.View).Transform(new Point());var lp=license.TransformToAncestor(w.View).Transform(new Point());
   Check(Math.Abs((bp.Y+brand.ActualHeight/2)-(lp.Y+license.ActualHeight/2))<3,"TTKPRODUCTIONS and licenses share a footer baseline");
   w.View.WindowState=WindowState.Minimized;await Task.Delay(200);
   Check(!ambient.HasAnimatedProperties,"minimizing releases ambient animation clocks");
   w.View.WindowState=WindowState.Normal;await Task.Delay(280);
   Check(!(SystemParameters.ClientAreaAnimation&&!SystemParameters.HighContrast)||ambient.HasAnimatedProperties,"restoring resumes permitted light motion");
   if(args.Length>2){
    fixtureDir=options.Target;Directory.CreateDirectory(fixtureDir);string fixtureExe=Path.Combine(fixtureDir,"OLeaf.exe");File.Copy(args[2],fixtureExe);
    fixture=Process.Start(new ProcessStartInfo(fixtureExe){UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true});
    Check(fixture.StandardOutput.ReadLine()=="READY","owned app-open fixture is running");
    Click(w,"InstallButton");await w.Operation;await Task.Delay(320);
    Check(w.State=="welcome"&&w.Find<TextBlock>("ErrorTitle").Text=="OLeaf ainda está aberto","real runtime preflight opens the themed warning");
    Check(!fixture.HasExited&&Package.HashFile(fixtureExe)==Package.HashFile(args[2]),"app-open refusal never kills or replaces the running app");
    Capture(w,"05-real-preflight-warning");Click(w,"ErrorDismiss");await Task.Delay(200);
   }
   Console.WriteLine("TOTAL "+checks);
  }catch(Exception ex){Console.WriteLine(ex);exit=1;}finally{if(w!=null)w.View.Close();if(fixture!=null){if(!fixture.HasExited)fixture.Kill();fixture.WaitForExit();fixture.Dispose();}if(fixtureDir!=null&&Path.GetDirectoryName(fixtureDir)==Path.GetTempPath().TrimEnd(Path.DirectorySeparatorChar)&&Path.GetFileName(fixtureDir).StartsWith("oleaf-interactions-"))Directory.Delete(fixtureDir,true);app.Shutdown();}};
  app.Run();return exit;
 }
}

