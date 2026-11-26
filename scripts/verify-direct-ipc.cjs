const {test}=require('node:test');const assert=require('node:assert/strict');
const {registerDirectIPC}=require('../apps/desktop/preview-direct-ipc.cjs');
test('only exact owner frame may open direct listeners or connect invitations',async()=>{
 const handlers=new Map(),frame={url:'http://127.0.0.1:1472/preview.html'},contents={mainFrame:frame};
 const owner={webContents:contents,isDestroyed:()=>false},calls=[];
 registerDirectIPC({handle:(n,f)=>handlers.set(n,f)},()=>owner,()=>frame.url,{makeInvite:async x=>{calls.push(x);return 'invite'},connectInvite:async x=>{calls.push(x);return 'connected'},disconnectInvite:async x=>{calls.push(x);}});
 const good={sender:contents,senderFrame:frame};
 for(const event of [{...good,sender:{}},{...good,senderFrame:{url:frame.url}},{...good,senderFrame:{url:'about:blank'}}]){
  await assert.rejects(handlers.get('oleaf:direct:invite')(event,{}),/autorizada/);
  await assert.rejects(handlers.get('oleaf:direct:connect')(event,'OLEAF1.x'),/autorizada/);
  await assert.rejects(handlers.get('oleaf:direct:disconnect')(event,'secret'),/autorizada/);
 }
 assert.equal(calls.length,0);assert.equal(await handlers.get('oleaf:direct:invite')(good,{}),'invite');
 await assert.rejects(handlers.get('oleaf:direct:connect')(good,'x'.repeat(8193)),/inválido/);
 await handlers.get('oleaf:direct:disconnect')(good,'only-this-route');assert.equal(calls.at(-1),'only-this-route');
});
