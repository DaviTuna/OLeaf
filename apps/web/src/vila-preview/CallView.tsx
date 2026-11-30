import {RoomBanner} from "./RoomBanner";
import {
  ArrowLeft,
  Camera,
  Eye,
  EyeOff,
  DoorOpen,
  Grid2X2,
  Maximize2,
  Minimize2,
  MonitorPlay,
  MonitorUp,
  PictureInPicture2,
  Square,
  SlidersHorizontal,
  ChevronDown,
  Volume2,
  VolumeX,
  UsersRound,
  RefreshCw,
} from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from "react";
import { Avatar } from "./components";
import {RoomVisual} from "./RoomVisual";
import {roomAccentStyle} from "./room-personalization";
import {useLayoutMotion} from './layout-motion';
import type { Room } from "./rooms";
import type { CaptureSnapshot } from "./capture-session";
import type { PeerSnapshot } from "./peer-session";
import { VideoSurface } from "./VideoSurface";
import {ConnectionDiagnostics} from './ConnectionDiagnostics';
import { defaultQuality, type Quality } from "./quality";
import { toggleStageFullscreen } from "./fullscreen";
import {
  getSnapshot,
  subscribe,
  setPlayback,
  setVisible,
  defaultPlayback,
} from "./playback";
export type PlayerItem = {
  id: string;
  label: string;
  stream: MediaStream;
  local: boolean;
  ownerId?: string;
  ownerName?: string;
};
const selectionCache = new Map<string, string>();
const hiddenThumbnailCache = new Map<string, ReadonlySet<string>>();
export function CallView({
  room,
  onLeave,
  onRetryAssets,
  onRooms,
  capture,
  onShare,
  onStop,
  roomBusy,
  media,
  onRetryMedia,
  onRetryCoordination,
  onDiagnose,
  networkStatus,
  cameraStream,
  onCamera,
  onCameraOptions,
  cameraOptionsOpen = false,
  onStopCamera,
  onMini,
  miniId,
  onAudio,
  onReturnMini,
  joined = true,
  alreadyJoined = false,
  selfId,
  onWatching,
  onEnter,
  mirror = false,
  showStats = false,
}: {
  room?: Room;
  onLeave(): void;
  onRetryAssets?(): void;
  onRooms(): void;
  capture: CaptureSnapshot;
  onShare(e: MouseEvent<HTMLButtonElement>): void;
  onStop(): void;
  roomBusy: boolean;
  media?: PeerSnapshot;
  onRetryMedia?(peerId?:string): Promise<void>;
  onRetryCoordination?(): Promise<void>;
  onDiagnose?(): Promise<unknown>;
  networkStatus?: string;
  onInvite(e: MouseEvent<HTMLButtonElement>): void;
  onEdit(e: MouseEvent<HTMLButtonElement>): void;
  cameraStream?: MediaStream | null;
  onCamera?(e: MouseEvent<HTMLButtonElement>): void;
  onCameraOptions?(e: MouseEvent<HTMLButtonElement>): void;
  cameraOptionsOpen?: boolean;
  onStopCamera?(): void;
  onQuality?(q: Quality): Promise<void>;
  onMini?(item: PlayerItem): void;
  miniId?: string;
  onAudio?(e: MouseEvent<HTMLButtonElement>): void;
  onReturnMini?(): void;
  joined?: boolean;
  alreadyJoined?: boolean;
  selfId?: string;
  onWatching?(id: string, watching: boolean): void;
  onEnter?(e: MouseEvent<HTMLButtonElement>): void;
  mirror?: boolean;
  showStats?: boolean;
}) {
  const [watching, setWatching] = useState(
    () => selectionCache.get(room?.id ?? "") ?? "",
  );
  const [layout, setLayout] = useState<"grid" | "focus" | null>(
    watching ? "focus" : null,
  );
  const [menu, setMenu] = useState<"room" | "source" | "thumbnail" | null>(null);
  const [thumbnailTargetId, setThumbnailTargetId] = useState("");
  const [hiddenByRoom, setHiddenByRoom] = useState(() => new Map(hiddenThumbnailCache));
  const [lastMenu, setLastMenu] = useState<typeof menu>(null);
  useLayoutEffect(() => {
    if (menu) { setLastMenu(menu); return; }
    if (document.documentElement.classList.contains("no-anim") || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setLastMenu(null);
      return;
    }
    const timer = window.setTimeout(() => setLastMenu(null), 140);
    return () => window.clearTimeout(timer);
  }, [menu]);
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null);
  const [size, setSize] = useState("");
  const [actualFps, setActualFps] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [full, setFull] = useState(false);
  const [diagnosticsOpen,setDiagnosticsOpen]=useState(false);
  useEffect(()=>{if(!menu)setDiagnosticsOpen(false);},[menu]);
  const playbackState = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getSnapshot,
  );
  const stage = useRef<HTMLDivElement>(null);
  const membersRef = useRef<HTMLElement>(null);
  const [controlsActive,setControlsActive]=useState(false);
  const [keyboardControls,setKeyboardControls]=useState(false);
  const activityTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const revealControls=()=>{
    setControlsActive(true);
    if(activityTimer.current)clearTimeout(activityTimer.current);
    activityTimer.current=setTimeout(()=>setControlsActive(false),1800);
  };
  const previousCameraOptions = useRef(cameraOptionsOpen);
  useEffect(()=>{
    if(previousCameraOptions.current && !cameraOptionsOpen)revealControls();
    previousCameraOptions.current=cameraOptionsOpen;
  },[cameraOptionsOpen]);
  useEffect(()=>{
    const hide=()=>{setControlsActive(false);setKeyboardControls(false);};
    const keyboard=(event:KeyboardEvent)=>{if(event.key==='Tab')setKeyboardControls(true);};
    window.addEventListener('blur',hide);
    window.addEventListener('keydown',keyboard);
    return ()=>{window.removeEventListener('blur',hide);window.removeEventListener('keydown',keyboard);if(activityTimer.current)clearTimeout(activityTimer.current);};
  },[]);
  const menuRef = useRef<HTMLDivElement>(null);
  const items: PlayerItem[] = joined
    ? [
        ...(capture.stream
          ? [
              {
                id: "local-screen",
                label: "Sua tela",
                ownerId: selfId ?? room?.selfId,
                stream: capture.stream,
                local: true,
              },
            ]
          : []),
        ...(cameraStream
          ? [
              {
                id: "local-camera",
                label: "Sua câmera",
                ownerId: selfId ?? room?.selfId,
                stream: cameraStream,
                local: true,
              },
            ]
          : []),
        ...(media?.shares
          .filter((s) => !s.roomId || s.roomId === room?.id)
          .map((s) => ({
            id: s.id ?? s.peerId,
            label: s.name + " · " + s.sourceName,
            ownerId: s.peerId,
            ownerName: s.name,
            stream: s.stream,
            local: false,
          })) ?? []),
      ]
    : [];
  const stopped = (id: string) => media?.stoppedIds?.includes(id) ?? false;
  const bannerIdle = !items.some(item=>!stopped(item.id) && miniId!==item.id);
  const presenceKnown = !room?.connectionError && (!networkStatus || networkStatus==='connected');
  const idlePeople=joined ? (room?.people ?? []).filter(p=>
    !(p.id===selfId ? capture.stream || cameraStream : media?.shares.some(s=>s.peerId===p.id && (!s.roomId||s.roomId===room?.id)))
  ) : [];
  const selectedPerson=idlePeople.find(p=>'person:'+p.id===watching);
  const selected = selectedPerson ? undefined : items.find((i) => i.id === watching) ?? items[0];
  const hiddenThumbnails = hiddenByRoom.get(room?.id ?? "");
  const hiddenItems=items.filter(i=>hiddenThumbnails?.has(i.id));
  const thumbnailTarget=items.find(i=>i.id===thumbnailTargetId);
  const setThumbnailHidden=(id:string,hidden:boolean)=>{
    if(!room)return;
    const next=new Set(hiddenThumbnailCache.get(room.id));
    if(hidden)next.add(id);else next.delete(id);
    hiddenThumbnailCache.set(room.id,next);
    setHiddenByRoom(new Map(hiddenThumbnailCache));
    setMenu(null);
    stage.current?.querySelector<HTMLElement>('.o-video-tile')?.focus();
  };
  const grid = layout === "grid" || (layout === null && items.length + idlePeople.length > 1);
  useLayoutMotion(stage,[room?.id,grid,watching,miniId,...items.map(i=>i.id),...idlePeople.map(p=>p.id)].join('|'),'.o-videos>[data-motion-id]');
  useLayoutMotion(membersRef,[room?.id,...(room?.people??[]).map(p=>p.id)].join('|'),'[data-motion-id]');
  const playback = playbackState.levels[selected?.id ?? ""] ?? defaultPlayback;
  const focus = (item: PlayerItem) => {
    setWatching(item.id);
    setLayout("focus");
    if (room) selectionCache.set(room.id, item.id);
  };
  const previousCapture=useRef(capture.stream);
  const rememberedSelection=useRef(selected?.id);
  useEffect(()=>{
    const before=previousCapture.current;
    previousCapture.current=capture.stream;
    if(capture.stream && capture.stream!==before){
      const prior=rememberedSelection.current;
      setWatching(prior&&items.some(i=>i.id===prior)?prior:'local-screen');
      setLayout('focus');
    }
    rememberedSelection.current=selected?.id;
  },[capture.stream,selected?.id]);
  const selectedSourceStillExpected = !!room && joined && watching.startsWith(room.id + ":") &&
    (!presenceKnown || room.people.some(person =>
      (person.sharing && watching === room.id + ":" + person.id + ":screen") ||
      (person.cameraSharing && watching === room.id + ":" + person.id + ":camera")));
  useEffect(() => {
    if (watching && !selectedSourceStillExpected &&
        !items.some((i) => i.id === watching) && !idlePeople.some(p=>'person:'+p.id===watching)) {
      setWatching("");
      setLayout(null);
      if (room) selectionCache.delete(room.id);
    }
  }, [items.map((i) => i.id).join("|"), idlePeople.map(p=>p.id).join('|'), watching, room?.id, selectedSourceStillExpected]);
  useLayoutEffect(() => {
    const id =
      selected && !selected.local && !stopped(selected.id) && selected.id !== miniId
        ? selected.id
        : null;
    setVisible(id);
    return () => {
      if (id && getSnapshot().visibleId === id) setVisible(null);
    };
  }, [selected?.id, selected?.local, miniId, media?.stoppedIds?.join("|")]);
  useEffect(() => {
    setActualFps(null);
  }, [selected?.stream]);
  useEffect(() => {
    const changed = () => setFull(document.fullscreenElement === stage.current);
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  useEffect(() => {
    if (!menu) return;
    const opener = document.activeElement as HTMLElement | null;
    menuRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        setMenu(null);
        requestAnimationFrame(() => opener?.isConnected && opener.focus());
      }
    };
    const pointer = (e: globalThis.PointerEvent) => {
      if (!(e.target as HTMLElement).closest(".o-player-menu,.o-menu-trigger"))
        setMenu(null);
    };
    window.addEventListener("keydown", close);
    window.addEventListener("pointerdown", pointer);
    return () => {
      window.removeEventListener("keydown", close);
      window.removeEventListener("pointerdown", pointer);
    };
  }, [menu]);
  useLayoutEffect(() => {
    if (!point || !menu || !stage.current || !menuRef.current) return;
    const box = stage.current.getBoundingClientRect();
    const panel = menuRef.current.getBoundingClientRect();
    const x = Math.max(8, Math.min(point.x, box.width - panel.width - 8));
    const y = Math.max(8, Math.min(point.y, box.height - panel.height - 8));
    if (point.x !== x || point.y !== y) setPoint({x, y});
  }, [menu, point]);
  const audio = (patch: Partial<typeof playback>) => {
    if (selected && !selected.local) setPlayback(selected.id, patch);
  };
  const fullscreen = () => {
    setError("");
    if (stage.current)
      void toggleStageFullscreen(stage.current).catch(() =>
        setError("Não foi possível alterar a tela cheia."),
      );
  };
  if (!room)
    return (
      <div className="v-empty">
        <MonitorPlay size={38} />
        <h2>Escolha uma sala</h2>
        <button className="btn primary" onClick={onRooms}>
          <ArrowLeft size={16} />
          Salas
        </button>
      </div>
    );
  return (
    <>
      <div className="o-call-layout" data-preview={!joined}>
        <div
          ref={stage}
          className="o-stage"
          data-banner-idle={bannerIdle && !!room.visual?.banner}
          style={roomAccentStyle(room.visual)}
          data-menu-open={!!menu || cameraOptionsOpen}
          data-camera-options-open={cameraOptionsOpen}
          data-controls-active={controlsActive || keyboardControls}
          onPointerMove={revealControls}
          onPointerDown={()=>{setKeyboardControls(false);revealControls();}}
          onPointerLeave={()=>setControlsActive(false)}
          onContextMenu={e=>{
            if (!joined || (e.target as HTMLElement).closest('button, input, summary, .o-player-menu')) return;
            e.preventDefault();
            const rect=e.currentTarget.getBoundingClientRect();
            setPoint({x:Math.max(8,e.clientX-rect.left),y:Math.max(36,e.clientY-rect.top)});
            setMenu('room');
          }}
          onKeyDown={e=>{
            if(e.key==='Tab'||e.key==='ArrowRight'||e.key==='ArrowLeft')setKeyboardControls(true);
            if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')) {
              const target=e.target as HTMLElement;
              if(target!==e.currentTarget && !target.matches('.o-video-tile,.o-stream-preview button'))return;
              e.preventDefault();
              const rect=target.getBoundingClientRect();
              target.dispatchEvent(new window.MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2}));
            }
          }}
          onFocus={e=>{if(e.target.matches(':focus-visible'))setKeyboardControls(true);}}
          onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setKeyboardControls(false);}}
          tabIndex={-1}
        >
          {bannerIdle && room.visual?.banner && <div className="o-room-backdrop" aria-hidden="true"><RoomBanner visual={room.visual}/></div>}
          {joined && room.connectionError && <div className="o-coordination-status" role="status">
            <span>{room.connectionError}</span>
            {onRetryCoordination && !room.connectionError.startsWith("Transferindo") &&
              <button type="button" className="btn ghost sm" onClick={() => void onRetryCoordination().catch(() => setError("Não foi possível retomar a coordenação."))}>Tentar novamente</button>}
          </div>}
          {showStats && selected && <div className="o-stage-info" aria-label="Estatísticas do vídeo selecionado">
            <span>
              {size}
              {actualFps !== null && <small> · {actualFps} fps exibidos</small>}
              {selected.id === 'local-screen' && capture.stream && (
                <small>
                  {" "}
                  · até {(capture.quality ?? defaultQuality).bitrate} Mbps
                </small>
              )}
            </span>
          </div>}
          {items.length || (joined && room.people.length) ? (
            <>
              <div className={"o-videos " + (grid ? "grid" : "focus")}>
                {items.map((item) => (
                  <div
                    key={item.id}
                    data-motion-id={item.id}
                    data-source-id={item.id}
                    data-thumbnail={!grid && item.id!==selected?.id}
                    hidden={!grid && item.id!==selected?.id && !!hiddenThumbnails?.has(item.id)}
                    role="group"
                    aria-keyshortcuts="Enter Space"
                    tabIndex={0}
                    aria-label={item.label}
                    onKeyDown={(e) => {
                      if (
                        e.target === e.currentTarget &&
                        (e.key === "Enter" || e.key === " ")
                      ) {
                        e.preventDefault();
                        if (grid || item.id!==selected?.id) focus(item);
                        else setLayout("grid");
                      }
                    }}
                    className={
                      "o-video-tile " +
                      (item.id === selected?.id ? "chosen" : !grid ? "o-inline-preview o-stream-preview" : "")
                    }
                    onClick={() => {
                      if (grid || item.id!==selected?.id) focus(item);
                      else setLayout("grid");
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if(!grid && item.id!==selected?.id){
                        const rect=stage.current!.getBoundingClientRect();
                        setThumbnailTargetId(item.id);setPoint({x:Math.max(8,e.clientX-rect.left),y:Math.max(36,e.clientY-rect.top)});setMenu('thumbnail');return;
                      }
                      e.currentTarget.focus({preventScroll: true});
                      setWatching(item.id);
                      setMenu("source");
                      const rect = stage.current!.getBoundingClientRect();
                      setPoint({
                        x: Math.max(
                          8,
                          e.clientX - rect.left,
                        ),
                        y: Math.max(
                          36,
                          e.clientY - rect.top,
                        ),
                      });
                    }}
                  >
                    {stopped(item.id) ? (
                      <div className="o-mini-placeholder">
                        {room.people.filter(p => p.id === media?.shares.find(s => s.id === item.id)?.peerId).map(p => <Avatar key={p.id} person={p} />)}
                        <strong>{item.label} · Ao vivo</strong>
                        <button className="btn ghost sm" onClick={e => { e.stopPropagation(); onWatching?.(item.id, true); }}>Assistir novamente</button>
                      </div>
                    ) : miniId === item.id ? (
                      <div className="o-mini-placeholder">
                        <PictureInPicture2 size={34} />
                        <span>Vídeo no mini player</span>
                        <button className="btn ghost sm" onClick={e => { e.stopPropagation(); onReturnMini?.(); }}>
                          Trazer de volta
                        </button>
                      </div>
                    ) : (
                      <div
                        className={
                          item.id === "local-camera" && mirror
                            ? "o-camera-mirrored"
                            : "o-tile-surface"
                        }
                      >
                        <VideoSurface
                          stream={item.stream}
                          local={item.local}
                          muted={item.id !== selected?.id || playback.muted}
                          volume={playback.volume}
                          visible={grid || item.id===selected?.id || !hiddenThumbnails?.has(item.id)}
                          onSize={
                            showStats && item.id === selected?.id ? setSize : undefined
                          }
                          onFps={
                            showStats && item.id === selected?.id ? setActualFps : undefined
                          }
                        />
                      </div>
                    )}
                    <SourceOwner item={item} room={room} />
                    <SourceControls item={item} room={room} selfId={selfId}
                      viewers={media?.viewers?.[item.local ? room.id + ":" + item.id : item.id] ?? []}
                      stopped={stopped(item.id)} full={full}
                      mini={() => onMini?.(item)}
                      fullscreen={() => { focus(item); fullscreen(); }}
                    />
                    {!grid && item.id!==selected?.id && <button type="button" className="o-hide-self-preview" aria-label={'Ocultar miniatura: '+item.label} title="Ocultar miniatura" onClick={e=>{e.stopPropagation();setThumbnailHidden(item.id,true);}}><EyeOff size={15}/></button>}
                  </div>
                ))}
                {(grid || !selected) && idlePeople.filter(p=>grid || !selectedPerson || p.id===selectedPerson.id).map(p=><button type="button" data-motion-id={'person:'+p.id} className="o-person-tile" key={'person:'+p.id} aria-label={'Destacar '+p.name}
                  onClick={()=>{if(!grid && selectedPerson?.id===p.id)setLayout('grid');else {setWatching('person:'+p.id);setLayout('focus');}}}>
                  <Avatar person={p}/><strong>{p.id===selfId?'Você':p.name}</strong><small>Na sala</small>
                </button>)}
              </div>
            </>
          ) : (
            <div className={"o-stage-empty"+(!joined?" o-room-preview":"")} style={!joined?roomAccentStyle(room.visual):undefined}>
              <span className="o-empty-symbol">
                {joined ? <MonitorUp size={36} /> : <RoomVisual kind={room.kind} visual={room.visual}/>}
              </span>
              <h2>{joined ? "O que vamos compartilhar?" : room.name}</h2>
              {(joined || room.description) && <p>{joined ? "Uma tela, uma câmera, um momento juntos." : room.description}</p>}
              {!joined && room.connectionError && <p role="status" className="of-asset-error">{room.connectionError}</p>}
              {!joined && room.assetError && <p role="status" className="of-asset-error">{room.assetError}<button type="button" onClick={onRetryAssets}>Tentar novamente</button></p>}
              <button
                className="btn primary"
                onClick={joined ? onShare : onEnter}
                disabled={capture.pending || roomBusy}
              >
                {joined ? <MonitorUp size={16} /> : <DoorOpen size={16} />}
                {joined ? "Compartilhar tela" : alreadyJoined ? "Voltar para a sala" : "Entrar na sala"}
              </button>
            </div>
          )}
          {(menu || lastMenu) && (
            <div
              ref={menuRef}
              data-exiting={!menu}
              inert={!menu}
              className="o-player-menu o-context-player"
              style={
                point
                  ? {
                      left: point.x,
                      top: point.y,
                      bottom: "auto",
                      right: "auto",
                      transform: "none",
                    }
                  : undefined
              }
              role="dialog"
              aria-label="Opções da transmissão"
            >
              <strong>{(menu ?? lastMenu)==='thumbnail' ? thumbnailTarget?.label : selected?.label ?? "Sala"}</strong>
              {(menu ?? lastMenu)==='thumbnail' && thumbnailTarget && <button onClick={()=>setThumbnailHidden(thumbnailTarget.id,true)}>
                <EyeOff size={16}/> Ocultar esta miniatura
              </button>}
              {(menu ?? lastMenu) === 'source' && selected && !selected.local && !stopped(selected.id) && (
                <>
                  <button onClick={() => audio({ muted: !playback.muted })}>
                    {playback.muted ? (
                      <Volume2 size={16} />
                    ) : (
                      <VolumeX size={16} />
                    )}{" "}
                    {playback.muted ? "Ouvir áudio" : "Silenciar"}
                  </button>
                  <label className="o-menu-volume">
                    Volume <output>{playback.volume}%</output>
                    <input
                      type="range"
                      min="0"
                      max="200"
                      value={playback.volume}
                      aria-label="Volume da transmissão"
                      onChange={(e) =>
                        audio({ volume: Number(e.target.value), muted: false })
                      }
                    />
                    <span>
                      0% <i>100%</i> 200%
                    </span>
                  </label>
                </>
              )}
              {(menu ?? lastMenu) === 'source' && selected && !stopped(selected.id) && (
                <>
                  <button
                    onClick={() => {
                      if (selected) focus(selected);
                      fullscreen();
                      setMenu(null);
                    }}
                  >
                    {full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}{" "}
                    {full ? "Sair da tela cheia" : "Tela cheia"}
                  </button>
                  <button
                    onClick={() => {
                      onMini?.(selected);
                      setMenu(null);
                    }}
                  >
                    <PictureInPicture2 size={16} /> Mini player
                  </button>
                </>
              )}
              {(menu ?? lastMenu) === "source" && selected && !selected.local && !stopped(selected.id) && (
                <button onClick={() => {
                  if (miniId === selected.id) onReturnMini?.();
                  onWatching?.(selected.id, false);
                  setMenu(null);
                }}>Parar de assistir</button>
              )}
              {(menu ?? lastMenu)==='source' && selected && !selected.local && <button onClick={()=>{
                const peerId=media?.shares.find(s=>(s.id??s.peerId)===selected.id)?.peerId;
                setMenu(null);
                if(peerId)void onRetryMedia?.(peerId).catch(()=>setError('Não foi possível reconectar esta transmissão.'));
              }}>Reconectar esta transmissão</button>}
              {(menu ?? lastMenu)!=='thumbnail' && hiddenItems.map(item=><button key={'restore:'+item.id} onClick={()=>setThumbnailHidden(item.id,false)}>
                <Eye size={16}/> {'Mostrar miniatura: '+item.label}
              </button>)}
              {(menu ?? lastMenu) && (menu ?? lastMenu)!=='thumbnail' && (
                <>
                  <button
                    onClick={() => {
                      setMenu(null);
                      void onRetryMedia?.().catch(() =>
                        setError("Não foi possível reconectar a mídia."),
                      );
                    }}
                  >
                    <RefreshCw size={18}/> Reconectar mídia
                  </button>
                  <details
                    onToggle={(e) => {
                      setDiagnosticsOpen(e.currentTarget.open);
                    }}
                  >
                    <summary>Diagnóstico da conexão</summary>
                    {diagnosticsOpen && <ConnectionDiagnostics diagnostics={media?.diagnostics ?? []} room={room} refresh={onDiagnose}
                      sources={[
                        ...items.flatMap(i=>i.stream.getVideoTracks().map(t=>{const settings=t.getSettings?.();return {trackId:t.id,track:t,label:i.label,local:i.local,
                          capture:i.local?{width:settings?.width,height:settings?.height,frameRate:settings?.frameRate,state:t.readyState,enabled:t.enabled,muted:t.muted}:undefined,
                          requested:i.id==='local-screen'?capture.quality:undefined};})),
                      ]}/>}
                  </details>
                  <small className="o-menu-connection" data-connected={networkStatus==="connected"}>
                    {networkStatus === "connected"
                      ? "Conexão ativa"
                      : "Conexão local"}
                  </small>
                </>
              )}
            </div>
          )}
          {joined && (
            <div
              className="o-player-controls"
              role="toolbar"
              aria-label="Controles da transmissão"
            >
              <button
                className={"o-control " + (capture.stream ? "active" : "")}
                title={capture.stream ? "Trocar fonte" : "Compartilhar tela"}
                aria-label={
                  capture.stream ? "Trocar fonte" : "Compartilhar tela"
                }
                onClick={onShare}
                disabled={capture.pending || roomBusy}
              >
                <MonitorUp size={19} />
              </button>
              {capture.stream && (
                <button
                  className="o-control o-stop"
                  onClick={onStop}
                  aria-label="Parar tela"
                >
                  <Square size={15} />
                  <span>Parar tela</span>
                </button>
              )}
              <button
                className={"o-control " + (cameraStream ? "active" : "")}
                title={cameraStream ? "Desligar câmera" : "Ligar câmera"}
                aria-label={cameraStream ? "Desligar câmera" : "Ligar câmera"}
                onClick={(e) =>
                  cameraStream ? onStopCamera?.() : onCamera?.(e)
                }
              >
                <Camera size={18} />
              </button>
              {onCameraOptions && <button className="o-control o-camera-options" aria-label="Opções da câmera" title="Opções da câmera" aria-haspopup="dialog" aria-expanded={cameraOptionsOpen} aria-controls={cameraOptionsOpen?'oleaf-camera-options':undefined} onClick={onCameraOptions}><ChevronDown size={13}/></button>}
              {capture.stream && (
                <button
                  className="o-control"
                  aria-label="Ajustar transmissão"
                  title="Ajustar transmissão"
                  onClick={onAudio}
                >
                  <SlidersHorizontal size={18} />
                </button>
              )}
              <button
                className="o-control"
                title={grid ? "Modo foco" : "Modo grade"}
                aria-label={grid ? "Modo foco" : "Modo grade"}
                aria-pressed={grid}
                onClick={() => setLayout(grid ? "focus" : "grid")}
              >
                <Grid2X2 size={18} />
              </button>
              <span className="o-controls-divider" />
              <button
                className="o-control o-leave"
                title="Sair desta sala"
                aria-label="Sair desta sala"
                onClick={onLeave}
                disabled={roomBusy}
              >
                <DoorOpen size={21} />
              </button>
            </div>
          )}
          {joined && (error || capture.error || media?.errorsByRoom?.[room.id]) && (
            <div className="o-stage-error" role="alert">{error || capture.error || media?.errorsByRoom?.[room.id]}</div>
          )}
        </div>
        <aside ref={membersRef} className="v-call-members">
          <div className="v-section-label">
            <span>Participantes</span>
            <span>{presenceKnown ? room.people.length : '—'}</span>
          </div>
          {room.people.map((person) => (
            <div className="v-member" data-motion-id={person.id ?? person.name} key={person.id ?? person.name}>
              <Avatar person={person} />
              <span>
                {person.name}
                <small>
                  {person.sharing
                    ? "Compartilhando tela"
                    : person.cameraSharing
                      ? "Câmera ligada"
                      : person.id === room.ownerId
                        ? "Criador da sala"
                        : "Na sala"}
                </small>
              </span>
            </div>
          ))}
          {!room.people.length && (
            <div className="o-members-empty" role="status"><UsersRound size={30}/><p>{presenceKnown ? 'Ninguém na sala agora' : 'Aguardando conexão'}</p></div>
          )}
        </aside>
      </div>
    </>
  );
}

function SourceOwner({item, room}: {item: PlayerItem; room: Room}) {
  const person = item.ownerId ? room.people.find(p => p.id === item.ownerId) : undefined;
  const name = item.local ? "Você" : person?.name || item.ownerName?.trim() || "Participante";
  const owner = person ?? {
    name,
    initials: name.split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase(),
    color: "",
  };
  return <div className="o-source-owner" data-owner-id={item.ownerId}>
    <Avatar person={owner} small />
    <span className="o-source-owner-name" title={name}>{name}</span>
  </div>;
}

function SourceControls({item, room, selfId, viewers, stopped, full, mini, fullscreen}: {
  item: PlayerItem; room: Room; selfId?: string; viewers: string[]; stopped: boolean;
  full: boolean; mini(): void; fullscreen(): void;
}) {
  const [panel, setPanel] = useState<"viewers" | "sound" | null>(null);
  const popupId = useId();
  const previousPanel = useRef(panel);
  useLayoutEffect(() => { if (panel) previousPanel.current = panel; }, [panel]);
  const controls = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const levels = useSyncExternalStore(subscribe, getSnapshot, getSnapshot).levels[item.id] ?? defaultPlayback;
  useEffect(() => {
    if (!panel) return;
    const close = (event: PointerEvent) => {
      if (!controls.current?.contains(event.target as Node)) setPanel(null);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        trigger.current?.focus();
        setPanel(null);
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", key, true);
    };
  }, [panel]);
  return <div ref={controls} className="o-source-controls" onClick={e => e.stopPropagation()}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setPanel(null); }}
      >
    <button type="button" className="o-control" aria-label={`Quem está assistindo (${viewers.length})`} aria-controls={popupId} aria-expanded={panel === "viewers"}
      title="Quem está assistindo" onClick={e => {trigger.current=e.currentTarget;setPanel(panel==='viewers'?null:'viewers');}}><Eye size={16}/>{viewers.length}</button>
    {!item.local && <button type="button" className="o-control" disabled={stopped} aria-label="Volume da transmissão" aria-controls={popupId} aria-expanded={panel === "sound"}
      onClick={e => {trigger.current = e.currentTarget; setPanel(panel === "sound" ? null : "sound");}}>
      {levels.muted ? <VolumeX size={16}/> : <Volume2 size={16}/>}</button>}
    <button className="o-control" disabled={stopped} aria-label="Abrir mini player" title="Mini player" onClick={mini}><PictureInPicture2 size={16}/></button>
    <button className="o-control" aria-label={full ? "Sair da tela cheia" : "Tela cheia"} title={full ? "Sair da tela cheia" : "Tela cheia"} onClick={fullscreen}>{full ? <Minimize2 size={16}/> : <Maximize2 size={16}/>}</button>
    <div id={popupId} className="o-source-popup" tabIndex={panel === "viewers" ? 0 : -1} inert={!panel} data-open={!!panel} role="group" aria-label={panel === "sound" ? "Som da transmissão" : "Quem está assistindo"}>
      {(panel ?? previousPanel.current) === "sound" ? <>
        <label>Volume <output>{levels.volume}%</output><input type="range" min="0" max="200" aria-label="Volume da transmissão" value={levels.volume} onChange={e => setPlayback(item.id, { volume:Number(e.target.value), muted:false })}/></label>
        <button className="btn ghost sm" onClick={() => setPlayback(item.id, {muted:!levels.muted})}>{levels.muted ? "Ouvir áudio" : "Silenciar"}</button>
      </> : <><strong>Quem está assistindo</strong>
        {room.people.filter(p => p.id && viewers.includes(p.id)).map(p => <div className="v-member" key={p.id}><Avatar person={p} small/>{p.name}{p.id === selfId && " (você)"}</div>)}
        {!viewers.length && <div className="o-menu-empty"><UsersRound size={31}/><small>Ninguém está assistindo.</small></div>}
      </>}
    </div>
  </div>;
}
