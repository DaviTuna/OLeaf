'use strict';
const https=require('node:https'),{Resolver}=require('node:dns');
function publicLookup(){
 const resolver=new Resolver({timeout:2500,tries:1});resolver.setServers(['1.1.1.1','8.8.8.8']);
 return (hostname,options,callback)=>resolver.resolve4(hostname,(error,addresses)=>{
  if(error||!addresses?.length)return callback(error??Error('DNS unavailable'));
  callback(null,options?.all?addresses.map(address=>({address,family:4})):addresses[0],...(options?.all?[]:[4]));
 });
}
async function readHealth(base){
 const url=new URL('/health',base);if(url.protocol!=='https:'||!url.hostname.endsWith('.trycloudflare.com'))throw Error('Endereco publico invalido.');
 return new Promise((resolve,reject)=>{const request=https.get(url,{lookup:publicLookup(),timeout:5500},response=>{let body='';response.on('data',data=>{body+=data;if(body.length>2048)request.destroy(Error('Resposta grande.'));});response.on('end',()=>{try{const value=JSON.parse(body);if(response.statusCode!==200||value.ok!==true)throw Error('Servidor indisponivel.');resolve(value);}catch(e){reject(e);}});});request.on('error',reject);request.on('timeout',()=>request.destroy(Error('Timeout publico.')));});
}
module.exports={publicLookup,readHealth};
if(require.main===module)readHealth(process.argv[2]).then(value=>console.log(JSON.stringify(value))).catch(()=>{console.log(JSON.stringify({ok:false}));process.exitCode=1;});

