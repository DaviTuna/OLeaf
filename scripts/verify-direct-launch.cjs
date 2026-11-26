'use strict';
const {app,BrowserWindow,ipcMain}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-direct-launch-'));
process.env.OLEAF_TEST_HEADLESS='1';process.env.OLEAF_TEST_PROFILE=temporary;delete process.env.OLEAF_TEST_CONFIG;
const appRoot=process.env.OLEAF_DIRECT_APP_ROOT?path.resolve(process.env.OLEAF_DIRECT_APP_ROOT):path.resolve(__dirname,'../apps/desktop');
ipcMain.handle('oleaf:tray:status',()=>{}); // Native tray is intentionally absent in headless smoke tests.
require(path.join(appRoot,'preview.cjs')).launch();
(async()=>{
 try{
  await app.whenReady();let window,config;
  for(let n=0;n<150;n++){
   window=BrowserWindow.getAllWindows()[0];
   if(window&&!window.webContents.isLoading()&&window.webContents.getURL().endsWith('/preview.html')){
    config=await window.webContents.executeJavaScript('window.vilaPilot?.getConfig()');if(config)break;
   }
   await new Promise(r=>setTimeout(r,100));
  }
  assert.equal(config?.direct,true);assert.match(config.signalUrl,/^ws:\/\/127\.0\.0\.1:\d+\/signal$/);
  assert.equal(config.profileScope,'oleaf.direct.local');assert.ok(fs.existsSync(path.join(temporary,'direct-identity-v1.json')));
  assert.ok(await window.webContents.executeJavaScript(`!!window.oleafDirect&&document.body.innerText.includes('OLeaf')`));
  console.log(JSON.stringify({actualDefaultLaunch:true,direct:true,legacyConfigRequired:false,isolatedProfile:true}));app.quit();
 }catch(error){console.error(error);app.exit(1);}
})();
