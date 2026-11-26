export const checkpoint=()=>({v:1,roomId:'room',term:0,revision:1,coordinatorId:'host',ownerTokenHash:'a'.repeat(64),stateId:'b'.repeat(64),
 room:{id:'room',code:'ABCDEFGH',ownerId:'host',name:'Sala teste',description:'',kind:'screen',capacity:6,createdAt:1,updatedAt:1},
 grant:{roomId:'room',code:'ABCDEFGH',token:'c'.repeat(43),expiresAt:Date.now()+86400000},
 members:[{identity:{id:'next',name:'Amigo',initials:'AM',color:'gold'},connectionId:'epoch',tokenHash:'d'.repeat(64),media:{sharing:true,streamId:'screen'}}],
 candidates:[{peerId:'next',invitation:'OLEAF1.test'}],successorId:'next'});
