'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {isPrivatePath, pathSegments} = require('./export-oleaf-source.cjs');
const {readConnectionProfile} = require('../apps/desktop/preview-config.cjs');

const requiredApplicationFiles = [
  'preview.cjs', 'preview-platform.cjs', 'preview-preload.cjs', 'preview-capture.cjs', 'preview-audio.cjs', 'preview-mac-audio.cjs',
  'preview-config.cjs', 'preview-web.cjs', 'preview-local-pilot.cjs', 'preview-pilot.cjs',
  'preview-direct.cjs', 'preview-direct-ipc.cjs', 'preview-tray.cjs', 'tray-preload.cjs',
  'tray-renderer.js', 'tray.html', 'bin/vila-audio-router.exe', 'web/preview.html',
  'build/icon.png', 'build/icon.ico', 'build/oleaf.svg',
];
const applicationPrefix = 'resources/app/';
const webPrefix = applicationPrefix + 'web/';
const manifestName = 'release-manifest.json';
const previewUrl = new URL('http://oleaf.invalid/preview.html');

function releaseVersion(root) {
  const value = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  if (!/^\d+\.\d+\.\d+$/.test(value)) throw new Error('Versão de release OLeaf inválida.');
  return value;
}

function installerConfiguration(root, output) {
  return {
    appId: 'local.vila.preview',
    productName: 'OLeaf',
    asar: false,
    electronVersion: JSON.parse(fs.readFileSync(path.join(root, 'apps/desktop/package.json'), 'utf8')).devDependencies.electron,
    directories: {output, buildResources: path.join(root, 'apps/desktop/build')},
    artifactName: 'OLeaf-Setup-${version}-${arch}.${ext}',
    publish: null,
    extraMetadata: {name: 'oleaf', version: releaseVersion(root), main: 'preview.cjs', author: {name: 'TTKPRODUCTIONS'}},
    win: {
      target: [{target: 'nsis', arch: ['x64']}],
      executableName: 'OLeaf',
      icon: path.join(root, 'apps/desktop/build/icon.ico'),
      signAndEditExecutable: false,
    },
    nsis: {
      oneClick: false, perMachine: false, allowElevation: false,
      allowToChangeInstallationDirectory: true, deleteAppDataOnUninstall: false,
      runAfterFinish: false, createDesktopShortcut: true, createStartMenuShortcut: true,
      shortcutName: 'OLeaf', packElevateHelper: false, installerLanguages: ['pt_BR'],
      language: '1046', license: path.join(root, 'LICENSE'),
    },
  };
}

function stagingFiles(directory) {
  if (!fs.lstatSync(directory).isDirectory()) throw new Error('A raiz do pacote deve ser um diretório regular, sem links.');
  const files = new Map();
  function walk(relative) {
    const absolute = path.join(directory, relative);
    for (const entry of fs.readdirSync(absolute, {withFileTypes: true})) {
      const name = relative ? relative + '/' + entry.name : entry.name;
      if (name !== 'oleaf-connection.json' && isPrivatePath(pathSegments(name))) throw new Error('Arquivo privado no pacote OLeaf: ' + name);
      if (entry.isSymbolicLink()) throw new Error('Link encontrado no pacote OLeaf: ' + name);
      if (name === 'oleaf-connection.json') {
        if (!entry.isFile()) throw new Error('O perfil de conexão deve ser um arquivo regular.');
        readConnectionProfile(path.join(absolute,entry.name));
      }
      if (entry.isDirectory()) walk(name);
      else if (entry.isFile()) files.set(name, path.join(absolute, entry.name));
      else throw new Error('Arquivo irregular no pacote OLeaf: ' + name);
    }
  }
  walk('');
  return files;
}

function requiredFile(files, name) {
  if (!files.has(name)) throw new Error('Arquivo obrigatório ausente: ' + name);
  return files.get(name);
}

function localRendererAsset(source) {
  let url, pathname;
  try {
    url = new URL(source, previewUrl);
    pathname = decodeURIComponent(url.pathname).slice(1);
    const original = decodeURIComponent(source.split(/[?#]/)[0]);
    if (original.split('/').includes('..') || original.includes('\\')) throw new Error();
    pathSegments(pathname);
  } catch {
    throw new Error('Referência local inválida no renderer: ' + source);
  }
  if (url.origin !== previewUrl.origin || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(source)) {
    throw new Error('Referência do renderer deve ser local: ' + source);
  }
  return webPrefix + pathname;
}

function validateRenderer(files) {
  const html = fs.readFileSync(requiredFile(files, webPrefix + 'preview.html'), 'utf8')
    .replace(/<!--[\s\S]*?-->|<(template|noscript|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/(<script\b[^>]*>)[\s\S]*?<\/script\s*>/gi, '$1</script>');
  const javascript = new Set();
  let entry = false;
  let stylesheet = false;
  for (const [, tag, attributes] of html.matchAll(/<(script|link|img|source|video|audio|base)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi)) {
    const fields = new Map();
    for (const [, name, doubleQuoted, singleQuoted, bare] of attributes.matchAll(/([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+)))?/g)) {
      const key = name.toLowerCase();
      if (!fields.has(key)) fields.set(key, (doubleQuoted ?? singleQuoted ?? bare ?? '').trim());
    }
    const kind = tag.toLowerCase();
    const rel = (fields.get('rel') ?? '').toLowerCase().split(/\s+/);
    if (kind === 'base' && fields.has('href')) throw new Error('A entrada do renderer deve usar a base local do pacote.');
    for (const attribute of ['src', 'href', 'poster']) {
      const source = fields.get(attribute);
      if (!source) continue;
      const relative = localRendererAsset(source);
      requiredFile(files, relative);
      if (kind === 'link' && rel.includes('stylesheet') && relative.endsWith('.css')) stylesheet = true;
      if (!/\.(?:m?js)$/i.test(relative)) continue;
      if (kind === 'script' && attribute === 'src' && ['', 'module', 'text/javascript', 'application/javascript'].includes((fields.get('type') ?? '').toLowerCase())) {
        javascript.add(relative);
        entry = true;
      }
      if (kind === 'link' && rel.includes('modulepreload')) javascript.add(relative);
    }
  }
  if (!entry) throw new Error('A entrada do renderer não referencia um bundle JavaScript local.');
  if (!stylesheet) throw new Error('A entrada do renderer não referencia uma folha de estilos local.');

  let foundWorklet = false;
  for (const relative of javascript) {
    const source = fs.readFileSync(files.get(relative), 'utf8');
    for (const [worklet] of source.matchAll(/\bpcm-player\.worklet(?:-[\w-]+)?\.js\b/g)) {
      requiredFile(files, path.posix.join(path.posix.dirname(relative), worklet));
      foundWorklet = true;
    }
  }
  if (!foundWorklet) throw new Error('O renderer não referencia o worklet PCM do pacote.');
}

function hashFile(filename, buffer) {
  const descriptor = fs.openSync(filename, 'r');
  try {
    const hash = crypto.createHash('sha256');
    let read;
    while ((read = fs.readSync(descriptor, buffer, 0, buffer.length)) > 0) {
      hash.update(buffer.subarray(0, read));
    }
    return hash.digest('hex');
  } finally {
    fs.closeSync(descriptor);
  }
}

function validateStaging(directory, version) {
  const files = stagingFiles(directory);
  const metadata = JSON.parse(fs.readFileSync(requiredFile(files, applicationPrefix + 'package.json'), 'utf8'));
  if (metadata.main !== 'preview.cjs' || metadata.name !== 'oleaf' || metadata.version !== version) {
    throw new Error('Entrada ou versão do pacote OLeaf incorreta.');
  }
  if (files.has(webPrefix + 'index.html')) throw new Error('O pacote contém a entrada web legada. Execute o build OLeaf.');
  requiredFile(files, 'OLeaf.exe');
  for (const relative of requiredApplicationFiles) requiredFile(files, applicationPrefix + relative);
  validateRenderer(files);

  files.delete(manifestName);
  const buffer = Buffer.allocUnsafe(1024 * 1024);
  const hashes = [...files.keys()].sort().map(name => [name, hashFile(files.get(name), buffer)]);
  return {version, files: Object.fromEntries(hashes)};
}

module.exports = {releaseVersion, installerConfiguration, validateStaging, validateRenderer, requiredApplicationFiles};
