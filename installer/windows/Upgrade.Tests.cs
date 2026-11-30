using System;
using System.IO;
using System.Collections.Generic;
using System.Threading;
using OLeaf.Setup;
class UpgradeTests {
 static int count; static string root;
 static void Check(bool b,string message){if(!b)throw new Exception(message);count++;Console.WriteLine("PASS "+message);}
 static void Refuses(Action action,string message){try{action();}catch(IOException){Check(true,message);return;}throw new Exception("Did not refuse: "+message);}
 static void Put(string p,string s){Directory.CreateDirectory(Path.GetDirectoryName(p));File.WriteAllText(p,s);}
 static Package Fixture(string version){string dir=Path.Combine(root,"fixture-"+Guid.NewGuid().ToString("N"));Put(Path.Combine(dir,"OLeaf.exe"),"binary "+version);Put(Path.Combine(dir,"resources/app/package.json"),"{\"name\":\"oleaf\",\"main\":\"preview.cjs\",\"version\":\""+version+"\"}");Put(Path.Combine(dir,"resources/app/web/preview.html"),"renderer");var files=new Dictionary<string,FileRecord>(StringComparer.OrdinalIgnoreCase);foreach(string f in Directory.GetFiles(dir,"*",SearchOption.AllDirectories))files.Add(f.Substring(dir.Length+1).Replace('\\','/'),new FileRecord{Hash=Package.HashFile(f),Size=new FileInfo(f).Length});return new Package{Version=version,Archive=dir,Files=files,UnpackedBytes=1024};}
 static InstallerCore Core(Action<string> fault=null){return new InstallerCore((p,t,c,n)=>{foreach(var f in p.Files){c.ThrowIfCancellationRequested();string to=SafePaths.Under(t,f.Key);Directory.CreateDirectory(Path.GetDirectoryName(to));File.Copy(SafePaths.Under(p.Archive,f.Key),to);}},fault);}
 static void Main(){root=Path.Combine(Path.GetTempPath(),"oleaf-upgrade-tests-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(root);try{
  string target=Path.Combine(root,"OLeaf");Core().Install(Fixture("1.1.0"),target,CancellationToken.None,(p,s)=>{});
  Refuses(()=>Core().Install(Fixture("1.0.0"),target,CancellationToken.None,(p,s)=>{}),"newer installed version cannot be silently downgraded");
  Check(File.ReadAllText(Path.Combine(target,"OLeaf.exe"))=="binary 1.1.0","downgrade leaves old executable intact");
  Check(InstallDiscovery.CompareVersions("1.0.0.0","1.0.0")==0,"version comparison normalizes missing revision");
  var found=InstallDiscovery.FromCandidates(new[]{target,target.ToUpperInvariant(),Path.Combine(root,"missing")});
  Check(found.Count==1&&found[0].Version=="1.1.0","discovery validates metadata and deduplicates paths");
  string unrelated=Path.Combine(root,"unrelated");Put(Path.Combine(unrelated,"OLeaf.exe"),"unrelated file");Check(InstallDiscovery.Probe(unrelated)==null,"filename alone does not prove ownership");
  Put(Path.Combine(unrelated,"resources/app/package.json"),"{\"name\":\"another-product\",\"main\":\"preview.cjs\",\"version\":\"9.0.0\"}");Check(InstallDiscovery.Probe(unrelated)==null,"metadata rejects unrelated product");
  Check(!SetupOptions.Parse(new string[0]).ResetData,"reset is always opt-in");
  string data=Path.Combine(root,"profile"),external=Path.Combine(root,"original-photo.jpg"),unknown=Path.Combine(root,"unowned-data");
  Put(Path.Combine(data,"direct-identity-v1.json"),"old identity");Put(Path.Combine(data,"Local Storage/leveldb/profile"),"preferences");Put(external,"original photo");Put(Path.Combine(unknown,"notes.txt"),"keep");
  var reset=new UserDataReset(new[]{data,unknown},()=>{});Check(reset.HasData,"reset finds actual app profile markers");
  Core().Install(Fixture("1.1.1"),target,CancellationToken.None,(p,s)=>{});Check(File.Exists(Path.Combine(data,"direct-identity-v1.json")),"normal update preserves profile");
  try{Core(s=>{if(s=="after-backup")throw new IOException("injected commit failure");}).Install(Fixture("1.1.2"),target,CancellationToken.None,(p,s)=>{},reset);throw new Exception("fault not triggered");}catch(IOException){}
  Check(File.ReadAllText(Path.Combine(data,"direct-identity-v1.json"))=="old identity","failed application commit restores profile");
  Check(File.ReadAllText(Path.Combine(target,"OLeaf.exe"))=="binary 1.1.1","failed reset update restores executable");
  var cancelled=new CancellationTokenSource();cancelled.Cancel();try{Core().Install(Fixture("1.1.2"),target,cancelled.Token,(p,s)=>{},reset);}catch(OperationCanceledException){}
  Check(File.Exists(Path.Combine(data,"direct-identity-v1.json")),"cancelled update never wipes data");
  using(var locked=File.Open(Path.Combine(data,"direct-identity-v1.json"),FileMode.Open,FileAccess.ReadWrite,FileShare.None))Refuses(()=>Core().Install(Fixture("1.1.2"),target,CancellationToken.None,(p,s)=>{},reset),"locked profile blocks reset before mutation");
  Check(File.ReadAllText(Path.Combine(target,"OLeaf.exe"))=="binary 1.1.1","profile preflight failure leaves app intact");
  Core().Install(Fixture("1.1.2"),target,CancellationToken.None,(p,s)=>{},reset);
  Check(!Directory.Exists(data),"selected reset removes owned profile on successful update");
  Check(File.Exists(external)&&File.Exists(Path.Combine(unknown,"notes.txt")),"reset preserves external originals and unrecognized folders");
  Check(Directory.GetDirectories(root,".oleaf-data-backup-*").Length==0,"successful reset cleans its transaction backup");
  Check(reset.Warning==null,"reset finished without hidden cleanup warning");
  Put(Path.Combine(unrelated,"resources/app/package.json"),"{\"name\":{},\"main\":[],\"version\":\"1.0.0\"}");Check(InstallDiscovery.FromCandidates(new[]{unrelated,target}).Count==1,"malformed metadata does not abort other candidates");
  File.Delete(Path.Combine(target,"resources/app/package.json"));Refuses(()=>Core().Install(Fixture("1.0.0"),target,CancellationToken.None,(p,s)=>{}),"valid receipt blocks downgrade even with missing metadata");
  Check(InstallDiscovery.Probe(target).Version=="1.1.2","discovery recognizes damaged install from validated receipt");
  string legacy=Path.Combine(root,"legacy-no-manifest");var legacyPackage=Fixture("0.5.8");foreach(var f in legacyPackage.Files){string to=SafePaths.Under(legacy,f.Key);Directory.CreateDirectory(Path.GetDirectoryName(to));File.Copy(SafePaths.Under(legacyPackage.Archive,f.Key),to);}Put(Path.Combine(legacy,"personal-notes.txt"),"legacy personal");Core().Install(Fixture("1.0.0"),legacy,CancellationToken.None,(p,s)=>{});Check(File.ReadAllText(Path.Combine(legacy,"OLeaf.exe"))=="binary 1.0.0"&&File.ReadAllText(Path.Combine(legacy,"personal-notes.txt"))=="legacy personal","recognized unpacked legacy can repair missing manifest without deleting personal files");
  Put(Path.Combine(legacy,"resources/app.asar"),"unowned alternative entry point");Refuses(()=>Core().Install(Fixture("1.0.1"),legacy,CancellationToken.None,(p,s)=>{}),"unowned ASAR is never carried into new install");
  string recovery=Path.Combine(root,"recovery-app");Core().Install(Fixture("1.0.0"),recovery,CancellationToken.None,(p,s)=>{});Put(Path.Combine(data,"direct-identity-v1.json"),"identity survives failed app rollback");
  Refuses(()=>Core(s=>{if(s=="after-backup"){Put(Path.Combine(recovery,"collision.txt"),"intervening process");throw new IOException("injected failure");}}).Install(Fixture("1.0.1"),recovery,CancellationToken.None,(p,s)=>{},new UserDataReset(new[]{data},()=>{})),"failed app rollback is reported");
  Check(File.ReadAllText(Path.Combine(data,"direct-identity-v1.json"))=="identity survives failed app rollback","profile rolls back independently when app restoration fails");
  string second=Path.Combine(root,"second-profile");Put(Path.Combine(second,"direct-identity-v1.json"),"second identity");var multi=new UserDataReset(new[]{data,second},()=>{});multi.Prepare();Put(Path.Combine(second,"unexpected.txt"),"conflict");Refuses(()=>multi.Rollback(),"one profile conflict is reported");Check(File.Exists(Path.Combine(data,"direct-identity-v1.json")),"other profiles restore despite one conflict");Directory.Delete(second,true);multi.Rollback();Check(File.ReadAllText(Path.Combine(second,"direct-identity-v1.json"))=="second identity","rollback can retry remaining profile safely");
  Console.WriteLine(count+" checks passed");
 }finally{Directory.Delete(root,true);}}
}
