// Isolated Electron integration check. Never enumerates/captures the user's desktop.
// A generated page captures only its own WebFrameMain, with no visible window.
const { app, BrowserWindow, session, ipcMain } = require('electron');
const { createServer } = require('node:http');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { registerCapture } = require('../preview-capture.cjs');
app.setPath('userData', path.resolve(__dirname, '../../../.risk/capture-regression-profile'));
let window, server, capture;
const permissions = [];
const timer = setTimeout(() => { console.error('Isolated capture check timed out'); app.exit(1); }, 20000);
app.whenReady().then(async () => {
  const webRoot = path.resolve(__dirname, '../../web');
  const viteEntry = require.resolve('vite', { paths: [webRoot] });
  const { build } = require(require.resolve('esbuild', { paths: [path.dirname(viteEntry)] }));
  const compiled = await build({ stdin: { contents: 'import {CaptureSession} from "./src/vila-preview/capture-session.ts";window.testCaptureSession=CaptureSession;const c=document.getElementById("pattern").getContext("2d");let t=0;function paint(){c.fillStyle=t++%2?"#369959":"#2163ad";c.fillRect(0,0,320,180);requestAnimationFrame(paint)}paint();', resolveDir: webRoot }, bundle: true, write: false, format: 'esm', target: 'chrome140' });
  server = createServer((request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if (pathname === '/integration.js') { response.writeHead(200, { 'content-type': 'text/javascript' }); return response.end(compiled.outputFiles[0].text); }
    if (pathname === '/pcm-player.worklet.js') { response.writeHead(200, { 'content-type': 'text/javascript' }); return response.end(readFileSync(path.join(webRoot, 'src/vila-preview/pcm-player.worklet.js'))); }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end('<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'; media-src \'self\' blob:; worker-src \'self\'; object-src \'none\'"><p>Vila: generated capture test</p><canvas id="pattern" width="320" height="180"></canvas><script type="module" src="/integration.js"></script>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const pageUrl = `http://127.0.0.1:${server.address().port}/preview.html`;
  window = new BrowserWindow({ show: false, skipTaskbar: true, width: 640, height: 400, webPreferences: { preload: path.resolve(__dirname, '../preview-preload.cjs'), nodeIntegration: false, contextIsolation: true, sandbox: true, offscreen: true, backgroundThrottling: false } });
  const native = session.defaultSession;
  const adapter = {
    setPermissionRequestHandler: handler => native.setPermissionRequestHandler((contents, permission, callback, details) => handler(contents, permission, granted => { permissions.push({ permission, mediaTypes: details.mediaTypes, granted }); callback(granted); }, details)),
    setPermissionCheckHandler: handler => native.setPermissionCheckHandler(handler),
    setDisplayMediaRequestHandler: handler => native.setDisplayMediaRequestHandler((request, callback) => handler(request, result => callback(result.video ? { video: request.frame } : result))),
  };
  let audioTimer;
  const stopAudio = () => { clearInterval(audioTimer); audioTimer = null; };
  let pendingAudio = false;
  const audioRouter = {
    cancelPending() { pendingAudio = false; }, close: stopAudio, stop: stopAudio, acknowledge() {},
    start: async route => {
      // Window selection stays process-scoped even with old app-filter preferences.
      if (route.mode !== 'window' || route.apps.length !== 0) throw new Error('Window audio must remain scoped to the selected source');
      pendingAudio = true;
      return { id: 'generated-pcm', sampleRate: 48000, channels: 2 };
    },
    commit: id => {
      if (!pendingAudio || id !== 'generated-pcm') throw new Error('Wrong test audio capture');
      pendingAudio = false;
      let sequence = 0;
      audioTimer = setInterval(() => { if (!window.isDestroyed()) window.webContents.send('vila:audio:chunk', { id: 'generated-pcm', sequence: sequence++, samples: new Uint8Array(7680) }); }, 20);
    },
  };
  capture = registerCapture({ ipcMain, session: adapter, getWindow: () => window, pageUrl, audioRouter, desktopCapturer: { getSources: async () => [{ id: 'window:generated:0', name: 'Generated test frame', thumbnail: { toDataURL: () => '' } }] } });
  await window.loadURL(pageUrl);
  const result = await window.webContents.executeJavaScript(`(async () => {
    const sources = await window.vilaCapture.listSources();
    await window.vilaCapture.selectSource({sourceId:sources[0].id,audio:{mode:'none',apps:[]}});
    const stream = await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});
    try {
      const player = document.createElement('video');player.muted=true;player.srcObject=stream;document.body.append(player);await player.play();
      await new Promise(resolve => player.requestVideoFrameCallback(resolve));
      return {videoTracks:stream.getVideoTracks().length,audioTracks:stream.getAudioTracks().length,width:player.videoWidth,height:player.videoHeight};
    } finally { stream.getTracks().forEach(track=>track.stop()); }
  })()`, true);
  if (result.videoTracks !== 1 || result.audioTracks !== 0 || result.width < 1) throw new Error('Generated frame capture did not produce video.');
  const filtered = await window.webContents.executeJavaScript(`(async () => {
    const session = new window.testCaptureSession({desktop:window.vilaCapture,getDisplayMedia:constraints=>navigator.mediaDevices.getDisplayMedia(constraints)});
    const sources = await window.vilaCapture.listSources();
    const started = await session.start(sources[0],{mode:'exclude',apps:['discord.exe']});
    const snapshot = session.getSnapshot();
    const result = {started,videoTracks:snapshot.stream?.getVideoTracks().length ?? 0,audioTracks:snapshot.stream?.getAudioTracks().length ?? 0,error:snapshot.error};
    session.stop(); return result;
  })()`, true);
  if (!filtered.started || filtered.videoTracks !== 1 || filtered.audioTracks !== 1) throw new Error('Filtered generated capture failed: ' + filtered.error);
  console.log(JSON.stringify({ electron: process.versions.electron, ...result, filteredGeneratedAudio: filtered, permissions, visibleWindows: 0, userDesktopCaptured: false, userSystemAudioCaptured: false }));
  clearTimeout(timer); capture.clear(); window.destroy(); server.close(); app.quit();
}).catch(error => { clearTimeout(timer); console.error(JSON.stringify({ error: error?.message || String(error), permissions, visibleWindows: 0, userDesktopCaptured: false })); capture?.clear(); window?.destroy(); server?.close(); app.exit(1); });
