using System;
using System.IO;
using System.Text;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Media.Animation;
using System.Windows.Threading;
using System.Web.Script.Serialization;
using System.Reflection;

[assembly: AssemblyTitle("OLeaf Setup")]
[assembly: AssemblyDescription("OLeaf — Instalador offline")]
[assembly: AssemblyCompany("TTKPRODUCTIONS")]
[assembly: AssemblyProduct("OLeaf")]
[assembly: AssemblyVersion("1.0.3.0")]
[assembly: AssemblyFileVersion("1.0.3.0")]
namespace OLeaf.Setup {
 public sealed class SetupWindow {
  public readonly Window View;
  readonly SetupRuntime runtime;readonly SetupOptions options;readonly bool motion;
  readonly double finalWidth,finalHeight;
  DispatcherTimer introTimer;CancellationTokenSource cancel;
  WindowExpansion expansion;readonly InstallerEffects effects;
  bool noticeOpen,noticeClosing,blockingNotice;int noticeEpoch;Action noticePrimary;IInputElement noticeFocus;
  bool introDone,busy,finished,closeAfterCancel,shortcutsFinished;
  volatile bool commitStarted;
  public string State {get;private set;} public Task Operation {get;private set;}
  public SetupWindow(SetupOptions opts,SetupRuntime service){
   options=opts;runtime=service;motion=SystemParameters.ClientAreaAnimation&&!SystemParameters.HighContrast;
   using(var stream=SetupRuntime.Resource("Window.xaml"))View=(Window)XamlReader.Load(stream);
   Find<Image>("Forest").Source=Image("forest.jpg");View.Icon=Image("icon.png");effects=new InstallerEffects(View,motion);
   finalWidth=Math.Min(1000,Math.Min(SystemParameters.WorkArea.Width-20,(SystemParameters.WorkArea.Height-20)/.64));finalHeight=finalWidth*.64;
   View.Width=motion&&!options.Uninstall?Math.Min(400,finalWidth):finalWidth;View.Height=motion&&!options.Uninstall?Math.Min(274,finalHeight):finalHeight;
   On("CloseButton",RequestClose);On("MinimizeButton",()=>View.WindowState=WindowState.Minimized);
   On("BrowseButton",Browse);On("InstallButton",()=>{Operation=Run();});On("CancelButton",()=>{if(cancel!=null&&!commitStarted){Find<Button>("CancelButton").IsEnabled=false;cancel.Cancel();}});
   On("FinishButton",()=>Finish(false));On("LaunchButton",()=>Finish(true));
   On("ErrorDismiss",()=>CloseNotice(null));On("ErrorBack",()=>CloseNotice(null));On("ErrorRetry",()=>{var action=noticePrimary;CloseNotice(action);});
   On("LicenseButton",()=>ShowNotice("Fontes e licenças","OLeaf 1.0 — TTKPRODUCTIONS\n\nGNU AGPL versão 3. O código-fonte correspondente acompanha o instalador em um ZIP separado.\n\nAs licenças do Electron, Chromium e 7-Zip ficam na pasta instalada. A instalação é totalmente offline.","Entendi",null,false));
   Find<CheckBox>("ResetData").IsChecked=false;
   if(!options.Uninstall&&!options.TargetSpecified){var found=InstallDiscovery.Current();if(found.Count>0)options.Target=found[0].Target;if(found.Count>1){var combo=Find<ComboBox>("Installations");combo.ItemsSource=found;combo.SelectedIndex=0;combo.Visibility=Visibility.Visible;combo.SelectionChanged+=(s,e)=>{var selected=combo.SelectedItem as ExistingInstallation;if(selected!=null){options.Target=selected.Target;RefreshTarget();}};}}
   RefreshTarget();
   View.PreviewKeyDown+=(s,e)=>{if(e.Key==Key.Escape){e.Handled=true;if(noticeOpen)CloseNotice(null);else RequestClose();}};
   View.MouseLeftButtonDown+=(s,e)=>{if(introDone&&e.GetPosition(View).Y<60&&!InsideButton(e.OriginalSource as DependencyObject))try{View.DragMove();}catch(InvalidOperationException){}};
   View.Closing+=(s,e)=>{if(busy){e.Cancel=true;RequestClose();}else if(finished&&!options.Uninstall)CompleteShortcuts();};
   View.Closed+=(s,e)=>StopClocks();View.Loaded+=(s,e)=>{StartIntro();if(noticeOpen)Find<Button>("ErrorRetry").Focus();};

   State="intro";
   if(options.Uninstall){Find<TextBlock>("WelcomeTitle").Text="Desinstalar o OLeaf";Find<TextBlock>("WelcomeSubtitle").Text="Até a próxima companhia.";Find<TextBlock>("WelcomeBody").Text="Somente o aplicativo será removido. Seu perfil e suas salas serão mantidos.";Find<TextBlock>("WelcomeBody").Visibility=Visibility.Visible;Find<Button>("BrowseButton").Visibility=Visibility.Collapsed;Find<Button>("InstallButton").Content="Desinstalar OLeaf";Find<CheckBox>("ResetData").Visibility=Visibility.Collapsed;Find<TextBlock>("Detected").Visibility=Visibility.Collapsed;Find<TextBlock>("DoneTitle").Text="Até a próxima.";Find<TextBlock>("DoneSubtitle").Text="OLeaf removido deste computador.";Find<TextBlock>("DoneDescription").Text="Seu perfil e suas salas continuam guardados.";Find<CheckBox>("DesktopShortcut").Visibility=Visibility.Collapsed;Find<Button>("LaunchButton").Visibility=Visibility.Collapsed;Find<TextBlock>("ProgressTitle").Text="Cuidando da despedida";}
  }
  static BitmapImage Image(string name){var image=new BitmapImage();image.BeginInit();image.CacheOption=BitmapCacheOption.OnLoad;using(var input=SetupRuntime.Resource(name)){image.StreamSource=input;image.EndInit();}image.Freeze();return image;}
  public T Find<T>(string name) where T:class{return (T)View.FindName(name);}
  void On(string name,Action action){Find<Button>(name).Click+=(s,e)=>action();}
  static DoubleAnimation Animation(double from,double to,int ms,int delay=0){return new DoubleAnimation(from,to,TimeSpan.FromMilliseconds(ms)){BeginTime=TimeSpan.FromMilliseconds(delay),EasingFunction=new CubicEase{EasingMode=EasingMode.EaseOut},FillBehavior=FillBehavior.HoldEnd};}
  void RefreshTarget(){
   if(options.Uninstall)return;var existing=InstallDiscovery.Probe(options.Target);bool hasData=runtime.HasUserData;
   Find<TextBlock>("Detected").Visibility=existing!=null?Visibility.Visible:Visibility.Collapsed;
   Find<Button>("InstallButton").Content=existing!=null?"Atualizar OLeaf  →":"Instalar OLeaf  →";
   Find<Button>("BrowseButton").ToolTip="Pasta de instalação: "+options.Target;
   Find<CheckBox>("ResetData").Visibility=hasData?Visibility.Visible:Visibility.Collapsed;
   if(!hasData){Find<CheckBox>("ResetData").IsChecked=false;options.ResetData=false;}
  }
  void Browse(){using(var dialog=new System.Windows.Forms.FolderBrowserDialog()){dialog.Description="Escolha a pasta do OLeaf";dialog.SelectedPath=options.Target;dialog.ShowNewFolderButton=true;if(dialog.ShowDialog()==System.Windows.Forms.DialogResult.OK)try{
   string selected=SafePaths.Target(dialog.SelectedPath);var existing=InstallDiscovery.Probe(options.Target);if(existing!=null&&!String.Equals(selected,options.Target,StringComparison.OrdinalIgnoreCase)){Error("OLeaf já está instalado. A atualização será feita na pasta existente: "+options.Target,Browse);return;}
   options.Target=selected;options.TargetSpecified=true;RefreshTarget();
  }catch(Exception ex){Error(ex.Message,Browse);}}}
  void StartIntro(){
   if(introDone)return;
   if(!motion||options.Uninstall){EndIntro();return;}
   expansion=new WindowExpansion(View,finalWidth,finalHeight);expansion.Start(2300,1950);
   for(int i=0;i<4;i++){var seed=Find<TextBlock>("Seed"+(i+1));seed.BeginAnimation(UIElement.OpacityProperty,Animation(0,1,180,200+i*80));((TranslateTransform)seed.RenderTransform).BeginAnimation(TranslateTransform.XProperty,Animation(0,450-(306+i*96),650,740));seed.BeginAnimation(UIElement.OpacityProperty,new DoubleAnimationUsingKeyFrames{KeyFrames={new LinearDoubleKeyFrame(0,KeyTime.FromTimeSpan(TimeSpan.Zero)),new LinearDoubleKeyFrame(0,KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(200+i*80))),new LinearDoubleKeyFrame(1,KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(400+i*80))),new LinearDoubleKeyFrame(1,KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(900))),new LinearDoubleKeyFrame(0,KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(1350)))}});}
   var logo=Find<FrameworkElement>("BrandLogo");logo.BeginAnimation(UIElement.OpacityProperty,Animation(0,1,400,1100));logo.BeginAnimation(Canvas.LeftProperty,Animation(406,149,1950,2300));
   var scale=(ScaleTransform)logo.RenderTransform;scale.BeginAnimation(ScaleTransform.ScaleXProperty,Animation(1.35,1,1950,2300));scale.BeginAnimation(ScaleTransform.ScaleYProperty,Animation(1.35,1,1950,2300));
   var text=Find<TextBlock>("IntroText");text.BeginAnimation(UIElement.OpacityProperty,new DoubleAnimationUsingKeyFrames{KeyFrames={new LinearDoubleKeyFrame(0,KeyTime.FromTimeSpan(TimeSpan.Zero)),new LinearDoubleKeyFrame(0,KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(1200))),new LinearDoubleKeyFrame(1,KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(1550))),new LinearDoubleKeyFrame(1,KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(2300))),new LinearDoubleKeyFrame(0,KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(2750)))}});
   Find<Image>("Forest").BeginAnimation(UIElement.OpacityProperty,Animation(0,1,1100,3100));Find<FrameworkElement>("Shade").BeginAnimation(UIElement.OpacityProperty,Animation(0,1,1100,3100));Find<FrameworkElement>("Main").BeginAnimation(UIElement.OpacityProperty,Animation(0,1,900,3300));
   var green=Color.FromRgb(169,255,179);((SolidColorBrush)Find<System.Windows.Shapes.Path>("LogoPath").Stroke).BeginAnimation(SolidColorBrush.ColorProperty,new ColorAnimation(Colors.White,green,TimeSpan.FromMilliseconds(1050)){BeginTime=TimeSpan.FromMilliseconds(3100)});Find<Border>("Frame").BorderBrush=new SolidColorBrush(Colors.White);((SolidColorBrush)Find<Border>("Frame").BorderBrush).BeginAnimation(SolidColorBrush.ColorProperty,new ColorAnimation(Colors.White,green,TimeSpan.FromMilliseconds(1050)){BeginTime=TimeSpan.FromMilliseconds(3100)});
   introTimer=new DispatcherTimer{Interval=TimeSpan.FromMilliseconds(4300)};introTimer.Tick+=(s,e)=>EndIntro();introTimer.Start();
  }
  public void EndIntro(){
   if(introDone)return;introDone=true;if(introTimer!=null)introTimer.Stop();
   if(expansion!=null){expansion.Finish();expansion=null;}else{double cx=View.Left+View.Width/2,cy=View.Top+View.Height/2;View.Width=finalWidth;View.Height=finalHeight;View.Left=cx-finalWidth/2;View.Top=cy-finalHeight/2;}
   for(int i=1;i<=4;i++){var seed=Find<TextBlock>("Seed"+i);seed.BeginAnimation(UIElement.OpacityProperty,null);seed.Opacity=0;((TranslateTransform)seed.RenderTransform).BeginAnimation(TranslateTransform.XProperty,null);}
   var logo=Find<FrameworkElement>("BrandLogo");logo.BeginAnimation(UIElement.OpacityProperty,null);logo.Opacity=1;logo.BeginAnimation(Canvas.LeftProperty,null);Canvas.SetLeft(logo,149);Canvas.SetTop(logo,195);logo.RenderTransform=new ScaleTransform(1,1);
   var brush=(SolidColorBrush)Find<System.Windows.Shapes.Path>("LogoPath").Stroke;brush.BeginAnimation(SolidColorBrush.ColorProperty,null);brush.Color=Color.FromRgb(169,255,179);Find<Border>("Frame").BorderBrush=new SolidColorBrush(brush.Color);
   Find<System.Windows.Media.Effects.DropShadowEffect>("FrameGlow").Color=Color.FromRgb(107,201,125);Find<System.Windows.Media.Effects.DropShadowEffect>("LogoGlow").Color=brush.Color;
   foreach(string name in new[]{"Main","Forest","Shade"}){var item=Find<FrameworkElement>(name);item.BeginAnimation(UIElement.OpacityProperty,null);item.Opacity=1;}
   Find<FrameworkElement>("Main").IsHitTestVisible=true;var text=Find<TextBlock>("IntroText");text.BeginAnimation(UIElement.OpacityProperty,null);text.Opacity=0;State="welcome";effects.Start();Find<Button>("InstallButton").Focus();
  }
  void ShowPage(string name){foreach(string page in new[]{"Welcome","ProgressPage","Done"})Find<FrameworkElement>(page).Visibility=page==name?Visibility.Visible:Visibility.Collapsed;var content=Find<FrameworkElement>("Page");content.BeginAnimation(UIElement.OpacityProperty,Animation(0,1,motion?300:1));((TranslateTransform)content.RenderTransform).BeginAnimation(TranslateTransform.YProperty,Animation(12,0,motion?380:1));}
  async Task Run(){
   if(busy||finished||!introDone||blockingNotice||noticeOpen)return;busy=true;commitStarted=false;cancel=new CancellationTokenSource();State="installing";options.ResetData=Find<CheckBox>("ResetData").Visibility==Visibility.Visible&&Find<CheckBox>("ResetData").IsChecked==true;ShowPage("ProgressPage");
   Find<Button>("CancelButton").IsEnabled=!options.Uninstall;Find<Button>("CancelButton").Visibility=options.Uninstall?Visibility.Collapsed:Visibility.Visible;int last=-1;long lastTick=0;
   Action<int,string> update=(percent,message)=>{if(percent>=96)commitStarted=true;long now=Stopwatch.GetTimestamp();if(percent==last||(percent<96&&(now-lastTick)*1000/Stopwatch.Frequency<90))return;last=percent;lastTick=now;View.Dispatcher.BeginInvoke(new Action(()=>{Find<TextBlock>("ProgressStatus").Text=message;Find<TextBlock>("Percent").Text=percent+"%";var fill=Find<FrameworkElement>("ProgressFill");fill.BeginAnimation(FrameworkElement.WidthProperty,Animation(fill.ActualWidth,444*percent/100.0,motion?200:1));if(percent>=96){Find<Button>("CancelButton").IsEnabled=false;Find<Button>("CloseButton").IsEnabled=false;}}));};
   try{if(options.Uninstall)await runtime.UninstallAsync(options,update);else await runtime.InstallAsync(options,false,cancel.Token,update);finished=true;State="done";ClearNotice();ShowPage("Done");if(runtime.Warning!=null)Find<TextBlock>("DoneDescription").Text=runtime.Warning;Find<Button>(options.Uninstall?"FinishButton":"LaunchButton").Focus();}
   catch(OperationCanceledException){State="welcome";ShowPage("Welcome");if(!closeAfterCancel)Error("Instalação cancelada. A versão anterior e seus dados foram mantidos.");}
   catch(Exception ex){State="welcome";ShowPage("Welcome");Error(ex is UnauthorizedAccessException?"Sem permissão para atualizar esta pasta. Execute o instalador como administrador para atualizar esta instalação.":ex.Message);}
   finally{busy=false;commitStarted=false;Find<Button>("CloseButton").IsEnabled=true;cancel.Dispose();cancel=null;if(closeAfterCancel)View.Close();}
  }
  void CompleteShortcuts(){if(shortcutsFinished||options.Uninstall)return;try{runtime.FinishShortcuts(options,Find<CheckBox>("DesktopShortcut").IsChecked==true);shortcutsFinished=true;}catch(Exception ex){Find<TextBlock>("DoneDescription").Text="OLeaf instalado. Não foi possível criar o atalho: "+ex.Message;}}
  void Finish(bool launch){CompleteShortcuts();if(launch)try{Process.Start(new ProcessStartInfo(Path.Combine(options.Target,"OLeaf.exe")){UseShellExecute=true,WorkingDirectory=options.Target});}catch(Exception ex){Error("Não foi possível abrir o OLeaf. "+ex.Message);return;}View.Close();}
  void Error(string text){Error(text,State=="welcome"?(Action)(()=>{Operation=Run();}):null);}
  void Error(string text,Action retryAction){
   bool appOpen=text.StartsWith("O OLeaf está aberto.",StringComparison.Ordinal);
   string title=appOpen?"OLeaf ainda está aberto":"Não foi possível continuar";
   string message=appOpen?"Feche o aplicativo pela bandeja → Sair.\nDepois, tente atualizar novamente.":text;
   bool retry=State=="welcome"&&retryAction!=null;
   ShowNotice(title,message,retry?"Tentar novamente  →":"Entendi",retry?retryAction:null,retry);
  }
  static bool InsideButton(DependencyObject item){while(item!=null){if(item is Button)return true;item=item is Visual?VisualTreeHelper.GetParent(item):LogicalTreeHelper.GetParent(item);}return false;}
  public void ShowBlockingNotice(string title,string message){blockingNotice=true;State="blocked";ShowNotice(title,message,"Entendi",()=>View.Close(),false);}
  void ShowNotice(string title,string message,string primary,Action action,bool back){
   if(blockingNotice&&noticeOpen)return;
   noticeEpoch++;noticeClosing=false;noticeFocus=Keyboard.FocusedElement;noticePrimary=action;noticeOpen=true;
   var panel=Find<FrameworkElement>("ErrorPanel");bool wasVisible=panel.IsVisible;panel.BeginAnimation(UIElement.OpacityProperty,null);panel.Opacity=1;panel.Visibility=Visibility.Visible;
   Find<FrameworkElement>("Page").IsEnabled=false;Find<Button>("LicenseButton").IsEnabled=false;
   Find<TextBlock>("ErrorTitle").Text=title;Find<TextBlock>("ErrorText").Text=message;
   var primaryButton=Find<Button>("ErrorRetry");primaryButton.Content=primary;primaryButton.IsEnabled=true;
   Find<Button>("ErrorBack").Content=busy?"Continuar instalando":"Voltar";Find<Button>("ErrorBack").Visibility=back?Visibility.Visible:Visibility.Collapsed;
   var scale=(ScaleTransform)Find<FrameworkElement>("NoticeCard").RenderTransform;
   if(motion){panel.BeginAnimation(UIElement.OpacityProperty,Animation(wasVisible?1:0,1,220));scale.BeginAnimation(ScaleTransform.ScaleXProperty,Animation(.965,1,280));scale.BeginAnimation(ScaleTransform.ScaleYProperty,Animation(.965,1,280));}
   primaryButton.Focus();
  }
  void ClearNotice(){
   noticeEpoch++;noticeOpen=false;noticeClosing=false;noticePrimary=null;
   var panel=Find<FrameworkElement>("ErrorPanel");panel.BeginAnimation(UIElement.OpacityProperty,null);panel.Visibility=Visibility.Collapsed;panel.Opacity=1;
   Find<FrameworkElement>("Page").IsEnabled=true;Find<Button>("LicenseButton").IsEnabled=true;
  }
  void CloseNotice(Action after){
   if(blockingNotice){View.Close();return;}if(!noticeOpen||noticeClosing)return;
   noticeClosing=true;Find<Button>("ErrorRetry").IsEnabled=false;int epoch=++noticeEpoch;
   Action complete=()=>{if(epoch!=noticeEpoch)return;var focus=noticeFocus;ClearNotice();if(focus!=null)Keyboard.Focus(focus);if(after!=null)after();};
   if(!motion){complete();return;}
   var animation=Animation(Find<FrameworkElement>("ErrorPanel").Opacity,0,150);animation.Completed+=(s,e)=>complete();
   Find<FrameworkElement>("ErrorPanel").BeginAnimation(UIElement.OpacityProperty,animation);
  }
  void RequestClose(){
   if(blockingNotice){View.Close();return;}if(noticeOpen){CloseNotice(null);return;}
   if(!busy){View.Close();return;}if(options.Uninstall||commitStarted)return;
   ShowNotice("Cancelar a instalação?","A versão anterior e seus dados serão mantidos.","Cancelar instalação",()=>{if(!commitStarted){closeAfterCancel=true;if(cancel!=null)cancel.Cancel();}},true);
  }
  void StopClocks(){noticeEpoch++;effects.Dispose();if(introTimer!=null)introTimer.Stop();if(expansion!=null){expansion.Dispose();expansion=null;}}
 }
 public static class Program {
  [STAThread] public static int Main(string[] args){SetupOptions options=null;try{
   string image=Assembly.GetExecutingAssembly().Location;options=SetupOptions.Parse(args);
   if(BuildConfig.Uninstaller){options.Uninstall=true;if(!options.TargetSpecified)options.Target=SafePaths.Target(Path.GetDirectoryName(image));}
   int? relocated=SetupRuntime.RelocateUninstaller(options,image);if(relocated.HasValue)return relocated.Value;
   bool created;using(var mutex=new Mutex(true,"Local\\OLeaf-Setup-"+System.Security.Principal.WindowsIdentity.GetCurrent().User.Value,out created)){
    if(!created){string message="Outro instalador do OLeaf já está aberto.";if(options.Quiet){WriteReport(options,1,message);return 1;}return StartupNotice(image,"Outro instalador já está aberto","Conclua ou feche a outra janela do instalador.\nDepois, abra este arquivo novamente.");}InstallDiscovery.Resolve(options);var runtime=new SetupRuntime(image);
    if(options.Quiet){if(options.Uninstall)runtime.UninstallAsync(options,(p,s)=>{}).GetAwaiter().GetResult();else runtime.InstallAsync(options,!options.NoShortcuts,CancellationToken.None,(p,s)=>{}).GetAwaiter().GetResult();WriteReport(options,0,runtime.Warning??"ok");return 0;}
    var app=new Application{ShutdownMode=ShutdownMode.OnMainWindowClose};var window=new SetupWindow(options,runtime);app.Run(window.View);return window.State=="done"?0:2;
   }
  }catch(Exception ex){if(options==null||!options.Quiet){try{StartupNotice(Assembly.GetExecutingAssembly().Location,"Não foi possível iniciar",ex.Message);}catch{MessageBox.Show(ex.Message,"OLeaf — Instalação",MessageBoxButton.OK,MessageBoxImage.Warning);}}if(options!=null)WriteReport(options,1,ex.Message);return 1;}}
  static int StartupNotice(string image,string title,string message){
   var app=new Application{ShutdownMode=ShutdownMode.OnMainWindowClose};
   var options=new SetupOptions{Target=Path.Combine(Path.GetTempPath(),"OLeaf-setup-notice"),TargetSpecified=true,NoRegister=true,NoShortcuts=true};
   var window=new SetupWindow(options,new SetupRuntime(image));window.EndIntro();window.ShowBlockingNotice(title,message);app.Run(window.View);return 1;
  }
  static void WriteReport(SetupOptions options,int exit,string status){if(options.Report!=null){string path=Path.GetFullPath(options.Report);SafePaths.NoLinks(path);File.WriteAllText(path,new JavaScriptSerializer().Serialize(new{version="1.0.3",exitCode=exit,status=status,target=options.Target,offline=true}),new UTF8Encoding(false));}}
 }
}
