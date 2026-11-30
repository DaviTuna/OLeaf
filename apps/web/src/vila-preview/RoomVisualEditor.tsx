import {useEffect,useRef,useState,type MouseEvent} from "react";
import {Pencil,Upload,Grid2X2,Trash2,Palette,Check,Crop,Image as ImageIcon} from "lucide-react";
import type {RoomKind} from "./rooms";
import {roomIcon} from "./room-icons";
import {RoomVisual} from "./RoomVisual";
import {RoomBanner} from "./RoomBanner";
import {roomAccentStyle,type RoomVisualData} from "./room-personalization";
import {CursorMenu} from "./CursorMenu";
import {ColorPicker} from "./ColorPicker";
import {RoomImageCropper} from './RoomImageCropper';
import {centeredFraming,prepareRoomImage,readRoomImageSource,renderRoomCrop,saveRoomImageSource,type ImageFraming,type ImageTarget} from './room-image-crop';
const colors=[['Vermelho','#F0525A'],['Azul','#528DFF'],['Roxo','#AD82F4'],['Ciano','#20BCB5'],['Verde','#7ED491'],['Amarelo','#F0CB58']];
export function RoomVisualEditor({kind,value,onChange,disabled,onPending}:{kind:RoomKind;value:RoomVisualData;onChange(value:RoomVisualData):void;disabled:boolean;onPending(value:boolean):void}) {
  const [menu,setMenu]=useState<{kind:'image'|'banner'|'icons';point:{x:number;y:number};opener:HTMLButtonElement}|null>(null);
  const [error,setError]=useState('');
  const [reading,setReading]=useState(false);
  const [crop,setCrop]=useState<{source:string;target:ImageTarget;initial:ImageFraming;legacy?:boolean;opener:HTMLElement|null}|null>(null);
  const live=useRef(true);
  useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
  useEffect(()=>{onPending(reading||!!crop);return()=>onPending(false);},[reading,!!crop,onPending]);
  const [custom,setCustom]=useState<{color:string;anchor:HTMLButtonElement}|null>(null);
  const upload=useRef<HTMLInputElement>(null),mode=useRef<'image'|'banner'>('image'),latest=useRef(value);latest.current=value;
  const uploadOpener=useRef<HTMLButtonElement|null>(null);
  const returnFocus=useRef<HTMLElement|null>(null);
  useEffect(()=>{if(!disabled&&!reading&&!crop&&returnFocus.current){returnFocus.current.isConnected&&returnFocus.current.focus({preventScroll:true});returnFocus.current=null;}},[disabled,reading,crop]);
  function open(which:'image'|'banner',e:MouseEvent<HTMLButtonElement>) {
    const rect=e.currentTarget.getBoundingClientRect();
    setMenu({kind:which,point:e.detail?{x:e.clientX,y:e.clientY}:{x:rect.left,y:rect.bottom},opener:e.currentTarget});
  }
  function remove(key:'image'|'banner') {
    const next={...value};next[key]=null;delete next[key==='image'?'imageId':'bannerId'];if(key==='image')delete next.icon;else delete next.bannerFraming;
    onChange(next);
  }
  async function adjust(target:ImageTarget,opener:HTMLElement|null){
    const current=latest.current[target];if(!current)return;
    setMenu(null);setReading(true);setError('');
    try{const full=target==="banner"&&latest.current.bannerFraming;const saved=full?null:await readRoomImageSource(current);if(live.current)setCrop({source:saved?.source??current,target,initial:full||saved?.framing||centeredFraming,legacy:!full&&!saved,opener});}
    catch(reason){if(live.current)setError(reason instanceof Error?reason.message:'Não foi possível abrir a imagem.');}
    finally{if(live.current)setReading(false);}
  }
  return <div className="of-editor" style={roomAccentStyle(value)}>
    <span className="of-editor-label">Imagem da sala</span>
    <div className="of-edit-head">
      <button type="button" className="of-edit-banner" disabled={disabled} aria-label="Editar banner" onClick={e=>open('banner',e)}>
        {value.banner?<RoomBanner className="of-banner" visual={value}/>:<span className="of-banner-placeholder"><ImageIcon size={19}/>Banner da sala</span>}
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
        <button type="button" role="menuitem" onClick={()=>{mode.current=menu.kind as 'image'|'banner';uploadOpener.current=menu.opener;upload.current?.click()}}><Upload size={16}/>{menu.kind==='banner'?(value.banner?'Trocar banner':'Enviar banner'):'Enviar imagem'}</button>
        {value[menu.kind as ImageTarget]&&<button type="button" role="menuitem" onClick={()=>void adjust(menu.kind as ImageTarget,menu.opener)}><Crop size={16}/>Ajustar enquadramento</button>}
        {menu.kind==='image'&&<button type="button" role="menuitem" data-menu-stay onClick={()=>setMenu({...menu,kind:'icons'})}><Grid2X2 size={16}/>Escolher ícone</button>}
        <button type="button" role="menuitem" className="danger" onClick={()=>remove(menu.kind as 'image'|'banner')}><Trash2 size={16}/>Remover {menu.kind==='banner'?'banner':'ícone'}</button>
      </>}
    </CursorMenu>}
    <input hidden type="file" ref={upload} accept="image/jpeg,image/png,image/webp" onChange={async e=>{
      const file=e.target.files?.[0];e.target.value='';if(!file)return;
      const key=mode.current,opener=uploadOpener.current;setReading(true);setError('');
      try {const source=await prepareRoomImage(file);if(live.current)setCrop({source,target:key,initial:centeredFraming,opener});}
      catch(reason){if(live.current)setError(reason instanceof Error?reason.message:'Não foi possível abrir a imagem.');}
      finally{if(live.current)setReading(false);}
    }}/>
    <div className="of-room-colors"><span className="of-editor-label">Cor da sala</span><div role="group" aria-label="Cor da sala">
      {colors.map(([name,color])=><button type="button" className="of-room-swatch" key={name} disabled={disabled} style={{backgroundColor:color}} aria-label={'Cor da sala: '+name} aria-pressed={(value.color??'#7ED491').toUpperCase()===color} onClick={()=>onChange({...value,color})}>{(value.color??'#7ED491').toUpperCase()===color&&<Check size={15}/>}</button>)}
      <button type="button" className="of-custom-swatch" disabled={disabled} aria-label="Cor personalizada da sala" aria-expanded={!!custom} onClick={e=>setCustom({color:value.color??'#7ED491',anchor:e.currentTarget})}><Palette size={17}/></button>
    </div></div>
    {custom&&<ColorPicker color={value.color??'#7ED491'} anchor={custom.anchor} onPreview={color=>onChange({...latest.current,color})} onSave={()=>setCustom(null)} onCancel={()=>{onChange({...latest.current,color:custom.color});custom.anchor.focus();setCustom(null)}}/>}
    {error&&<small role="alert" className="v-field-error">{error}</small>}
    {crop&&<RoomImageCropper {...crop} onCancel={()=>{returnFocus.current=crop.opener;setCrop(null);}} onApplied={()=>{returnFocus.current=crop.opener;setCrop(null);}} onConfirm={async framing=>{
      if(crop.target==="banner"){
        if(live.current)onChange({...latest.current,banner:crop.source,bannerFraming:framing,bannerId:undefined});
      }else{
        const data=await renderRoomCrop(crop.source,crop.target,framing);
        await saveRoomImageSource(data,crop.source,framing);
        if(live.current)onChange({...latest.current,image:data,imageId:undefined});
      }
    }}/>}
  </div>;
}
