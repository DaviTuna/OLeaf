import {useRef,useState,type MouseEvent} from "react";
import {Pencil,Upload,Grid2X2,Trash2,Palette,Check,Image as ImageIcon} from "lucide-react";
import type {RoomKind} from "./rooms";
import {roomIcon} from "./room-icons";
import {RoomVisual} from "./RoomVisual";
import {roomAccentStyle,type RoomVisualData} from "./room-personalization";
import {CursorMenu} from "./CursorMenu";
import {ColorPicker} from "./ColorPicker";

async function thumbnail(file:File,width:number,height:number,max:number) {
  if (!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5*1024*1024) throw Error("Escolha JPEG, PNG ou WebP de até 5 MB.");
  const url=URL.createObjectURL(file);
  try {
    const image=new Image();image.src=url;await image.decode();
    if(image.naturalWidth*image.naturalHeight>32000000)throw Error("Use uma imagem de até 32 megapixels.");
    const c=document.createElement("canvas");c.width=width;c.height=height;
    const ctx=c.getContext("2d");if(!ctx)throw Error("Não foi possível preparar a imagem.");
    const scale=Math.max(width/image.naturalWidth,height/image.naturalHeight);
    ctx.drawImage(image,(width-image.naturalWidth*scale)/2,(height-image.naturalHeight*scale)/2,image.naturalWidth*scale,image.naturalHeight*scale);
    for(const quality of [.85,.7,.55,.4,.25]) {
      const data=c.toDataURL("image/webp",quality);
      if(data.length<=max)return data;
    }
    throw Error("Não foi possível reduzir esta imagem. Escolha uma imagem mais simples.");
  } finally {URL.revokeObjectURL(url);}
}
const colors=[['Vermelho','#F0525A'],['Azul','#528DFF'],['Roxo','#AD82F4'],['Ciano','#20BCB5'],['Verde','#7ED491'],['Amarelo','#F0CB58']];
export function RoomVisualEditor({kind,value,onChange,disabled,onPending}:{kind:RoomKind;value:RoomVisualData;onChange(value:RoomVisualData):void;disabled:boolean;onPending(value:boolean):void}) {
  const [menu,setMenu]=useState<{kind:'image'|'banner'|'icons';point:{x:number;y:number};opener:HTMLButtonElement}|null>(null);
  const [error,setError]=useState('');
  const [custom,setCustom]=useState<{color:string;anchor:HTMLButtonElement}|null>(null);
  const upload=useRef<HTMLInputElement>(null),mode=useRef<'image'|'banner'>('image'),latest=useRef(value);latest.current=value;
  function open(which:'image'|'banner',e:MouseEvent<HTMLButtonElement>) {
    const rect=e.currentTarget.getBoundingClientRect();
    setMenu({kind:which,point:e.detail?{x:e.clientX,y:e.clientY}:{x:rect.left,y:rect.bottom},opener:e.currentTarget});
  }
  function remove(key:'image'|'banner') {
    const next={...value};next[key]=null;delete next[key==='image'?'imageId':'bannerId'];if(key==='image')delete next.icon;
    onChange(next);
  }
  return <div className="of-editor" style={roomAccentStyle(value)}>
    <span className="of-editor-label">Imagem da sala</span>
    <div className="of-edit-head">
      <button type="button" className="of-edit-banner" disabled={disabled} aria-label="Editar banner" onClick={e=>open('banner',e)}>
        {value.banner?<img className="of-banner" src={value.banner} alt=""/>:<span className="of-banner-placeholder"><ImageIcon size={19}/>Banner da sala</span>}
        <Pencil size={15}/>
      </button>
      <button type="button" className="of-edit-image" disabled={disabled} aria-label="Editar ícone" onClick={e=>open('image',e)}>
        <RoomVisual kind={kind} visual={value}/><Pencil size={15}/>
      </button>
      <span className="of-icon-caption">Ícone</span>
    </div>
    {menu&&<CursorMenu key={menu.kind} point={menu.point} opener={menu.opener} label={menu.kind==='banner'?'Editar banner da sala':'Editar ícone da sala'} onClose={()=>setMenu(null)}>
      <small className="of-menu-title">{menu.kind==='banner'?'Banner da sala':'Ícone da sala'}</small>
      {menu.kind==='icons'?([['screen','Monitor'],['cinema','Filme'],['focus','Café']] as const).map(([id,label])=>{const Icon=roomIcon(id);return <button type="button" role="menuitem" key={id} onClick={()=>{onChange({...value,icon:id,image:null,imageId:undefined})}}><Icon size={16}/>{label}</button>}):<>
        <button type="button" role="menuitem" onClick={()=>{mode.current=menu.kind as 'image'|'banner';upload.current?.click()}}><Upload size={16}/>{menu.kind==='banner'?(value.banner?'Trocar banner':'Enviar banner'):'Enviar imagem'}</button>
        {menu.kind==='image'&&<button type="button" role="menuitem" data-menu-stay onClick={()=>setMenu({...menu,kind:'icons'})}><Grid2X2 size={16}/>Escolher ícone</button>}
        <button type="button" role="menuitem" className="danger" onClick={()=>remove(menu.kind as 'image'|'banner')}><Trash2 size={16}/>Remover {menu.kind==='banner'?'banner':'ícone'}</button>
      </>}
    </CursorMenu>}
    <input hidden type="file" ref={upload} accept="image/jpeg,image/png,image/webp" onChange={async e=>{
      const file=e.target.files?.[0];e.target.value='';if(!file)return;
      const key=mode.current;onPending(true);setError('');
      try {const data=await thumbnail(file,key==='image'?96:720,key==='image'?96:200,key==='image'?44000:76500);onChange({...latest.current,[key]:data,[key==='image'?'imageId':'bannerId']:undefined});}
      catch(reason){setError(reason instanceof Error?reason.message:'Não foi possível abrir a imagem.');}
      finally{onPending(false);}
    }}/>
    <div className="of-room-colors"><span className="of-editor-label">Cor da sala</span><div role="group" aria-label="Cor da sala">
      {colors.map(([name,color])=><button type="button" className="of-room-swatch" key={name} disabled={disabled} style={{backgroundColor:color}} aria-label={'Cor da sala: '+name} aria-pressed={(value.color??'#F0525A').toUpperCase()===color} onClick={()=>onChange({...value,color})}>{(value.color??'#F0525A').toUpperCase()===color&&<Check size={15}/>}</button>)}
      <button type="button" className="of-custom-swatch" disabled={disabled} aria-label="Cor personalizada da sala" aria-expanded={!!custom} onClick={e=>setCustom({color:value.color??'#F0525A',anchor:e.currentTarget})}><Palette size={17}/></button>
    </div></div>
    {custom&&<ColorPicker color={value.color??'#F0525A'} anchor={custom.anchor} onPreview={color=>onChange({...latest.current,color})} onSave={()=>setCustom(null)} onCancel={()=>{onChange({...latest.current,color:custom.color});custom.anchor.focus();setCustom(null)}}/>}
    {error&&<small role="alert" className="v-field-error">{error}</small>}
  </div>;
}
