import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Camera, Check } from "lucide-react";
import { createPortal } from "react-dom";
import { Switch } from "./components";
import type { CameraSession, CameraSnapshot } from "./camera-session";
import {useOverlayHost} from './overlay-host';
import {AnchoredMenuMotion} from './anchored-menu-motion';
export function loadCameraPreferences(): { deviceId: string; mirror: boolean } {
  try {
    const value = JSON.parse(localStorage.getItem("oleaf.camera.v1") ?? "{}");
    return {
      deviceId: typeof value.deviceId === "string" ? value.deviceId : "",
      mirror: value.mirror !== false,
    };
  } catch {
    return { deviceId: "", mirror: true };
  }
}
export function CameraPanel({
  camera,
  state,
  opener,
  onPublish,
  onClose,
  onMirror,
  mirror = true,
  motion,
  closeRequested = false,
}: {
  camera: CameraSession;
  state: CameraSnapshot;
  opener: HTMLElement;
  motion: boolean;
  closeRequested?: boolean;
  onPublish(): void;
  onClose(): void;
  onMirror?(mirror: boolean): void;
  mirror?: boolean;
}) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [device, setDevice] = useState(() => loadCameraPreferences().deviceId);
  const menu = useRef<HTMLDivElement>(null);
  const host = useOverlayHost();
  const animation = useRef<AnchoredMenuMotion | null>(null);
  const [exiting, setExiting] = useState(false);
  const [inventoryError, setInventoryError] = useState("");
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [placement,setPlacement] = useState<{opener:HTMLElement;host:HTMLElement|null;rect:DOMRect}|null>(null);
  const ready = placement?.opener===opener && placement?.host===host;
  const rect = placement?.rect ?? opener.getBoundingClientRect();
  useLayoutEffect(() => {
    const place = () => setPlacement({opener,host,rect:opener.getBoundingClientRect()});
    // Measure after the parent pins the toolbar, before revealing the menu.
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {window.removeEventListener("resize", place);window.removeEventListener("scroll", place, true);};
  }, [opener,host]);
  useLayoutEffect(() => {
    if (!menu.current || !ready) return;
    const player = new AnchoredMenuMotion(menu.current, opener, motion);
    animation.current = player;
    if (!exiting) player.open();
    return () => {player.destroy();if(animation.current===player)animation.current=null;};
  }, [opener, host, ready]);
  useLayoutEffect(()=>animation.current?.setEnabled(motion),[motion]);
  useEffect(()=>{if(closeRequested)setExiting(true);},[closeRequested]);
  useEffect(()=>{
    if(!exiting || !ready)return;
    void animation.current?.close().then(completed=>{if(completed)onCloseRef.current();});
  },[exiting,host,ready]);
  const above = rect.top > window.innerHeight - rect.bottom;
  const persist = (deviceId: string, nextMirror: boolean) => {
    try {
      localStorage.setItem(
        "oleaf.camera.v1",
        JSON.stringify({ deviceId, mirror: nextMirror }),
      );
    } catch {}
  };
  useEffect(() => {
    if(!ready)return;
    let live = true;
    const read = () =>
      navigator.mediaDevices?.enumerateDevices()
        .then((items) => {
          if (live) setInventoryError("");
          if (live) setDevices(items.filter((d,i) => d.kind === "videoinput" && d.deviceId && items.findIndex(other=>other.kind==='videoinput' && other.deviceId===d.deviceId)===i));
        })
        .catch(() => { if (live) setInventoryError("Não foi possível listar as câmeras."); });
    void read();
    navigator.mediaDevices?.addEventListener("devicechange", read);
    const close = (e: Event) => {
      if (
        !menu.current?.contains(e.target as Node) &&
        !opener.contains(e.target as Node)
      )
        setExiting(true);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setExiting(true);
        opener.focus();
      }
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("focusin", close);
    window.addEventListener("keydown", key);
    menu.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => {
      live = false;
      navigator.mediaDevices?.removeEventListener("devicechange", read);
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("focusin", close);
      window.removeEventListener("keydown", key);
    };
  }, [opener,ready]);
  const choose = async (id: string) => {
    if (state.pending) return;
    if (state.stream) {
      if (!(await camera.start(id || undefined))) return;
      onPublish();
    }
    setDevice(id);
    persist(id, mirror);
    setExiting(true);
    opener.focus();
  };
  return createPortal(
    <div
      ref={menu}
      id="oleaf-camera-options"
      className="o-camera-menu"
      inert={exiting}
      data-exiting={exiting}
      data-motion={motion}
      data-modal-layer
      role="dialog"
      aria-label="Opções da câmera"
      style={{
        visibility: ready ? undefined : 'hidden',
        left: Math.max(8, Math.min(rect.left, window.innerWidth - 290)),
        ...(above ? {bottom: window.innerHeight - rect.top + 6} : {top: rect.bottom + 6}),
        maxHeight: Math.min(440, Math.max(70, (above ? rect.top : window.innerHeight - rect.bottom) - 16)),
      }}
    >
      <strong><Camera size={19}/>Câmera</strong>
      {[
        { deviceId: "", label: "Padrão do sistema" },
        ...devices.map((d, i) => ({
          deviceId: d.deviceId,
          label: d.label || `Câmera ${i + 1}`,
        })),
      ].map((d) => (
        <button
          key={d.deviceId}
          role="menuitemradio"
          aria-checked={device === d.deviceId}
          disabled={state.pending}
          onClick={() => void choose(d.deviceId)}
        >
          {d.label}
          {device === d.deviceId && <Check size={16} />}
        </button>
      ))}
      <Switch
        checked={mirror}
        onChange={(v) => {
          onMirror?.(v);
          persist(device, v);
        }}
        label="Espelhar minha prévia"
      />
      {(state.error || inventoryError) && (
        <p className="v-field-error" role="alert">
          {state.error || inventoryError}
        </p>
      )}
    </div>,
    host ?? document.body,
  );
}
