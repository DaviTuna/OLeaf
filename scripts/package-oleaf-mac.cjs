'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process'),{createRequire}=require('node:module');
const {assertMacHost,macInstallerConfiguration,validateMacApplication}=require('./oleaf-mac-release.cjs');
const {releaseVersion,requiredApplicationFiles}=require('./oleaf-release.cjs');
const {readConnectionProfile}=require('../apps/desktop/preview-config.cjs');
const {exportSource}=require('./export-oleaf-source.cjs');
const root=path.resolve(__dirname,'..');
function run(command,args,{cwd=root,env={},capture=false}={}) {
  const result=spawnSync(command,args,{cwd,env:{...process.env,...env},encoding:'utf8',stdio:capture?'pipe':'inherit',shell:false,windowsHide:true});
  if(result.error) throw result.error;
  if(result.status!==0) throw new Error('Falha na etapa de compilação Mac: '+path.basename(command)+' (exit '+result.status+').');
  return result.stdout?.trim();
}

async function main() {
  assertMacHost();
  const signed=process.argv.includes('--signed'),direct=process.argv.includes('--direct');
  if(signed && !process.env.CSC_LINK && !process.env.CSC_NAME)
    throw new Error('A distribuição notarizada requer uma identidade Developer ID configurada pelo desenvolvedor.');
  const input=process.env.OLEAF_CONNECTION_CONFIG;
  if(!direct && !input) throw new Error('Configure o perfil privado de conexão no ambiente de build para manter os convites Windows/Mac. O destinatário não configura isso.');
  const connection=input?readConnectionProfile(path.resolve(input)):null;
  if(input && !connection) throw new Error('Perfil privado de conexão ausente.');
  const version=releaseVersion(root),temporary=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-mac-'));
  try {
    run(process.execPath,['scripts/verify-release-version.mjs','v'+version]);
    const web=path.join(root,'apps/web');
    run(process.execPath,[path.join(web,'node_modules/typescript/bin/tsc'),'-b'],{cwd:web});
    run(process.execPath,[path.join(web,'node_modules/vite/bin/vite.js'),'build'],{cwd:web,env:{OLEAF_PREVIEW_ONLY:'1'}});
    run(process.execPath,['scripts/build-preview-pilot.mjs']);
    const application=path.join(temporary,'app');
    fs.mkdirSync(application);
    for(const name of requiredApplicationFiles.filter(name=>!name.startsWith('web/') && name!=='bin/vila-audio-router.exe')) {
      const target=path.join(application,name);
      fs.mkdirSync(path.dirname(target),{recursive:true});
      fs.copyFileSync(path.join(root,'apps/desktop',name),target);
    }
    fs.cpSync(path.join(web,'dist'),path.join(application,'web'),{recursive:true});
    fs.mkdirSync(path.join(application,'bin'),{recursive:true});
    fs.writeFileSync(path.join(application,'package.json'),JSON.stringify({name:'oleaf',version,main:'preview.cjs',private:true}));
    for(const name of ['LICENSE','THIRD_PARTY_NOTICES.md','VILA_ATTRIBUTION.md']) fs.copyFileSync(path.join(root,name),path.join(application,name));
    if(fs.existsSync(path.join(root,'LICENSES'))) fs.cpSync(path.join(root,'LICENSES'),path.join(application,'LICENSES'),{recursive:true});
    const helper=path.join(application,'bin/oleaf-audio');
    const sdk=run('xcrun',['--sdk','macosx','--show-sdk-path'],{capture:true});
    run('xcrun',['swiftc','-parse-as-library','-swift-version','5','-O','-target','arm64-apple-macos14.2','-sdk',sdk,
      '-framework','AppKit','-framework','ScreenCaptureKit','-framework','CoreMedia','-framework','AudioToolbox',
      path.join(root,'native/macos-audio/main.swift'),'-o',helper]);
    fs.chmodSync(helper,0o755);
    run(helper,['--self-test']);
    run('lipo',[helper,'-verify_arch','arm64']);
    const source=path.join(temporary,'Codigo-fonte');
    exportSource(root,source);
    let connectionProfile;
    if(connection) {
      connectionProfile=path.join(temporary,'oleaf-connection.json');
      fs.writeFileSync(connectionProfile,JSON.stringify(connection),{mode:0o600});
    }
    const output=path.join(temporary,'output');
    const desktop=path.join(root,'apps/desktop'),desktopRequire=createRequire(path.join(desktop,'package.json'));
    const {build,Platform,Arch}=desktopRequire('electron-builder');
    await build({projectDir:desktop,targets:Platform.MAC.createTarget(['dir'],Arch.arm64),
      config:macInstallerConfiguration(root,{output,application,signed,connectionProfile,source}),publish:'never'});
    const bundle=path.join(output,'mac-arm64/OLeaf.app');
    validateMacApplication(bundle,version);
    const plist=JSON.parse(run('plutil',['-convert','json','-o','-',path.join(bundle,'Contents/Info.plist')],{capture:true}));
    if(plist.CFBundleIdentifier!=='local.vila.preview' || plist.CFBundleShortVersionString!==version || !plist.NSAudioCaptureUsageDescription)
      throw new Error('Identidade, versão ou permissões ausentes no aplicativo Mac.');
    run('lipo',[path.join(bundle,'Contents/MacOS/OLeaf'),'-verify_arch','arm64']);
    if(!signed) {
      // Ad-hoc signatures satisfy Apple Silicon execution integrity; they do
      // NOT identify a developer or remove Gatekeeper's confirmation.
      run('codesign',['--force','--deep','--sign','-','--entitlements',path.join(root,'native/macos-audio/entitlements.plist'),bundle]);
    }
    run('codesign',['--verify','--deep','--strict','--verbose=2',bundle]);
    if(signed) {run('xcrun',['stapler','validate',bundle]);run('spctl',['--assess','--type','execute','--verbose=2',bundle]);}
    run(process.execPath,[desktopRequire.resolve('electron/cli.js'),'scripts/verify-direct-launch.cjs'],{
      env:{OLEAF_DIRECT_APP_ROOT:path.join(bundle,'Contents/Resources/app')},
    });
    run(process.execPath,['scripts/verify-oleaf-mac-executable.cjs',bundle]);
    // Only a fully built and verified bundle reaches the disk image.
    const imageRoot=path.join(temporary,'image');
    fs.mkdirSync(imageRoot);
    run('ditto',[bundle,path.join(imageRoot,'OLeaf.app')]);
    fs.symlinkSync('/Applications',path.join(imageRoot,'Aplicativos'));
    fs.writeFileSync(path.join(imageRoot,'LEIA-ME.txt'),
      'Arraste OLeaf para Aplicativos e abra o aplicativo.\nAutorize a gravação de tela/áudio quando o macOS solicitar.\n'+
      (signed?'Aplicativo assinado e notarizado.\n':'Compilação experimental com assinatura ad-hoc, sem notarização Apple. O macOS pode exigir Abrir Mesmo Assim em Privacidade e Segurança.\n')+
      'Não instale compiladores, drivers ou pacotes de desenvolvimento.\n');
    const name=`OLeaf-${version}-macOS-arm64${signed?'':'-EXPERIMENTAL'}.dmg`,image=path.join(temporary,name);
    run('hdiutil',['create','-volname','OLeaf','-srcfolder',imageRoot,'-ov','-format','UDZO',image]);
    run('hdiutil',['verify',image]);
    const mounted=path.join(temporary,'mounted');
    fs.mkdirSync(mounted);
    run('hdiutil',['attach',image,'-readonly','-nobrowse','-mountpoint',mounted]);
    try {
      validateMacApplication(path.join(mounted,'OLeaf.app'),version);
      run('codesign',['--verify','--deep','--strict',path.join(mounted,'OLeaf.app')]);
    } finally {run('hdiutil',['detach',mounted]);}
    const release=path.join(desktop,'release');
    fs.mkdirSync(release,{recursive:true});
    fs.copyFileSync(image,path.join(release,name));
    const receipt={version,platform:'darwin',arch:'arm64',signed,notarized:signed,configured:!!connection,artifacts:[name],
      verification:{swiftPolicy:true,arm64:true,codesign:true,entrypoint:true,packagedExecutable:true,diskImage:true,mountedPayload:true,interactiveScreenAudio:false}};
    fs.writeFileSync(path.join(release,'oleaf-mac-release.json'),JSON.stringify(receipt,null,2));
    console.log(JSON.stringify(receipt));
  } finally {fs.rmSync(temporary,{recursive:true,force:true});}
}
if(require.main===module) main().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={main};
