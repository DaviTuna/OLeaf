import {useEffect,useState,type MouseEvent} from "react";
import {ArrowRight,DoorOpen,Link} from "lucide-react";
import {LeafMark} from "./LeafArtwork";
import {RoomVisual} from "./RoomVisual";
import {greeting} from "./first-use";
import type {Room} from "./rooms";

export function HomeView({name,hour,rooms,busy,onRoom,onRooms,onCreate,onInvitation,onTour}:{
  name:string;hour?:number;rooms:Room[];busy:boolean;onRoom(room:Room):void;onRooms():void;
  onCreate(event:MouseEvent<HTMLButtonElement>):void;onInvitation(code:string):Promise<void>;onTour():void;
}) {
  const [code,setCode]=useState(""),[pending,setPending]=useState(false),[error,setError]=useState("");
  const [localHour,setLocalHour]=useState(()=>new Date().getHours());
  useEffect(()=>{if(hour!==undefined)return;const timer=setInterval(()=>setLocalHour(new Date().getHours()),60_000);return()=>clearInterval(timer);},[hour]);
  return <section className="oleaf-home" data-connected={rooms.length>0} aria-labelledby="home-title">
    <div className="home-welcome">
      <div className="home-mark" aria-hidden="true"><LeafMark/></div>
      <h1 id="home-title">{greeting(hour??localHour)}, <span>{name.trim()||"Você"}.</span></h1>
      <p>Cole um convite para entrar em uma sala.</p>
      <form className="home-invitation" onSubmit={async e=>{e.preventDefault();if(!code.trim()||pending||busy)return;setPending(true);setError("");try{await onInvitation(code.trim());}catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível abrir este convite.");}finally{setPending(false);}}}>
        <Link size={19} aria-hidden="true"/><input aria-label="Cole um convite ou código" placeholder="Cole um convite ou código" value={code} onChange={e=>setCode(e.target.value)} autoComplete="off" spellCheck={false}/>
        <button type="submit" className="btn primary" disabled={!code.trim()||pending||busy}>{pending?"Abrindo…":"Entrar"}<ArrowRight size={17}/></button>
      </form>
      {error&&<p role="alert" className="v-field-error">{error}</p>}
    </div>
    {rooms.length>0&&<div className="home-connections">{rooms.length>1&&<header><span className="v-status-dot"/><h2>Suas conexões</h2><span>{rooms.length}</span></header>}
      <div>{rooms.map(room=><button key={room.id} className="home-connected-room" onClick={()=>onRoom(room)} disabled={busy}><RoomVisual kind={room.kind} visual={room.visual}/><span><small>Você está conectado</small><strong>{room.name}</strong></span><span className="home-return">Voltar à sala <ArrowRight size={15}/></span></button>)}</div>
    </div>}
    <button className="home-tour" onClick={onTour}>Conheça o aplicativo <ArrowRight size={13}/></button>
  </section>;
}
