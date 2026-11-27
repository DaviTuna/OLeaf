'use strict';
const http=require('node:http');
const {Duplex}=require('node:stream');
const {randomBytes,timingSafeEqual}=require('node:crypto');
const {once}=require('node:events');
const {WebSocket,WebSocketServer}=require('ws');

const limit=2*1024*1024,chunkSize=32*1024;
const validId=id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id);
function metadata(value){
  if(!value||value.v!==1)return;
  if(value.kind==='identity')return {v:1,kind:'identity'};
  if(value.kind==='room'&&typeof value.code==='string'&&/^[A-HJ-NP-Z2-9]{8}$/.test(value.code))return {v:1,kind:'room',code:value.code};
}
function failure(reason){return Object.assign(new Error(reason==='peer-unavailable'?'[peer-unavailable] Ninguém está disponível nesse código.':'O encontro P2P não ficou disponível. Tente novamente.'),{code:reason==='peer-unavailable'?'PEER_UNAVAILABLE':reason==='timeout'?'PEER_TIMEOUT':'PEER_NETWORK'});}

/** Opaque TLS streams only. The capability is exposed solely to the trusted app renderer. */
function createPeerTunnel({accept}){
  const key=randomBytes(32).toString('base64url'),streams=new Map();
  let browser,starting,server,wss,stopped=false;
  function send(frame){
    if(!browser||browser.readyState!==WebSocket.OPEN||browser.bufferedAmount>limit)return false;
    browser.send(JSON.stringify(frame));return true;
  }
  function closeStream(id,error,notify=true){
    const entry=streams.get(id);if(!entry)return;
    streams.delete(id);clearTimeout(entry.timer);clearTimeout(entry.idle);entry.cleanup?.();
    if(notify)send({op:'end',id});
    entry.reject?.(error??failure('network'));entry.socket.destroy(error);
  }
  function add(id,ready){
    if(streams.size>=64||streams.has(id))throw failure('network');
    const socket=new Duplex({highWaterMark:64*1024,allowHalfOpen:false,
      read(){},write(data,_encoding,callback){
        const item=streams.get(id);
        if(!item?.ready||socket.writableLength>limit)return callback(failure('network'));
        item.idle?.refresh();
        for(let offset=0;offset<data.length;offset+=chunkSize)if(!send({op:'data',id,data:data.subarray(offset,offset+chunkSize).toString('base64')}))return callback(failure('network'));
        callback();
      },final(callback){send({op:'end',id});callback();},
      destroy(error,callback){const entry=streams.get(id);if(entry){streams.delete(id);clearTimeout(entry.timer);clearTimeout(entry.idle);entry.cleanup?.();entry.reject?.(error??failure('network'));send({op:'end',id});}callback(error);},
    });
    socket.on('error',()=>{});
    const entry={socket,ready};entry.idle=setTimeout(()=>closeStream(id,failure('timeout')),60_000);entry.idle.unref();streams.set(id,entry);return entry;
  }
  function disconnect(){
    browser=undefined;
    for(const id of [...streams.keys()])closeStream(id,failure('network'),false);
  }
  function attach(ws){
    ws.on('error',()=>{});let authenticated=false;
    const authTimer=setTimeout(()=>ws.terminate(),3000);
    ws.on('message',(raw,binary)=>{
      try{
        if(binary)throw Error();
        const frame=JSON.parse(raw);
        if(!authenticated){
          if(frame.op!=='hello'||typeof frame.key!=='string'||Buffer.byteLength(frame.key)!==Buffer.byteLength(key)||!timingSafeEqual(Buffer.from(frame.key),Buffer.from(key))||browser)throw Error();
          authenticated=true;clearTimeout(authTimer);browser=ws;send({op:'welcome'});return;
        }
        if(!validId(frame.id))throw Error();
        if(frame.op==='accept'){
          const meta=metadata(frame.metadata);if(!meta)throw Error();
          const entry=add(frame.id,true);
          if(accept(meta,entry.socket)!==true){closeStream(frame.id);return;}
          send({op:'ready',id:frame.id});return;
        }
        const item=streams.get(frame.id);if(!item)return;
        item.idle?.refresh();
        if(frame.op==='ready'){if(!item.ready){item.ready=true;clearTimeout(item.timer);item.cleanup?.();item.cleanup=undefined;item.resolve?.(item.socket);item.reject=undefined;item.resolve=undefined;}return;}
        if(frame.op==='end'){closeStream(frame.id,failure(frame.reason),false);return;}
        if(frame.op!=='data'||!item.ready||typeof frame.data!=='string'||frame.data.length>Math.ceil(chunkSize/3)*4||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(frame.data))throw Error();
        const data=Buffer.from(frame.data,'base64');
        const buffered=[...streams.values()].reduce((sum,entry)=>sum+entry.socket.readableLength+entry.socket.writableLength,0);
        if(data.length>chunkSize||buffered+data.length>limit){closeStream(frame.id,failure('network'));return;}
        item.socket.push(data);
      }catch{ws.terminate();}
    });
    ws.once('close',()=>{clearTimeout(authTimer);if(browser===ws)disconnect();});
  }
  async function info(){
    if(stopped)throw failure('network');
    starting??=(async()=>{
      server=http.createServer((_req,res)=>res.writeHead(404).end());
      wss=new WebSocketServer({noServer:true,maxPayload:128*1024,perMessageDeflate:false});
      server.on('upgrade',(req,socket,head)=>{
        if(req.url!=='/peer-tunnel'||req.headers.host!=='127.0.0.1:'+server.address().port||(req.headers.origin&&!/^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/.test(req.headers.origin))||wss.clients.size>=2){socket.destroy();return;}
        wss.handleUpgrade(req,socket,head,attach);
      });
      const ready=once(server,'listening');server.listen(0,'127.0.0.1');await ready;
      return {url:'ws://127.0.0.1:'+server.address().port+'/peer-tunnel',key};
    })();return starting;
  }
  async function dial(peerId,rawMetadata,timeout=12000,signal){
    if(stopped||!browser||!/^(?:oleaf-v1-node-[a-f0-9]{64}|oleaf-v1-room-[A-HJ-NP-Z2-9]{8})$/.test(peerId))throw failure('network');
    signal?.throwIfAborted();const meta=metadata(rawMetadata);if(!meta)throw failure('network');
    const id=randomBytes(16).toString('hex'),entry=add(id,false);
    return new Promise((resolve,reject)=>{
      entry.resolve=resolve;entry.reject=reject;
      entry.timer=setTimeout(()=>closeStream(id,failure('timeout')),Math.min(30000,Math.max(1,timeout)));
      if(signal){const abort=()=>closeStream(id,signal.reason??failure('network'));signal.addEventListener('abort',abort,{once:true});entry.cleanup=()=>signal.removeEventListener('abort',abort);}
      if(!send({op:'dial',id,peerId,metadata:meta}))closeStream(id,failure('network'));
    });
  }
  return {info,dial,get active(){return !!browser;},get size(){return streams.size;},async close(){stopped=true;browser?.terminate();disconnect();if(starting)await starting;for(const ws of wss?.clients??[])ws.terminate();wss?.close();if(server?.listening)await new Promise(resolve=>server.close(resolve));}};
}
module.exports={createPeerTunnel};
