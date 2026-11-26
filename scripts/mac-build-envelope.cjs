'use strict';
// Public runners must not expose the configured installer's embedded client
// profile. Only the developer decrypts this envelope before sending the DMG.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {pipeline}=require('node:stream/promises');
const magic=Buffer.from('OLEAFMAC1'),headerSize=magic.length+16+12,tagSize=16;
function key(password,salt) {
  if(typeof password!=='string' || password.length<32) throw new Error('Configure uma senha privada de artefato com pelo menos 32 caracteres.');
  return crypto.scryptSync(password,salt,32);
}
async function transform(mode,input,output,password) {
  if(!['encrypt','decrypt'].includes(mode)) throw new Error('Modo de artefato inválido.');
  if(fs.existsSync(output)) throw new Error('A saída de artefato já existe.');
  const info=fs.lstatSync(input);
  if(!info.isFile()) throw new Error('O artefato deve ser um arquivo regular.');
  const temporary=path.join(path.dirname(output),'.oleaf-envelope-'+crypto.randomUUID());
  try {
    if(mode==='encrypt') {
      const salt=crypto.randomBytes(16),nonce=crypto.randomBytes(12),header=Buffer.concat([magic,salt,nonce]);
      const cipher=crypto.createCipheriv('aes-256-gcm',key(password,salt),nonce);
      cipher.setAAD(header);
      fs.writeFileSync(temporary,header,{flag:'wx',mode:0o600});
      await pipeline(fs.createReadStream(input),cipher,fs.createWriteStream(temporary,{flags:'a'}));
      fs.appendFileSync(temporary,cipher.getAuthTag());
    } else {
      if(info.size<=headerSize+tagSize) throw new Error('Artefato criptografado incompleto.');
      const fd=fs.openSync(input,'r'),header=Buffer.alloc(headerSize),tag=Buffer.alloc(tagSize);
      try {fs.readSync(fd,header,0,header.length,0);fs.readSync(fd,tag,0,tag.length,info.size-tagSize);}
      finally {fs.closeSync(fd);}
      if(!header.subarray(0,magic.length).equals(magic)) throw new Error('Formato de artefato inválido.');
      const decipher=crypto.createDecipheriv('aes-256-gcm',key(password,header.subarray(magic.length,magic.length+16)),header.subarray(magic.length+16));
      decipher.setAAD(header);decipher.setAuthTag(tag);
      await pipeline(fs.createReadStream(input,{start:headerSize,end:info.size-tagSize-1}),decipher,fs.createWriteStream(temporary,{flags:'wx',mode:0o600}));
    }
    fs.linkSync(temporary,output); // Atomic no-overwrite publication after authentication.
    return output;
  } finally {fs.rmSync(temporary,{force:true});}
}
if(require.main===module) {
  const [mode,input,output,passwordFile]=process.argv.slice(2);
  const password=passwordFile?fs.readFileSync(passwordFile,'utf8').trim():process.env.OLEAF_ARTIFACT_PASSWORD;
  transform(mode,input,output,password).catch(error=>{console.error(error.message);process.exitCode=1;});
}
module.exports={transform};
