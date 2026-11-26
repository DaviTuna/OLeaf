const { existsSync, readFileSync, statSync } = require('node:fs');
const path = require('node:path');
function readConfigValue(file) {
  if (!existsSync(file)) return undefined;
  if (statSync(file).size > 8192) throw new Error('Configuração de conexão muito grande.');
  return JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}
function normalizePilotConfig(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Configuração de conexão inválida.');
  const url = new URL(value.signalUrl);
  if (url.pathname !== '/signal' || url.search || url.hash || url.username || url.password || !(url.protocol === 'wss:' || url.protocol === 'ws:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))) throw new Error('O servidor precisa usar uma conexão segura.');
  if (typeof value.accessKey !== 'string' || value.accessKey.length < 32 || value.accessKey.length > 256) throw new Error('Configuração de acesso inválida.');
  if(value.profileScope!==undefined&&(typeof value.profileScope!=='string'||value.profileScope.length>2048))throw new Error('Perfil de conexao invalido.');
  return Object.freeze({ signalUrl: url.href, accessKey: value.accessKey, ...(value.localOnly===true?{localOnly:true}:{}),...(value.profileScope?{profileScope:value.profileScope}:{}) });
}
function readPilotConfig(file) {
  const value=readConfigValue(file);
  return value===undefined?null:normalizePilotConfig(value);
}
function readConnectionProfile(file) {
  const value=readConfigValue(file);
  if(value===undefined)return null;
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!['signalUrl','accessKey','profileScope'].includes(key)))throw new Error('Perfil de conexão contém campos não permitidos.');
  const config=normalizePilotConfig(value);
  if(new URL(config.signalUrl).protocol!=='wss:')throw new Error('O perfil distribuído precisa usar uma conexão segura WSS.');
  if(config.profileScope && /^oleaf\.direct(?:\.|$)/.test(config.profileScope))throw new Error('O perfil de sinalização não pode usar o escopo reservado das salas diretas.');
  return config;
}
function readStartupPilotConfig({appDirectory,portable,env=process.env,platform=process.platform}) {
  if(env.OLEAF_TEST_HEADLESS==='1')return env.OLEAF_TEST_CONFIG?readPilotConfig(path.resolve(env.OLEAF_TEST_CONFIG)):null;
  return portable?readConnectionProfile(path.resolve(appDirectory,platform==='darwin'?'../oleaf-connection.json':'../../oleaf-connection.json')):null;
}
function registerPilotConfig(ipcMain, getWindow, getPageUrl, config) {
  ipcMain.handle('vila:pilot:config', event => {
    const window = getWindow();
    if (!window || window.isDestroyed() || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== getPageUrl()) throw new Error('Origem não autorizada.');
    return config;
  });
}
module.exports = { readPilotConfig, readConnectionProfile, readStartupPilotConfig, registerPilotConfig };
