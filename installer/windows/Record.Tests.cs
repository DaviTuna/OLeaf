using System;
using System.IO;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Interop;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using Drawing=System.Drawing;
using Drawing2D=System.Drawing.Drawing2D;
using Imaging=System.Drawing.Imaging;
using OLeaf.Setup;
class RecordTests {
 [StructLayout(LayoutKind.Sequential)]struct NativeRect {public int Left,Top,Right,Bottom;}
 [DllImport("user32.dll")]static extern bool GetWindowRect(IntPtr hwnd,out NativeRect rect);
 [DllImport("user32.dll")]static extern uint GetDpiForWindow(IntPtr hwnd);
 [DllImport("user32.dll")]static extern IntPtr GetDC(IntPtr hwnd);
 [DllImport("user32.dll")]static extern int ReleaseDC(IntPtr hwnd,IntPtr dc);
 [DllImport("gdi32.dll",SetLastError=true)]static extern bool BitBlt(IntPtr target,int x,int y,int width,int height,IntPtr source,int sourceX,int sourceY,uint operation);
 static Drawing2D.GraphicsPath Round(float x,float y,float width,float height,float radius){var p=new Drawing2D.GraphicsPath();float d=2*radius;p.AddArc(x,y,d,d,180,90);p.AddArc(x+width-d,y,d,d,270,90);p.AddArc(x+width-d,y+height-d,d,d,0,90);p.AddArc(x,y+height-d,d,d,90,90);p.CloseFigure();return p;}
 static object Record(IntPtr hwnd,string ffmpeg,string output,double seconds){
  // Export only the opaque, rounded surface of our own topmost test window.
  // Desktop pixels outside that surface are masked before encoding. Pixel work and
  // encoder I/O run on this worker; the WPF dispatcher is left free to animate.
  double dpi=Math.Max(96,GetDpiForWindow(hwnd))/96.0,fit=Math.Min(1,1/dpi);var background=Drawing.Color.FromArgb(15,21,18);
  var samples=new System.Collections.Generic.List<object>();int written=0,repeated=0;
  using(var encoder=Process.Start(new ProcessStartInfo(ffmpeg,"-y -hide_banner -loglevel error -f rawvideo -pixel_format bgra -video_size 1280x800 -framerate 60 -i pipe:0 -an -c:v libx264 -preset ultrafast -crf 18 -threads 2 -pix_fmt yuv420p -movflags +faststart "+SetupRuntime.Quote(Path.Combine(output,"OLeaf-instalador-real.mp4"))){UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,RedirectStandardError=true}))
  using(var surface=new Drawing.Bitmap((int)Math.Ceiling(1064*dpi),(int)Math.Ceiling(704*dpi),Imaging.PixelFormat.Format32bppRgb))
  using(var canvas=new Drawing.Bitmap(1280,800,Imaging.PixelFormat.Format32bppRgb))
  using(var capture=Drawing.Graphics.FromImage(surface))using(var composite=Drawing.Graphics.FromImage(canvas)){
   var errors=encoder.StandardError.ReadToEndAsync();byte[] bytes=new byte[1280*800*4];var watch=Stopwatch.StartNew();
   capture.CompositingQuality=Drawing2D.CompositingQuality.HighSpeed;composite.CompositingQuality=Drawing2D.CompositingQuality.HighSpeed;composite.InterpolationMode=Drawing2D.InterpolationMode.HighQualityBilinear;
   IntPtr screen=GetDC(IntPtr.Zero);try{
    while(watch.Elapsed.TotalSeconds<seconds){
     double deadline=written/60.0,wait=deadline-watch.Elapsed.TotalSeconds;if(wait>.001){Thread.Sleep(Math.Max(1,(int)(wait*1000)));continue;}
     double time=watch.Elapsed.TotalSeconds;NativeRect r;if(!GetWindowRect(hwnd,out r))throw new IOException("Test window unavailable.");int width=r.Right-r.Left,height=r.Bottom-r.Top;if(width<100||height<100||width>surface.Width||height>surface.Height)throw new IOException("Unexpected test window bounds.");
     double scale=Math.Min((width-36*dpi)/960,(height-36*dpi)/600),fw=960*scale,fh=600*scale;
     capture.ResetClip();capture.Clear(background);IntPtr destination=capture.GetHdc();try{if(!BitBlt(destination,0,0,width,height,screen,r.Left,r.Top,0x40CC0020))throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());}finally{capture.ReleaseHdc(destination);}
     int occupied=0,total=0;for(int gy=1;gy<=4;gy++)for(int gx=1;gx<=4;gx++){var pixel=surface.GetPixel((int)((width-fw)/2+fw*gx/5),(int)((height-fh)/2+fh*gy/5));if(Math.Abs(pixel.R-background.R)+Math.Abs(pixel.G-background.G)+Math.Abs(pixel.B-background.B)>12)occupied++;total++;}
     composite.ResetClip();composite.Clear(background);using(var mask=Round((float)((1280-fw*fit)/2),(float)((800-fh*fit)/2),(float)(fw*fit),(float)(fh*fit),(float)(26*scale*fit))){composite.SetClip(mask);composite.DrawImage(surface,new Drawing.RectangleF((float)((1280-width*fit)/2),(float)((800-height*fit)/2),(float)(width*fit),(float)(height*fit)),new Drawing.RectangleF(0,0,width,height),Drawing.GraphicsUnit.Pixel);}
     var bits=canvas.LockBits(new Drawing.Rectangle(0,0,1280,800),Imaging.ImageLockMode.ReadOnly,Imaging.PixelFormat.Format32bppRgb);try{Marshal.Copy(bits.Scan0,bytes,0,bytes.Length);}finally{canvas.UnlockBits(bits);}
     int due=(int)Math.Floor(time*60),copies=0;do{encoder.StandardInput.BaseStream.Write(bytes,0,bytes.Length);written++;copies++;}while(written<=due);repeated+=Math.Max(0,copies-1);
     samples.Add(new{time,width,height,surfaceCoverage=occupied/(double)total,captureMs=(watch.Elapsed.TotalSeconds-time)*1000,copies});
    }
    encoder.StandardInput.Close();if(!encoder.WaitForExit(15000)){encoder.Kill();throw new IOException("Video encoder timeout.");}string error=errors.GetAwaiter().GetResult();if(encoder.ExitCode!=0)throw new IOException(error);
   }finally{ReleaseDC(IntPtr.Zero,screen);if(!encoder.HasExited)encoder.Kill();}
  }
  return new{frames=written,repeatedFrames=repeated,captureMethod="worker GDI; clipped opaque surface of own test HWND",samples};
 }
 static async Task Demo(SetupWindow w){
  await Task.Delay(4700);var b=w.Find<System.Windows.Controls.Button>("InstallButton");
  b.RaiseEvent(new System.Windows.Input.MouseEventArgs(System.Windows.Input.Mouse.PrimaryDevice,Environment.TickCount){RoutedEvent=System.Windows.Input.Mouse.MouseEnterEvent});await Task.Delay(650);
  b.RaiseEvent(new System.Windows.Input.MouseButtonEventArgs(System.Windows.Input.Mouse.PrimaryDevice,Environment.TickCount,System.Windows.Input.MouseButton.Left){RoutedEvent=UIElement.PreviewMouseLeftButtonDownEvent});await Task.Delay(140);
  b.RaiseEvent(new System.Windows.Input.MouseButtonEventArgs(System.Windows.Input.Mouse.PrimaryDevice,Environment.TickCount,System.Windows.Input.MouseButton.Left){RoutedEvent=UIElement.PreviewMouseLeftButtonUpEvent});await Task.Delay(220);
  b.RaiseEvent(new System.Windows.Input.MouseEventArgs(System.Windows.Input.Mouse.PrimaryDevice,Environment.TickCount){RoutedEvent=System.Windows.Input.Mouse.MouseLeaveEvent});
  typeof(SetupWindow).GetMethod("Error",System.Reflection.BindingFlags.Instance|System.Reflection.BindingFlags.NonPublic,null,new[]{typeof(string)},null).Invoke(w,new object[]{"O OLeaf está aberto. Feche pela bandeja → Sair e tente novamente."});await Task.Delay(1700);
  w.Find<System.Windows.Controls.Button>("ErrorDismiss").RaiseEvent(new RoutedEventArgs(System.Windows.Controls.Button.ClickEvent));await Task.Delay(400);
  b=w.Find<System.Windows.Controls.Button>("LicenseButton");b.RaiseEvent(new System.Windows.Input.MouseEventArgs(System.Windows.Input.Mouse.PrimaryDevice,Environment.TickCount){RoutedEvent=System.Windows.Input.Mouse.MouseEnterEvent});await Task.Delay(650);
  b.RaiseEvent(new RoutedEventArgs(System.Windows.Controls.Button.ClickEvent));await Task.Delay(1500);
  w.Find<System.Windows.Controls.Button>("ErrorDismiss").RaiseEvent(new RoutedEventArgs(System.Windows.Controls.Button.ClickEvent));
 }
 [STAThread]static int Main(string[] args){
  string output=Path.GetFullPath(args[1]);Directory.CreateDirectory(output);int result=0;var app=new Application{ShutdownMode=ShutdownMode.OnExplicitShutdown};
  app.Startup+=async(s,e)=>{SetupWindow w=null;Window backdrop=null;try{
   backdrop=new Window{Width=1280,Height=800,WindowStyle=WindowStyle.None,ResizeMode=ResizeMode.NoResize,WindowStartupLocation=WindowStartupLocation.CenterScreen,Background=new System.Windows.Media.SolidColorBrush(System.Windows.Media.Color.FromRgb(15,21,18)),ShowActivated=false,ShowInTaskbar=false,Topmost=true};backdrop.Show();
   var options=new SetupOptions{Target=Path.Combine(Path.GetTempPath(),"oleaf-record-only-"+Guid.NewGuid().ToString("N")),TargetSpecified=true,NoRegister=true,NoShortcuts=true};w=new SetupWindow(options,new SetupRuntime(Path.GetFullPath(args[0]),null,new UserDataReset(new string[0],()=>{})));w.View.Owner=backdrop;w.View.ShowActivated=false;w.View.ShowInTaskbar=false;w.View.Topmost=true;w.View.Show();var handle=new WindowInteropHelper(w.View).Handle;
   var sizes=new System.Collections.Generic.List<object>();var clock=Stopwatch.StartNew();EventHandler measure=(a,b)=>{var design=w.Find<System.Windows.FrameworkElement>("Design");var bounds=design.TransformToAncestor(w.View).TransformBounds(new Rect(0,0,960,600));sizes.Add(new{time=clock.Elapsed.TotalSeconds,width=w.View.Width,actualWidth=w.View.ActualWidth,actualHeight=w.View.ActualHeight,designBounds=new{width=bounds.Width,height=bounds.Height,x=bounds.X,y=bounds.Y}});};System.Windows.Media.CompositionTarget.Rendering+=measure;
   bool interactions=args.Length>3&&args[3]=="interactions";Task demo=interactions?Demo(w):Task.FromResult(0);
   var report=await Task.Run(()=>Record(handle,args[2],output,interactions?12.5:7.2));await demo;System.Windows.Media.CompositionTarget.Rendering-=measure;File.WriteAllText(Path.Combine(output,"layout-samples.json"),new JavaScriptSerializer{MaxJsonLength=4*1024*1024}.Serialize(sizes));File.WriteAllText(Path.Combine(output,"recording-samples.json"),new JavaScriptSerializer{MaxJsonLength=4*1024*1024}.Serialize(report));Console.WriteLine("PASS actual HWND captured independently of WPF dispatcher");
  }catch(Exception ex){Console.WriteLine(ex.ToString());result=1;}finally{if(w!=null)w.View.Close();if(backdrop!=null)backdrop.Close();app.Shutdown();}};app.Run();return result;
 }
}
