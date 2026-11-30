const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {appendPayload}=require('./package-oleaf-offline.cjs');
test('offline installer envelope encodes exact byte boundaries, 16-byte magic and SHA-256',async t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-envelope-test-'));t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));const host=path.join(folder,'host'),payload=path.join(folder,'payload'),out=path.join(folder,'setup');
 fs.writeFileSync(host,Buffer.alloc(2048,0x44));fs.writeFileSync(payload,Buffer.alloc(1025,0x55));await appendPayload(host,payload,out);const bytes=fs.readFileSync(out),trailer=bytes.subarray(-64);
 assert.equal(bytes.length,2048+1025+64);assert.equal(Number(trailer.readBigInt64LE(0)),2048);assert.equal(Number(trailer.readBigInt64LE(8)),1025);assert.equal(trailer.toString('ascii',48),'OLEAF-OFFLINE-1!');assert.equal(trailer.subarray(16,48).toString('hex'),crypto.createHash('sha256').update(fs.readFileSync(payload)).digest('hex'));assert.deepEqual(bytes.subarray(2048,-64),fs.readFileSync(payload));
});
test('normal Windows packaging routes to offline native installer and release workflow retains separate source',()=>{
 const root=path.resolve(__dirname,'..');const entry=fs.readFileSync(path.join(root,'scripts/package-oleaf.cjs'),'utf8');assert.match(entry,/require\('\.\/package-oleaf-offline\.cjs'\)\.main\(\)/);
 const workflow=fs.readFileSync(path.join(root,'.github/workflows/release.yml'),'utf8');assert.match(workflow,/OLeaf-\*-Codigo-fonte\.zip/);
 const app=fs.readFileSync(path.join(root,'installer/windows/Runtime.cs'),'utf8');assert.ok(!/HttpClient|WebClient|HttpWebRequest|System\.Net\b/.test(app));
});
test('explicit unsupported Linux target cannot accidentally build a Windows installer',async()=>{
 process.argv.push('--linux');try{await assert.rejects(require('./package-oleaf-offline.cjs').main(),/Windows x64/);}finally{process.argv.pop();}
});
