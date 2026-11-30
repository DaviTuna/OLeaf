import { Check, Copy, ExternalLink, Instagram, LockKeyholeOpen } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import creditsPhoto from "./assets/credits.jpg";
import unlockPhoto from "./assets/secret-unlock.jpg";
import { Modal } from "./components";

const instagram = "https://www.instagram.com/tuna_/";
export async function copyDiscord(clipboard: Pick<Clipboard, "writeText"> | undefined) {
  try {
    if (!clipboard) throw new Error();
    await clipboard.writeText("tiotukas_");
    return "Copiado";
  } catch {
    return "Não foi possível copiar. Selecione tiotukas_ e copie manualmente.";
  }
}

export function observeCreditDecoration(
  page: Pick<Document, "hidden" | "hasFocus" | "addEventListener" | "removeEventListener"> & { defaultView: EventTarget | null },
  observe: (listener: (visible: boolean) => void) => () => void,
  update: (running: boolean) => void,
) {
  let onscreen = false;
  const refresh = () => update(onscreen && !page.hidden && page.hasFocus());
  const disconnect = observe(visible => { onscreen = visible; refresh(); });
  page.addEventListener("visibilitychange", refresh);
  const view = page.defaultView;
  view?.addEventListener("focus", refresh);
  view?.addEventListener("blur", refresh);
  return () => {
    disconnect();
    page.removeEventListener("visibilitychange", refresh);
    view?.removeEventListener("focus", refresh);
    view?.removeEventListener("blur", refresh);
  };
}

export function CreditLeaves({motion, variant="panel"}: {motion: boolean; variant?: "panel" | "entry"}) {
  const ribbon = variant === "entry"
    ? "M-8 99C65 110 139 112 210 84S306 9 372 14"
    : "M-20 355Q39 262 140 328M400 485Q578 455 625 358M350 744Q482 697 601 621";
  const ref = useRef<HTMLDivElement>(null);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    setRunning(false);
    const node = ref.current;
    if (!motion || !node || typeof IntersectionObserver === "undefined") return;
    return observeCreditDecoration(document, listener => {
      const observer = new IntersectionObserver(([entry]) => listener(!!entry?.isIntersecting));
      observer.observe(node);
      return () => observer.disconnect();
    }, setRunning);
  }, [motion]);
  return <div ref={ref} aria-hidden="true" className="credit-leaves" data-variant={variant} data-running={motion && running}>
    {variant === "panel" && <>
      <span className="botanical-sprite botanical-corner corner-nw"/>
      <span className="botanical-sprite botanical-corner corner-ne"/>
      <span className="botanical-sprite botanical-corner corner-sw"/>
      <span className="botanical-sprite botanical-corner corner-se"/>
    </>}
    {["one","two","three","four","five","six"].map(leaf => <span key={leaf} className={"botanical-sprite botanical-float float-"+leaf}/>)}
    <svg className="botanical-light" viewBox={variant === "entry" ? "0 0 360 120" : "0 0 600 720"} preserveAspectRatio="none">
      <path className="botanical-halo" d={ribbon} vectorEffect="non-scaling-stroke"/>
      <path className="botanical-ribbon" d={ribbon} vectorEffect="non-scaling-stroke"/>
      <path className="botanical-glint" d={ribbon} vectorEffect="non-scaling-stroke" pathLength={variant === "entry" ? 360 : undefined}/>
    </svg>
    <span className="botanical-border-light"/>
  </div>;
}

function UnlockDialog({onClose,motion}: {onClose(): void;motion:boolean}) {
  const ref = useRef<HTMLDialogElement>(null);
  const closing=useRef<Animation|null>(null);
  const heading = useId();
  useLayoutEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  useEffect(()=>()=>{const active=closing.current;closing.current=null;active?.cancel();},[]);
  const close=()=>{
    const node=ref.current;if(!node||closing.current)return;
    if(!motion){node.close();return;}
    const animation=node.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateY(12px) scale(.98)'}],{duration:180,easing:'ease-in',fill:'forwards'});
    closing.current=animation;
    void animation.finished.then(()=>{if(closing.current===animation)node.close();}).catch(()=>{});
  };
  return <dialog ref={ref} data-modal-layer data-motion={motion} className="secret-unlock-dialog" aria-labelledby={heading} onClose={onClose} onCancel={e=>{e.preventDefault();close();}}>
    <CreditLeaves motion={motion}/>
    <div className="unlock-emblem" aria-hidden="true"><span/><span/><LockKeyholeOpen size={55}/></div>
    <h2 id={heading}><span>VOCÊ LIBEROU O</span>{" "}<strong>TEMA SECRETO!</strong></h2>
    <img src={unlockPhoto} width="1280" height="720" alt="As duas pessoas na foto de desbloqueio do tema secreto"/>
    <p>Tema preto e dourado ativado.</p>
    <button className="btn primary" autoFocus onClick={close}>Continuar</button>
  </dialog>;
}

type UnlockProps = {secretUnlocked: boolean; onUnlock():void};

function CreditsContent({motion, onUnlock}: {motion:boolean} & UnlockProps) {
  const attribution=useRef<HTMLButtonElement>(null);
  const [feedback,setFeedback] = useState("");
  const [unveiling,setUnveiling] = useState(false);
  const [copySequence,setCopySequence] = useState(0);
  useEffect(() => {
    if (feedback !== "Copiado") return;
    const timer = window.setTimeout(() => setFeedback(""), 2200);
    return () => window.clearTimeout(timer);
  }, [feedback, copySequence]);
  return <div className="creator-content">
    <CreditLeaves motion={motion && !unveiling}/>
    <img className="creator-photo" src={creditsPhoto} alt="Foto de Davi Tuna"/>
    <h3>Davi Tuna</h3><p className="creator-handle">tiotukas</p>
    <div className="creator-social">
      <span className="social-icon ig"><Instagram/></span><div><small>Instagram</small><strong>@tuna_</strong></div>
      <a className="creator-action" href={instagram} target="_blank" rel="noopener noreferrer" onClick={async event => {
        if (!window.vilaWindow) return;
        event.preventDefault();
        try {
          if (!window.vilaWindow.openCreatorInstagram) throw new Error();
          await window.vilaWindow.openCreatorInstagram();
          setFeedback("");
        }
        catch { setFeedback("Não foi possível abrir o Instagram."); }
      }}><ExternalLink size={16}/>Abrir</a>
    </div>
    <div className="creator-social">
      <span className="social-icon discord"><svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M5 5l4-1 1 2a15 15 0 014 0l1-2 4 1c2 3 3.5 7 3.5 12-1.5 1.5-3.5 2.5-5.5 3l-1.5-2 2-1-1-.5a14 14 0 01-9 0l-1 .5 2 1L7 20c-2-.5-4-1.5-5.5-3C1.5 12 3 8 5 5Z"/><g fill="#5865f2"><ellipse cx="8.5" cy="12.5" rx="1.5" ry="2"/><ellipse cx="15.5" cy="12.5" rx="1.5" ry="2"/></g></svg></span><div><small>Discord</small><strong>tiotukas_</strong></div>
      <button className="creator-action" onClick={async () => {
        setFeedback(await copyDiscord(navigator.clipboard));
        setCopySequence(i => i+1);
      }}>{feedback === "Copiado" ? <Check size={16}/> : <Copy size={16}/>}<span aria-live="polite">{feedback === "Copiado" ? "Copiado" : "Copiar"}</span></button>
    </div>
    {feedback && feedback !== "Copiado" && <p role="alert">{feedback}</p>}
    <footer><span>visual: <button ref={attribution} type="button" className="creator-attribution" onClick={() => {
      onUnlock();
      setUnveiling(true);
    }}>mkrbv</button></span><span>TTKPRODUCTIONS</span></footer>
    {unveiling && <UnlockDialog motion={motion} onClose={() => {setUnveiling(false);queueMicrotask(()=>attribution.current?.focus({preventScroll:true}));}}/>}
  </div>;
}

export function CreditsPanel({motion, opener, onClose, secretUnlocked, onUnlock}: {motion:boolean; opener:HTMLButtonElement; onClose():void} & UnlockProps) {
  return <Modal title="Créditos" showEyebrow={false} origin={null} returnFocus={opener} motion={motion} onClose={onClose} className="creator-modal">
    <CreditsContent motion={motion} secretUnlocked={secretUnlocked} onUnlock={onUnlock}/>
  </Modal>;
}
