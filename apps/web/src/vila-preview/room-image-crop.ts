export type ImageFraming={x:number;y:number;zoom:number};
export type RoomImageSource={source:string;framing:ImageFraming};
export type ImageTarget='image'|'banner';
export const centeredFraming:ImageFraming={x:.5,y:.5,zoom:1};
const clamp=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n));
export function normalizeFraming(value:Partial<ImageFraming>):ImageFraming{
  return {x:Number.isFinite(value.x)?clamp(value.x!,0,1):.5,y:Number.isFinite(value.y)?clamp(value.y!,0,1):.5,
    zoom:Number.isFinite(value.zoom)?clamp(value.zoom!,1,4):1};
}
export function cropLayout(width:number,height:number,vw:number,vh:number,value:ImageFraming){
  if(![width,height,vw,vh].every(n=>Number.isFinite(n)&&n>0))throw Error('Dimensões da imagem inválidas.');
  const frame=normalizeFraming(value),scale=Math.max(vw/width,vh/height)*frame.zoom;
  const drawWidth=width*scale,drawHeight=height*scale,left=-(drawWidth-vw)*frame.x,top=-(drawHeight-vh)*frame.y;
  return {drawWidth,drawHeight,left,top,sx:-left/scale,sy:-top/scale,sw:vw/scale,sh:vh/scale};
}
export function descriptionAllowed(description:string,previous?:string){return description.length<=100||description===previous;}
export async function decodeRoomImage(source:string){
  if(!/^data:image\/(png|jpeg|webp);base64,/.test(source))throw Error('Escolha uma imagem JPEG, PNG ou WebP.');
  const image=new Image();image.src=source;await image.decode();
  if(!image.naturalWidth||image.naturalWidth*image.naturalHeight>32_000_000)throw Error('Use uma imagem de até 32 megapixels.');
  return image;
}
function canvas(width:number,height:number){
  const node=document.createElement('canvas');node.width=width;node.height=height;
  const context=node.getContext('2d');if(!context)throw Error('Não foi possível preparar a imagem.');
  return {node,context};
}
function encoded(node:HTMLCanvasElement,max:number){
  for(const quality of [.88,.76,.64,.5,.36,.24]){
    const data=node.toDataURL('image/webp',quality);if(data.length<=max)return data;
  }
  throw Error('Não foi possível reduzir esta imagem. Escolha uma imagem mais simples.');
}
export function canonicalRoomImageData(raw:string){
  const match=/^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(raw);
  const body=match?.[1];
  if(!body||body.length%4!==0)throw Error('Escolha uma imagem JPEG, PNG ou WebP válida.');
  let header:string;
  try{header=atob(body.slice(0,16));}catch{throw Error('Escolha uma imagem JPEG, PNG ou WebP válida.');}
  const jpeg=header.charCodeAt(0)===255&&header.charCodeAt(1)===216&&header.charCodeAt(2)===255;
  const png=header.startsWith('\x89PNG\r\n\x1a\n');
  const webp=header.startsWith('RIFF')&&header.slice(8,12)==='WEBP';
  const type=jpeg?'jpeg':png?'png':webp?'webp':null;
  if(!type)throw Error('Escolha uma imagem JPEG, PNG ou WebP válida.');
  // File.type can come from a misleading extension. Preserve the original bytes
  // with their actual format, as required by the native source cache.
  return 'data:image/'+type+';base64,'+body;
}
export async function prepareRoomImage(file:File){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024)throw Error('Escolha JPEG, PNG ou WebP de até 5 MB.');
  const raw=canonicalRoomImageData(await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(Error('Não foi possível ler a imagem.'));reader.readAsDataURL(file);}));
  const image=await decodeRoomImage(raw),scale=Math.min(1,2560/Math.max(image.naturalWidth,image.naturalHeight));
  if(scale===1&&raw.length<=512*1024)return raw;
  let width=Math.max(1,Math.round(image.naturalWidth*scale)),height=Math.max(1,Math.round(image.naturalHeight*scale));
  // Preserve the entire optimized image, rather than throwing away its edges on upload.
  for(let attempt=0;attempt<3;attempt++){
    const {node,context}=canvas(width,height);context.drawImage(image,0,0,width,height);
    try{return encoded(node,512*1024);}catch{width=Math.max(1,Math.round(width*.75));height=Math.max(1,Math.round(height*.75));}
  }
  throw Error('Não foi possível preparar a imagem dentro do limite de tamanho.');
}
export async function renderRoomCrop(source:string,target:ImageTarget,framing:ImageFraming){
  const image=await decodeRoomImage(source),width=target==='image'?96:720,height=target==='image'?96:326;
  const rect=cropLayout(image.naturalWidth,image.naturalHeight,width,height,framing),{node,context}=canvas(width,height);
  context.drawImage(image,rect.sx,rect.sy,rect.sw,rect.sh,0,0,width,height);
  // Include the data-URL header while staying below the native 32/56 KiB binary limits.
  return encoded(node,target==='image'?43700:76480);
}
// Browser-only previews have no AppData bridge. Keep a bounded fallback, never room metadata.
const previewSources=new Map<string,RoomImageSource>();
export async function readRoomImageSource(crop:string):Promise<RoomImageSource|null>{
  return window.oleafDirect?.readImageSource?window.oleafDirect.readImageSource(crop):previewSources.get(crop)??null;
}
export async function saveRoomImageSource(crop:string,source:string,framing:ImageFraming){
  if(window.oleafDirect?.saveImageSource){await window.oleafDirect.saveImageSource({crop,source,framing});return;}
  previewSources.delete(crop);previewSources.set(crop,{source,framing});
  while(previewSources.size>16||[...previewSources].reduce((n,[key,value])=>n+key.length+value.source.length,0)>8*1024*1024)previewSources.delete(previewSources.keys().next().value!);
}
