// Regression: a room with uploaded photos must visibly adopt its saved color.
// Isolated hidden renderer/local server; never opens the user's profile or devices.
const {app, BrowserWindow, ipcMain} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const output = path.resolve(root, '../../outputs/oleaf-cor-sala');
fs.mkdirSync(output, {recursive: true});
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'oleaf-color-')));
const {createPilotServer} = require('../pilot/server.cjs');
const {startPreviewWeb} = require('../apps/desktop/preview-web.cjs');
const {registerWindowPolicy} = require('../apps/desktop/preview.cjs');
let window, pilot, web;
const checks = [], errors = [];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const js = code => window.webContents.executeJavaScript(code, true);
async function wait(code, label) {
  for (let i = 0; i < 160; i++) {
    if (await js(code)) return;
    await pause(50);
  }
  throw Error('Timeout: ' + label + ': ' + await js('document.body.innerText.slice(-1400)'));
}
async function click(label) {
  await js(`(() => { const b = [...document.querySelectorAll('button')].find(e => (e.textContent.trim() === ${JSON.stringify(label)} || (${JSON.stringify(label)} === 'Salas' && e.closest('nav') && e.textContent.trim().startsWith('Salas'))) || e.getAttribute('aria-label') === ${JSON.stringify(label)}); if (!b) throw Error('Missing button: ' + ${JSON.stringify(label)}); b.click(); })()`);
}
async function input(selector, value) {
  await js(`(() => {const e=document.querySelector(${JSON.stringify(selector)}); if(!e)throw Error('Missing input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)}); e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
}
function check(label, value) {assert.ok(value, label); checks.push(label);}
async function shot(name) {
  await pause(200);
  fs.writeFileSync(path.join(output, name + '.png'), (await window.webContents.capturePage()).toPNG());
}
async function visualState() {
  return js(`(() => {const card=document.querySelector('.of-card'), row=document.querySelector('.of-sidebar-room'), icon=row?.querySelector('.of-room-icon'); const r=icon?.getBoundingClientRect(); return {border:getComputedStyle(card).borderTopColor, background:getComputedStyle(card).backgroundImage, iconBorder:getComputedStyle(icon).borderTopColor, iconSize:r&&[r.width,r.height], iconImage:!!icon.querySelector('img'), cardImage:!!card.querySelector('.of-room-icon img'), globalAccent:getComputedStyle(document.documentElement).getPropertyValue('--gold').trim(), selectedBackground:row.querySelector('.active')&&getComputedStyle(row.querySelector('.active')).backgroundColor, selectedRail:row.querySelector('.active')&&getComputedStyle(row.querySelector('.active'),'::before').backgroundColor};})()`);
}
function isGreen(value) {
  const numbers = String(value).match(/[\d.]+/g)?.map(Number);
  return numbers && numbers[1] > numbers[0] * 1.2 && numbers[1] > numbers[2] * 1.2;
}
async function openEdit() {
  await js(`document.querySelector('.of-card-open').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:500,clientY:310}))`);
  await wait(`[...document.querySelectorAll('button')].some(e=>['Editar sala','Editar'].includes(e.textContent.trim()))`, 'room context menu');
  await js(`[...document.querySelectorAll('button')].find(e=>['Editar sala','Editar'].includes(e.textContent.trim())).click()`);
  await wait(`!!document.querySelector('[role=dialog] input[type=color]')`, 'edit dialog');
}
(async () => {
  await app.whenReady();
  pilot = createPilotServer({accessKey:'oleaf-isolated-color-test-not-a-production-key',iceServers:[{urls:'stun:127.0.0.1:9'}],port:0});
  const bound=await pilot.start();
  const config={signalUrl:bound.url.replace('http:','ws:')+'/signal',accessKey:'oleaf-isolated-color-test-not-a-production-key'};
  web=await startPreviewWeb({root:process.env.OLEAF_COLOR_WEB_ROOT || path.join(root,'apps/web/dist'),signalUrl:config.signalUrl,port:0});
  ipcMain.handle('vila:pilot:config',()=>config);
  ipcMain.handle('oleaf:tray:status',()=>{});
  ipcMain.handle('vila:capture:clear',()=>{});
  window=new BrowserWindow({show:false,width:1440,height:900,titleBarStyle:'hidden',titleBarOverlay:{color:'#0a0a0b',symbolColor:'#eeeeee',height:38},webPreferences:{preload:path.join(root,'apps/desktop/preview-preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,offscreen:true,backgroundThrottling:false}});
  registerWindowPolicy({ipcMain,window,pageUrl:web.url,headless:true});
  window.webContents.on('console-message',event=>{if(event.level==='error')errors.push(event.message)});
  await window.loadURL(web.url);
  await wait(`document.body.innerText.includes('Crie sua primeira sala')`, 'initial room list');
  await click('Nova sala');
  await wait(`!!document.querySelector('input[id$="-name"]')`, 'create dialog');
  await input('input[id$="-name"]','Sala com foto');
  await js(`document.querySelector('[role=dialog] form').requestSubmit()`);
  await wait(`!document.querySelector('[role=dialog]')&&!!document.querySelector('.o-stage-info')`, 'created room');
  await click('Salas');
  await wait(`!!document.querySelector('.of-card')`, 'room card');
  // Existing room fixture: portrait and banner are already uploaded and persisted.
  await js(`(() => {const c=document.createElement('canvas');c.width=c.height=96;const ctx=c.getContext('2d');ctx.fillStyle='#243a61';ctx.fillRect(0,0,96,96);ctx.fillStyle='#f4b68a';ctx.beginPath();ctx.arc(48,40,22,0,Math.PI*2);ctx.fill();ctx.fillStyle='#18181b';ctx.fillRect(20,66,56,30);const id=document.querySelector('.of-card').dataset.roomId;const image=c.toDataURL('image/png');localStorage.setItem('oleaf.rooms.v1.visual.'+id,JSON.stringify({color:'#f0525a',image,banner:image}));window.dispatchEvent(new Event('oleaf-room-preferences'));})()`);
  await wait(`!!document.querySelector('.of-card .of-room-icon img')`, 'photo fixture');
  await openEdit();
  await input('input[type=color]','#63ef32');
  await js(`document.querySelector('[role=dialog] form').requestSubmit()`);
  await wait(`!document.querySelector('[role=dialog]')`, 'save room color');
  await shot('01-verde-salvo');
  let state=await visualState();
  fs.writeFileSync(path.join(output,'state.json'),JSON.stringify(state,null,2));
  check('Saved green visibly colors the room card even with an uploaded icon/banner',isGreen(state.border));
  check('Uploaded photo has a green frame instead of hiding the room color',isGreen(state.iconBorder));
  check('Sidebar photo stays square and compact',state.iconSize[0]===state.iconSize[1]&&state.iconSize[0]>=24&&state.iconSize[0]<=28);
  check('Photo and banner are retained',state.cardImage&&state.iconImage);
  const globalAccent=state.globalAccent;
  await click('Sala com foto');
  await wait(`document.body.innerText.toLocaleLowerCase().includes('prévia da sala')`, 'room preview rather than automatic entry');
  check('A connected room opens its preview and requires an explicit return',await js(`[...document.querySelectorAll('button')].some(e=>e.textContent.includes('Voltar para a sala'))`));
  await click('Voltar para a sala');
  await wait(`!!document.querySelector('.of-sidebar-room button.active')`, 'room focused');
  await pause(200);
  const selected=await js(`(() => {const e=document.querySelector('.of-sidebar-room button.active');return {background:getComputedStyle(e).backgroundColor,rail:getComputedStyle(e,'::before').backgroundColor};})()`);
  fs.writeFileSync(path.join(output,'selected.json'),JSON.stringify(selected,null,2));
  check('Selected room has green background and selection rail',isGreen(selected.background)&&isGreen(selected.rail));
  await click('Salas');
  await wait(`!!document.querySelector('.of-card')`, 'back to list');
  await openEdit();
  check('Reopening the editor restores saved green',await js(`document.querySelector('input[type=color]').value==='#63ef32'`));
  await input('input[type=color]','#528dff');
  await click('Cancelar');
  await wait(`!document.querySelector('[role=dialog]')`, 'cancel draft');
  check('Cancelling a different color preserves green',isGreen((await visualState()).border));
  await window.webContents.reload();
  await wait(`!!document.querySelector('.v-room-nav button')`, 'renderer restart');
  await click('Salas');
  await wait(`!!document.querySelector('.of-card')`, 'persistent list');
  state=await visualState();
  check('Green and uploaded images survive a fresh renderer',isGreen(state.border)&&state.cardImage&&state.iconImage);
  check('Room color does not recolor the global application accent',state.globalAccent===globalAccent&&!isGreen(globalAccent));
  // Read geometry in the supported themes, including light-background contrast.
  for (const theme of ['light','ultra']) {
    await click('Configurações');
    await click(theme==='light'?'Claro':'Ultra escuro');
    await click('Salas');
    await wait(`!!document.querySelector('.of-card')`, theme+' list');
    check('Room green remains visible in '+theme,isGreen((await visualState()).border));
    await shot('02-verde-'+theme);
  }
  check('No renderer errors',errors.length===0);
  fs.writeFileSync(path.join(output,'resultado.json'),JSON.stringify({checks,errors,state},null,2));
  console.log(JSON.stringify({passed:checks.length,output}));
  app.exit(0);
})().catch(error=>{
  fs.writeFileSync(path.join(output,'falha.json'),JSON.stringify({error:String(error.stack),checks,errors},null,2));
  console.error(error);app.exit(1);
});
app.on('will-quit',()=>{void web?.close();void pilot?.close()});
setTimeout(()=>app.exit(2),60000).unref();
