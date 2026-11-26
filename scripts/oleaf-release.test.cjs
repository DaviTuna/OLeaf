const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..');
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
test('signaling profile is provisioned only explicitly, validated and hashed without entering source exports',t=>{
 const {provisionConnectionProfile}=require('./package-oleaf.cjs');
 const {validateStaging}=require('./oleaf-release.cjs');
 const {isPrivatePath}=require('./export-oleaf-source.cjs');
 const temporary=temporaryDirectory(t),staging=readyStaging(t);
 assert.equal(provisionConnectionProfile(staging),false);
 const profile=write(temporary,'connection.json',JSON.stringify({signalUrl:'wss://example.com/signal',accessKey:'a'.repeat(48),profileScope:'preserved-scope'}));
 assert.equal(provisionConnectionProfile(staging,profile),true);
 assert.ok(validateStaging(staging,read('package.json').version).files['oleaf-connection.json']);
 assert.equal(isPrivatePath(['oleaf-connection.json']),true);
 write(staging,'Codigo-fonte/oleaf-connection.json',fs.readFileSync(profile));
 assert.throws(()=>validateStaging(staging,read('package.json').version),/privad/i);
 fs.rmSync(path.join(staging,'Codigo-fonte'),{recursive:true});
 fs.writeFileSync(profile,JSON.stringify({signalUrl:'wss://example.com/signal',accessKey:'a'.repeat(48),serverKey:'not-client-data'}));
 assert.throws(()=>provisionConnectionProfile(staging,profile),/campos/i);
});
test('a selected connection profile inside the project must be excluded from source export',t=>{
 const {provisionConnectionProfile}=require('./package-oleaf.cjs');
 const project=temporaryDirectory(t),staging=readyStaging(t),value=JSON.stringify({signalUrl:'wss://example.com/signal',accessKey:'a'.repeat(48)});
 const unsafe=write(project,'conexao-amigos.json',value);
 assert.throws(()=>provisionConnectionProfile(staging,unsafe,project),/fonte|privad/i);
 const safe=write(project,'.risk/conexao-amigos.json',value);
 assert.equal(provisionConnectionProfile(staging,safe,project),true);
});
test('Windows release routes to the actual OLeaf application without a legacy backend gate',()=>{
 const manifest=read('package.json'),desktop=read('apps/desktop/package.json');
 assert.equal(manifest.scripts['package:win'],'node scripts/package-oleaf.cjs');
 assert.equal(manifest.scripts.build,'node scripts/build-oleaf-assets.cjs');
 assert.equal(desktop.main,'preview.cjs');
 assert.equal(desktop.build.productName,'OLeaf');
 assert.equal(desktop.scripts['build:win'],'node ../../scripts/package-oleaf.cjs');
 assert.ok(!JSON.stringify(desktop.build.extraResources).includes('resources/backend'));
});
test('Audio release command produces the exact architecture/configuration consumed by staging',()=>{
 const command=read('package.json').scripts['build:audio'];
 assert.match(command,/--release(?:\s|$)/);
 assert.match(command,/--target x86_64-pc-windows-msvc(?:\s|$)/);
});
test('Installer keeps user data and uses a current prepackaged OLeaf executable',()=>{
 const {installerConfiguration}=require('./oleaf-release.cjs');
 const config=installerConfiguration(root,path.join(root,'apps/desktop/release'));
 assert.equal(config.appId,'local.vila.preview');
 assert.equal(config.productName,'OLeaf');
 assert.equal(config.nsis.perMachine,false);
 assert.equal(config.nsis.deleteAppDataOnUninstall,false);
 assert.equal(config.nsis.runAfterFinish,false);
 assert.equal(config.win.executableName,'OLeaf');
 assert.equal(config.extraMetadata.author.name,'TTKPRODUCTIONS');
 assert.equal(config.publish,null);
});
test('Staging validation refuses an old entrypoint, missing native audio and embedded pilot settings',()=>{
 const {validateStaging}=require('./oleaf-release.cjs');
 const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-stage-contract-'));
 try{
  fs.mkdirSync(path.join(temporary,'resources/app'),{recursive:true});
  fs.writeFileSync(path.join(temporary,'resources/app/package.json'),JSON.stringify({name:'oleaf',main:'dist/main.js',version:read('package.json').version}));
  assert.throws(()=>validateStaging(temporary,read('package.json').version),/entry|entrada/i);
  fs.writeFileSync(path.join(temporary,'resources/app/package.json'),JSON.stringify({name:'oleaf',main:'preview.cjs',version:read('package.json').version}));
  assert.throws(()=>validateStaging(temporary,read('package.json').version),/ausente|missing/i);
  fs.writeFileSync(path.join(temporary,'vila-pilot.json'),'{}');
  assert.throws(()=>validateStaging(temporary,read('package.json').version),/privad.*vila-pilot|legad|pilot/i);
 }finally{fs.rmSync(temporary,{recursive:true,force:true});}
});
test('Staging validation rejects a build that still includes the legacy application entry',()=>{
 const {validateStaging,requiredApplicationFiles}=require('./oleaf-release.cjs');
 const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-entry-contract-'));
 try{
  for(const name of ['OLeaf.exe',...requiredApplicationFiles.map(f=>'resources/app/'+f)]){
   const file=path.join(temporary,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,'isolated fixture');
  }
  addRenderer(temporary);
  fs.writeFileSync(path.join(temporary,'resources/app/package.json'),JSON.stringify({name:'oleaf',main:'preview.cjs',version:read('package.json').version}));
  assert.ok(validateStaging(temporary,read('package.json').version).files['resources/app/bin/vila-audio-router.exe']);
  fs.writeFileSync(path.join(temporary,'resources/app/web/index.html'),'legacy');
  assert.throws(()=>validateStaging(temporary,read('package.json').version),/legad/i);
 }finally{fs.rmSync(temporary,{recursive:true,force:true});}
});

function temporaryDirectory(t) {
 const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oleaf-contract-'));
 t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
 return directory;
}

function write(root, relative, bytes = 'isolated fixture') {
 const file = path.join(root, relative);
 fs.mkdirSync(path.dirname(file), { recursive: true });
 fs.writeFileSync(file, bytes);
 return file;
}

const appPath = 'resources/app/';
const webPath = appPath + 'web/';
const entry = webPath + 'assets/preview-a.js';
const worklet = webPath + 'assets/pcm-player.worklet-b.js';
const css = webPath + 'assets/preview-c.css';

function addRenderer(directory) {
 write(directory, webPath + 'preview.html', '<link rel="stylesheet" href="./assets/preview-c.css"><script type="module" src="./assets/preview-a.js"></script>');
 write(directory, entry, 'new URL("./pcm-player.worklet-b.js", import.meta.url)');
 write(directory, worklet, 'registerProcessor("pcm-player", AudioWorkletProcessor)');
 write(directory, css, 'body { color: black }');
 for (const icon of ['icon.png','icon.ico','oleaf.svg']) write(directory, appPath + 'build/' + icon);
}

function readyStaging(t) {
 const directory = temporaryDirectory(t);
 const {requiredApplicationFiles} = require('./oleaf-release.cjs');
 for (const relative of requiredApplicationFiles) write(directory, appPath + relative);
 write(directory, 'OLeaf.exe');
 write(directory, appPath + 'package.json', JSON.stringify({name:'oleaf',main:'preview.cjs',version:read('package.json').version}));
 addRenderer(directory);
 return directory;
}

test('source export excludes tracked and untracked secrets while retaining current source and public templates', t => {
 const temporary = temporaryDirectory(t);
 const source = path.join(temporary, 'project');
 const output = path.join(temporary, 'export');
 fs.mkdirSync(source);
 const git = (...args) => execFileSync('git', ['-C', source, ...args]);
 git('init', '-q');
 write(source, 'LICENSE');
 write(source, 'nested/.env.production', 'inert tracked fixture');
 write(source, 'nested/.env.production.example');
 write(source, 'config/vila-pilot.example.json');
 git('add', 'LICENSE', 'nested', 'config');
 const publicFiles = ['.env.example', '.env.sample', 'src/new [espaco] ação.ts'];
 const privateFiles = [
  '.env.local', 'vila-pilot.json', 'nested/direct-identity-v1.json',
  'nested/direct-rooms-v2.json', 'config/oleaf-pilot-rooms.json', 'profiles/state.json',
  'nested/oleaf-mini.json', 'nested/.env.testing/state.txt', 'logs/run.txt', 'certs/x.PEM', 'certs/x.PFX', 'certs/x.KEY',
  'certs/x.P12', '.risk/report.txt', '.superpowers/notes.txt', 'node_modules/example/file.js',
  'dist/bundle.js', 'target/program.exe',
 ];
 for (const name of [...publicFiles, ...privateFiles]) write(source, name);
 const {exportSource} = require('./export-oleaf-source.cjs');
 exportSource(source, output);
 for (const name of ['LICENSE','nested/.env.production.example','config/vila-pilot.example.json',...publicFiles]) {
  assert.equal(fs.readFileSync(path.join(output, name), 'utf8'), 'isolated fixture', name);
 }
 for (const name of ['nested/.env.production', ...privateFiles]) {
  assert.equal(fs.existsSync(path.join(output, name)), false, name);
 }
});

test('source export refuses unsafe paths and an exportable path that traverses a link', t => {
 const temporary = temporaryDirectory(t);
 const source = path.join(temporary, 'project');
 const output = path.join(temporary, 'export');
 write(source, 'index.js');
 const outside = path.join(temporary, 'outside');
 write(outside, 'inert.txt');
 fs.symlinkSync(outside, path.join(source, 'linked'), process.platform === 'win32' ? 'junction' : 'dir');
 const {copySourceFiles} = require('./export-oleaf-source.cjs');
 for (const name of ['../outside/inert.txt', path.join(outside, 'inert.txt'), 'C:/outside/inert.txt', 'linked/inert.txt']) {
  assert.throws(() => copySourceFiles(source, output, [name]), /inválido|link/i, name);
  assert.equal(fs.existsSync(output), false);
 }
});

test('staging refuses private files at any depth and never follows directory links', t => {
 const directory = readyStaging(t);
 const {validateStaging} = require('./oleaf-release.cjs');
 const version = read('package.json').version;
 write(directory, 'Codigo-fonte/config/vila-pilot.sample.json');
 write(directory, 'Codigo-fonte/.env.sample');
 assert.ok(validateStaging(directory, version).files['Codigo-fonte/.env.sample']);
 for (const relative of ['Codigo-fonte/.env.local', 'resources/config/direct-rooms-v1.json', 'nested/cert.pfx']) {
  const file = write(directory, relative);
  assert.throws(() => validateStaging(directory, version), /privad/i, relative);
  fs.unlinkSync(file);
 }
 const outside = temporaryDirectory(t);
 write(outside, 'external.json');
 fs.symlinkSync(outside, path.join(directory, 'external'), process.platform === 'win32' ? 'junction' : 'dir');
 assert.throws(() => validateStaging(directory, version), /link/i);
});

test('staging requires a local renderer entry, its referenced assets, the PCM worklet and app icons', t => {
 const directory = readyStaging(t);
 const {validateStaging} = require('./oleaf-release.cjs');
 const version = read('package.json').version;
 for (const [relative, expected] of [[entry,/preview-a\.js/], [worklet,/worklet/i], [css,/preview-c\.css/], [appPath + 'build/icon.ico',/icon\.ico/]]) {
  const filename = path.join(directory, relative);
  const backup = fs.readFileSync(filename);
  fs.unlinkSync(filename);
  assert.throws(() => validateStaging(directory, version), expected, relative);
  fs.writeFileSync(filename, backup);
 }
 for (const html of ['<title>No entry</title>', '<!-- <script src="./assets/preview-a.js"></script> -->', '<script src="../preview.cjs"></script>', '<script src="https://cdn.invalid/preview.js"></script>']) {
  write(directory, webPath + 'preview.html', html);
  assert.throws(() => validateStaging(directory, version), /entrada|local|renderer/i);
 }
});

test('manifest hashes every staged file including a changed asset and excludes itself', t => {
 const directory = readyStaging(t);
 const {validateStaging} = require('./oleaf-release.cjs');
 const version = read('package.json').version;
 const additional = ['locales/en-US.pak','LICENSES/font.txt','Codigo-fonte/main.ts',webPath + 'fonts/Inter.woff2'];
 for (const relative of additional) write(directory, relative);
 write(directory, 'release-manifest.json', '{}');
 const first = validateStaging(directory, version);
 const files = fs.readdirSync(directory, { recursive:true, withFileTypes:true })
  .filter(item => item.isFile())
  .map(item => path.relative(directory, path.join(item.parentPath, item.name)).split(path.sep).join('/'))
  .filter(name => name !== 'release-manifest.json')
  .sort();
 assert.deepEqual(Object.keys(first.files).sort(), files);
 write(directory, css, 'body { color: blue }');
 const second = validateStaging(directory, version);
 assert.equal(second.files[css], createHash('sha256').update('body { color: blue }').digest('hex'));
 assert.notEqual(second.files[css], first.files[css]);
 assert.equal(second.files[worklet], first.files[worklet]);
 assert.ok(!JSON.stringify(second).includes(directory));
});

test('root and desktop dev launch the built preview with local Electron after building assets', () => {
 const {startDevelopment} = require('./dev-oleaf.cjs');
 const manifest = read('package.json');
 const desktop = read('apps/desktop/package.json');
 assert.equal(manifest.scripts.dev, 'pnpm --filter @risk/desktop dev');
 assert.equal(manifest.scripts['dev:desktop'], manifest.scripts.dev);
 assert.equal(manifest.scripts['dev:legacy'], 'pnpm --filter @risk/desktop dev:legacy');
 assert.equal(desktop.scripts.dev, 'node ../../scripts/dev-oleaf.cjs');
 assert.match(desktop.scripts['dev:legacy'], /wait-on http:\/\/localhost:5173 && tsc && electron dist\/main\.js/);
 const calls = [];
 startDevelopment(root, (...args) => calls.push(args));
 assert.deepEqual(calls.map(([command, args]) => [command, ...args]), [
  [process.execPath, path.join(root, 'scripts/build-oleaf-assets.cjs')],
  [process.execPath, path.join(root, 'apps/desktop/node_modules/electron/cli.js'), path.join(root, 'apps/desktop/preview.cjs')],
 ]);
 assert.equal(calls[1][3].OLEAF_TEST_PROFILE, path.join(root, '.risk/vila-preview/desktop-profile'));
 let launches = 0;
 assert.throws(() => startDevelopment(root, () => { launches++; throw new Error('asset build failed'); }), /asset build failed/);
 assert.equal(launches, 1);
});

test('development audio uses the Windows x64 release executable produced by build:audio', () => {
 const {NativeAudioRouter} = require('../apps/desktop/preview-audio.cjs');
 const target = /--target (\S+)/.exec(read('package.json').scripts['build:audio'])[1];
 const seen = [];
 const router = new NativeAudioRouter({send: () => {}, available: executable => { seen.push(executable); return false; }});
 assert.throws(() => router.spawn(['list']), /não está disponível/);
 assert.deepEqual(seen, [path.join(root, 'native/audio-router/target', target, 'release/vila-audio-router.exe')]);
});

test('the OLeaf Vite build excludes legacy dotenv and shell variables while keeping its public version', async t => {
 const fixture = temporaryDirectory(t);
 const web = path.join(fixture, 'apps/web');
 const configFile = write(fixture, 'apps/web/vite.config.ts', fs.readFileSync(path.join(root, 'apps/web/vite.config.ts')));
 write(fixture, 'package.json', JSON.stringify({version: '0.4.2'}));
 write(fixture, 'apps/web/package.json', '{"type":"module"}');
 write(fixture, '.env', 'VITE_SUPABASE_URL=https://legacy-fixture.invalid\nVITE_SECRET_FIXTURE=inert-local\n');
 fs.symlinkSync(path.join(root, 'apps/web/node_modules'), path.join(web, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
 const oldPreview = process.env.OLEAF_PREVIEW_ONLY;
 const oldFixture = process.env.VITE_OLEAF_FIXTURE;
 t.after(() => {
  if (oldPreview === undefined) delete process.env.OLEAF_PREVIEW_ONLY;
  else process.env.OLEAF_PREVIEW_ONLY = oldPreview;
  if (oldFixture === undefined) delete process.env.VITE_OLEAF_FIXTURE;
  else process.env.VITE_OLEAF_FIXTURE = oldFixture;
 });
 process.env.VITE_OLEAF_FIXTURE = 'inert-shell';
 process.env.OLEAF_PREVIEW_ONLY = '1';
 const {resolveConfig} = await import(pathToFileURL(path.join(root, 'apps/web/node_modules/vite/dist/node/index.js')).href);
 const inline = {root: web, configFile, configLoader: 'runner'};
 const preview = await resolveConfig(inline, 'build', 'production');
 assert.equal(preview.envDir, false);
 assert.equal(preview.env.VITE_SECRET_FIXTURE, undefined);
 assert.equal(preview.env.VITE_OLEAF_FIXTURE, undefined);
 assert.equal(preview.define['import.meta.env.VITE_RISK_APP_VERSION'], '"0.4.2"');
 assert.deepEqual(Object.keys(preview.build.rollupOptions.input), ['preview']);
 const csp = preview.plugins.find(plugin => plugin.name === 'risk-csp');
 assert.doesNotMatch(csp.transformIndexHtml('__RISK_CONNECT_SRC__'), /legacy-fixture/);
 delete process.env.OLEAF_PREVIEW_ONLY;
 const legacy = await resolveConfig(inline, 'build', 'production');
 assert.equal(legacy.env.VITE_SECRET_FIXTURE, 'inert-local');
 assert.equal(legacy.env.VITE_OLEAF_FIXTURE, 'inert-shell');
 assert.ok(legacy.build.rollupOptions.input.main);
});

test('NSIS copies the complete long-path template tree to a short path then restores the builder and cleans up', async t => {
 const temporary = temporaryDirectory(t);
 const project = path.join(temporary, 'nested-segment-'.repeat(7), 'dependency-segment-'.repeat(5), 'templates', 'nsis');
 const include = 'include/allowOnlyOneInstallerInstance.nsh';
 const files = [include, 'include/StdUtils.nsh', 'installer.nsi', 'messages.yml'];
 for (const name of files) write(project, name);
 assert.ok(path.join(project, include).length >= 260);
 const nsisUtil = {nsisTemplatesDir: project};
 const {withShortNsisTemplates} = require('./package-oleaf.cjs');
 let used;
 await assert.rejects(withShortNsisTemplates(nsisUtil, async () => {
  used = nsisUtil.nsisTemplatesDir;
  assert.ok(path.join(used, include).length < 260);
  for (const name of files) assert.equal(fs.readFileSync(path.join(used, name), 'utf8'), 'isolated fixture');
  throw new Error('simulated builder failure');
 }), /simulated builder failure/);
 assert.equal(nsisUtil.nsisTemplatesDir, project);
 assert.equal(fs.existsSync(used), false);
});

test('installer acceptance requires the fresh returned versioned NSIS executable', t => {
 const temporary = temporaryDirectory(t);
 const {validateInstallerArtifacts} = require('./package-oleaf.cjs');
 const version = '0.4.2';
 const name = 'OLeaf-Setup-0.4.2-x64.exe';
 const output = path.join(temporary, 'current');
 const stale = write(temporary, 'previous/' + name);
 assert.throws(() => validateInstallerArtifacts(output, version, [stale]), /instalador/i);
 assert.throws(() => validateInstallerArtifacts(output, version, []), /instalador/i);
 const namesake = write(output, name, 'MZ but no valid executable');
 assert.throws(() => validateInstallerArtifacts(output, version, []), /instalador/i);
 assert.throws(() => validateInstallerArtifacts(output, version, [namesake]), /inválido/i);
 const installer = Buffer.alloc(0x460);
 installer.write('MZ');
 installer.writeUInt32LE(0x80, 0x3c);
 installer.write('PE\0\0', 0x80);
 installer.writeUInt16LE(1, 0x86);
 installer.writeUInt16LE(0xe0, 0x94);
 installer.writeUInt16LE(0x10b, 0x98);
 installer.write('.text', 0x178);
 installer.writeUInt32LE(0x200, 0x188);
 installer.writeUInt32LE(0x200, 0x18c);
 installer.writeUInt32LE(0xdeadbeef, 0x404);
 installer.write('NullsoftInst', 0x408);
 installer.writeUInt32LE(0x20, 0x414);
 installer.writeUInt32LE(0x60, 0x418);
 fs.writeFileSync(namesake, installer);
 assert.deepEqual(validateInstallerArtifacts(output, version, [namesake]), [namesake]);
});
