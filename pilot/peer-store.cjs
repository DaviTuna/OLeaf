"use strict";
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const succession=require('./succession.cjs'),authority=require('./room-authority.cjs');
const {decodeInvite}=require('./direct-invite.cjs');
function contactList(old,added,ownerContact){
  const byPin=new Map();
  for(const text of [...old,...added,...(ownerContact?[ownerContact]:[])]){
    const {fingerprint}=decodeInvite(text,{allowExpired:true});
    byPin.set(fingerprint,text);
  }
  const list=[...byPin.values()];
  if(ownerContact){const index=list.indexOf(ownerContact);if(index>=0)list.splice(index,1);list.unshift(ownerContact);}
  return list.slice(0,40);
}
function atomic(file,value){
  fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
  const temp=file+'.'+randomUUID()+'.tmp';
  try{const fd=fs.openSync(temp,'wx',0o600);try{fs.writeFileSync(fd,JSON.stringify(value));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}fs.renameSync(temp,file);}finally{fs.rmSync(temp,{force:true});}
}
function createPeerStore(profile){
  const file=path.join(profile,'peer-rooms-v2.json');let data={version:2,port:0,rooms:{},deleted:{},ownerKeys:{}};
  try{if(fs.statSync(file).size>64*1024*1024)throw Error('Arquivo grande demais');const saved=JSON.parse(fs.readFileSync(file,'utf8'));if(saved.version!==2||!saved.rooms||!saved.deleted||Object.keys(saved.rooms).length>32)throw Error('Formato inválido');
    for(const entry of Object.values(saved.rooms)){succession.checkState(entry.state,entry.proof,{durable:true});if(!Array.isArray(entry.contacts)||entry.contacts.length>40)throw Error('Contatos inválidos');}
    for(const tomb of Object.values(saved.deleted))if(!authority.valid(tomb.record,tomb.record.publicKey))throw Error('Exclusão inválida');
    data={...saved,ownerKeys:saved.ownerKeys??{}};
  }catch(error){if(error.code!=='ENOENT')throw new Error('A cópia local de salas está inválida. O arquivo foi preservado.',{cause:error});}
  const commit=next=>{if(Buffer.byteLength(JSON.stringify(next))>64*1024*1024)throw Error('O armazenamento local de salas atingiu o limite. Os dados anteriores foram preservados.');atomic(file,next);data=next;};
  return {
    get migrationDone(){return data.migrationDone===true;},markMigrated(){commit({...data,migrationDone:true});},
    signOwner(value,create=false){const id=value.roomId??value.room?.id;
      if(!data.ownerKeys[id]&&create)commit({...data,ownerKeys:{...data.ownerKeys,[id]:authority.createKey()}});
      if(!data.ownerKeys[id])throw Error('A chave do dono desta sala não está neste computador.');
      return authority.seal(value,data.ownerKeys[id]);},
    get port(){return data.port;},setPort(port){if(data.port!==port)commit({...data,port});},
    entries:()=>Object.values(data.rooms),deletions:()=>Object.values(data.deleted),get:id=>data.rooms[id],deletion:id=>data.deleted[id],
    certifyKnownMember(id,memberHash){
      const entry=data.rooms[id];
      if(!entry||entry.selfId!==entry.state.room.ownerId||!data.ownerKeys[id])return;
      const member=entry.state.members.find(m=>m.tokenHash===memberHash);
      if(!member?.publicKey||member.admission)return;
      const cert=this.signOwner({action:'admit',roomId:id,memberId:member.identity.id,memberKey:member.publicKey,tokenHash:member.tokenHash});
      return this.admitPath(id,[cert]);
    },
    admitPath(id,path){
      const entry=data.rooms[id],state=entry?.state;
      if(!state||!authority.verifiedPath(path,state.authority?.publicKey,state.room,state.ownerTokenHash))throw Error('Admissão não autorizada.');
      const members=state.members.slice();let changed=false;
      for(const cert of path){
        const index=members.findIndex(m=>m.tokenHash===cert.tokenHash||m.identity.id===cert.memberId||m.publicKey===cert.memberKey);
        if(index>=0){
          const member=members[index];
          if(member.identity.id!==cert.memberId||member.tokenHash!==cert.tokenHash||member.publicKey!==cert.memberKey)throw Error('A identidade admitida mudou.');
          if(!member.admission){members[index]={...member,admission:cert};changed=true;}
        }else{
          if(members.length>=32)throw Error('Limite de participantes atingido.');
          members.push({identity:{id:cert.memberId,name:'Participante',initials:'P',color:'gold'},connectionId:cert.memberId,media:{},tokenHash:cert.tokenHash,publicKey:cert.memberKey,admission:cert});changed=true;
        }
      }
      if(changed){
        const next={...state,members};next.stateId=succession.stateId(next);
        this.remember(next,entry.proof);
      }
      return data.rooms[id];
    },
    remember(state,proof,contacts=[],images={},sourceContact){
      const self=succession.checkState(state,proof,{durable:true}),id=state.roomId,old=data.rooms[id];
      if(old&&self.identity.id!==old.selfId)throw Error('A identidade local da sala mudou.');
      if(!old&&Object.keys(data.rooms).length>=32)throw Error('Limite de 32 salas salvas atingido.');
      if(data.deleted[id])return false;
      if(old&&(old.state.room.ownerId!==state.room.ownerId||old.state.ownerTokenHash!==state.ownerTokenHash))throw Error('A autoridade da sala mudou.');
      if(state.authority&&!authority.valid(state.authority,state.authority.publicKey))throw Error('Assinatura da sala inválida.');
      if(!authority.validAdmissions(state))throw Error('Certificado de admissão inválido.');
      if(state.authority&&authority.canonical(state.authority.room)!==authority.canonical(state.room))throw Error('Os dados da sala não correspondem à assinatura.');
      if(old?.state.authority && (state.authority?.publicKey!==old.state.authority.publicKey||!authority.valid(state.authority,old.state.authority.publicKey)))throw Error('A autoridade da sala mudou.');
      if(old&&state.room.updatedAt<old.state.room.updatedAt)return false;
      if(old&&state.room.updatedAt===old.state.room.updatedAt&&(state.term<old.state.term||(state.term===old.state.term&&state.revision<old.state.revision)))return false;
      const ownerContact=(sourceContact&&state.coordinatorId===state.room.ownerId?sourceContact:undefined)??old?.ownerContact;
      const all=contactList(old?.contacts??[],[...contacts,...state.candidates.map(c=>c.invitation)],ownerContact);
      const filter=(ids,values)=>Object.fromEntries([...new Set(ids.filter(Boolean))].filter(id=>values[id]!==undefined).map(id=>[id,values[id]]));
      const assets=filter([state.room.visual?.imageId,state.room.visual?.bannerId],{...old?.assets,...images.assets});
      const avatars=filter(state.members.map(m=>m.identity.avatarId),{...old?.avatars,...images.avatars});
      const entry=structuredClone({state,proof,selfId:self.identity.id,ownerContact,contacts:all,assets,avatars});
      commit({...data,rooms:{...data.rooms,[id]:entry}});return true;
    },
    remove(record){
      const id=record?.roomId,entry=data.rooms[id],previous=data.deleted[id];
      const pk=entry?.state.authority?.publicKey??previous?.record.publicKey;
      if(!pk||record.action!=='delete'||record.ownerId!==(entry?.state.room.ownerId??previous.record.ownerId)||!authority.valid(record,pk))throw Error('Exclusão de sala não autorizada.');
      if(previous)return false;
      const rooms={...data.rooms},ownerKeys={...data.ownerKeys};delete rooms[id];delete ownerKeys[id];
      commit({...data,rooms,ownerKeys,deleted:{...data.deleted,[id]:{record,claims:entry.state.members.map(m=>({tokenHash:m.tokenHash,publicKey:m.publicKey})),contacts:entry.contacts,proof:entry.proof}}});return true;
    },
    updateContacts(id,contacts){const entry=data.rooms[id];if(entry){const next=contactList(entry.contacts,contacts,entry.ownerContact);if(JSON.stringify(next)!==JSON.stringify(entry.contacts))commit({...data,rooms:{...data.rooms,[id]:{...entry,contacts:next}}});}},
  };
}
module.exports={createPeerStore,atomic};
