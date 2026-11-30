'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto');
const {createRoomImageSourceStore}=require('./room-image-sources.cjs');
const png=Buffer.from([137,80,78,71,13,10,26,10]);
const image=(id=0,bytes=16)=>'data:image/png;base64,'+Buffer.concat([png,Buffer.alloc(bytes,id)]).toString('base64');
const framing={x:0.25,y:0.75,zoom:2};
function setup(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-image-sources-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return {dir,file:path.join(dir,'room-image-sources-v1.json')};}
test('persists sources by crop hash across restart and returns independent values',t=>{
  const {dir,file}=setup(t),crop=image(1),source=image(2),store=createRoomImageSourceStore(dir);
  assert.equal(store.read(crop),null);store.save({crop,source,framing});
  const saved=JSON.parse(fs.readFileSync(file,'utf8'));
  assert.equal(saved.records[0].hash,createHash('sha256').update(crop).digest('hex'));
  assert.equal(fs.readFileSync(file,'utf8').includes(crop),false);
  const restarted=createRoomImageSourceStore(dir);assert.deepEqual(restarted.read(crop),{source,framing});
  restarted.read(crop).framing.x=1;assert.equal(restarted.read(crop).framing.x,framing.x);
  assert.equal(restarted.read(image(3)),null);
});
test('rejects invalid image signatures, oversized images and invalid framing before writing',t=>{
  const {dir,file}=setup(t),store=createRoomImageSourceStore(dir),valid={crop:image(1),source:image(2),framing};
  const invalid=['https://example.com/image.png','__proto__','data:image/svg+xml;base64,PHN2Zz4=', 'data:image/jpeg;base64,'+png.toString('base64'),'data:image/png;base64,@@@@'];
  for(const value of invalid){assert.throws(()=>store.save({...valid,crop:value}),/inválid/);assert.throws(()=>store.save({...valid,source:value}),/inválid/);assert.equal(store.read(value),null);}
  assert.throws(()=>store.save({...valid,source:image(2,400000)}),/inválid/);
  assert.throws(()=>store.save({...valid,crop:image(2,58000)}),/inválid/);
  for(const value of [{...framing,x:-0.1},{...framing,y:1.1},{...framing,zoom:0.99},{...framing,zoom:4.01},{...framing,x:NaN},{...framing,y:Infinity},null])assert.throws(()=>store.save({...valid,framing:value}),/inválid/);
  assert.equal(fs.existsSync(file),false);
});
test('supports JPEG and WebP sources with matching signatures',t=>{
  const {dir}=setup(t),store=createRoomImageSourceStore(dir);
  for(const source of ['data:image/jpeg;base64,'+Buffer.from([255,216,255,224]).toString('base64'),'data:image/webp;base64,'+Buffer.from('RIFF1234WEBP').toString('base64')]){store.save({crop:image(),source,framing});assert.equal(store.read(image()).source,source);}
});
test('evicts oldest entries at the record bound and refreshes updated entries',t=>{
  const {dir,file}=setup(t),store=createRoomImageSourceStore(dir);
  for(let id=0;id<64;id++)store.save({crop:image(id),source:image(250),framing});
  store.save({crop:image(0),source:image(251),framing});store.save({crop:image(64),source:image(250),framing});
  assert.equal(store.read(image(1)),null);assert.ok(store.read(image(0)));assert.ok(store.read(image(64)));
  assert.equal(JSON.parse(fs.readFileSync(file)).records.length,64);
});
test('evicts oldest entries to stay within the serialized byte bound',t=>{
  const {dir,file}=setup(t),source=image(250,390000),records=[];
  for(let id=0;id<24;id++)records.push({hash:createHash('sha256').update(image(id)).digest('hex'),source,framing});
  fs.writeFileSync(file,JSON.stringify({version:1,records}));
  const store=createRoomImageSourceStore(dir);store.save({crop:image(24),source,framing});
  assert.ok(fs.statSync(file).size<=12*1024*1024);assert.equal(store.read(image(0)),null);assert.ok(store.read(image(24)));
});
test('preserves corrupt or oversized cache files and rejects writes without blocking reads',t=>{
  const {dir,file}=setup(t);
  for(const text of ['{broken',JSON.stringify({version:1,records:[{hash:'__proto__',source:image(),framing}]}),' '.repeat(12*1024*1024+1)]){
    fs.writeFileSync(file,text);const store=createRoomImageSourceStore(dir);
    assert.equal(store.read(image()),null);assert.throws(()=>store.save({crop:image(),source:image(1),framing}),/preservad/);assert.equal(fs.readFileSync(file,'utf8'),text);
  }
});
test('failed atomic replacement preserves previous disk and memory values',t=>{
  const {dir,file}=setup(t),store=createRoomImageSourceStore(dir),crop=image();store.save({crop,source:image(1),framing});
  const before=fs.readFileSync(file,'utf8'),rename=t.mock.method(fs,'renameSync',()=>{throw Error('disk failure');});
  assert.throws(()=>store.save({crop,source:image(2),framing}),/disk failure/);rename.mock.restore();
  assert.equal(fs.readFileSync(file,'utf8'),before);assert.equal(store.read(crop).source,image(1));assert.deepEqual(fs.readdirSync(dir),['room-image-sources-v1.json']);
});
test('native runtime source methods persist locally without changing room checkpoints',async t=>{
  const {startDirectRuntime}=require('./direct-runtime.cjs'),{dir,file}=setup(t);
  let runtime=await startDirectRuntime({profilePath:dir,host:'127.0.0.1'});
  t.after(async()=>runtime.close());
  const crop=image(1),source=image(2);
  await runtime.saveImageSource({crop,source,framing});assert.deepEqual(await runtime.readImageSource(crop),{source,framing});
  assert.deepEqual(runtime.listSavedRooms(),[]);
  await runtime.close();runtime=await startDirectRuntime({profilePath:dir,host:'127.0.0.1'});
  assert.deepEqual(await runtime.readImageSource(crop),{source,framing});
  for(const name of fs.readdirSync(dir).filter(name=>name.endsWith('.json')&&name!==path.basename(file)))assert.equal(fs.readFileSync(path.join(dir,name),'utf8').includes(source),false);
});
