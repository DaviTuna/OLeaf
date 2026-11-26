import {
  Camera,
  CameraOff,
  MonitorUp,
  Square,
  ChevronDown,
} from "lucide-react";
import type { MouseEvent } from "react";
export function MediaSidebar({
  screen,
  camera,
  pending,
  onScreen,
  onScreenOptions,
  onCamera,
  onCameraOptions,
  summary,
  cameraOptionsOpen = false,
  screenOptionsOpen = false,
}: {
  screen: boolean;
  camera: boolean;
  pending: boolean;
  onScreen(e: MouseEvent<HTMLButtonElement>): void;
  onScreenOptions(e: MouseEvent<HTMLButtonElement>): void;
  onCamera(e: MouseEvent<HTMLButtonElement>): void;
  onCameraOptions(e: MouseEvent<HTMLButtonElement>): void;
  summary: string;
  cameraOptionsOpen?: boolean;
  screenOptionsOpen?: boolean;
}) {
  return (
    <div className="o-media-sidebar">
      <div className="o-media-sidebar-status">
        {screen || camera ? <span className="v-status-dot" /> : null}
        <span>
          {screen ? "Transmitindo" : camera ? "Câmera ligada" : "Compartilhar"}
          <br />
          <small>{summary}</small>
        </span>
      </div>
      <div className="o-media-sidebar-buttons">
        <div className={"o-split-media " + (camera ? "active" : "")}>
          <button
            aria-label={camera ? "Desligar câmera" : "Ligar câmera"}
            title={camera ? "Desligar câmera" : "Ligar câmera"}
            disabled={pending}
            onClick={onCamera}
          >
            {camera ? <Camera size={18} /> : <CameraOff size={18} />}
          </button>
          <button
            title="Opções da câmera"
            aria-label="Opções da câmera"
            aria-expanded={cameraOptionsOpen}
            onClick={onCameraOptions}
          >
            <ChevronDown size={12} />
          </button>
        </div>
        <div className={"o-split-media " + (screen ? "active" : "")}>
          <button
            aria-label={screen ? "Parar tela" : "Compartilhar tela"}
            title={screen ? "Parar tela" : "Compartilhar tela"}
            disabled={pending}
            onClick={onScreen}
          >
            {screen ? <Square size={17} /> : <MonitorUp size={18} />}
          </button>
          <button
            title="Opções de transmissão"
            aria-label="Opções de transmissão"
            aria-expanded={screenOptionsOpen}
            onClick={onScreenOptions}
          >
            <ChevronDown size={12} />
          </button>
        </div>
      </div>
    </div>
  );
}
