'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {releaseVersion, requiredApplicationFiles, validateRenderer} = require('./oleaf-release.cjs');
const {isPrivatePath} = require('./export-oleaf-source.cjs');

function assertMacHost(platform = process.platform, arch = process.arch) {
  if (platform !== 'darwin') throw new Error('O instalador Mac precisa ser compilado e verificado em macOS. Nenhum instalador foi gerado.');
  if (arch !== 'arm64') throw new Error('Use um Mac ou runner macOS arm64 para gerar a versão Apple Silicon.');
}

function macInstallerConfiguration(root, {output, application, signed = false}) {
  const entitlements = path.join(root, 'native/macos-audio/entitlements.plist');
  return {
    appId:'local.vila.preview', productName:'OLeaf', asar:false, publish:null,
    electronVersion:JSON.parse(fs.readFileSync(path.join(root,'apps/desktop/package.json'),'utf8')).devDependencies.electron,
    directories:{app:application, output, buildResources:path.join(root,'apps/desktop/build')},
    files:['**/*'],
    extraResources:[],
    extraMetadata:{name:'oleaf',version:releaseVersion(root),main:'preview.cjs',author:{name:'TTKPRODUCTIONS'}},
    forceCodeSigning:signed,
    mac:{
      target:[{target:'dir',arch:['arm64']}], category:'public.app-category.social-networking',
      minimumSystemVersion:'14.2', icon:path.join(root,'apps/desktop/build/icon.png'),
      ...(signed ? {notarize:true} : {identity:null}),
      hardenedRuntime:signed, entitlements, entitlementsInherit:entitlements,
      extendInfo:{
        NSCameraUsageDescription:'O OLeaf usa a câmera somente quando você escolhe compartilhá-la na sala.',
        NSScreenCaptureUsageDescription:'O OLeaf precisa gravar a tela ou a janela que você escolher transmitir.',
        NSAudioCaptureUsageDescription:'O OLeaf captura o áudio do aplicativo ou da tela que você escolher compartilhar.',
        NSLocalNetworkUsageDescription:'O OLeaf conecta os participantes da sala diretamente pela rede.',
      },
    },
  };
}

function validateMacApplication(bundle, version) {
  const contents = path.join(bundle,'Contents');
  const resources = path.join(contents,'Resources'), application = path.join(resources,'app');
  if (fs.lstatSync(resources,{throwIfNoEntry:false})?.isDirectory()) {
    for (const name of fs.readdirSync(resources)) {
      if (name.toLowerCase() === 'codigo-fonte') throw new Error('O código-fonte deve ser distribuído separado do aplicativo Mac.');
      if (isPrivatePath([name])) throw new Error('Arquivo privado no pacote OLeaf: '+name);
    }
  }
  const files = ['Info.plist','MacOS/OLeaf','Resources/app/package.json',
    ...requiredApplicationFiles.filter(name => name !== 'bin/vila-audio-router.exe').map(name=>'Resources/app/'+name),
    'Resources/app/bin/oleaf-audio'];
  for (const relative of files) {
    const file = path.join(contents,relative);
    if (!fs.lstatSync(file,{throwIfNoEntry:false})?.isFile()) throw new Error('Pacote Mac incompleto. Arquivo ausente: '+relative);
  }
  const metadata = JSON.parse(fs.readFileSync(path.join(application,'package.json'),'utf8'));
  if (metadata.name !== 'oleaf' || metadata.main !== 'preview.cjs' || metadata.version !== version)
    throw new Error('Entrada ou versão incorreta no aplicativo Mac.');
  const payload = new Map();
  function visit(directory, relative='') {
    for (const entry of fs.readdirSync(directory,{withFileTypes:true})) {
      const name=relative+entry.name,absolute=path.join(directory,entry.name);
      if (isPrivatePath([entry.name])) throw new Error('Arquivo privado no pacote OLeaf: '+name);
      if(entry.isSymbolicLink()) throw new Error('Link inesperado no conteúdo do aplicativo Mac.');
      if(entry.isDirectory()) visit(absolute,name+'/');
      else if(entry.isFile()) payload.set('resources/app/'+name,absolute);
      else throw new Error('Arquivo irregular no conteúdo do aplicativo Mac.');
    }
  }
  visit(application);
  validateRenderer(payload);
  for(const name of ['index.html','../bin/vila-audio-router.exe']) {
    if(fs.existsSync(path.resolve(application,'web',name))) throw new Error('Entrada legada ou módulo Windows no pacote Mac.');
  }
  const helper = path.join(application,'bin/oleaf-audio');
  const header = Buffer.alloc(8), fd=fs.openSync(helper,'r');
  try { if(fs.readSync(fd,header,0,8,0)!==8 || header.readUInt32LE(0)!==0xfeedfacf || header.readUInt32LE(4)!==0x100000c)
    throw new Error('O módulo nativo de áudio não é um executável Mach-O arm64.'); }
  finally {fs.closeSync(fd);}
  return {version,platform:'darwin',arch:'arm64',application,bundle};
}
module.exports = {assertMacHost,macInstallerConfiguration,validateMacApplication};
