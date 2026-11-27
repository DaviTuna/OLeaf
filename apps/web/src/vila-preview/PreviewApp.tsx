import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from "react";
import {
  Check,
  DoorOpen,
  LayoutGrid,
  Plus,
  Settings2,
  Square,
  X,
} from "lucide-react";
import {
  defaultPreferences,
  loadPreferences,
  makeAccentPalette,
  savePreferences,
  type Preferences,
} from "./appearance";
import { Avatar } from "./components";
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
  saveRoomVisual,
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
import {shouldShowConnectionHelp,saveConnectionHelpState} from './connection-help-state';
declare global {
  interface Window {
    vilaPilot?: { getConfig(): Promise<PilotConfig | null> };
    oleafDirect?:DirectBridge;
    vilaWindow?: {
      platform?: string;
      appearance(theme: string): Promise<void>;
      authorizeMini?(): Promise<void>;
      trayStatus?(status: {
        rooms: number;
        screen: boolean;
        camera: boolean;
        roomName?: string;
        audio?: boolean;
      }): Promise<void>;
      onTrayCommand?(listener: (action: string) => void): () => void;
    };
  }
}
type Page = "rooms" | "call" | "settings";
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
  const network = useSyncExternalStore(
    pilot?.subscribe ?? noopSubscribe,
    pilot?.getSnapshot ?? getOfflineNetwork,
  );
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
  const pageSurface = useRef<HTMLDivElement>(null);
  const helpOpener=useRef<HTMLElement|null>(null);
  const [connectionHelpOpen,setConnectionHelpOpen]=useState(()=>{
    try{return shouldShowConnectionHelp(localStorage);}catch{return false;}
  });
  const pendingFirstUse=useRef(connectionHelpOpen);
  useEffect(()=>{if(pendingFirstUse.current)try{saveConnectionHelpState(localStorage,'pending');}catch{}},[]);
  const [mirror, setMirror] = useState(() => loadCameraPreferences().mirror);
  const [page, setPage] = useState<Page>("rooms"),
    [panel, setPanel] = useState<Panel>(null);
  const [preferences, setPreferences] = useState<Preferences>(() => {
    try {
      return loadPreferences(localStorage);
    } catch {
      return { ...defaultPreferences };
    }
  });
  const [accentDraft, setAccentDraft] = useState<string | null | undefined>(
      undefined,
    ),
    [systemDark, setSystemDark] = useState(
      () => matchMedia("(prefers-color-scheme: dark)").matches,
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
      roomState.joinedRoomIds.includes(s.roomId) &&
      (!pilot || network.status === "connected"),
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
  useEffect(() => {
    if(!motion || !pageSurface.current) return;
    const animation=pageSurface.current.animate([{opacity:.3,transform:"translateY(8px)"},{opacity:1,transform:"none"}],{duration:230,easing:"cubic-bezier(.16,1,.3,1)"});
    return ()=>animation.cancel();
  },[page,previewRoomId,activeRoom?.id,motion]);
  const theme =
    preferences.theme === "system"
      ? systemDark
        ? "dark"
        : "light"
      : preferences.theme;
  const palette = useMemo(
    () =>
      makeAccentPalette(
        accentDraft === undefined ? preferences.accent : accentDraft,
        theme,
      ),
    [theme, preferences.accent, accentDraft],
  );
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
    if (screenRoom && !joined(screenRoom)) {
      capture.stop();
      setScreenRoom(null);
    }
    if (cameraRoom && !joined(cameraRoom)) {
      camera.stop();
      setCameraRoom(null);
    }
    if (
      panel &&
      (panel.kind === "share" || panel.kind === "camera") &&
      !joined(panel.roomId)
    )
      setPanel(null);
  }, [roomState.joinedRoomIds, network.status, screenRoom, cameraRoom]);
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
    const dark = matchMedia("(prefers-color-scheme: dark)"),
      reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const d = () => setSystemDark(dark.matches),
      r = () => setReduced(reduce.matches);
    dark.addEventListener("change", d);
    reduce.addEventListener("change", r);
    const visible = () =>
      document.documentElement.classList.toggle("paused", document.hidden);
    document.addEventListener("visibilitychange", visible);
    visible();
    return () => {
      dark.removeEventListener("change", d);
      reduce.removeEventListener("change", r);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.classList.toggle("no-anim", !motion);
    for (const [k, v] of Object.entries({
      "--gold": palette.color,
      "--gold-hover": palette.hover,
      "--on-gold": palette.ink,
      "--gold-soft": palette.soft,
      "--gold-line": palette.line,
    }))
      root.style.setProperty(k, v);
    void window.vilaWindow?.appearance(theme).catch(() => {});
  }, [theme, motion, palette]);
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
    const fingerprint = (v: RoomVisualData) => JSON.stringify([(v.color??"").toUpperCase(),v.icon??"",v.image??null,v.banner??null,v.imageId??null,v.bannerId??null]);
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
      playAppSound("join", preferences.sounds);
      setPage("call");
      toast("Sala criada e aberta.");
    }
    try {
      saveRoomVisual(savedId, visual);
      if (panel?.kind === "edit") toast("Alterações salvas.");
    } catch {
      toast(
        "Sala salva. Não foi possível guardar a aparência neste dispositivo.",
      );
    }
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
      })
      .catch(() => {});
  }, [roomState.joinedRoomIds.length, captureState.stream, cameraState.stream, screenRoom, cameraRoom, rooms]);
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
      <div className="v-background" inert={connectionHelpOpen || panel !== null && panel.kind !== 'camera' && !document.fullscreenElement}>
        <div className="v-titlebar">
          <LeafMark />
          <strong>OLeaf</strong>
        </div>
        <div className="v-app-body">
          <aside className="v-sidebar">
            <div className="v-sidebar-top">
              <span className="v-nav-category">Seu espaço</span>
              <nav aria-label="Navegação principal">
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
              <button
                className={
                  "v-settings-nav " + (page === "settings" ? "active" : "")
                }
                onClick={() => navigate("settings")}
              >
                <Settings2 size={17} />
                Configurações
              </button>
              <button
                className="v-local-profile o-profile-link"
                onClick={() => navigate("settings")}
              >
                <Avatar person={localPerson} small />
                <span>{network.name}</span>
              </button>
            </div>
          </aside>
          <main className="v-main" id="main-content" tabIndex={-1}>
            <div ref={pageSurface} className={"v-page " + (page === "call" ? "o-call-page" : "")}>
              {page === "rooms" && (
                <RoomsView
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
                  joined={!previewRoomId && !!activeRoom && joined(activeRoom.id)}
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
                  onRetryMedia={async (peerId) => { if(activeRoom){if(pilot instanceof DirectClient)await pilot.recoverRoom(activeRoom.id);await peers?.retry(activeRoom.id,peerId);} }}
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
