'use strict';
function boundedRoomMutation(payload){
  if(!payload)return false;
  const bytes=Buffer.byteLength(JSON.stringify(payload));
  if(bytes>640*1024)return false;
  const visual=payload.input?.visual;
  let imageBytes=0;
  for(const [key,limit]of [["image",44000],["banner",524328]]){
    const data=visual?.[key];
    if(typeof data==="string"&&data.length<=limit&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(data))imageBytes+=data.length;
  }
  return bytes-imageBytes<=128*1024;
}
function registerDirectIPC(ipcMain,getWindow,getPageUrl,runtime){
  function owner(event){
    const window=getWindow();
    if(!runtime||!window||window.isDestroyed()||event.sender!==window.webContents||event.senderFrame!==window.webContents.mainFrame||event.senderFrame.url!==getPageUrl())
      throw new Error('Origem não autorizada.');
  }
  ipcMain.handle('oleaf:direct:invite',async(event,grant)=>{owner(event);return runtime.makeInvite(grant);});
  ipcMain.handle('oleaf:direct:saved',async event=>{owner(event);return runtime.listSavedRooms();});
  ipcMain.handle('oleaf:direct:image-source-read',async(event,crop)=>{owner(event);
    if(typeof crop!=='string'||crop.length>77000)throw Error('Imagem inválida.');
    return runtime.readImageSource(crop);
  });
  ipcMain.handle('oleaf:direct:image-source-write',async(event,payload)=>{owner(event);
    if(!payload||typeof payload!=='object'||typeof payload.crop!=='string'||payload.crop.length>77000||typeof payload.source!=='string'||payload.source.length>512*1024||Buffer.byteLength(JSON.stringify(payload))>640*1024)throw Error('Imagem inválida.');
    return runtime.saveImageSource(payload);
  });
  ipcMain.handle('oleaf:direct:internet-info',async event=>{owner(event);return runtime.internetInfo();});
  ipcMain.handle('oleaf:direct:internet-connect',async(event,payload)=>{owner(event);if(!payload||typeof payload.code!=='string'||payload.code.length!==8||(payload.roomId!==undefined&&(typeof payload.roomId!=='string'||payload.roomId.length>64)))throw Error('Código inválido.');return runtime.connectInternet(payload);});
  ipcMain.handle('oleaf:direct:resume-local',async(event,id)=>{owner(event);if(typeof id!=='string'||id.length>64)throw Error('Sala inválida.');return runtime.resumeLocalRoom(id);});
  ipcMain.handle('oleaf:direct:resume-existing',async(event,id)=>{owner(event);if(typeof id!=='string'||!id||id.length>64)throw Error('Sala inválida.');return runtime.resumeExistingRoom(id);});
  ipcMain.handle('oleaf:direct:migrate',async(event,proofs)=>{owner(event);return runtime.migrateLegacy(proofs);});
  ipcMain.handle('oleaf:direct:authorize',async(event,payload)=>{owner(event);if(!boundedRoomMutation(payload))throw Error('Alteração inválida.');return runtime.authorizeRoomMutation(payload);});
  ipcMain.handle('oleaf:direct:update-saved',async(event,payload)=>{owner(event);if(typeof payload?.roomId!=='string'||payload.roomId.length>64||!boundedRoomMutation(payload))throw Error('Alteração inválida.');return runtime.updateSavedRoom(payload);});
  ipcMain.handle('oleaf:direct:resume',async(event,id)=>{owner(event);if(typeof id!=='string'||id.length>64)throw Error('Sala inválida.');return runtime.resumeSavedRoom(id);});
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
