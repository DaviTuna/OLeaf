'use strict';
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {atomic}=require('./peer-store.cjs');
const maxSource=512*1024,maxCrop=77000,maxRecords=64,maxBytes=12*1024*1024;
const invalid=()=>new Error('Imagem ou enquadramento inválido.');
function validImage(value,limit){
  if(typeof value!=='string'||value.length>limit)return false;
  const match=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if(!match||match[2].length%4!==0)return false;
  const bytes=Buffer.from(match[2],'base64');
  if(bytes.toString('base64')!==match[2])return false;
  if(match[1]==='jpeg')return bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
  if(match[1]==='png')return bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  return bytes.length>=12&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
}
function validFraming(value){
  return !!value&&typeof value==='object'&&['x','y','zoom'].every(key=>typeof value[key]==='number'&&Number.isFinite(value[key]))
    &&value.x>=0&&value.x<=1&&value.y>=0&&value.y<=1&&value.zoom>=1&&value.zoom<=4;
}
const hash=crop=>createHash('sha256').update(crop).digest('hex');
const imageSource=record=>({source:record.source,framing:{x:record.framing.x,y:record.framing.y,zoom:record.framing.zoom}});
function createRoomImageSourceStore(profile){
  const file=path.join(profile,'room-image-sources-v1.json');let records=[],loadError;
  try{
    if(fs.statSync(file).size>maxBytes)throw invalid();
    const saved=JSON.parse(fs.readFileSync(file,'utf8'));
    if(saved?.version!==1||!Array.isArray(saved.records)||saved.records.length>maxRecords)throw invalid();
    const seen=new Set();
    for(const record of saved.records){
      if(!record||typeof record.hash!=='string'||!/^[a-f0-9]{64}$/.test(record.hash)||seen.has(record.hash)||!validImage(record.source,maxSource)||!validFraming(record.framing))throw invalid();
      seen.add(record.hash);
    }
    records=saved.records.map(record=>({hash:record.hash,...imageSource(record)}));
  }catch(error){if(error.code!=='ENOENT')loadError=new Error('O cache local de imagens está inválido ou indisponível. O arquivo foi preservado.',{cause:error});}
  return {
    read(crop){
      if(loadError||!validImage(crop,maxCrop))return null;
      const key=hash(crop),record=records.find(record=>record.hash===key);return record?imageSource(record):null;
    },
    save(input){
      // A cache miss is recoverable; replacing unreadable user data is not.
      if(loadError)throw loadError;
      if(!input||!validImage(input.crop,maxCrop)||!validImage(input.source,maxSource)||!validFraming(input.framing))throw invalid();
      const key=hash(input.crop),next=records.filter(record=>record.hash!==key);
      next.push({hash:key,...imageSource(input)});
      while(next.length>maxRecords||Buffer.byteLength(JSON.stringify({version:1,records:next}))>maxBytes)next.shift();
      atomic(file,{version:1,records:next});records=next;
    },
  };
}
module.exports={createRoomImageSourceStore};
