'use strict';

const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const {spawnSync} = require('node:child_process');
const {createRequire} = require('node:module');
const {releaseVersion, installerConfiguration, validateStaging} = require('./oleaf-release.cjs');

const root = path.resolve(__dirname, '..');
const nsisPathLimit = 260;
function connectionProfileInput(input,projectRoot=root) {
  if(!input)return null;
  const file=path.resolve(input);
  if(!fs.lstatSync(file).isFile())throw new Error('O perfil de conexão precisa ser um arquivo regular.');
  const relative=path.relative(projectRoot,file);
  if(relative!=='..'&&!relative.startsWith('..'+path.sep)&&!path.isAbsolute(relative)
    && !require('./export-oleaf-source.cjs').isPrivatePath(relative.split(path.sep)))throw new Error('Guarde o perfil em uma pasta privada ou fora da fonte antes de empacotar.');
  const config=require('../apps/desktop/preview-config.cjs').readConnectionProfile(file);
  if(!config)throw new Error('Perfil de conexão ausente.');
  return config;
}
function provisionConnectionProfile(staging, input, projectRoot=root) {
  const config=connectionProfileInput(input,projectRoot);
  if(!config)return false;
  fs.writeFileSync(path.join(staging,'oleaf-connection.json'),JSON.stringify(config,null,2));
  return true;
}

async function withShortNsisTemplates(nsisUtil, compile) {
  const original = nsisUtil.nsisTemplatesDir;
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'oleaf-nsis-'));
  try {
    fs.cpSync(original, temporary, {recursive: true});
    for (const name of fs.readdirSync(temporary, {recursive: true})) {
      if (path.join(temporary, name).length >= nsisPathLimit) {
        throw new Error('O caminho temporário dos templates excede o limite do NSIS.');
      }
    }
    // app-builder-lib 25.1.8 reads this export for cwd, scripts and !include at build time.
    // Keep its NSIS_PATH resolution and the installed dependency tree intact.
    nsisUtil.nsisTemplatesDir = temporary;
    return await compile();
  } finally {
    nsisUtil.nsisTemplatesDir = original;
    fs.rmSync(temporary, {recursive: true, force: true});
  }
}

function hasNsisExecutableHeader(filename, size) {
  const descriptor = fs.openSync(filename, 'r');
  function read(offset, length) {
    if (offset < 0 || offset + length > size) throw new Error('Cabeçalho truncado.');
    const buffer = Buffer.alloc(length);
    if (fs.readSync(descriptor, buffer, 0, length, offset) !== length) throw new Error('Cabeçalho truncado.');
    return buffer;
  }
  try {
    const dos = read(0, 64);
    if (dos.toString('ascii', 0, 2) !== 'MZ') return false;
    const peOffset = dos.readUInt32LE(0x3c);
    const pe = read(peOffset, 24);
    if (pe.readUInt32LE(0) !== 0x4550) return false;
    const sections = pe.readUInt16LE(6);
    const optionalSize = pe.readUInt16LE(20);
    if (sections === 0 || sections > 96 || optionalSize < 2) return false;
    const magic = read(peOffset + 24, 2).readUInt16LE(0);
    if (magic !== 0x10b && magic !== 0x20b) return false;
    const table = read(peOffset + 24 + optionalSize, 40 * sections);
    let overlay = 0;
    for (let offset = 0; offset < table.length; offset += 40) {
      const length = table.readUInt32LE(offset + 16);
      const start = table.readUInt32LE(offset + 20);
      if (length && start) overlay = Math.max(overlay, start + length);
    }
    const header = read(overlay, 28);
    const headerLength = header.readUInt32LE(20);
    const imageLength = header.readUInt32LE(24);
    return header.readUInt32LE(4) === 0xdeadbeef
      && header.toString('ascii', 8, 20) === 'NullsoftInst'
      && headerLength > 0 && imageLength > 28 && imageLength <= size - overlay;
  } catch {
    return false;
  } finally {
    fs.closeSync(descriptor);
  }
}

function validateInstallerArtifacts(output, version, returned) {
  const installer = path.resolve(output, 'OLeaf-Setup-' + version + '-x64.exe');
  const candidates = new Set(returned.map(filename => path.resolve(filename)));
  const info = fs.lstatSync(installer, {throwIfNoEntry: false});
  if (!candidates.has(installer) || !info?.isFile()) {
    throw new Error('O electron-builder não produziu o instalador OLeaf esperado nesta execução.');
  }
  if (!hasNsisExecutableHeader(installer, info.size)) throw new Error('Instalador OLeaf inválido.');
  const blockmap = installer + '.blockmap';
  if (!candidates.has(blockmap)) return [installer];
  const mapInfo = fs.lstatSync(blockmap, {throwIfNoEntry: false});
  if (!mapInfo?.isFile() || mapInfo.size === 0) throw new Error('Mapa de blocos do instalador OLeaf inválido.');
  return [installer, blockmap];
}

function saveRelease(release, artifacts, {version, staging, manifest}) {
  fs.mkdirSync(release, {recursive: true});
  const temporary = fs.mkdtempSync(path.join(release, '.oleaf-receipt-'));
  const names = artifacts.map(filename => path.basename(filename));
  const receipt = {version, staging, artifacts: names.map(name => path.join(release, name)), manifest};
  try {
    for (let index = 0; index < artifacts.length; index++) {
      fs.copyFileSync(artifacts[index], path.join(temporary, names[index]));
    }
    fs.writeFileSync(path.join(temporary, 'oleaf-release.json'), JSON.stringify(receipt, null, 2));
    for (const name of [...names, 'oleaf-release.json']) {
      fs.renameSync(path.join(temporary, name), path.join(release, name));
    }
  } finally {
    fs.rmSync(temporary, {recursive: true, force: true});
  }
  return receipt;
}

async function main() {
  if (process.platform !== 'win32' || process.arch !== 'x64' || process.argv.includes('--linux')) {
    throw new Error('O instalador OLeaf atual suporta Windows x64.');
  }
  const version = releaseVersion(root);
  connectionProfileInput(process.env.OLEAF_CONNECTION_CONFIG);
  const release = path.join(root, 'apps/desktop/release');
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'oleaf-stage-' + version + '-'));
  const result = spawnSync('powershell.exe', [
    '-NoProfile', '-File', path.join(root, 'pilot/Build-Portable.ps1'),
    '-OutputDirectory', staging, '-Version', version, '-NoArchive',
  ], {cwd: root, stdio: 'inherit', windowsHide: true, shell: false});
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('A construção do pacote OLeaf falhou (exit ' + result.status + ').');
  provisionConnectionProfile(staging,process.env.OLEAF_CONNECTION_CONFIG);
  const manifest = validateStaging(staging, version);
  fs.writeFileSync(path.join(staging, 'release-manifest.json'), JSON.stringify(manifest, null, 2));

  const desktop = path.join(root, 'apps/desktop');
  const desktopRequire = createRequire(path.join(desktop, 'package.json'));
  const builderRequire = createRequire(desktopRequire.resolve('electron-builder'));
  const builderLibrary = path.dirname(builderRequire.resolve('app-builder-lib/package.json'));
  const nsisUtil = require(path.join(builderLibrary, 'out/targets/nsis/nsisUtil.js'));
  const {build, Platform, Arch} = desktopRequire('electron-builder');
  process.env.CSC_IDENTITY_AUTO_DISCOVERY = 'false';
  // Build in a new directory so even a successful exit with no new artifact cannot reuse an old installer.
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'oleaf-installer-'));
  try {
    const returned = await withShortNsisTemplates(nsisUtil, () => build({
      projectDir: desktop, prepackaged: staging,
      targets: Platform.WINDOWS.createTarget(['nsis'], Arch.x64),
      config: installerConfiguration(root, output), publish: 'never',
    }));
    const artifacts = validateInstallerArtifacts(output, version, returned);
    const receipt = saveRelease(release, artifacts, {version, staging, manifest});
    console.log(JSON.stringify({version, staging, artifacts: receipt.artifacts}));
  } finally {
    fs.rmSync(output, {recursive: true, force: true});
  }
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });

module.exports = {validateInstallerArtifacts, withShortNsisTemplates, provisionConnectionProfile};
