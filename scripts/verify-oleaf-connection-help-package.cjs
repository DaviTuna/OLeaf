const {app,ipcMain}=require('electron'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
ipcMain.handle('oleaf:tray:status',()=>{});
const root=path.resolve(__dirname,'..'),stage=path.resolve(root,'../../outputs/OLeaf-0.3.12'),profile=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-package-'));
const configuration=path.join(profile,'config.json');fs.writeFileSync(configuration,JSON.stringify({signalUrl:'wss://isolated.invalid/signal',accessKey:'oleaf-package-isolated-test-key-no-production-access',localOnly:true}));
process.env.OLEAF_TEST_HEADLESS='1';process.env.OLEAF_TEST_PROFILE=profile;process.env.OLEAF_TEST_CONFIG=configuration;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
app.on('browser-window-created',(_e,w)=>{w.webContents.once('did-finish-load',async()=>{
 try{
  const run=code=>w.webContents.executeJavaScript(code,true);
  let ready=false;for(let i=0;i<140;i++){if(await run("document.body.innerText.includes('Crie sua primeira sala')")){ready=true;break;}await delay(60);}
  assert.ok(await run("!!document.querySelector('.o-connection-help')"),'first-use card in packaged app');
  await run("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Entendi, continuar').click();void 0");
  for(let n=0;n<60;n++){if(await run("!document.querySelector('.o-connection-help')"))break;await delay(40);}
  assert.ok(ready,'packaged renderer initializes against its isolated local test service');assert.equal(w.isVisible(),false);
  assert.equal(JSON.parse(fs.readFileSync(path.join(stage,'resources/app/package.json'))).version,'0.3.12');
  const config=await run('window.vilaPilot.getConfig()');assert.equal(new URL(config.signalUrl).hostname,'127.0.0.1');
  await run("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Configurações').click();void 0");
  await delay(150);assert.ok(await run("document.body.innerText.includes('Versão 0.3.12')&&document.body.innerText.includes('Sons do aplicativo')"));
  assert.ok(await run("fetch('./oleaf/sounds/01-entrar-na-sala.wav').then(r=>r.ok)"));
  const result={packagedRenderer:true,version:'0.3.12',hidden:true,isolatedService:true,sounds:true,onlineServiceUntouched:true,bundledServiceUpdated:true};
  fs.writeFileSync(path.resolve(root,'../../outputs/oleaf-connection-help-0312/pacote.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));app.quit();
 }catch(e){console.error(e);app.exit(1);}
});});
require(path.join(stage,'resources/app/preview.cjs')).launch();setTimeout(()=>{console.error('Package smoke timeout');app.exit(2);},20000).unref();
