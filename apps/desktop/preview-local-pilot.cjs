'use strict';
async function startLocalPilot(config, create, storagePath) {
 if(!config?.localOnly)return {config,close:async()=>{}};
 create??=require('./preview-pilot.cjs').createPilotServer;
 const server=create({storagePath,accessKey:config.accessKey,host:'127.0.0.1',port:0,iceServers:[{urls:'stun:127.0.0.1:9'}]});
 try{
  const {url}=await server.start();
  return {config:Object.freeze({...config,signalUrl:url.replace('http:','ws:')+'/signal',profileScope:config.profileScope??config.signalUrl}),close:()=>server.close()};
 }catch(error){await server.close().catch(()=>{});throw error;}
}
module.exports={startLocalPilot};

