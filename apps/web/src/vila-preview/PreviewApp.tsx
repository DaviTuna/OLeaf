import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from "react";
import {
  Check,
  DoorOpen,
  House,
  LayoutGrid,
  Plus,
  Settings,
  Square,
  X,
} from "lucide-react";
import {
  defaultPreferences,
  loadStartupPreferences,
  getAppearance,
  applyAppearance,
  savePreferences,
  type Preferences,
} from "./appearance";
import { Avatar } from "./components";
import {motionAllowed,uiMotion} from './layout-motion';
import { RoomsView } from "./RoomsView";
import { roomIcon } from "./room-icons";
import { CallView, type PlayerItem } from "./CallView";
import { SettingsView } from "./SettingsView";
import {
  CaptureSession,
  type CaptureSource,
  type CaptureAudio,
} from "./capture-session";
import { CameraSession } from "./camera-session";
import { CameraPanel, loadCameraPreferences } from "./CameraPanel";
import { ConnectedRooms } from "./ConnectedRooms";
import { RoomVisual } from "./RoomVisual";
import { RoomMenu } from "./RoomMenu";
import {
  usePersonalRooms,
  roomAccentStyle,
  type RoomVisualData,
} from "./room-personalization";
import { playAppSound } from "./app-sounds";
import { SourcePicker } from "./SourcePicker";
import { LocalRoomService } from "./local-room-service";
import { RoomController } from "./room-controller";
import { RoomDialogs, type RoomPanel } from "./RoomDialogs";
import {
  roomErrorMessage,
  type Room,
  type RoomInput,
  type RoomRecord,
} from "./rooms";
import { PilotClient, type PilotConfig } from "./pilot-client";
import {DirectClient,type DirectBridge} from "./direct-client";
import { RemoteRoomService } from "./remote-room-service";
import { PeerSession, type PeerSnapshot } from "./peer-session";
import { PilotSettings } from "./PilotSettings";
import { LeafMark } from "./LeafArtwork";
import { useMiniPlayer } from "./use-mini-player";
import { loadQuality, saveQuality, type Quality } from "./quality";
import {
  getSnapshot as getPlaybackSnapshot,
  subscribe as subscribePlayback,
  setPlayback,
} from "./playback";
import { AudioSurface } from "./AudioSurface";
import {ConnectionHelp} from './ConnectionHelp';
import {saveConnectionHelpState} from './connection-help-state';
import {HomeView} from "./HomeView";
import {FirstUse} from "./FirstUse";
import {firstUseComplete,markFirstUseComplete,loadLocalName,saveLocalName} from "./first-use";
import {readRoomImageSource} from "./room-image-crop";
import {BannerMigration} from "./banner-migration";
declare global {
  interface Window {
    vilaPilot?: { getConfig(): Promise<PilotConfig | null> };
    oleafDirect?:DirectBridge;
    vilaWindow?: {
      platform?: string;
      copyInvitation?(text: string): Promise<void>;
      onVisibilityChanged?(listener:(visible:boolean)=>void):()=>void;
      openCreatorInstagram?(): Promise<void>;
      appearance(theme: string): Promise<void>;
      authorizeMini?(): Promise<void>;
      trayStatus?(status: {
        rooms: number;
        screen: boolean;
        camera: boolean;
        roomName?: string;
        audio?: boolean;
        animations?: boolean;
        appearance?: {theme:string;accent:string;onAccent:string};
      }): Promise<void>;
      onTrayCommand?(listener: (action: string) => void): () => void;
    };
  }
}
type Page = "home" | "rooms" | "call" | "settings";
type Anchor = { origin: DOMRect; opener: HTMLButtonElement };
type Panel =
  | RoomPanel
  | ({ kind: "share"; roomId: string; settings?: boolean } & Anchor)
  | ({ kind: "camera"; roomId: string; closing?: boolean } & Anchor)
  | null;
const stableOpener = (e: MouseEvent<HTMLButtonElement>) => {
  const id = e.currentTarget.closest<HTMLElement>("[data-room-menu-trigger]")
    ?.dataset.roomMenuTrigger;
  const node = id ? document.getElementById(id) : null;
  return node instanceof HTMLButtonElement ? node : e.currentTarget;
};
const anchor = (e: MouseEvent<HTMLButtonElement>): Anchor => ({
  origin: stableOpener(e).getBoundingClientRect(),
  opener: stableOpener(e),
});
const offlineNetwork = {
  status: "idle" as const,
  rooms: [],
  activeRoomId: null,
  joinedRoomIds: [] as string[],
  revision: -1,
  error: "",
  iceServers: [],
  name: "Você",
  avatarUrl: undefined as string | undefined,
};
const offlineMedia: PeerSnapshot = { shares: [], peers: [], error: "", diagnostics: [] };
const noopSubscribe = () => () => {};
const getOfflineNetwork = () => offlineNetwork,
  getOfflineMedia = () => offlineMedia;
export function PreviewApp() {
  const [config, setConfig] = useState<PilotConfig | null | undefined>(
      undefined,
    ),
    [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    Promise.resolve(window.vilaPilot?.getConfig() ?? null)
      .then((v) => {
        if (!cancelled) setConfig(v);
      })
      .catch(() => {
        if (!cancelled)
          setError("Não foi possível ler a configuração de conexão.");
      });
    return () => {
      cancelled = true;
    };
  }, []);
  if (error)
    return (
      <div className="v-room-state" role="alert">
        {error}
      </div>
    );
  if (config === undefined)
    return (
      <div className="v-room-state" role="status">
        Abrindo OLeaf…
      </div>
    );
  return <OLeafApp config={config} />;
}
function OLeafApp({ config }: { config: PilotConfig | null }) {
  const [pilot] = useState(() => (config ? config.direct && window.oleafDirect ? new DirectClient(config,{bridge:window.oleafDirect}) : new PilotClient(config) : null)),
    [peers] = useState(() => (pilot ? new PeerSession(pilot) : null));
  const networkState = useSyncExternalStore(
    pilot?.subscribe ?? noopSubscribe,
    pilot?.getSnapshot ?? getOfflineNetwork,
  );
  const [localName,setLocalName]=useState(()=>loadLocalName(localStorage));
  const network=pilot?networkState:{...networkState,name:localName};
  const media = useSyncExternalStore(
    peers?.subscribe ?? noopSubscribe,
    peers?.getSnapshot ?? getOfflineMedia,
  );
  const playback = useSyncExternalStore(subscribePlayback, getPlaybackSnapshot);
  const [capture] = useState(
    () =>
      new CaptureSession({
        desktop: window.vilaCapture,
        getDisplayMedia: (c) => navigator.mediaDevices.getDisplayMedia(c),
      }),
  );
  const [camera] = useState(
    () =>
      new CameraSession({
        getUserMedia: (c) => navigator.mediaDevices.getUserMedia(c),
        authorize: () =>
          window.vilaCapture?.authorizeCamera?.() ?? Promise.resolve(),
      }),
  );
  const captureState = useSyncExternalStore(
      capture.subscribe,
      capture.getSnapshot,
    ),
    cameraState = useSyncExternalStore(camera.subscribe, camera.getSnapshot);
  const [screenRoom, setScreenRoom] = useState<string | null>(null),
    [cameraRoom, setCameraRoom] = useState<string | null>(null);
  const [publishedScreen, setPublishedScreen] = useState<string | null>(null),
    [publishedCamera, setPublishedCamera] = useState<string | null>(null);
  const [quality, setQuality] = useState(() => loadQuality());
  const [roomController] = useState(
    () =>
      new RoomController(
        pilot
          ? new RemoteRoomService(pilot)
          : new LocalRoomService({ storage: localStorage }),
        pilot?.identity,
      ),
  );
  const roomState = useSyncExternalStore(
      roomController.subscribe,
      roomController.getSnapshot,
    ),
    rooms = usePersonalRooms(roomState.rooms);
  const [previewRoomId, setPreviewRoomId] = useState<string | null>(null);
  const migratedBanners=useRef(new BannerMigration());
  useEffect(()=>{
    if(roomState.status!=="ready"||roomState.busy)return;
    let cancelled=false;
    const migrate=async()=>{
      for(const room of rooms){
        if(cancelled)return;
        if(!room.canManage||!room.visual?.banner||room.visual.bannerFraming)continue;
        const key=room.id+":"+(room.visual.bannerId??room.visual.banner);
        if(!migratedBanners.current.shouldTry(key))continue;
        try{
          const saved=await migratedBanners.current.read(key,()=>readRoomImageSource(room.visual.banner!));
          if(cancelled)return;
          if(!saved){migratedBanners.current.complete(key);continue;}
          const current=roomController.getSnapshot().rooms.find(value=>value.id===room.id);
          if(saved.source!==room.visual.banner&&current?.canManage&&(current.visual?.banner??room.visual.banner)===room.visual.banner&&!current.visual?.bannerFraming){
            await roomController.update(room.id,{name:current.name,description:current.description,kind:current.kind,visual:{...room.visual,...current.visual,banner:saved.source,bannerId:undefined,bannerFraming:saved.framing}});
            migratedBanners.current.complete(key);
          }
        }catch{migratedBanners.current.failed(key); /* Preserve the last valid signed room. */ }
      }
    };
    void migrate();return()=>{cancelled=true;};
  },[roomState.status,roomState.busy,rooms,roomController]);
  const pageSurface = useRef<HTMLDivElement>(null);
  const pageAnimation = useRef<Animation|null>(null);
  const outgoingPage = useRef<{node:HTMLElement;animation?:Animation}|null>(null);
  const pageScroll = useRef(new Map<Page,number>());
  const pageRef = useRef<Page>('home');
  const surfacePage = useRef<Page>('home');
  const [roomsQuery,setRoomsQuery] = useState('');
  const helpOpener=useRef<HTMLElement|null>(null);
  const [connectionHelpOpen,setConnectionHelpOpen]=useState(false);
  const [firstUse,setFirstUse]=useState(()=>!firstUseComplete(localStorage));
  const [tourReplay,setTourReplay]=useState(false);
  const [mirror, setMirror] = useState(() => loadCameraPreferences().mirror);
  const [page, commitPage] = useState<Page>("home"),
    [panel, setPanel] = useState<Panel>(null);
  const [preferences, setPreferences] = useState<Preferences>(() => {
    try {
      return loadStartupPreferences(localStorage);
    } catch {
      return { ...defaultPreferences };
    }
  });
  const [accentDraft, setAccentDraft] = useState<string | null | undefined>(
      undefined,
    ),
    [reduced, setReduced] = useState(
      () => matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
  const [notice, setNotice] = useState<{ text: string; id: number } | null>(
      null,
    ),
    [storageError, setStorageError] = useState(false);
  const [miniTarget, setMiniTarget] = useState<string | null>(null);
  const trayRoom = useRef<string | null>(null);
  trayRoom.current = screenRoom ?? cameraRoom ?? roomState.activeRoomId;
  const receivedShares = media.shares.filter(
    (s) =>
      !!s.roomId &&
      roomState.joinedRoomIds.includes(s.roomId),
  );
  const miniItem: PlayerItem | undefined =
    miniTarget === "local-screen" && captureState.stream
      ? {
          id: miniTarget,
          label: "Sua tela",
          stream: captureState.stream,
          local: true,
        }
      : miniTarget === "local-camera" && cameraState.stream && cameraRoom
        ? {
            id: miniTarget,
            label: "Sua câmera",
            stream: cameraState.stream,
            local: true,
          }
        : !media.stoppedIds?.includes(miniTarget ?? "") && receivedShares.find((s) => (s.id ?? s.peerId) === miniTarget)
          ? (() => {
              const s = receivedShares.find(
                (s) => (s.id ?? s.peerId) === miniTarget,
              )!;
              return {
                id: s.id ?? s.peerId,
                label: s.name + " · " + s.sourceName,
                stream: s.stream,
                local: false,
              };
            })()
          : undefined;
  const mini = useMiniPlayer(
    miniItem
      ? {
          ...miniItem,
          avatarUrl: miniItem.local
            ? network.avatarUrl
            : roomsAvatar(miniItem.id),
        }
      : undefined,
    (id) => {
      if (id === "local-camera") {
        camera.stop();
        setCameraRoom(null);
        setPublishedCamera(null);
      } else {
        capture.stop();
        setScreenRoom(null);
        setPublishedScreen(null);
      }
    },
  );
  function roomsAvatar(id: string) {
    const share = receivedShares.find((s) => (s.id ?? s.peerId) === id);
    return roomController
      .getSnapshot()
      .rooms.find((r) => r.id === share?.roomId)
      ?.people.find((p) => p.id === share?.peerId)?.avatarUrl;
  }
  const previousMedia = useRef({ screen: false, camera: false });
  const suppressedStop = useRef(false);
  useEffect(() => {
    const next = {
      screen: !!captureState.stream && !!publishedScreen,
      camera: !!cameraState.stream && !!publishedCamera,
    };
    const prev = previousMedia.current;
    if (!prev.screen && next.screen)
      playAppSound("screenStart", preferences.sounds);
    if (!prev.camera && next.camera)
      playAppSound("cameraStart", preferences.sounds);
    if (!suppressedStop.current) {
      if (prev.screen && !next.screen)
        playAppSound("screenStop", preferences.sounds);
      if (prev.camera && !next.camera)
        playAppSound("cameraStop", preferences.sounds);
    }
    suppressedStop.current = false;
    previousMedia.current = next;
  }, [
    captureState.stream,
    publishedScreen,
    cameraState.stream,
    publishedCamera,
    preferences.sounds,
  ]);
  const motion = preferences.animations && !reduced,
    activeRoom = rooms.find(
      (r) => r.id === (previewRoomId ?? roomState.activeRoomId),
    );
  const panelRoom =
    panel && "roomId" in panel
      ? rooms.find((r) => r.id === panel.roomId)
      : undefined;
  function setPage(next:Page) {
    if(next===pageRef.current)return;
    const node=pageSurface.current,main=node?.parentElement;
    if(main)pageScroll.current.set(pageRef.current,main.scrollTop);
    outgoingPage.current?.animation?.cancel();outgoingPage.current?.node.remove();outgoingPage.current=null;
    // Only non-media presentation is snapshotted. Never duplicate players,
    // tracks, canvas surfaces or their decoding/rendering work for a fade.
    if(node && motionAllowed() && !node.querySelector('video,audio,canvas,iframe')) {
      const box=node.getBoundingClientRect(),ghost=node.cloneNode(true) as HTMLElement;
      ghost.dataset.pageExit='';ghost.inert=true;ghost.setAttribute('aria-hidden','true');
      for(const el of [ghost,...ghost.querySelectorAll<HTMLElement>('*')]){
        el.removeAttribute('id');el.style.setProperty('animation','none','important');el.style.setProperty('transition','none','important');
      }
      Object.assign(ghost.style,{position:'fixed',left:`${box.left}px`,top:`${box.top}px`,width:`${box.width}px`,height:`${box.height}px`,minHeight:'0',margin:'0',pointerEvents:'none',zIndex:'30',opacity:getComputedStyle(node).opacity});
      main?.append(ghost);outgoingPage.current={node:ghost};
    }
    pageRef.current=next;commitPage(next);
  }
  useLayoutEffect(() => {
    const node=pageSurface.current;if(!node)return;
    if(surfacePage.current!==page){if(node.parentElement)node.parentElement.scrollTop=pageScroll.current.get(page)??0;surfacePage.current=page;}
    const outgoing=outgoingPage.current;
    if(outgoing){
      if(!motion || !motionAllowed()){outgoing.node.remove();outgoingPage.current=null;}
      else if(!outgoing.animation){
        const animation=outgoing.node.animate([{opacity:outgoing.node.style.opacity||1},{opacity:0}],{duration:uiMotion.menu,easing:uiMotion.easing});outgoing.animation=animation;
        void animation.finished.catch(()=>{}).finally(()=>{outgoing.node.remove();if(outgoingPage.current===outgoing)outgoingPage.current=null;});
      }
    }
    const previous=pageAnimation.current;
    const frame=previous?{opacity:getComputedStyle(node).opacity,transform:getComputedStyle(node).transform}:{opacity:.35,transform:'translateY(7px)'};
    previous?.cancel();pageAnimation.current=null;
    if(!motion || !motionAllowed() || typeof node.animate!=='function')return;
    const animation=node.animate([frame,{opacity:1,transform:'none'}],{duration:uiMotion.panel,easing:uiMotion.easing,fill:'both'});
    pageAnimation.current=animation;
    void animation.finished.catch(()=>{}).finally(()=>{if(pageAnimation.current===animation){pageAnimation.current=null;animation.cancel();}});
  },[page,previewRoomId,activeRoom?.id,motion]);
  useEffect(()=>()=>{pageAnimation.current?.cancel();outgoingPage.current?.animation?.cancel();outgoingPage.current?.node.remove();},[]);
  const theme = preferences.theme;
  const toast = (text: string) => setNotice({ text, id: Date.now() });
  const joined = (id: string) => {
    const state = roomController.getSnapshot();
    return (
      state.joinedRoomIds.includes(id) &&
      (!pilot ||
        (pilot.getSnapshot().status === "connected" &&
          pilot.getSnapshot().joinedRoomIds.includes(id)))
    );
  };
  useEffect(() => {
    void roomController.load();
    return roomController.dispose;
  }, [roomController]);
  const lifecycle = useRef(0);
  useEffect(() => {
    const g = ++lifecycle.current;
    peers?.start();
    return () => {
      queueMicrotask(() => {
        if (lifecycle.current === g) {
          peers?.close();
          pilot?.close();
        }
      });
    };
  }, [peers, pilot]);
  useEffect(() => {
    // Capture restart commits its stream before the confirmation state updates.
    // Keep the current publication until that replacement is confirmed.
    if (screenRoom && publishedScreen && captureState.stream &&
        publishedScreen !== captureState.stream.id) return;
    void peers?.setLocalStream(
      screenRoom && publishedScreen === captureState.stream?.id
        ? captureState.stream
        : null,
      captureState.source?.name ?? "",
      screenRoom ?? undefined,
      captureState.quality ?? quality,
    );
  }, [
    peers,
    captureState.stream,
    captureState.source,
    screenRoom,
    publishedScreen,
    captureState.quality,
    quality,
  ]);
  useEffect(() => {
    void peers?.setCameraStream(
      cameraRoom && publishedCamera === cameraState.stream?.id
        ? cameraState.stream
        : null,
      cameraRoom,
    );
  }, [peers, cameraState.stream, cameraRoom, publishedCamera]);
  useEffect(() => {
    const membership = roomState.joinedRoomIds;
    if (screenRoom && !membership.includes(screenRoom)) {
      capture.stop();
      setScreenRoom(null);
      setPublishedScreen(null);
    }
    if (cameraRoom && !membership.includes(cameraRoom)) {
      camera.stop();
      setCameraRoom(null);
      setPublishedCamera(null);
    }
    if (
      panel &&
      (panel.kind === "share" || panel.kind === "camera") &&
      !membership.includes(panel.roomId)
    )
      setPanel(null);
  }, [roomState.joinedRoomIds, screenRoom, cameraRoom, panel, capture, camera]);
  useEffect(() => {
    document.getElementById("main-content")?.focus({ preventScroll: true });
  }, [page]);
  useEffect(() => {
    const stop = () => {
      capture.stop();
      camera.stop();
      peers?.close();
      pilot?.close();
    };
    window.addEventListener("beforeunload", stop);
    return () => {
      window.removeEventListener("beforeunload", stop);
      capture.stop();
      camera.stop();
    };
  }, [capture, camera, peers, pilot]);
  useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const r = () => setReduced(reduce.matches);
    reduce.addEventListener("change", r);
    const visible = () =>
      document.documentElement.classList.toggle("paused", document.hidden);
    document.addEventListener("visibilitychange", visible);
    visible();
    return () => {
      reduce.removeEventListener("change", r);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);
  useLayoutEffect(() => {
    const root = document.documentElement;
    applyAppearance(preferences, accentDraft);
    root.classList.toggle("no-anim", !motion);
  }, [theme, motion, preferences, accentDraft]);
  useEffect(()=>{void window.vilaWindow?.appearance(theme).catch(()=>{});},[theme]);
  useEffect(() => {
    try {
      setStorageError(!savePreferences(localStorage, preferences));
    } catch {
      setStorageError(true);
    }
  }, [preferences]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5500);
    return () => clearTimeout(t);
  }, [notice]);
  const openRoomPanel = (
    kind: "create" | "join",
    e: MouseEvent<HTMLButtonElement>,
  ) => setPanel({ kind, ...anchor(e) });
  const manageRoom = (
    kind: "edit" | "invite" | "delete",
    room: Room,
    e: MouseEvent<HTMLButtonElement>,
  ) => setPanel({ kind, roomId: room.id, ...anchor(e) });
  const openShare = (e: MouseEvent<HTMLButtonElement>) => {
    if (captureState.stream && screenRoom !== activeRoom?.id) {
      toast(
        "Sua tela está sendo transmitida em " +
          (rooms.find((r) => r.id === screenRoom)?.name ?? "outra sala") +
          ". Pare a transmissão nessa sala antes de iniciar outra.",
      );
      return;
    }
    if (activeRoom && joined(activeRoom.id) && !roomState.busy)
      setPanel({ kind: "share", roomId: activeRoom.id, ...anchor(e) });
  };
  const shareOptions = (e: MouseEvent<HTMLButtonElement>) => {
    if (captureState.stream && screenRoom !== activeRoom?.id) {
      openShare(e);
      return;
    }
    if (activeRoom && joined(activeRoom.id))
      setPanel({
        kind: "share",
        roomId: activeRoom.id,
        settings: !!captureState.stream && screenRoom === activeRoom.id,
        ...anchor(e),
      });
  };
  const stopScreen = () => {
    capture.stop();
    setScreenRoom(null);
    setPublishedScreen(null);
  };
  const stopCamera = () => {
    camera.stop();
    setCameraRoom(null);
    setPublishedCamera(null);
  };
  const startCapture = async (
    source: CaptureSource,
    audio: CaptureAudio,
    q: Quality,
  ) => {
    const destination = panel?.kind === "share" ? panel.roomId : null;
    if (!destination || !joined(destination)) return false;
    const ok = await capture.start(source, audio, q);
    if (!joined(destination)) {
      capture.stop();
      return false;
    }
    if (ok) {
      setScreenRoom(destination);
      setPublishedScreen(capture.getSnapshot().stream?.id ?? null);
      setQuality(q);
      saveQuality(q);
    }
    return ok;
  };
  const performJoin = async (room: RoomRecord) => {
    const wasJoined = joined(room.id);
    if (wasJoined) await roomController.focus(room.id);
    else await roomController.join(room.code);
    setPreviewRoomId(null);
    if (!wasJoined) playAppSound("join", preferences.sounds);
    setPage("call");
  };
  const previewRoom = (room: Room) => {
    if(joined(room.id)) {
      setPreviewRoomId(null);
      void roomController.focus(room.id).then(()=>setPage("call")).catch(e=>toast(roomErrorMessage(e)));
    } else {setPreviewRoomId(room.id);setPage("call");}
  };
  const toggleCamera = async () => {
    if (!activeRoom || !joined(activeRoom.id)) return;
    if (cameraState.pending) return;
    if (cameraRoom && cameraState.stream) {
      if (cameraRoom === activeRoom.id) stopCamera();
      else
        toast(
          "Sua câmera está ligada em " +
            (rooms.find((r) => r.id === cameraRoom)?.name ?? "outra sala") +
            ". Desligue-a nessa sala antes de iniciar outra.",
        );
      return;
    }
    const destination = activeRoom.id;
    if (await camera.start(loadCameraPreferences().deviceId || undefined)) {
      if (!joined(destination)) {
        camera.stop();
        return;
      }
      setCameraRoom(destination);
      setPublishedCamera(camera.getSnapshot().stream?.id ?? null);
    } else if (camera.getSnapshot().error) toast(camera.getSnapshot().error);
  };
  const cameraOptions = (e: MouseEvent<HTMLButtonElement>) => {
    if(panel?.kind==='camera') {setPanel({...panel,closing:true});return;}
    if (cameraState.stream && cameraRoom !== activeRoom?.id) {
      toast(
        "A câmera está ligada em " +
          (rooms.find((r) => r.id === cameraRoom)?.name ?? "outra sala") +
          ". Abra essa sala para trocar o dispositivo.",
      );
      return;
    }
    if (activeRoom && joined(activeRoom.id))
      setPanel({ kind: "camera", roomId: activeRoom.id, ...anchor(e) });
  };
  const joinRoom = (room: Room, e: MouseEvent<HTMLButtonElement>) => {
    void performJoin(room).catch((error) => toast(roomErrorMessage(error)));
  };
  const leaveRoom = async (id = roomState.activeRoomId) => {
    if (!id) return;
    suppressedStop.current =
      (screenRoom === id && !!captureState.stream) ||
      (cameraRoom === id && !!cameraState.stream);
    if (screenRoom === id) stopScreen();
    if (cameraRoom === id) stopCamera();
    try {
      await roomController.leave(id);
      setPreviewRoomId(null);
      playAppSound("leave", preferences.sounds);
      setPage(roomController.getSnapshot().activeRoomId ? "call" : "rooms");
    } catch (e) {
      toast(roomErrorMessage(e));
    }
  };
  const navigate = (next: Page) => {
    setAccentDraft(undefined);
    setPage(next);
  };
  const saveRoom = async (input: RoomInput, visual: RoomVisualData) => {
    const before = panel?.kind === "edit" ? panelRoom?.visual ?? {} : {};
    const fingerprint = (v: RoomVisualData) => JSON.stringify([(v.color??"").toUpperCase(),v.icon??"",v.image??null,v.banner??null,v.imageId??null,v.bannerId??null,v.bannerFraming??null]);
    const unchangedLegacy = pilot && !pilot.supportsRoomVisuals && fingerprint(before) === fingerprint(visual);
    input = {...input};delete input.visual;
    if(!unchangedLegacy) input.visual = visual;
    let savedId: string;
    if (panel?.kind === "edit") {
      await roomController.update(panel.roomId, input);
      savedId = panel.roomId;
    } else {
      const created = await roomController.create(input);
      savedId = created.id;
      setPreviewRoomId(null);
      setRoomsQuery('');
      setPage("rooms");
      toast("Sala criada.");
    }
    // The authoritative service already persisted the shared source/metadata.
    // Do not duplicate whole banners in quota-limited legacy localStorage.
    if (panel?.kind === "edit") toast("Alterações salvas.");
  };
  const joinCode = async (code: string) => {
    const room = await roomController.lookup(code);
    roomController.select(room.id);
    setPreviewRoomId(room.id);
    setPage("call");
    return true;
  };
  const deleteRoom = async () => {
    if (panel?.kind !== "delete") return;
    const id = panel.roomId;
    suppressedStop.current =
      (screenRoom === id && !!captureState.stream) ||
      (cameraRoom === id && !!cameraState.stream);
    const wasJoined = joined(id);
    if (screenRoom === id) stopScreen();
    if (cameraRoom === id) stopCamera();
    await roomController.remove(id);
    if (wasJoined) playAppSound("leave", preferences.sounds);
    if (!roomController.getSnapshot().activeRoomId) setPage("rooms");
    toast("Sala excluída.");
  };
  const applyQuality = async (q: Quality) => {
    if (screenRoom === roomState.activeRoomId) {
      await capture.setQuality(q);
      setPublishedScreen(capture.getSnapshot().stream?.id ?? null);
    }
    setQuality(q);
    saveQuality(q);
  };
  useEffect(() => {
    void window.vilaWindow
      ?.trayStatus?.({
        rooms: roomState.joinedRoomIds.length,
        screen: !!captureState.stream,
        camera: !!cameraState.stream,
        roomName: rooms.find(r=>r.id===trayRoom.current)?.name,
        audio: !!captureState.stream?.getAudioTracks().length,
        animations: motion,
        appearance: {theme:preferences.theme,accent:getAppearance(preferences,accentDraft).color,onAccent:getAppearance(preferences,accentDraft).ink},
      })
      .catch(() => {});
  }, [roomState.joinedRoomIds.length, captureState.stream, cameraState.stream, screenRoom, cameraRoom, rooms,motion,preferences,accentDraft]);
  useEffect(
    () =>
      window.vilaWindow?.onTrayCommand?.((action) => {
        if (action === "screen") stopScreen();
        else if (action === "camera") stopCamera();
        else if (action === "settings") navigate("settings");
        else if (action === "room" && trayRoom.current) {
          setPreviewRoomId(null);
          void roomController.focus(trayRoom.current).then(()=>setPage("call")).catch(e=>toast(roomErrorMessage(e)));
        }
      }),
    [],
  );
  const openMini = (item: PlayerItem) => {
    if(mini.isOpen && miniTarget===item.id) {mini.close();return;}
    setMiniTarget(item.id);
    void mini.open(item);
  };
  const audibleRooms = new Set(
    receivedShares
      .filter(
        (s) =>
          !playback.levels[s.id ?? s.peerId]?.muted &&
          playback.levels[s.id ?? s.peerId],
      )
      .map((s) => s.roomId),
  );
  const muteRoom = (id: string) =>
    receivedShares
      .filter((s) => s.roomId === id)
      .forEach((s) => setPlayback(s.id ?? s.peerId, { muted: true }));
  const localPerson = {
    ...pilot?.identity,
    name: network.name,
    avatarUrl: network.avatarUrl,
    initials:
      pilot?.identity.initials || network.name.slice(0, 2).toUpperCase(),
    color: "gold" as const,
  };
  const focusedCapture =
    screenRoom === activeRoom?.id
      ? captureState
      : {
          stream: null,
          source: null,
          pending: false,
          error: "",
          route: null,
          quality,
        };
  return (
    <div className="v-app" data-capturing={!!captureState.stream}>
      <div className="v-background" inert={firstUse || connectionHelpOpen || panel !== null && panel.kind !== 'camera' && !document.fullscreenElement}>
        <div className="v-titlebar">
          <LeafMark />
          <strong>OLeaf</strong>
        </div>
        <div className="v-app-body">
          <aside className="v-sidebar">
            <div className="v-sidebar-top">
              <span className="v-nav-category">Seu espaço</span>
              <nav aria-label="Navegação principal">
                <button className={page==="home"?"active":""} onClick={()=>navigate("home")} aria-current={page==="home"?"page":undefined}><House size={18}/><span>Início</span></button>
                <button
                  className={page === "rooms" ? "active" : ""}
                  onClick={() => navigate("rooms")}
                  aria-current={page === "rooms" ? "page" : undefined}
                >
                  <LayoutGrid size={18} />
                  <span>Salas</span>
                  <span className="v-nav-count">{rooms.length}</span>
                </button>
              </nav>
              <div className="v-sidebar-separator" />
              <span className="v-nav-category">
                Suas salas{" "}
                <button
                  className="v-icon-button"
                  aria-label="Nova sala"
                  onClick={(e) => openRoomPanel("create", e)}
                  disabled={roomState.status !== "ready" || !!roomState.busy}
                >
                  <Plus size={14} />
                </button>
              </span>
              <div className="v-room-nav">
                {rooms.map((room) => {
                  const Icon = roomIcon(room.kind);
                  return (
                    <div
                      className="of-sidebar-room"
                      key={room.id}
                      style={roomAccentStyle(room.visual)}
                    >
                      <button
                        className={
                          page === "call" && activeRoom?.id === room.id
                            ? "active"
                            : ""
                        }
                        onClick={() => previewRoom(room)}
                        disabled={!!roomState.busy}
                      >
                        <RoomVisual kind={room.kind} visual={room.visual} />
                        <span>
                          {room.name}
                          {audibleRooms.has(room.id) && " · ♪"}
                        </span>
                        {roomState.joinedRoomIds.includes(room.id) && (
                          <span className="v-status-dot" />
                        )}
                      </button>
                      <RoomMenu
                        onCopyInvite={pilot instanceof DirectClient ? id=>pilot.createInvitation(id) : undefined}
                        room={room}
                        busy={!!roomState.busy}
                        onJoin={previewRoom}
                        onInvite={(r, e) => manageRoom("invite", r, e)}
                        onEdit={(r, e) => manageRoom("edit", r, e)}
                        onDelete={(r, e) => manageRoom("delete", r, e)}
                      />
                    </div>
                  );
                })}
                {roomState.status === "ready" && !rooms.length && (
                  <p className="v-sidebar-empty">Suas salas aparecem aqui.</p>
                )}
              </div>
            </div>
            <div className="v-sidebar-bottom">
              {roomState.joinedRoomIds.length > 0 && (
                <ConnectedRooms
                  rooms={rooms.filter((r) =>
                    roomState.joinedRoomIds.includes(r.id),
                  )}
                  activeRoomId={roomState.activeRoomId}
                  busy={!!roomState.busy}
                  onFocus={previewRoom}
                  onLeave={(room) => void leaveRoom(room.id)}
                />
              )}
              <div className="v-local-profile o-profile-bar">
                <Avatar person={localPerson} small />
                <span>{network.name}</span>
                <button className={"v-icon-button profile-settings "+(page==="settings"?"active":"")} aria-label="Configurações" aria-current={page==="settings"?"page":undefined} onClick={()=>navigate("settings")}><Settings size={19}/></button>
              </div>
            </div>
          </aside>
          <main className="v-main" id="main-content" tabIndex={-1}>
            <div ref={pageSurface} className={"v-page " + (page === "call" ? "o-call-page" : page === "rooms" ? "o-rooms-page" : "")}>
              {page==="home"&&<HomeView name={network.name} rooms={rooms.filter(r=>roomState.joinedRoomIds.includes(r.id))} busy={roomState.status!=="ready"||!!roomState.busy} onRoom={previewRoom} onRooms={()=>navigate("rooms")} onCreate={e=>openRoomPanel("create",e)} onInvitation={async code=>{await joinCode(code);}} onTour={()=>{setTourReplay(true);setFirstUse(true);}}/>}
              {page === "rooms" && (
                <RoomsView
                  query={roomsQuery}
                  onQuery={setRoomsQuery}
                  onCopyInvite={pilot instanceof DirectClient ? id=>pilot.createInvitation(id) : undefined}
                  rooms={rooms}
                  selected={roomState.selectedRoomId}
                  activeRoomId={roomState.activeRoomId}
                  joinedRoomIds={roomState.joinedRoomIds}
                  onJoin={previewRoom}
                  onSelect={roomController.select}
                  onCreate={(e) => openRoomPanel("create", e)}
                  onJoinCode={(e) => openRoomPanel("join", e)}
                  onEdit={(r, e) => manageRoom("edit", r, e)}
                  onInvite={(r, e) => manageRoom("invite", r, e)}
                  onDelete={(r, e) => manageRoom("delete", r, e)}
                  loading={roomState.status === "loading"}
                  error={roomState.error}
                  busy={!!roomState.busy}
                  onRetry={() => void roomController.load()}
                  onRetryAssets={pilot?.retryRoomAssets}
                />
              )}
              {page === "call" && (
                <CallView
                  key={activeRoom?.id}
                  room={activeRoom}
                  joined={!previewRoomId && !!activeRoom && roomState.joinedRoomIds.includes(activeRoom.id)}
                  alreadyJoined={!!activeRoom && joined(activeRoom.id)}
                  onEnter={(e) => {
                    if (activeRoom) joinRoom(activeRoom, e);
                  }}
                  mirror={mirror}
                  showStats={!!preferences.showStats}
                  onLeave={() => void leaveRoom(activeRoom?.id)}
                  onRetryAssets={pilot?.retryRoomAssets}
                  onRooms={() => navigate("rooms")}
                  capture={focusedCapture}
                  onShare={openShare}
                  onStop={stopScreen}
                  onAudio={shareOptions}
                  onReturnMini={mini.close}
                  roomBusy={!!roomState.busy}
                  media={
                    pilot ? { ...media, shares: receivedShares } : undefined
                  }
                  onRetryMedia={async (peerId) => {
                    if (activeRoom) await peers?.retry(activeRoom.id, peerId);
                  }}
                  onRetryCoordination={async () => {
                    if (activeRoom && pilot instanceof DirectClient) await pilot.recoverRoom(activeRoom.id);
                  }}
                  onWatching={peers?.setWatching}
                  selfId={activeRoom?.selfId ?? pilot?.identity.id}
                  onDiagnose={peers?.diagnose}
                  networkStatus={pilot ? network.status : undefined}
                  onInvite={(e) => {
                    if (activeRoom) manageRoom("invite", activeRoom, e);
                  }}
                  onEdit={(e) => {
                    if (activeRoom) manageRoom("edit", activeRoom, e);
                  }}
                  cameraStream={
                    cameraRoom === activeRoom?.id ? cameraState.stream : null
                  }
                  onCamera={() => void toggleCamera()}
                  onCameraOptions={cameraOptions}
                  cameraOptionsOpen={panel?.kind==='camera'}
                  onStopCamera={stopCamera}
                  onQuality={applyQuality}
                  onMini={openMini}
                  miniId={mini.isOpen ? (miniTarget ?? undefined) : undefined}
                />
              )}
              {page === "settings" && (
                <SettingsView
                  onConnectionHelp={e=>{helpOpener.current=e.currentTarget;setConnectionHelpOpen(true);}}
                  preferences={preferences}
                  onChange={setPreferences}
                  draft={accentDraft}
                  onPreview={setAccentDraft}
                  onCancelColor={() => setAccentDraft(undefined)}
                  onSaveColor={() => {
                    setPreferences((p) => ({
                      ...p,
                      accent:
                        accentDraft === undefined ? p.accent : accentDraft,
                    }));
                    setAccentDraft(undefined);
                    toast("Sua cor foi salva.");
                  }}
                  reduced={reduced}
                  storageError={storageError}
                  connection={
                    pilot ? (
                      <PilotSettings client={pilot} />
                    ) : (
                      <p className="v-helper">
                        Perfil online disponível quando conectado ao servidor.
                      </p>
                    )
                  }
                />
              )}
            </div>
          </main>
        </div>
        {(notice || mini.error) && (
          <div className="v-toast" role="status">
            <Check size={16} />
            <span>{notice?.text ?? mini.error}</span>
            <button
              className="v-icon-button"
              aria-label="Fechar aviso"
              onClick={() => { setNotice(null); mini.dismissError(); }}
            >
              <X size={15} />
            </button>
          </div>
        )}
      </div>
      {panel?.kind === "share" && (
        <SourcePicker
          desktop={window.vilaCapture}
          origin={panel.origin}
          opener={panel.opener}
          motion={motion}
          pending={captureState.pending}
          captureError={captureState.error}
          initialRoute={screenRoom === panel.roomId ? captureState.route : null}
          initialSource={
            screenRoom === panel.roomId ? captureState.source : null
          }
          roomName={panelRoom?.name}
          receiverCount={panelRoom?.people.filter(p=>p.id!==(panelRoom?.selfId ?? pilot?.identity.id)).length}
          initialStep={panel.settings ? "settings" : "source"}
          onStart={startCapture}
          onClosing={() => {
            if (capture.getSnapshot().pending) capture.cancelPending();
          }}
          onClose={() => setPanel(null)}
        />
      )}
      {panel?.kind === "camera" && (
        <CameraPanel
          camera={camera}
          state={cameraState}
          opener={panel.opener}
          motion={motion}
          closeRequested={panel.closing}
          onClose={() => setPanel(null)}
          mirror={mirror}
          onMirror={setMirror}
          onPublish={() => {
            if (joined(panel.roomId)) {
              setCameraRoom(panel.roomId);
              setPublishedCamera(camera.getSnapshot().stream?.id ?? null);
            } else camera.stop();
          }}
        />
      )}
      {panel && panel.kind !== "share" && panel.kind !== "camera" && (
        <RoomDialogs
          key={panel.kind + ("roomId" in panel ? panel.roomId : "")}
          panel={panel}
          room={panelRoom}
          remote={!!pilot}
          direct={pilot instanceof DirectClient}
          internet={pilot instanceof DirectClient && pilot.supportsInternetInvites}
          onInvitation={pilot instanceof DirectClient ? (id,address)=>pilot.createInvitation(id,address) : undefined}
          motion={motion}
          busy={!!roomState.busy}
          sharing={
            !!captureState.stream &&
            "roomId" in panel &&
            panel.roomId === screenRoom
          }
          onSave={saveRoom}
          onJoin={joinCode}
          onDelete={deleteRoom}
          onSwitch={async () => {
            if (panel.kind === "switch") await performJoin(panel.target);
          }}
          onClose={() => setPanel(null)}
        />
      )}
      {mini.portal}
      {firstUse&&<FirstUse name={network.name} platform={window.vilaWindow?.platform} motion={motion} sounds={preferences.sounds} onStep={step=>{if(step===3)navigate("rooms");else if(step>=2&&step<=5)navigate("home");}} onName={async name=>{if(pilot)await pilot.setName(name);else {if(!saveLocalName(localStorage,name))throw Error("Não foi possível salvar seu nome neste computador.");setLocalName(name);}}} onCancel={tourReplay?()=>{setFirstUse(false);setTourReplay(false);navigate("home");requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>(".home-tour")?.focus());}:undefined} onComplete={()=>{
        if(!markFirstUseComplete(localStorage))return false;
        setFirstUse(false);setTourReplay(false);navigate("home");requestAnimationFrame(()=>document.getElementById("main-content")?.focus());return true;
      }}/>}
      {connectionHelpOpen&&<ConnectionHelp platform={window.vilaWindow?.platform} motion={motion} returnFocus={helpOpener.current??undefined} onClose={()=>{
        try{saveConnectionHelpState(localStorage,'seen');}catch{}
        setConnectionHelpOpen(false);
        requestAnimationFrame(()=>{(helpOpener.current??pageSurface.current)?.focus({preventScroll:true});});
      }}/>}
      {receivedShares
        .filter((s) => {
          const id = s.id ?? s.peerId;
          return (
              !media.stoppedIds?.includes(id) &&
            playback.levels[id]?.muted === false &&
            playback.visibleId !== id &&
            (!mini.isOpen || miniTarget !== id)
          );
        })
        .map((s) => (
          <AudioSurface
            key={s.id ?? s.peerId}
            stream={s.stream}
            volume={playback.levels[s.id ?? s.peerId]!.volume}
          />
        ))}
    </div>
  );
}
