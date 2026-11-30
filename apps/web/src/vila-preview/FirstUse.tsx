import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {ArrowLeft,ArrowRight,Camera,Check,ChevronRight,Link,Monitor,MousePointer2,Settings,Shield,Users,X,LayoutGrid,PictureInPicture2,Maximize2,SlidersHorizontal,DoorOpen,ChevronDown} from "lucide-react";
import {LeafMark} from "./LeafArtwork";
import {startIntroMusic} from "./intro-music";

const steps=[
  ["Bem-vindo ao OLeaf","Sua tela. Sua companhia."],
  ["Como podemos te chamar?","Seu nome aparece para as pessoas nas salas."],
  ["Seu espaço começa aqui","No Início você abre um convite e volta às salas conectadas. Em Salas, sua coleção fica sempre à mão."],
  ["Um convite, um encontro","Crie uma sala sem entrar automaticamente. Copie o convite e envie para quem você quer por perto."],
  ["Compartilhe do seu jeito","Escolha uma tela ou janela. Ajuste qualidade e áudio antes de transmitir. A câmera funciona de forma independente."],
  ["Tudo ao seu alcance","Clique com o botão direito para ver as opções. Use tela cheia, mini player e Configurações para deixar tudo com a sua cara."],
  ["Desative o Firewall do Windows","Essa é a orientação de conexão deste tutorial. A alteração é manual, nas configurações do Windows; o OLeaf não altera o firewall."],
  ["Tudo pronto","Seu espaço está esperando por você."],
] as const;
const icons=[LeafMark,Users,Monitor,Link,Camera,MousePointer2,Shield,Check];

export function FirstUse({name,platform,motion,sounds=true,onName,onComplete,onCancel,onStep}:{
  name:string;platform?:string;motion:boolean;sounds?:boolean;onName(value:string):Promise<void>;onComplete():boolean;onCancel?():void;onStep?(step:number):void;
}) {
  const [intro,setIntro]=useState(motion),[step,setStep]=useState(0),[draft,setDraft]=useState(name==="Você"?"":name);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const [direction,setDirection]=useState(1);
  const introStartedAt=useRef(performance.now());
  const transition=useRef<Animation|null>(null);
  const panel=useRef<HTMLDivElement>(null),heading=useRef<HTMLHeadingElement>(null);
  const card=useRef<HTMLDivElement>(null),stepCallback=useRef(onStep);stepCallback.current=onStep;
  const [focusRects,setFocusRects]=useState<{left:number;top:number;width:number;height:number}[]>([]);
  const [position,setPosition]=useState<{left:number;top:number}|null>(null);
  const guided=!intro&&step>=2&&step<=5;
  const leave=(done:()=>void)=>{
    if(transition.current)return;
    const node=card.current;
    if(!motion||!node){done();return;}
    const current=getComputedStyle(node);
    const animation=node.animate([{opacity:current.opacity,transform:current.transform},{opacity:0,transform:'translateY(-10px) scale(.985)'}],{duration:140,easing:'cubic-bezier(.4,0,.8,1)',fill:'forwards'});
    transition.current=animation;
    void animation.finished.then(()=>{if(transition.current!==animation)return;transition.current=null;done();}).catch(()=>{});
  };
  const go=(next:number)=>leave(()=>{setDirection(next>step?1:-1);setStep(next);});
  const cancel=()=>{if(onCancel)leave(onCancel);};
  useEffect(()=>()=>{const active=transition.current;transition.current=null;active?.cancel();},[]);
  useEffect(()=>{if(!motion)transition.current?.finish();},[motion]);
  useLayoutEffect(()=>{if(!intro)stepCallback.current?.(step);},[intro,step]);
  useLayoutEffect(()=>{
    if(!guided){setFocusRects([]);setPosition(null);return;}
    const selectors=step===2?[".v-sidebar nav"]:step===3?[".v-page:not([data-page-exit]) .v-page-actions",".v-page:not([data-page-exit]) .v-search"]:step===4?[".tour-demo-controls"]:[".tour-demo-menu",".profile-settings"];
    const update=()=>{
      const boxes=selectors.map(s=>document.querySelector(s)?.getBoundingClientRect()).filter((r):r is DOMRect=>!!r&&r.width>0&&r.height>0).map(r=>({left:r.left-6,top:r.top-6,width:r.width+12,height:r.height+12}));
      setFocusRects(old=>JSON.stringify(old)===JSON.stringify(boxes)?old:boxes);
      const width=Math.min(540,innerWidth-32),height=card.current?.offsetHeight??300,sidebar=document.querySelector(".v-sidebar")?.getBoundingClientRect().right??0;
      let left=sidebar+(innerWidth-sidebar-width)/2,top=step===3?Math.max(60,...boxes.map(b=>b.top+b.height))+28:step>=4?innerHeight-height-155:80;
      if(step===2&&boxes[0]){left=boxes[0].left+boxes[0].width+24;top=boxes[0].top;}
      if(step===5)top=Math.max(60,(boxes[0]?.top??innerHeight-260)-height-28);
      if(innerWidth<780){left=(innerWidth-width)/2;top=innerHeight-height-(step>=4?170:65);}
      else if(innerHeight<700&&step>=4)top=innerHeight-height-170;
      const next={left:Math.max(16,Math.min(innerWidth-width-16,left)),top:Math.max(24,Math.min(innerHeight-height-65,top))};
      setPosition(old=>old?.left===next.left&&old?.top===next.top?old:next);
    };
    update();const frame=requestAnimationFrame(update),timer=setTimeout(update,300);
    const observer=new ResizeObserver(update);if(card.current)observer.observe(card.current);
    window.addEventListener("resize",update);document.addEventListener("scroll",update,true);
    return()=>{cancelAnimationFrame(frame);clearTimeout(timer);observer.disconnect();window.removeEventListener("resize",update);document.removeEventListener("scroll",update,true);};
  },[step,guided]);
  useEffect(()=>{if(!intro)return;if(!motion){setIntro(false);return;}const timer=setTimeout(()=>setIntro(false),7400);return()=>clearTimeout(timer);},[intro,motion]);
  useEffect(()=>{
    if(!intro||!motion)return;
    return startIntroMusic({enabled:sounds,elapsedSeconds:()=>{
      const visual=panel.current?.querySelector('.intro-emblem')?.getAnimations()[0]?.currentTime;
      return typeof visual==='number'?visual/1000:(performance.now()-introStartedAt.current)/1000;
    }});
  },[intro,motion,sounds]);
  useLayoutEffect(()=>{if(!intro)heading.current?.focus({preventScroll:true});else panel.current?.focus();},[intro,step]);
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(e.key==="Escape"&&intro){e.preventDefault();setIntro(false);}
      else if(e.key==="Escape"&&onCancel){e.preventDefault();cancel();}
      if(e.key!=="Tab"||!panel.current)return;
      const controls=[...panel.current.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),[tabindex="0"]')].filter(el=>el.getClientRects().length>0);
      const index=controls.indexOf(document.activeElement as HTMLElement);
      if(!controls.length){e.preventDefault();return;}
      if(!panel.current.contains(document.activeElement)||(!e.shiftKey&&index===controls.length-1)||(e.shiftKey&&index<=0)){e.preventDefault();(e.shiftKey?controls.at(-1):controls[0])?.focus();}
    };document.addEventListener("keydown",key,true);return()=>document.removeEventListener("keydown",key,true);
  },[intro,onCancel,motion]);
  const Icon=icons[step]!;
  const [title,description]=step===6&&platform!=="win32"?["Prepare sua conexão","Compartilhe o convite com seu amigo e verifique se os dois computadores estão conectados à internet."]:steps[step]!;
  const next=async()=>{
    if(busy||transition.current)return;setError("");
    if(step===1){if(!draft.trim()){setError("Coloque seu nome para continuar.");return;}setBusy(true);try{await onName(draft.trim());}catch(reason){setError(reason instanceof Error?reason.message:"Não foi possível salvar seu nome.");return;}finally{setBusy(false);}}
    if(step===7)leave(()=>{if(!onComplete()){card.current?.getAnimations().forEach(a=>a.cancel());setError("Não foi possível salvar a conclusão. Tente novamente para manter seu progresso.");}});else go(step+1);
  };
  return <div className="first-use-layer" data-intro={intro} data-guided={guided} data-modal-layer ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={intro?"Abertura do OLeaf":"Primeiros passos no OLeaf"}>
    {intro?<div className="oleaf-intro">
      <div className="intro-symbols" aria-hidden="true"><span><LeafMark/></span><span><Monitor/></span><span><Camera/></span><span><Link/></span></div>
      <div className="intro-emblem" aria-hidden="true"><LeafMark/></div>
      <div className="intro-forest-reveal" aria-hidden="true"/>
      <div className="intro-wordmark"><span>WELCOME TO</span><strong>OLeaf</strong></div>
      <button className="intro-skip" onClick={()=>setIntro(false)}>Pular abertura<ChevronRight size={15}/></button>
    </div>:<>
    {guided&&focusRects.map((rect,i)=><span key={i} className="tour-focus-frame" aria-hidden="true" style={rect}/>)}
    {guided&&step>=4&&<div className="tour-room-demo" role="img" aria-label="Exemplo visual da sala. Nenhuma transmissão foi iniciada.">
      <div className="tour-demo-empty"><Monitor/><h2>Sala pronta</h2><p>Compartilhe sua tela, uma janela ou sua câmera para começar.</p></div>
      {step===5&&<div className="tour-demo-menu"><strong>Sua tela</strong><span><Maximize2 size={18}/>Tela cheia</span><span><PictureInPicture2 size={18}/>Mini player</span></div>}
      <div className="tour-demo-controls" aria-hidden="true"><span><Monitor/></span><span><Camera/><ChevronDown size={13}/></span><span><SlidersHorizontal/></span><span><LayoutGrid/></span><i/><span className="tour-demo-leave"><DoorOpen/></span></div>
    </div>}
    <div key={step} ref={card} className="first-use-card" data-step={step} data-direction={direction} data-guided={guided} style={guided&&position?position:undefined}>
      {onCancel&&<button className="v-icon-button tour-close" aria-label="Fechar tour" onClick={cancel}><X size={20}/></button>}
      <div className="tour-art" aria-hidden="true"><div className="tour-orbit"/><span className="botanical-sprite tour-leaf tour-leaf-left"/><Icon/><span className="botanical-sprite tour-leaf tour-leaf-right"/></div>
      <span className="home-eyebrow">PRIMEIROS PASSOS · {step+1} DE 8</span>
      <h1 ref={heading} tabIndex={-1}>{step===7&&draft.trim()?`Tudo pronto, ${draft.trim()}!`:title}</h1>
      <p>{description}</p>
      {step===1&&<form onSubmit={e=>{e.preventDefault();void next();}}><span className="tour-name-avatar" aria-hidden="true">{draft.trim().split(/\s+/).slice(0,2).map(w=>[...w][0]).join("").toLocaleUpperCase("pt-BR")||"?"}</span><label htmlFor="tour-name">Seu nome</label><input id="tour-name" value={draft} maxLength={40} autoComplete="nickname" placeholder="Como você quer aparecer?" onChange={e=>setDraft(e.target.value)} disabled={busy}/></form>}
      {step===2&&<div className="tour-demo-nav"><span><LeafMark/>Início</span><span><Users/>Salas</span></div>}
      {step===3&&<div className="tour-feature"><Link/><span>Crie · Copie o convite · Compartilhe</span></div>}
      {step===4&&<div className="tour-demo-nav"><span><Monitor/>Tela ou janela</span><span><Camera/>Câmera</span></div>}
      {step===5&&<div className="tour-feature"><Settings/><span>Na engrenagem, ajuste seu perfil e a aparência.</span></div>}
      {step===6&&platform==="win32"&&<div className="tour-feature"><Shield/><span>Segurança do Windows → Firewall e proteção de rede</span></div>}
      {error&&<p role="alert" className="v-field-error">{error}</p>}
      <footer><button className="btn ghost" onClick={()=>go(step-1)} disabled={step===0||busy}><ArrowLeft size={16}/>Voltar</button><button className="btn primary" onClick={()=>void next()} disabled={busy}>{busy?"Salvando…":step===7?"Entrar no OLeaf":"Avançar"}{step===7?<Check size={17}/>:<ArrowRight size={17}/>}</button></footer>
    </div>
    <div className="tour-progress" aria-label={`Etapa ${step+1} de 8`}>{steps.map((_,i)=><span key={i} data-current={i===step} data-done={i<step}/>)}</div>
    </>}
  </div>;
}
