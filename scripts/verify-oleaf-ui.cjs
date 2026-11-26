// Hidden Electron acceptance check. Uses generated canvas video + Chromium fake webcam only.
const {
  app,
  BrowserWindow,
  ipcMain,
  session,
  nativeImage,
} = require("electron");
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const root = path.resolve(__dirname, ".."),
  output = path.resolve(root, "../../outputs/oleaf-validacao");
fs.mkdirSync(output, { recursive: true });
app.setPath(
  "userData",
  fs.mkdtempSync(path.join(require("node:os").tmpdir(), "oleaf-ui-")),
);
app.commandLine.appendSwitch("use-fake-device-for-media-stream");
app.commandLine.appendSwitch("disable-background-timer-throttling");
const { createPilotServer } = require("../pilot/server.cjs"),
  { startPreviewWeb } = require("../apps/desktop/preview-web.cjs"),
  { registerWindowPolicy } = require("../apps/desktop/preview.cjs"),
  { registerCapture } = require("../apps/desktop/preview-capture.cjs");
const checks = [],
  errors = [];
let w,
  web,
  pilot,
  capture,
  listCount = 0,
  sourceCount = 5,
  receiver;
const check = (label, value) => {
  assert.ok(value, label);
  checks.push(label);
};
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
async function js(code) {
  return w.webContents.executeJavaScript(code, true);
}
async function wait(code, label) {
  for (let n = 0; n < 220; n++) {
    if (await js(code)) return;
    await delay(80);
  }
  throw Error(
    "Timeout " +
      label +
      ": " +
      (await js("document.body.innerText.slice(-1200)")),
  );
}
async function click(label) {
  await js(
    "(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===" +
      JSON.stringify(label) +
      "||b.getAttribute('aria-label')?.startsWith(" +
      JSON.stringify(label) +
      "));if(!b)throw Error('Button missing '+ " +
      JSON.stringify(label) +
      ");b.click();})()",
  );
  await delay(80);
}
async function type(selector, value) {
  await js(
    "(()=>{const e=document.querySelector(" +
      JSON.stringify(selector) +
      ");if(!e)throw Error('Input missing');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e," +
      JSON.stringify(value) +
      ");e.dispatchEvent(new Event('input',{bubbles:true}));})()",
  );
}
async function shot(name) {
  await delay(180);
  fs.writeFileSync(
    path.join(output, name + ".png"),
    (await w.webContents.capturePage()).toPNG(),
  );
}
async function createRoom(name) {
  await click("Nova sala");
  await wait("!!document.querySelector('[role=dialog]')", "create dialog");
  check(
    "No capacity selector",
    !(await js(
      "document.querySelector('[role=dialog]').innerText.includes('Capacidade')",
    )),
  );
  await type('input[id$="-name"]', name);
  await js("document.querySelector('[role=dialog] form').requestSubmit()");
  await wait(
    "!document.querySelector('[role=dialog]')&&document.querySelector('.o-stage-info')?.textContent.includes(" +
      JSON.stringify(name) + ")",
    "create " + name,
  );
}
(async () => {
  await app.whenReady();
  pilot = createPilotServer({
    accessKey: "oleaf-isolated-ui-only-not-a-production-key",
    iceServers: [{ urls: "stun:127.0.0.1:9" }],
    port: 0,
  });
  const bound = await pilot.start();
  const config = {
    signalUrl: bound.url.replace("http:", "ws:") + "/signal",
    accessKey: "oleaf-isolated-ui-only-not-a-production-key",
  };
  web = await startPreviewWeb({
    root: path.join(root, "apps/web/dist"),
    signalUrl: config.signalUrl,
    port: 0,
  });
  ipcMain.handle("vila:pilot:config", () => config);
  ipcMain.handle("oleaf:tray:status", () => {});
  w = new BrowserWindow({
    show: false,
    width: 1280,
    height: 850,
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#0a0a0b", symbolColor: "#eee", height: 38 },
    webPreferences: {
      preload: path.join(root, "apps/desktop/preview-preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      offscreen: true,
    },
  });
  w.webContents.setFrameRate(60);
  registerWindowPolicy({
    ipcMain,
    window: w,
    pageUrl: web.url,
    headless: true,
  });
  const thumbnail = nativeImage.createFromBitmap(
    Buffer.alloc(320 * 180 * 4, 80),
    { width: 320, height: 180 },
  );
  const capturer = {
    getSources: async () => {
      listCount++;
      return Array.from({ length: sourceCount }, (_, i) => ({
        id: i === 0 ? "screen:0:0" : "window:" + i + ":0",
        name:
          i === 0
            ? "Tela principal"
            : (["", "Editor", "Navegador", "Jogo", "Arquivos"][i] ??
              "Janela " + i),
        thumbnail,
      }));
    },
  };
  capture = registerCapture({
    ipcMain,
    desktopCapturer: capturer,
    session: session.defaultSession,
    getWindow: () => w,
    pageUrl: web.url,
    audioRouter: {
      list: async () => [
        { name: "game.exe", label: "Jogo", playing: true },
        { name: "music.exe", label: "Música", playing: true },
      ],
      start: async () => {
        throw Error("Native audio deliberately not started in UI check");
      },
      stop: async () => {},
      acknowledge() {},
      cancelPending() {},
      close() {},
    },
  });
  w.webContents.on("console-message", (event, _level, message) => {
    const text = event.message ?? message;
    if (text && !text.includes("Electron Security Warning")) {
      console.log("renderer:", text);
      if (event.level === "error" || _level === 3) errors.push(text);
    }
  });
  w.webContents.on("render-process-gone", (_event, d) =>
    errors.push("Renderer gone " + d.reason),
  );
  await w.loadURL(web.url);
  await wait(
    "document.body.innerText.includes('Crie sua primeira sala')",
    "initial",
  );
  check(
    "OLeaf clean navigation",
    await js(
      "document.title==='OLeaf'&&[...document.querySelectorAll('nav button')].length===1",
    ),
  );
  await js(
    "window.__captures=[];navigator.mediaDevices.getDisplayMedia=async constraints=>{window.__constraints=constraints;const c=document.createElement('canvas');c.width=1280;c.height=720;const ctx=c.getContext('2d');let n=0;const draw=()=>{ctx.fillStyle='#163532';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='#f0525a';ctx.fillRect((n++*3)%1100,300,140,100);ctx.fillStyle='#eee';ctx.font='40px sans-serif';ctx.fillText('OLeaf · imagem gerada para teste',100,100);requestAnimationFrame(draw);};draw();const s=c.captureStream(30);window.__captures.push(s);return s;};void 0;",
  );
  await createRoom("Sala principal");
  await shot("01-sala");
  await click("Compartilhar tela");
  await wait(
    "document.querySelectorAll('.o-source-tile').length===4",
    "source windows",
  );
  check(
    "Audio absent on source step",
    !(await js(
      "document.querySelector('[role=dialog]').innerText.includes('Compartilhar áudio')",
    )),
  );
  check(
    "Only one modal scrollbar",
    await js(
      "[...document.querySelectorAll('[role=dialog] *')].filter(e=>getComputedStyle(e).overflowY==='auto'&&e.scrollHeight>e.clientHeight+2).length<=1",
    ),
  );
  const before = listCount;
  w.webContents.sendInputEvent({ type: "keyDown", keyCode: "R" });
  w.webContents.sendInputEvent({ type: "keyUp", keyCode: "R" });
  await delay(430);
  check("R refreshes sources", listCount > before);
  await shot("02-fontes");
  await click("Editor");
  await wait("!!document.querySelector('.o-source-summary')", "settings");
  check(
    "Selecting source advances automatically",
    await js(
      "document.querySelector('.o-source-summary strong').textContent==='Editor'",
    ),
  );
  await js(
    "document.querySelector('input[aria-label=\"Compartilhar áudio\"]').click()",
  );
  await js(
    "(()=>{const e=document.querySelector('.o-reveal select');e.value='exclude';e.dispatchEvent(new Event('change',{bubbles:true}));})()",
  );
  await wait(
    "document.querySelectorAll('.o-audio-row').length===2",
    "audio apps",
  );
  await js("document.querySelector('.o-audio-row input').click()");
  await shot("03-audio");
  await js(
    "document.querySelector('input[aria-label=\"Compartilhar áudio\"]').click()",
  );
  await click("4K"); await click("120 FPS");
  check("No quality/priority preset selector", await js("document.querySelectorAll('.o-quality select,.o-quality details').length===0"));
  await shot("04-qualidade");
  await click("Transmitir");
  await wait(
    "!document.querySelector('[role=dialog]')&&!!document.querySelector('.o-stop')",
    "capture",
  );
  check(
    "4K120 constraints requested",
    await js(
      "window.__constraints.video.height.max===2160&&window.__constraints.video.frameRate.max===120",
    ),
  );
  check(
    "Own preview muted",
    await js(
      "[...document.querySelectorAll('.o-stage video')].every(v=>v.muted)",
    ),
  );
  await shot("05-transmitindo");
  w.setSize(800, 600);
  await delay(240);
  check(
    "Stop remains visible at 800x600",
    await js(
      "(()=>{const r=document.querySelector('.o-stop').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth;})()",
    ),
  );
  await shot("05a-compacto");
  w.setSize(1280, 850);
  w.webContents.setZoomFactor(1.25);
  await js("document.querySelector('.o-player-controls button').focus()");
  await delay(400);
  check(
    "Controls fit at 125 percent scale",
    await js(
      "(()=>{const a=document.querySelector('.o-player-controls').getBoundingClientRect(),b=document.querySelector('.o-stage').getBoundingClientRect();return a.left>=b.left&&a.right<=b.right&&a.bottom<=b.bottom;})()",
    ),
  );
  w.webContents.setZoomFactor(1);
  await delay(180);
  await click("Tela cheia");
  await wait("!!document.fullscreenElement", "fullscreen entry");
  await click("Sair da tela cheia");
  await wait("!document.fullscreenElement", "fullscreen exit by same button");
  check("Fullscreen button exits and changes its icon", await js("!!document.querySelector('button[aria-label=\"Tela cheia\"] .lucide-maximize2')"));
  await click("Opções de Sala principal"); await click("Convidar");
  await wait("!!document.querySelector('.v-invite-code input')", "invite code");
  const sender = w, roomCode = await js("document.querySelector('.v-invite-code input').value");
  w.webContents.sendInputEvent({type:"keyDown",keyCode:"Escape"});
  await wait("!document.querySelector('[role=dialog]')", "close invite");
  receiver = new BrowserWindow({
    show: false,
    width: 1100,
    height: 760,
    webPreferences: {
      preload: path.join(root, "apps/desktop/preview-preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      offscreen: true,
      backgroundThrottling: false,
      partition: "oleaf-isolated-receiver",
    },
  });
  receiver.webContents.setFrameRate(60);
  await receiver.loadURL(web.url);
  w = receiver;
  await wait(
    "document.body.innerText.includes('Crie sua primeira sala')",
    "receiver ready",
  );
  await click("Entrar com código");
  await type('input[id$="-code"]', roomCode);
  await js("document.querySelector('[role=dialog] form').requestSubmit()");
  await wait(
    "!!document.querySelector('.o-stage video')&&document.querySelector('.o-stage video').readyState>=2",
    "receiver screen",
  );
  check(
    "Second client receives real WebRTC frames",
    await js("document.querySelector('.o-stage video').videoWidth>0"),
  );
  check(
    "Remote audio initially muted",
    await js("document.querySelector('.o-stage video').muted"),
  );
  await js("document.querySelector('.o-video-tile').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:400,clientY:300}))");
  await wait("!!document.querySelector('.o-menu-volume')", "video context menu");
  await type('input[aria-label="Volume da transmissão"]',"200");
  check("Video context menu supports 200 percent", await js("document.querySelector('.o-menu-volume output').textContent==='200%'"));
  w.webContents.sendInputEvent({type:"keyDown",keyCode:"Escape"});
  await click("Sair desta sala");
  await wait("!document.querySelector('.o-stage')", "receiver leaves");
  await click("Sala principal");
  await wait("document.querySelector('.o-stage-empty')?.innerText.includes('Entrar na sala')", "sidebar preview before join");
  check("Sidebar preview does not join or publish media", await js("!document.querySelector('.o-media-sidebar')&&!document.querySelector('.o-player-controls')&&!document.querySelector('.o-stage video')"));
  await click("Entrar na sala");
  await wait("document.querySelector('.o-stage video')?.readyState>=2", "explicit rejoin");
  w = sender;
  await click("Ligar câmera");
  await wait("document.querySelectorAll('.o-stage video').length===2", "immediate camera without confirmation");
  check("Camera opens directly without a modal", await js("!document.querySelector('[role=dialog]')"));
  w = receiver;
  await wait(
    "document.querySelectorAll('.o-stage .o-videos.grid video').length===2",
    "screen and camera received",
  );
  await wait(
    "document.querySelectorAll('.o-stage video').length===2",
    "two videos grid",
  );
  check(
    "Screen and camera arrive as independent streams",
    await js("document.querySelectorAll('.o-stage video').length===2"),
  );
  await shot("05b-receptor");
  w = sender;
  await click("Desligar câmera");
  await delay(200);
  await click("Trocar fonte");
  await wait(
    "document.querySelectorAll('.o-source-tile').length===4",
    "replacement choices",
  );
  await click("Navegador");
  await click("Transmitir");
  await wait(
    "!document.querySelector('[role=dialog]')",
    "replacement completed",
  );
  w = receiver;
  await wait(
    "document.querySelector('.o-stage-info')?.textContent.includes('Navegador')&&document.querySelector('.o-stage video')?.readyState>=2",
    "receiver replaced stream",
  );
  check(
    "Replacing screen preserves remote playback",
    await js("document.querySelector('.o-stage video').videoWidth>0"),
  );
  w = sender;
  await createRoom("Sala secundária");
  check(
    "Capture survives joining second room",
    await js(
      "window.__captures.at(-1).getVideoTracks()[0].readyState==='live'",
    ),
  );
  await click("Opções de transmissão");
  check("Cannot transfer another room screen through options", await js("!document.querySelector('.o-share-modal')"));
  await click("Ligar câmera");
  await wait("!!document.querySelector('.o-stage video')", "immediate camera second room");
  await shot("06-camera");
  check(
    "Camera independent of screen",
    await js(
      "window.__captures.at(-1).getVideoTracks()[0].readyState==='live'",
    ),
  );
  await click("Abrir mini player");
  await delay(700);
  const child = BrowserWindow.getAllWindows().find((x) => x !== w && x !== receiver);
  check("Native mini player opens", !!child);
  check("Mini player is always on top", child.isAlwaysOnTop());
  check(
    "Mini player has no bridge",
    await child.webContents.executeJavaScript(
      "!window.vilaCapture&&!window.vilaPilot",
    ),
  );
  check(
    "No duplicate video in main",
    await js("document.querySelectorAll('.o-stage video').length===0"),
  );
  child.close();
  await delay(300);
  await click("Configurações");
  await click("Ultra escuro");
  check(
    "Ultra dark theme applies",
    await js("document.documentElement.dataset.theme==='ultra'"),
  );
  await click("Cor personalizada");
  await wait("!!document.querySelector('.o-color-square')", "color picker");
  await shot("07-cor");
  await js(
    "document.querySelector('.o-color-square').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))",
  );
  await click("Salvar cor");
  await click("Créditos");
  await wait("document.querySelector('.o-photo-front')?.naturalWidth>0&&document.querySelector('.o-photo-back')?.naturalWidth>0", "credits images decoded");
  check(
    "Credits photo loads",
    await js(
      "document.querySelector('.o-photo-front').complete&&document.querySelector('.o-photo-front').naturalWidth>0",
    ),
  );
  await shot("08-creditos");
  check("Credits remove pause and technical panels", await js("!document.querySelector('[role=dialog]').innerText.includes('Pausar animação')&&!document.querySelector('[role=dialog]').innerText.includes('Código aberto')&&document.querySelector('[role=dialog]').innerText.includes('visual: mkrbv')"));
  w.webContents.sendInputEvent({ type: "keyDown", keyCode: "Escape" });
  await wait("!document.querySelector('[role=dialog]')", "close credits");
  // Synthetic profile upload uses the supplied credits image, never an OS file dialog.
  await js(
    "(()=>{const c=document.createElement('canvas');c.width=c.height=100;const x=c.getContext('2d');x.fillStyle='#f0525a';x.fillRect(0,0,100,100);c.toBlob(b=>{const t=new DataTransfer();t.items.add(new File([b],'generated-avatar.png',{type:'image/png'}));const e=document.querySelector('input[type=file]');e.files=t.files;e.dispatchEvent(new Event('change',{bubbles:true}));});})()",
  );
  await wait("!!document.querySelector('.v-profile-crop')", "avatar crop");
  check(
    "Avatar crop has compact controls",
    await js(
      "document.querySelector('.v-profile-crop-controls').getBoundingClientRect().height<300",
    ),
  );
  await shot("09-perfil");
  await click("Salvar foto");
  await wait(
    "!!document.querySelector('.v-profile-avatar img')",
    "avatar saved",
  );
  check(
    "Avatar save updates sidebar",
    await js("!!document.querySelector('.v-local-profile img')"),
  );
  await click("Sala principal");
  await wait(
    "document.querySelector('.o-stage-info')?.textContent.includes('Sala principal')",
    "room focus",
  );
  await click("Parar tela");
  await delay(250);
  check(
    "Stop releases screen",
    await js(
      "window.__captures.at(-1).getTracks().every(t=>t.readyState==='ended')",
    ),
  );
  check(
    "Second room remains available after stopping screen",
    await js(
      "[...document.querySelectorAll('.v-room-nav button')].some(b=>b.textContent.includes('Sala secundária'))",
    ),
  );
  await click("Ligar câmera");
  check("A room cannot stop another room camera", await js("!document.querySelector('.o-stage video')"));
  await click("Sala secundária");
  await wait("!!document.querySelector('.o-stage video')", "second room camera preserved");
  await click("Desligar câmera");
  await click("Configurações");
  check("Connection row removed", await js("!document.body.innerText.includes('Conexão entre computadores')"));
  check("Sounds preference available", await js("!!document.querySelector('input[aria-label=\"Sons do aplicativo\"]')"));
  check("Approved sound is served", await js("fetch('./oleaf/sounds/01-entrar-na-sala.wav').then(r=>r.ok&&r.headers.get('content-type').includes('audio/wav'))"));
  await type('input[aria-label="Seu nome para os participantes"]',"Davi persistido no teste");
  await click("Salvar nome");
  await wait("document.querySelector('.v-local-profile').innerText.includes('Davi persistido no teste')", "saved name");
  await shot("10-final");
  w.webContents.reload();
  await wait("document.querySelector('.v-local-profile')?.innerText.includes('Davi persistido no teste')", "profile survives fresh renderer");
  check("Profile name survives app renderer restart",true);
  check("No renderer errors", errors.length === 0);
  fs.writeFileSync(
    path.join(output, "resultado.json"),
    JSON.stringify(
      {
        checks,
        errors,
        syntheticMedia: true,
        screenshots: fs
          .readdirSync(output)
          .filter((name) => name.endsWith(".png")).length,
      },
      null,
      2,
    ),
  );
  console.log(JSON.stringify({ passed: checks.length, errors, output }));
  app.exit(0);
})().catch((error) => {
  fs.writeFileSync(
    path.join(output, "falha.json"),
    JSON.stringify({ message: error.stack, checks, errors }, null, 2),
  );
  console.error(error);
  app.exit(1);
});
app.on("will-quit", () => {
  capture?.clear();
  void web?.close();
  void pilot?.close();
});
setTimeout(() => {
  console.error("UI check timeout");
  app.exit(2);
}, 150000).unref();
