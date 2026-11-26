import {overlayHost} from "./overlay-host";
import {useLayoutEffect,useEffect,useRef,type ReactNode} from "react";
import {createPortal} from "react-dom";
import {placeCursorMenu} from "./menu-position";
export function CursorMenu({point,opener,label,children,onClose,triggerId}:{point:{x:number;y:number};opener:HTMLElement|null;label:string;children:ReactNode;onClose():void;triggerId?:string}) {
 const ref=useRef<HTMLDivElement>(null);const closeRef=useRef(onClose);closeRef.current=onClose;
 const closing=useRef(false);
 const close=()=>{if(closing.current)return;closing.current=true;const node=ref.current;if(node&&!document.documentElement.classList.contains('no-anim')){node.style.pointerEvents='none';node.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateY(5px) scale(.98)'}],{duration:120,easing:'ease-in',fill:'forwards'}).finished.catch(()=>{}).finally(()=>closeRef.current());}else closeRef.current();};
 useLayoutEffect(()=>{
  const node=ref.current;if(!node)return;
  const place=placeCursorMenu(point,{width:node.offsetWidth,height:node.offsetHeight},{width:innerWidth,height:innerHeight});
  node.style.left=place.left+"px";node.style.top=place.top+"px";
  if(!document.documentElement.classList.contains("no-anim"))node.animate([{opacity:0,transform:"translateY(8px) scale(.97)"},{opacity:1,transform:"none"}],{duration:180,easing:"cubic-bezier(.16,1,.3,1)"});
  node.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({preventScroll:true});
 },[point.x,point.y]);
 useEffect(()=>{
  const outside=(e:PointerEvent)=>{if(!ref.current?.contains(e.target as Node))close();};
  const reposition=()=>close();
  const scroll=(e:Event)=>{if(!ref.current?.contains(e.target as Node))reposition();};
  document.addEventListener("pointerdown",outside,true);window.addEventListener("resize",reposition);window.addEventListener("scroll",scroll,true);
  return()=>{document.removeEventListener("pointerdown",outside,true);window.removeEventListener("resize",reposition);window.removeEventListener("scroll",scroll,true);};
 },[]);
 return createPortal(<div ref={ref} data-modal-layer data-room-menu-trigger={triggerId} className="of-cursor-menu" role="menu" aria-label={label} onClick={e=>{const button=(e.target as HTMLElement).closest('button');if(button&&!button.hasAttribute('data-menu-stay'))close();}} onKeyDown={e=>{
  if(e.key==="Escape"){e.preventDefault();e.stopPropagation();close();opener?.focus({preventScroll:true});return;}
  if(["ArrowUp","ArrowDown","Home","End","Tab"].includes(e.key)){
   e.preventDefault();e.stopPropagation();const options=[...e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];const i=options.indexOf(document.activeElement as HTMLButtonElement);
   options[e.key==="Home"?0:e.key==="End"?options.length-1:(i+(e.key==="ArrowUp"||(e.key==="Tab"&&e.shiftKey)?-1:1)+options.length)%options.length]?.focus();
  }
 }}>{children}</div>,overlayHost()!);
}
