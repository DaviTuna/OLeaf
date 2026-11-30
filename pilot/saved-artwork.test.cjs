'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {environment}=require('./hosting-fixture.cjs');
const picture=n=>'data:image/png;base64,'+Buffer.from([137,80,78,71,13,10,26,10,n]).toString('base64');
test('restart restores artwork from the newer signed room cache over the older local snapshot',async t=>{
  const env=await environment(t),a=await env.start('owner'),owner=await env.connect(a.config);
  const room=await owner.request('create',{name:'Cached artwork',kind:'screen',join:false,visual:{image:picture(1),banner:picture(2)}});
  const updated=await a.updateSavedRoom({roomId:room.id,input:{name:room.name,kind:'screen',visual:{image:picture(3),banner:picture(4)}}});
  const local=JSON.parse(fs.readFileSync(path.join(env.dir,'owner/direct-rooms-v1.json'),'utf8'));
  assert.notEqual(local.rooms[0].visual.bannerId,updated.visual.bannerId,'fixture must retain the old local snapshot');
  await a.close();
  const restarted=await env.start('owner'),returned=await env.connect(restarted.config);
  const listed=await returned.request('lookup',{code:room.code});
  assert.equal(listed.visual.bannerId,updated.visual.bannerId);
  for(const [key,n]of [['image',3],['banner',4]]){
    assert.equal(await returned.request('roomAsset',{roomId:room.id,assetId:updated.visual[key+'Id']}),picture(n));
  }
  assert.equal(restarted.listSavedRooms()[0].visual.banner,picture(4));
});
