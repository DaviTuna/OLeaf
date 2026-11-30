import {useEffect,useLayoutEffect,useRef,useState,type PointerEvent} from 'react';
import {createPortal} from 'react-dom';
import {Check,RotateCcw,X,ZoomIn,ZoomOut} from 'lucide-react';
import {overlayHost} from './overlay-host';
import {cropLayout,decodeRoomImage,normalizeFraming,type ImageFraming,type ImageTarget} from './room-image-crop';
import {ModalMotion} from './motion';
import {motionAllowed} from './layout-motion';

export function RoomImageCropper({source,target,initial,legacy,opener,onCancel,onConfirm,onApplied}:{source:string;target:ImageTarget;initial:ImageFraming;legacy?:boolean;opener:HTMLElement|null;onCancel():void;onConfirm(frame:ImageFraming):Promise<void>;onApplied():void}){
  const [frame,setFrame]=useState(()=>normalizeFraming(initial)),[size,setSize]=useState({width:1,height:1}),[viewport,setViewport]=useState({width:440,height:target==='image'?440:199});
  const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const panel=useRef<HTMLDivElement>(null),area=useRef<HTMLDivElement>(null),live=useRef(true),working=useRef(false);
  const layer=useRef<HTMLDivElement>(null),content=useRef<HTMLDivElement>(null),animator=useRef<ModalMotion|null>(null),closing=useRef(false);
  const [exiting,setExiting]=useState(false),[settling,setSettling]=useState(false);
  const fadeClose=async(done:()=>void)=>{
    if(closing.current)return;closing.current=true;working.current=true;setBusy(true);setExiting(true);
    const finished=await (animator.current?.close()??Promise.resolve(true));
    if(finished&&live.current)done();
  };
  const cancel=()=>{if(!working.current)void fadeClose(onCancel);};
  const cancelRef=useRef(cancel);cancelRef.current=cancel;
  useLayoutEffect(()=>{
    if(!panel.current||!layer.current||!content.current)return;
    const instance=new ModalMotion({panel:panel.current,backdrop:layer.current,content:content.current},null,motionAllowed());animator.current=instance;instance.open();
    const settle=()=>{instance.setEnabled(motionAllowed());if(document.hidden)instance.finish();};
    const observer=new MutationObserver(settle);observer.observe(document.documentElement,{attributes:true,attributeFilter:['class']});
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');reduced.addEventListener('change',settle);document.addEventListener('visibilitychange',settle);
    return()=>{observer.disconnect();reduced.removeEventListener('change',settle);document.removeEventListener('visibilitychange',settle);instance.destroy();animator.current=null;};
  },[]);
  const drag=useRef<{id:number;x:number;y:number;frame:ImageFraming}|null>(null);
  const layout=cropLayout(size.width,size.height,viewport.width,viewport.height,frame);
  useEffect(()=>{live.current=true;void decodeRoomImage(source).then(image=>{if(live.current){setSize({width:image.naturalWidth,height:image.naturalHeight});setReady(true);}},e=>{if(live.current)setError(e.message);});return()=>{live.current=false;};},[source]);
  useLayoutEffect(()=>{const node=area.current;if(!node)return;const update=()=>setViewport({width:node.clientWidth,height:node.clientHeight});update();const observer=new ResizeObserver(update);observer.observe(node);node.focus({preventScroll:true});return()=>observer.disconnect();},[]);
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();cancelRef.current();}
      if(e.key==='Tab'){
        const controls=[...panel.current!.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),[tabindex="0"]')],index=controls.indexOf(document.activeElement as HTMLElement);
        if(!panel.current?.contains(document.activeElement)||(!e.shiftKey&&index===controls.length-1)||(e.shiftKey&&index<=0)){e.preventDefault();(e.shiftKey?controls.at(-1):controls[0])?.focus();}
      }
    };document.addEventListener('keydown',key,true);return()=>document.removeEventListener('keydown',key,true);
  },[]);
  const pointerMove=(e:PointerEvent<HTMLDivElement>)=>{const start=drag.current;if(!start||start.id!==e.pointerId)return;
    const dx=layout.drawWidth-viewport.width,dy=layout.drawHeight-viewport.height;
    setFrame({...frame,x:dx>0?Math.max(0,Math.min(1,start.frame.x-(e.clientX-start.x)/dx)):.5,y:dy>0?Math.max(0,Math.min(1,start.frame.y-(e.clientY-start.y)/dy)):.5});};
  const confirm=async()=>{if(!ready||working.current)return;working.current=true;setBusy(true);setError('');try{await onConfirm(frame);if(live.current)await fadeClose(onApplied);}catch(e){if(live.current)setError(e instanceof Error?e.message:'Não foi possível aplicar o enquadramento.');}finally{if(!closing.current){working.current=false;if(live.current)setBusy(false);}}};
  const host=overlayHost();if(!host)return null;
  return createPortal(<div className="of-crop-layer" data-modal-layer data-exiting={exiting} ref={layer}>
    <div className="of-crop-dialog" ref={panel} role="dialog" aria-modal="true" aria-labelledby="of-crop-title" aria-describedby="of-crop-help" aria-busy={busy} inert={exiting}>
      <div ref={content}>
      <header><div><span className="v-eyebrow">OLeaf</span><h2 id="of-crop-title">Ajustar {target==='banner'?'banner':'ícone'}</h2></div><button type="button" className="v-icon-button" aria-label="Cancelar enquadramento" disabled={busy} onClick={cancel}><X size={19}/></button></header>
      <div className="of-crop-body">
        <p id="of-crop-help">Arraste a imagem para enquadrar. Use o zoom para ajustar.</p>
        <div ref={area} data-settling={settling} onTransitionEnd={()=>setSettling(false)} className={'of-crop-viewport '+(target==='image'?'square':'banner')} tabIndex={0} role="img" aria-label="Enquadramento da imagem. Arraste ou use as setas do teclado." style={{cursor:busy?'wait':undefined}}
          onPointerDown={e=>{if(!ready||busy||e.button!==0)return;setSettling(false);e.preventDefault();e.currentTarget.focus();e.currentTarget.setPointerCapture(e.pointerId);drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,frame};}}
          onPointerMove={pointerMove} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}} onLostPointerCapture={()=>{drag.current=null;}}
          onKeyDown={e=>{if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)||busy)return;e.preventDefault();const step=e.shiftKey ? .1 : .02;setFrame(normalizeFraming({...frame,x:frame.x+(e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0),y:frame.y+(e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0)}));}}>
          {ready&&<img alt="" src={source} draggable={false} style={{width:layout.drawWidth,height:layout.drawHeight,transform:`translate(${layout.left}px,${layout.top}px)`}}/>}
          <span className="of-crop-guide" aria-hidden="true"/>
        </div>
        <label className="of-crop-zoom"><ZoomOut size={17}/><input aria-label="Zoom do enquadramento" type="range" min="1" max="4" step="0.01" value={frame.zoom} disabled={!ready||busy} onChange={e=>{setSettling(false);setFrame({...frame,zoom:Number(e.target.value)});}}/><ZoomIn size={17}/><output>{Math.round(frame.zoom*100)}%</output></label>
        {legacy&&<small className="of-crop-legacy">Para recuperar partes já cortadas, envie a imagem original.</small>}
        {error&&<p className="v-field-error" role="alert">{error}</p>}
      </div>
      <footer><button type="button" className="btn ghost" disabled={busy} onClick={()=>{setSettling(true);setFrame({x:.5,y:.5,zoom:1});}}><RotateCcw size={15}/>Centralizar</button><span/><button type="button" className="btn ghost" disabled={busy} onClick={cancel}>Cancelar</button><button type="button" className="btn primary" disabled={!ready||busy} onClick={()=>void confirm()}><Check size={16}/>{busy?'Aplicando…':'Aplicar'}</button></footer>
      </div>
    </div>
  </div>,host);
}
