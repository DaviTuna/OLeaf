using System;
using System.Collections.Generic;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
namespace OLeaf.Setup {
 // Native, reversible microinteractions. No layout loop or application runtime.
 public sealed class InstallerEffects : IDisposable {
  readonly Window view;readonly bool motion;readonly List<Action> detach=new List<Action>();
  bool started,disposed;
  public InstallerEffects(Window window,bool animate){
   view=window;motion=animate;
   foreach(string name in new[]{"InstallButton","BrowseButton","FinishButton","LaunchButton","CancelButton","LicenseButton","ErrorDismiss","ErrorRetry","ErrorBack","MinimizeButton","CloseButton"}){
    var button=view.FindName(name) as Button;if(button!=null)Attach(button);
   }
   view.StateChanged+=WindowStateChanged;
  }
  static DoubleAnimation To(double value,int ms){return new DoubleAnimation(value,TimeSpan.FromMilliseconds(ms)){EasingFunction=new CubicEase{EasingMode=EasingMode.EaseOut},FillBehavior=FillBehavior.HoldEnd};}
  sealed class ButtonState {
   public Button Button;public FrameworkElement Glow,Hover,Surface,Shine;public TranslateTransform Lift,Beam;public ScaleTransform Scale;public bool Over,Pressed,Focused;
  }
  void Attach(Button button){
   button.ApplyTemplate();var state=new ButtonState{Button=button,Lift=new TranslateTransform()};
   button.RenderTransform=state.Lift;
   state.Glow=button.Template.FindName("Glow",button) as FrameworkElement;state.Hover=button.Template.FindName("Hover",button) as FrameworkElement;state.Surface=button.Template.FindName("Surface",button) as FrameworkElement;state.Shine=button.Template.FindName("Shine",button) as FrameworkElement;
   if(state.Surface==null)return;state.Scale=new ScaleTransform();state.Surface.RenderTransform=state.Scale;
   if(state.Shine!=null){state.Beam=new TranslateTransform();state.Shine.RenderTransform=state.Beam;}
   MouseEventHandler enter=(s,e)=>{state.Over=true;Update(state);Shimmer(state);};
   MouseEventHandler leave=(s,e)=>{state.Over=false;state.Pressed=false;Update(state);};
   MouseButtonEventHandler down=(s,e)=>{if(button.IsEnabled){state.Pressed=true;Update(state);}};
   MouseButtonEventHandler up=(s,e)=>{state.Pressed=false;Update(state);};
   MouseEventHandler lost=(s,e)=>{state.Pressed=false;Update(state);};
   KeyboardFocusChangedEventHandler focus=(s,e)=>{state.Focused=button.IsKeyboardFocusWithin;if(e.RoutedEvent==Keyboard.LostKeyboardFocusEvent)state.Pressed=false;Update(state);};
   KeyEventHandler keyDown=(s,e)=>{if(e.Key==Key.Space||e.Key==Key.Enter){state.Pressed=true;Update(state);}};
   KeyEventHandler keyUp=(s,e)=>{if(e.Key==Key.Space||e.Key==Key.Enter){state.Pressed=false;Update(state);}};
   DependencyPropertyChangedEventHandler enabled=(s,e)=>{if(!button.IsEnabled){state.Over=false;state.Pressed=false;}Update(state);};
   DependencyPropertyChangedEventHandler visible=(s,e)=>{if(!button.IsVisible){state.Pressed=false;state.Over=false;state.Focused=false;Update(state);}};
   button.MouseEnter+=enter;button.MouseLeave+=leave;button.PreviewMouseLeftButtonDown+=down;button.PreviewMouseLeftButtonUp+=up;button.LostMouseCapture+=lost;button.GotKeyboardFocus+=focus;button.LostKeyboardFocus+=focus;button.PreviewKeyDown+=keyDown;button.PreviewKeyUp+=keyUp;button.IsEnabledChanged+=enabled;button.IsVisibleChanged+=visible;
   detach.Add(()=>{button.MouseEnter-=enter;button.MouseLeave-=leave;button.PreviewMouseLeftButtonDown-=down;button.PreviewMouseLeftButtonUp-=up;button.LostMouseCapture-=lost;button.GotKeyboardFocus-=focus;button.LostKeyboardFocus-=focus;button.PreviewKeyDown-=keyDown;button.PreviewKeyUp-=keyUp;button.IsEnabledChanged-=enabled;button.IsVisibleChanged-=visible;state.Lift.BeginAnimation(TranslateTransform.YProperty,null);state.Scale.BeginAnimation(ScaleTransform.ScaleXProperty,null);state.Scale.BeginAnimation(ScaleTransform.ScaleYProperty,null);foreach(var item in new[]{state.Glow,state.Hover,state.Shine})if(item!=null)item.BeginAnimation(UIElement.OpacityProperty,null);if(state.Beam!=null)state.Beam.BeginAnimation(TranslateTransform.XProperty,null);});
  }
  void Update(ButtonState s){
   if(disposed)return;bool lit=s.Button.IsEnabled&&(s.Over||s.Focused);double lift=s.Pressed?0:s.Over?-2:0,scale=s.Pressed?.965:1,light=lit?(s.Pressed?.5:s.Over?.85:.4):0;
   if(motion){s.Lift.BeginAnimation(TranslateTransform.YProperty,To(lift,s.Pressed?85:200));s.Scale.BeginAnimation(ScaleTransform.ScaleXProperty,To(scale,s.Pressed?85:190));s.Scale.BeginAnimation(ScaleTransform.ScaleYProperty,To(scale,s.Pressed?85:190));}
   else{s.Lift.Y=0;s.Scale.ScaleX=s.Scale.ScaleY=1;}
   foreach(var item in new[]{s.Glow,s.Hover})if(item!=null){double value=item==s.Glow?light:lit?.12:0;if(motion)item.BeginAnimation(UIElement.OpacityProperty,To(value,180));else item.Opacity=value;}
  }
  void Shimmer(ButtonState s){
   if(!motion||disposed||s.Shine==null||s.Beam==null)return;
   s.Beam.BeginAnimation(TranslateTransform.XProperty,new DoubleAnimation(0,Math.Max(80,s.Button.ActualWidth)+150,TimeSpan.FromMilliseconds(650)){EasingFunction=new CubicEase{EasingMode=EasingMode.EaseOut}});
   s.Shine.BeginAnimation(UIElement.OpacityProperty,new DoubleAnimationUsingKeyFrames{KeyFrames={new LinearDoubleKeyFrame(0,KeyTime.FromPercent(0)),new LinearDoubleKeyFrame(.45,KeyTime.FromPercent(.18)),new LinearDoubleKeyFrame(0,KeyTime.FromPercent(1))},Duration=TimeSpan.FromMilliseconds(650)});
  }
  public void Start(){started=true;UpdateAmbient();}
  void WindowStateChanged(object sender,EventArgs args){UpdateAmbient();}
  void UpdateAmbient(){
   StopAmbient();if(!started||disposed||!motion||view.WindowState==WindowState.Minimized)return;
   var ambient=(FrameworkElement)view.FindName("AmbientLight");var aura=(FrameworkElement)view.FindName("LogoAura");var spark=(FrameworkElement)view.FindName("RibbonSpark");
   ambient.BeginAnimation(UIElement.OpacityProperty,Loop(.12,.33,5.4));((TranslateTransform)ambient.RenderTransform).BeginAnimation(TranslateTransform.XProperty,Loop(-12,14,6.2));aura.BeginAnimation(UIElement.OpacityProperty,Loop(.12,.3,4.8));
   var path=(TranslateTransform)spark.RenderTransform;
   path.BeginAnimation(TranslateTransform.XProperty,new DoubleAnimation(0,620,TimeSpan.FromSeconds(7)){RepeatBehavior=RepeatBehavior.Forever});
   path.BeginAnimation(TranslateTransform.YProperty,new DoubleAnimation(0,-35,TimeSpan.FromSeconds(7)){RepeatBehavior=RepeatBehavior.Forever});
   spark.BeginAnimation(UIElement.OpacityProperty,new DoubleAnimationUsingKeyFrames{Duration=TimeSpan.FromSeconds(7),RepeatBehavior=RepeatBehavior.Forever,KeyFrames={new LinearDoubleKeyFrame(0,KeyTime.FromPercent(0)),new LinearDoubleKeyFrame(.8,KeyTime.FromPercent(.2)),new LinearDoubleKeyFrame(.8,KeyTime.FromPercent(.75)),new LinearDoubleKeyFrame(0,KeyTime.FromPercent(1))}});
  }
  static DoubleAnimation Loop(double from,double to,double seconds){return new DoubleAnimation(from,to,TimeSpan.FromSeconds(seconds)){AutoReverse=true,RepeatBehavior=RepeatBehavior.Forever,EasingFunction=new SineEase{EasingMode=EasingMode.EaseInOut}};}
  void StopAmbient(){foreach(string name in new[]{"AmbientLight","LogoAura","RibbonSpark"}){var item=view.FindName(name) as FrameworkElement;if(item==null)continue;item.BeginAnimation(UIElement.OpacityProperty,null);item.Opacity=0;var shift=item.RenderTransform as TranslateTransform;if(shift!=null){shift.BeginAnimation(TranslateTransform.XProperty,null);shift.BeginAnimation(TranslateTransform.YProperty,null);}}}
  public void Dispose(){if(disposed)return;disposed=true;view.StateChanged-=WindowStateChanged;StopAmbient();foreach(var action in detach)action();detach.Clear();}
 }
}

