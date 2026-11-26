import {useEffect,useId,useRef,useState,type MouseEvent} from "react";
import {LogIn,UserPlus,Link,Palette,Trash2} from "lucide-react";
import type {Room} from "./rooms";
import {CursorMenu} from "./CursorMenu";
export type RoomAction=(room:Room,event:MouseEvent<HTMLButtonElement>)=>void;
export type RoomActions={onJoin:RoomAction;onInvite:RoomAction;onEdit:RoomAction;onDelete:RoomAction};
export function RoomMenu({room,busy,onJoin,onInvite,onEdit,onDelete,onCopyInvite}:RoomActions&{room:Room;busy?:boolean;onCopyInvite?(roomId:string):Promise<string>}) {
 const id=useId();const marker=useRef<HTMLSpanElement>(null);const opener=useRef<HTMLButtonElement|null>(null);
 const [point,setPoint]=useState<{x:number;y:number}|null>(null);const [copyError,setCopyError]=useState(false),[copying,setCopying]=useState(false);
 useEffect(()=>{
  const parent=marker.current?.parentElement;const trigger=parent?.querySelector<HTMLButtonElement>("button");
  opener.current=trigger??null;if(trigger&&!trigger.id)trigger.id=id;
  trigger?.setAttribute("aria-haspopup","menu");
  const open=(e:globalThis.MouseEvent)=>{e.preventDefault();e.stopPropagation();if(!busy){setCopyError(false);setPoint({x:e.clientX,y:e.clientY});}};
  const key=(e:KeyboardEvent)=>{if(e.key==="ContextMenu"||(e.shiftKey&&e.key==="F10")){e.preventDefault();if(!busy&&trigger){const r=trigger.getBoundingClientRect();setPoint({x:r.left+12,y:r.bottom});}}};
  parent?.addEventListener("contextmenu",open);parent?.addEventListener("keydown",key);
  return()=>{parent?.removeEventListener("contextmenu",open);parent?.removeEventListener("keydown",key);};
 },[busy,id]);
 const item=(label:string,Icon:typeof LogIn,action:RoomAction,danger=false)=><button type="button" role="menuitem" className={danger?"danger":""} onClick={e=>{action(room,e);}}><Icon size={16}/><span>{label}</span></button>;
 return <><span ref={marker} hidden data-room-context={room.name}/>{point&&<CursorMenu point={point} opener={opener.current} triggerId={opener.current?.id} label={"Ações de "+room.name} onClose={()=>setPoint(null)}>
  <small className="of-menu-title">{room.name}</small>
  {item("Abrir sala",LogIn,onJoin)}{item("Convidar",UserPlus,onInvite)}
  <button type="button" role="menuitem" data-menu-stay disabled={copying} onClick={async()=>{setCopying(true);try{await navigator.clipboard.writeText(onCopyInvite?await onCopyInvite(room.id):room.code);setPoint(null);opener.current?.focus();}catch{setCopyError(true);}finally{setCopying(false);}}}><Link size={16}/><span>{copying?'Preparando…':onCopyInvite?'Copiar convite':'Copiar código'}</span></button>
  {copyError&&<small role="alert">{onCopyInvite?'Não foi possível copiar. Abra Convidar para conferir o convite.':`Copie este código: ${room.code}`}</small>}
  {room.canManage&&<><span className="of-menu-separator"/>{item("Editar sala",Palette,onEdit)}{item("Excluir sala",Trash2,onDelete,true)}</>}
 </CursorMenu>}</>;
}
