'use strict';
function registerDirectIPC(ipcMain,getWindow,getPageUrl,runtime){
  function owner(event){
    const window=getWindow();
    if(!runtime||!window||window.isDestroyed()||event.sender!==window.webContents||event.senderFrame!==window.webContents.mainFrame||event.senderFrame.url!==getPageUrl())
      throw new Error('Origem não autorizada.');
  }
  ipcMain.handle('oleaf:direct:invite',async(event,grant)=>{owner(event);return runtime.makeInvite(grant);});
  ipcMain.handle('oleaf:direct:connect',async(event,text)=>{owner(event);
    if(typeof text!=='string'||text.length>8192)throw new Error('Convite inválido.');
    return runtime.connectInvite(text);
  });
  ipcMain.handle('oleaf:direct:disconnect',async(event,key)=>{owner(event);
    if(typeof key!=='string'||key.length>256)throw new Error('Conexão inválida.');
    return runtime.disconnectInvite(key);
  });
  for(const [channel,method] of [['oleaf:direct:prepare','prepareSuccession'],['oleaf:direct:activate','activateSuccession'],['oleaf:direct:release','releaseSuccession']])
    ipcMain.handle(channel,async(event,payload)=>{owner(event);
      if(!payload||typeof payload!=='object'||JSON.stringify(payload).length>2*1024*1024)throw new Error('Dados de continuidade inválidos.');
      return runtime[method](payload);
    });
}
module.exports={registerDirectIPC};
