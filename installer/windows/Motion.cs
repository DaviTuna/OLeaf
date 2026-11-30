using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
namespace OLeaf.Setup {
 // Window.Width/Height animation callbacks issue separate native size changes
 // and can overwrite each other's current dimension on a layered WPF window.
 // One atomic bounds update before WPF rendering keeps both axes in sync and
 // lets the layered surface present before the next resize.
 public sealed class WindowExpansion : IDisposable {
  [StructLayout(LayoutKind.Sequential)]struct NativeRect {public int Left,Top,Right,Bottom;}
  [StructLayout(LayoutKind.Sequential)]struct MonitorInfo {public int Size;public NativeRect Monitor,Work;public uint Flags;}
  [DllImport("user32.dll")]static extern bool GetWindowRect(IntPtr hwnd,out NativeRect rect);
  [DllImport("user32.dll",SetLastError=true)]static extern bool SetWindowPos(IntPtr hwnd,IntPtr after,int x,int y,int width,int height,uint flags);
  [DllImport("user32.dll")]static extern bool IsWindow(IntPtr hwnd);
  [DllImport("user32.dll")]static extern IntPtr MonitorFromWindow(IntPtr hwnd,uint flags);
  [DllImport("user32.dll")]static extern bool GetMonitorInfo(IntPtr monitor,ref MonitorInfo info);
  readonly Window view;readonly IntPtr handle;readonly NativeRect start;
  readonly double width,height,left,top;readonly int endWidth,endHeight,endLeft,endTop;
  readonly IntPtr startMonitor;readonly double startScaleX,startScaleY;
  readonly Stopwatch clock=new Stopwatch();int delay,duration,lastWidth,lastHeight,lastLeft,lastTop;bool running,finished,pending;
  public WindowExpansion(Window window,double targetWidth,double targetHeight){
   view=window;handle=new WindowInteropHelper(view).Handle;NativeRect r;if(!GetWindowRect(handle,out r))throw new InvalidOperationException("Janela de instalação indisponível.");start=r;
   width=targetWidth;height=targetHeight;left=view.Left+(view.ActualWidth-width)/2;top=view.Top+(view.ActualHeight-height)/2;
   var source=HwndSource.FromHwnd(handle);var scale=source.CompositionTarget.TransformToDevice;
   startMonitor=MonitorFromWindow(handle,2);startScaleX=scale.M11;startScaleY=scale.M22;
   endWidth=(int)Math.Round(width*scale.M11);endHeight=(int)Math.Round(height*scale.M22);endLeft=(int)Math.Round(start.Left+(start.Right-start.Left-endWidth)/2.0);endTop=(int)Math.Round(start.Top+(start.Bottom-start.Top-endHeight)/2.0);
   lastWidth=start.Right-start.Left;lastHeight=start.Bottom-start.Top;lastLeft=start.Left;lastTop=start.Top;
  }
  public void Start(int delayMilliseconds,int durationMilliseconds){if(running||finished)return;delay=delayMilliseconds;duration=durationMilliseconds;running=true;clock.Start();CompositionTarget.Rendering+=Schedule;}
  void Schedule(object sender,EventArgs args){if(!running||pending)return;pending=true;view.Dispatcher.BeginInvoke(DispatcherPriority.Normal,new Action(()=>{pending=false;if(running)Tick(null,EventArgs.Empty);}));}
  bool MovedMonitor(){var source=HwndSource.FromHwnd(handle);if(source==null||source.CompositionTarget==null)return true;var scale=source.CompositionTarget.TransformToDevice;return MonitorFromWindow(handle,2)!=startMonitor||Math.Abs(scale.M11-startScaleX)>.001||Math.Abs(scale.M22-startScaleY)>.001;}
  void Tick(object sender,EventArgs args){if(!running||!view.IsVisible||view.WindowState!=WindowState.Normal)return;try{if(MovedMonitor()){FinishCurrentMonitor();return;}double t=(clock.Elapsed.TotalMilliseconds-delay)/duration;if(t<0)return;if(t>=1){Finish();return;}double s=t*t*t*(t*(t*6-15)+10);Apply(s);}catch(System.ComponentModel.Win32Exception){FinishStatic();}catch(InvalidOperationException){FinishStatic();}}
  static int Between(int a,int b,double t){return (int)Math.Round(a+(b-a)*t);}
  void Apply(double t){int w=Between(start.Right-start.Left,endWidth,t),h=Between(start.Bottom-start.Top,endHeight,t),x=Between(start.Left,endLeft,t),y=Between(start.Top,endTop,t);if(w==lastWidth&&h==lastHeight&&x==lastLeft&&y==lastTop)return;if(!SetWindowPos(handle,IntPtr.Zero,x,y,w,h,0x0014))throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());lastWidth=w;lastHeight=h;lastLeft=x;lastTop=y;}
  public void Finish(){if(finished)return;if(!IsWindow(handle)){finished=true;Dispose();return;}try{if(MovedMonitor()){FinishCurrentMonitor();return;}finished=true;Dispose();Apply(1);SetManagedFinal();}catch(System.ComponentModel.Win32Exception){FinishStatic();}catch(InvalidOperationException){FinishStatic();}}
  void SetManagedFinal(){view.Width=width;view.Height=height;view.Left=left;view.Top=top;}
  void FinishStatic(){finished=true;Dispose();if(!IsWindow(handle)||!view.IsVisible)return;try{view.Width=width;view.Height=height;if(!MovedMonitor()){view.Left=left;view.Top=top;}}catch(System.ComponentModel.Win32Exception){}catch(InvalidOperationException){}}
  void FinishCurrentMonitor(){
   finished=true;Dispose();if(!IsWindow(handle))return;NativeRect current;if(!GetWindowRect(handle,out current))return;var source=HwndSource.FromHwnd(handle);if(source==null||source.CompositionTarget==null)return;var scale=source.CompositionTarget.TransformToDevice;
   var info=new MonitorInfo{Size=Marshal.SizeOf(typeof(MonitorInfo))};if(!GetMonitorInfo(MonitorFromWindow(handle,2),ref info)){view.Width=width;view.Height=height;return;}
   double w=Math.Max(1,Math.Min(width,Math.Min((info.Work.Right-info.Work.Left)/scale.M11-20,((info.Work.Bottom-info.Work.Top)/scale.M22-20)*width/height))),h=w*height/width;
   int pw=(int)Math.Round(w*scale.M11),ph=(int)Math.Round(h*scale.M22),x=Math.Max(info.Work.Left,Math.Min(info.Work.Right-pw,(current.Left+current.Right-pw)/2)),y=Math.Max(info.Work.Top,Math.Min(info.Work.Bottom-ph,(current.Top+current.Bottom-ph)/2));
   view.Width=w;view.Height=h;SetWindowPos(handle,IntPtr.Zero,x,y,pw,ph,0x0014);
  }
  public void Dispose(){if(running)CompositionTarget.Rendering-=Schedule;running=false;clock.Stop();}
 }
}
