'use strict';

const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const privateDirectories = new Set([
  '.git', '.risk', '.superpowers', 'logs', 'profile', 'profiles',
  'desktop-profile', 'user-data', 'userdata', 'vilaconexoes-p2p',
  'local storage', 'session storage', 'indexeddb', 'crashpad',
]);
const generatedDirectories = new Set(['node_modules', '.pnpm-store', 'dist', 'target', 'coverage', 'release']);

function pathSegments(relative) {
  const segments = relative.split('/');
  if (segments.some(segment => !segment || /[\\:\x00-\x1f<>|"*?]|[. ]$/.test(segment))) {
    throw new Error('Caminho de fonte inválido.');
  }
  return segments;
}

function isPrivatePath(segments) {
  return segments.some(segment => {
    const name = segment.toLowerCase();
    if (privateDirectories.has(name)) return true;
    if (name === 'oleaf-connection.json') return true;
    if (/^(?:peer-rooms-v\d+|legacy-salas[\w.-]*)\.json(?:[.-]|$)/.test(name)) return true;
    if (/^\.(?:env|envrc)(?:[.-].*)?$/.test(name)) return !/\.(?:example|sample)$/.test(name);
    if (/^vila-pilot(?:[.-]|$)/.test(name)) return !/^vila-pilot(?:\.(?:sample|example)\.json|\.json\.(?:sample|example))$/.test(name);
    return /^(?:direct-(?:identity|rooms)(?:-v\d+)?|oleaf-(?:mini|pilot-rooms)|dev-backend)\.json(?:[.-]|$)/.test(name)
      || /(?:\.(?:pem|pfx|key|p12|log)(?:\.\d+)?|^id_(?:rsa|dsa|ecdsa|ed25519)|^\.netrc)$/.test(name);
  });
}

function sourceFile(source, segments) {
  let current = source;
  let info;
  for (const segment of segments) {
    current = path.join(current, segment);
    info = fs.lstatSync(current, {throwIfNoEntry: false});
    if (!info) return;
    if (info.isSymbolicLink()) throw new Error('Link encontrado na exportação de fonte: ' + segments.join('/'));
  }
  if (info.isFile()) return current;
}

function copySourceFiles(source, destination, candidates) {
  if (!fs.lstatSync(source).isDirectory()) throw new Error('A raiz da fonte deve ser um diretório regular.');
  const files = [];
  for (const relative of new Set(candidates)) {
    const segments = pathSegments(relative);
    if (isPrivatePath(segments) || segments.some(segment => generatedDirectories.has(segment.toLowerCase()))) continue;
    const original = sourceFile(source, segments);
    if (original) files.push([original, path.join(destination, ...segments)]);
  }
  fs.mkdirSync(destination);
  for (const [original, copy] of files) {
    fs.mkdirSync(path.dirname(copy), {recursive: true});
    fs.copyFileSync(original, copy);
  }
}

function exportSource(source, destination) {
  const listing = execFileSync('git', ['-C', source, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
  });
  const candidates = new TextDecoder('utf-8', {fatal: true}).decode(listing).split('\0').slice(0, -1);
  copySourceFiles(source, destination, candidates);
}

if (require.main === module) {
  try {
    const [source, destination] = process.argv.slice(2);
    if (!source || !destination) throw new Error('Informe a raiz da fonte e o diretório de exportação.');
    exportSource(path.resolve(source), path.resolve(destination));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {copySourceFiles, exportSource, isPrivatePath, pathSegments};
