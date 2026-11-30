import {useEffect,useLayoutEffect,useRef,type RefObject} from 'react';

export const uiMotion={press:110,menu:180,panel:240,easing:'cubic-bezier(.2,.8,.2,1)'} as const;
type Box=Pick<DOMRect,'left'|'top'|'width'|'height'>;
export function visibleBox(box:Box, parentX:number, parentY:number, transform?:Pick<DOMMatrixReadOnly,'m11'|'m22'|'m41'|'m42'>):Box{
  return {
    left:box.left+parentX+(transform?.m41??0), top:box.top+parentY+(transform?.m42??0),
    width:box.width*(transform?.m11??1), height:box.height*(transform?.m22??1),
  };
}
export function motionDelta(before:Box,after:Box){
  if(before.width<=0||before.height<=0||after.width<=0||after.height<=0)return null;
  return {x:before.left-after.left,y:before.top-after.top,sx:before.width/after.width,sy:before.height/after.height};
}
export function finishAnimations(animations:Iterable<Animation>){
  for(const animation of animations)try{animation.finish();}catch{animation.cancel();}
}
export function motionAllowed(){
  return !document.hidden && !document.documentElement.classList.contains('no-anim') && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Finite FLIP on existing wrappers, never clone or remount live media. Geometry
// is read once in a batch per structural change, not on pointer/frame updates.
class LayoutMotion {
  private previous=new Map<string,{box:Box,node:HTMLElement}>();
  private active=new Map<HTMLElement,Animation>();
  private ghosts=new Set<HTMLElement>();
  private parentBox:Box|null=null;
  finish=()=>finishAnimations(this.active.values());
  clear=()=>{for(const a of this.active.values())a.cancel();this.active.clear();for(const n of this.ghosts)n.remove();this.ghosts.clear();this.previous.clear();this.parentBox=null;};
  update(parent:HTMLElement,selector:string,exit:boolean){
    const enabled=motionAllowed(),parentBox=parent.getBoundingClientRect();
    const nodes=Array.from(parent.querySelectorAll<HTMLElement>(selector)).filter(n=>!n.closest('[data-motion-ghost]')).slice(0,64);
    const shifted=new Map<string,Box>();
    for(const [id,{box,node}] of this.previous){
      let matrix:DOMMatrixReadOnly|undefined;
      if(this.active.has(node)){
        const transform=getComputedStyle(node).transform;
        if(transform!=='none')try{matrix=new DOMMatrixReadOnly(transform);}catch{/* finished frame */}
      }
      shifted.set(id,visibleBox(box,parentBox.left-(this.parentBox?.left??parentBox.left),parentBox.top-(this.parentBox?.top??parentBox.top),matrix));
    }
    for(const animation of this.active.values())animation.cancel();this.active.clear();
    for(const ghost of this.ghosts)ghost.remove();this.ghosts.clear();
    const measured=nodes.map(node=>({node,id:node.dataset.motionId??node.dataset.roomId??'',box:node.getBoundingClientRect()}));
    const next=new Map<string,{box:Box,node:HTMLElement}>();
    const play=(node:HTMLElement,frames:Keyframe[],duration:number,remove=false)=>{
      if(typeof node.animate!=='function'){if(remove)node.remove();return;}
      const animation=node.animate(frames,{duration,easing:uiMotion.easing,fill:'both'});this.active.set(node,animation);
      void animation.finished.catch(()=>{}).finally(()=>{
        if(this.active.get(node)!==animation)return;
        this.active.delete(node);animation.cancel();
        if(remove){node.remove();this.ghosts.delete(node);}
      });
    };
    for(const {node,id,box} of measured){
      if(!id)continue;next.set(id,{box,node});if(!enabled)continue;
      const before=shifted.get(id),delta=before&&motionDelta(before,box);
      if(delta&&(Math.abs(delta.x)+Math.abs(delta.y)>1||Math.abs(delta.sx-1)+Math.abs(delta.sy-1)>.02))
        play(node,[{transformOrigin:'0 0',transform:`translate(${delta.x}px,${delta.y}px) scale(${delta.sx},${delta.sy})`},{transformOrigin:'0 0',transform:'none'}],uiMotion.panel);
      else if(!before)play(node,[{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],uiMotion.menu);
    }
    if(enabled&&exit)for(const [id,{node}] of this.previous){
      if(next.has(id)||node.querySelector('video,audio,canvas'))continue;
      const box=shifted.get(id)!;
      const ghost=node.cloneNode(true) as HTMLElement;
      ghost.dataset.motionGhost='';ghost.setAttribute('aria-hidden','true');ghost.inert=true;
      for(const el of [ghost,...ghost.querySelectorAll('[id]')])el.removeAttribute('id');
      Object.assign(ghost.style,{position:'absolute',left:`${box.left-parentBox.left+parent.scrollLeft}px`,top:`${box.top-parentBox.top+parent.scrollTop}px`,width:`${box.width}px`,height:`${box.height}px`,margin:'0',pointerEvents:'none',zIndex:'0'});
      parent.append(ghost);this.ghosts.add(ghost);play(ghost,[{opacity:1},{opacity:0}],uiMotion.press,true);
    }
    this.previous=next;this.parentBox=parentBox;
  }
}
export function useLayoutMotion(ref:RefObject<HTMLElement|null>,key:string,selector:string,exit=false){
  const engine=useRef<LayoutMotion|null>(null);
  if(!engine.current)engine.current=new LayoutMotion();
  useLayoutEffect(()=>{if(ref.current)engine.current!.update(ref.current,selector,exit);},[key,ref,selector,exit]);
  useEffect(()=>{
    const motion=engine.current!,query=window.matchMedia('(prefers-reduced-motion: reduce)');
    const settle=()=>{if(!motionAllowed())motion.finish();};
    const observer=new MutationObserver(settle);observer.observe(document.documentElement,{attributes:true,attributeFilter:['class']});
    document.addEventListener('visibilitychange',settle);query.addEventListener('change',settle);
    return ()=>{observer.disconnect();document.removeEventListener('visibilitychange',settle);query.removeEventListener('change',settle);motion.clear();};
  },[]);
}
