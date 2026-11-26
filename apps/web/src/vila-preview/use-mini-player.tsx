import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight, Volume2, VolumeX, X } from "lucide-react";
import { VideoSurface } from "./VideoSurface";
import {createMiniDrag} from './mini-drag';
import miniPlayerCssUrl from './mini-player.css?url&no-inline';
import {
  getSnapshot,
  subscribe,
  setPlayback,
  defaultPlayback,
} from "./playback";
export function createMiniOpenGuard() {
  let generation = 0,
    pending = false;
  return {
    begin: () => {
      if (pending) return null;
      pending = true;
      return ++generation;
    },
    current: (token: number) => token === generation,
    finish: (token: number) => {
      if (token === generation) pending = false;
    },
    cancel: () => {
      generation++;
      pending = false;
    },
  };
}
export function useMiniPlayer(
  item:
    | {
        id: string;
        label: string;
        stream: MediaStream;
        local: boolean;
        avatarUrl?: string;
      }
    | undefined,
  onStop?: (id: string) => void,
) {
  const [popup, setPopup] = useState<Window | null>(null),
    [error, setError] = useState(""),
    [touchControls,setTouchControls]=useState(false),
    [hover,setHover]=useState(false),[keyboard,setKeyboard]=useState(false);
  const drag=useMemo(()=>popup?createMiniDrag(popup):null,[popup]);
  useEffect(()=>{
    if(!popup)return;
    const hide=()=>{setHover(false);setKeyboard(false);setTouchControls(false);drag?.cancel();};
    popup.addEventListener('blur',hide);
    return()=>{popup.removeEventListener('blur',hide);drag?.cancel();};
  },[popup,drag]);
  useEffect(()=>{
    if(!touchControls)return;
    const timer=setTimeout(()=>setTouchControls(false),2500);
    return ()=>clearTimeout(timer);
  },[touchControls]);
  const root = useRef<HTMLDivElement | null>(null),
    popupRef = useRef<Window | null>(null),
    openingRef = useRef(createMiniOpenGuard());
  const playbackState = useSyncExternalStore(
      subscribe,
      getSnapshot,
      getSnapshot,
    ),
    playback =
      item && !item.local
        ? (playbackState.levels[item.id] ?? defaultPlayback)
        : defaultPlayback,
    { muted, volume } = playback;
  const close = () => {
    openingRef.current.cancel();
    popupRef.current?.close();
  };
  const open = async (target: typeof item = item) => {
    if (!target) return;
    const existing = popupRef.current;
    if (existing && !existing.closed) {
      existing.focus();
      return;
    }
    const token = openingRef.current.begin();
    if (token === null) return;
    let child: Window | null = null;
    try {
      try {
        await window.vilaWindow?.authorizeMini?.();
      } catch {
        if (openingRef.current.current(token))
          setError("Não foi possível autorizar o mini player.");
        return;
      }
      if (!openingRef.current.current(token)) return;
      const current = popupRef.current;
      if (current && !current.closed) {
        current.focus();
        return;
      }
      child = window.open("about:blank", "oleaf-mini", "width=520,height=293");
      if (!child) {
        setError(
          "Não foi possível abrir o mini player. Use a janela desktop do OLeaf.",
        );
        return;
      }
      popupRef.current = child;
      const ownedChild = child;
      child.document.title = "OLeaf · Mini player";
      child.document.documentElement.dataset.theme =
        document.documentElement.dataset.theme;
      child.document.documentElement.className =
        document.documentElement.className;
      child.document.documentElement.style.cssText =
        document.documentElement.style.cssText;
      const style=child.document.createElement('link');
      style.rel='stylesheet';
      style.href=new URL(miniPlayerCssUrl,window.location.href).href;
      const styled=new Promise<void>((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(Error('Mini stylesheet timeout')),4000);
        style.onload=()=>{clearTimeout(timeout);resolve();};
        style.onerror=()=>{clearTimeout(timeout);reject(Error('Mini stylesheet failed'));};
      });
      child.document.head.append(style);
      child.document.documentElement.lang='pt-BR';
      setHover(false);setKeyboard(false);setTouchControls(false);
      const mount = child.document.createElement("div");
      mount.id = "oleaf-mini-root";
      child.document.body.replaceChildren(mount);
      root.current = mount;
      child.addEventListener(
        "beforeunload",
        () => {
          if (popupRef.current !== ownedChild) return;
          popupRef.current = null;
          root.current = null;
          setPopup(null);
        },
        { once: true },
      );
      await styled;
      if(!openingRef.current.current(token)||child.closed){if(!child.closed)child.close();return;}
      setPopup(child);
      setError("");
    } catch {
      if (child && popupRef.current === child) {
        popupRef.current = null;
        root.current = null;
        child.close();
        setPopup(null);
      }
      if (openingRef.current.current(token))
        setError("Não foi possível preparar o mini player. Tente novamente.");
    } finally {
      openingRef.current.finish(token);
    }
  };
  useEffect(() => {
    if (!item) {
      close();
    }
  }, [item?.id]);
  useEffect(() => {
    if (!popup) return;
    const sync = () => {
      popup.document.documentElement.dataset.theme =
        document.documentElement.dataset.theme;
      popup.document.documentElement.style.cssText =
        document.documentElement.style.cssText;
      popup.document.documentElement.className =
        document.documentElement.className;
    };
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "style", "class"],
    });
    return () => observer.disconnect();
  }, [popup]);
  useEffect(
    () => () => {
      openingRef.current.cancel();
      const child = popupRef.current;
      popupRef.current = null;
      root.current = null;
      child?.close();
    },
    [],
  );
  const portal =
    popup && root.current && item
      ? createPortal(
          <div className="o-mini-player" tabIndex={0} aria-label="Mini player. Arraste pelo vídeo para mover."
            data-controls={hover||keyboard||touchControls}
            onPointerEnter={()=>setHover(true)}
            onPointerLeave={()=>{setHover(false);setKeyboard(false);}}
            onKeyDown={e=>{if(e.key==='Escape'){close();window.focus();}else setKeyboard(true);}}
            onFocusCapture={e=>{if(e.target.matches(':focus-visible'))setKeyboard(true);}}
            onPointerDown={e=>{setKeyboard(false);if(e.pointerType==='touch')setTouchControls(v=>!v);drag?.down(e);}}
            onPointerMove={e=>drag?.move(e)} onPointerUp={e=>drag?.up(e)}
            onPointerCancel={()=>drag?.cancel()} onLostPointerCapture={()=>drag?.cancel()}>
            <div className="o-mini-title">
              <button
                title="Voltar para OLeaf"
                onClick={() => {
                  window.focus();
                  popup.close();
                }}
              >
                <ArrowUpRight size={16} />
              </button>
              <button title="Fechar mini player" onClick={() => popup.close()}>
                <X size={16} />
              </button>
            </div>
            <VideoSurface
              stream={item.stream}
              local={item.local}
              muted={muted}
              volume={volume}
            />
            <div className="o-mini-controls">
              {item.local && onStop && (
                <button
                  className="o-mini-stop"
                  title={
                    item.id === "local-camera"
                      ? "Desligar câmera"
                      : "Parar transmissão"
                  }
                  onClick={() => onStop(item.id)}
                >
                  ■
                </button>
              )}
              {!item.local && (
                <>
                  <button
                    aria-label={muted ? "Ouvir áudio" : "Silenciar áudio"}
                    onClick={() => setPlayback(item.id, { muted: !muted })}
                  >
                    {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                  </button>
                  <input
                    type="range"
                    min="0"
                    max="200"
                    value={volume}
                    aria-label="Volume do mini player"
                    onChange={(e) => {
                      setPlayback(item.id, {
                        volume: Number(e.target.value),
                        muted: false,
                      });
                    }}
                  />
                </>
              )}
            </div>
          </div>,
          root.current,
        )
      : null;
  return { open, isOpen: !!popup, portal, error, close, dismissError: () => setError("") };
}
