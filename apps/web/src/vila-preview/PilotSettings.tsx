import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Camera, Check, Save, Trash2, UserRound } from "lucide-react";
import type { PilotClientPort } from "./pilot-client";
import { roomErrorMessage, RoomError } from "./rooms";
import {
  avatarCrop,
  clampCropOffset,
  encodeAvatar,
  initialAvatarCrop,
  validateAvatarFile,
  type AvatarCrop,
} from "./avatar-crop";
import "./profile-settings.css";
type DraftPhoto = { url: string; image: HTMLImageElement };

export function PilotSettings({ client }: { client: PilotClientPort }) {
  const state = useSyncExternalStore(client.subscribe, client.getSnapshot);
  const [name, setName] = useState(state.name),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [photo, setPhoto] = useState<DraftPhoto | null>(null),
    [crop, setCrop] = useState<AvatarCrop>(initialAvatarCrop),
    [loading, setLoading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null),
    generation = useRef(0),
    drag = useRef<{ x: number; y: number } | null>(null);
  const connected = state.status === "connected",
    disabled = pending || !connected;
  useEffect(() => setName(state.name), [state.name]);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo.url);
    },
    [photo],
  );
  const discard = () => {
    generation.current++;
    setPhoto(null);
    setCrop(initialAvatarCrop);
    setLoading(false);
  };
  const upload = async (file: File | undefined) => {
    if (!file || pending) return;
    setError("");
    setNotice("");
    const request = ++generation.current;
    let url: string | undefined;
    try {
      validateAvatarFile(file);
      setLoading(true);
      url = URL.createObjectURL(file);
      const image = new Image();
      image.src = url;
      await image.decode();
      if (request !== generation.current) return;
      if (
        !image.naturalWidth ||
        !image.naturalHeight ||
        image.naturalWidth * image.naturalHeight > 32_000_000
      )
        throw new RoomError(
          "INVALID_AVATAR",
          "Use uma foto de até 32 megapixels.",
        );
      setPhoto({ url, image });
      setCrop(initialAvatarCrop);
      url = undefined;
    } catch (reason) {
      if (request === generation.current)
        setError(
          reason instanceof RoomError
            ? reason.message
            : "Não foi possível abrir esta foto. Escolha outra imagem.",
        );
    } finally {
      if (url) URL.revokeObjectURL(url);
      if (request === generation.current) setLoading(false);
    }
  };
  const savePhoto = async (remove = false) => {
    if (pending || !connected || (!remove && !photo)) return;
    setPending(true);
    setError("");
    setNotice("");
    try {
      await client.setAvatar(remove ? null : encodeAvatar(photo!.image, crop));
      discard();
      setNotice(remove ? "Foto removida." : "Foto de perfil salva.");
    } catch (reason) {
      setError(roomErrorMessage(reason));
    } finally {
      setPending(false);
    }
  };
  const box = photo
    ? avatarCrop(photo.image.naturalWidth, photo.image.naturalHeight, crop)
    : null;
  return (
    <section
      className="v-setting-card v-pilot-settings"
      aria-label="Seu perfil"
    >
      <div className="v-pilot-heading">
        <strong>
          <UserRound size={16} />
          Seu perfil
        </strong>
      </div>
      <p className="v-profile-caption">
        Seu nome e sua foto aparecem para as pessoas nas salas.
      </p>
      <div className="v-profile-photo-row">
        <button
          type="button"
          className="v-profile-avatar"
          aria-label="Escolher foto de perfil"
          disabled={disabled || loading}
          onClick={() => fileInput.current?.click()}
        >
          {state.avatarUrl ? (
            <img src={state.avatarUrl} alt="Sua foto de perfil" />
          ) : (
            <span aria-label="Perfil sem foto">
              {client.identity.initials || "VO"}
            </span>
          )}
        </button>
        <div className="v-profile-photo-actions">
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Selecionar foto de perfil"
            hidden
            onChange={(event) => {
              void upload(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <button
            className="btn ghost sm"
            type="button"
            disabled={disabled || loading}
            onClick={() => fileInput.current?.click()}
          >
            <Camera size={15} />
            {loading
              ? "Abrindo foto…"
              : state.avatarUrl
                ? "Trocar foto"
                : "Adicionar foto"}
          </button>
          {state.avatarUrl && (
            <button
              className="btn ghost sm"
              type="button"
              disabled={disabled}
              onClick={() => void savePhoto(true)}
            >
              <Trash2 size={14} />
              Remover foto
            </button>
          )}
          <small>JPEG, PNG ou WebP · até 5 MB</small>
        </div>
      </div>
      {photo && box && (
        <div
          className="v-profile-crop"
          role="group"
          aria-label="Recortar foto de perfil"
        >
          <strong>Ajustar foto</strong>
          <p>Arraste a imagem ou use os controles para escolher o recorte.</p>
          <div className="v-profile-crop-layout">
            <button
              className="v-profile-crop-surface"
              type="button"
              aria-label="Arrastar foto para ajustar o recorte"
              disabled={pending}
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = { x: event.clientX, y: event.clientY };
              }}
              onPointerMove={(event) => {
                if (!drag.current || pending) return;
                const dx = event.clientX - drag.current.x,
                  dy = event.clientY - drag.current.y;
                drag.current = { x: event.clientX, y: event.clientY };
                const width = (photo.image.naturalWidth / box.size) * 220,
                  height = (photo.image.naturalHeight / box.size) * 220;
                setCrop((value) => ({
                  ...value,
                  x: clampCropOffset(
                    value.x - (width > 220 ? (dx * 2) / (width - 220) : 0),
                  ),
                  y: clampCropOffset(
                    value.y - (height > 220 ? (dy * 2) / (height - 220) : 0),
                  ),
                }));
              }}
              onPointerUp={() => {
                drag.current = null;
              }}
              onPointerCancel={() => {
                drag.current = null;
              }}
              onLostPointerCapture={() => {
                drag.current = null;
              }}
              onKeyDown={(event) => {
                const delta = 0.05;
                if (
                  ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(
                    event.key,
                  )
                ) {
                  event.preventDefault();
                  setCrop((value) => ({
                    ...value,
                    x: clampCropOffset(
                      value.x +
                        (event.key === "ArrowRight"
                          ? delta
                          : event.key === "ArrowLeft"
                            ? -delta
                            : 0),
                    ),
                    y: clampCropOffset(
                      value.y +
                        (event.key === "ArrowDown"
                          ? delta
                          : event.key === "ArrowUp"
                            ? -delta
                            : 0),
                    ),
                  }));
                }
              }}
            >
              <img
                draggable={false}
                src={photo.url}
                alt="Prévia do recorte quadrado"
                style={{
                  width: (photo.image.naturalWidth / box.size) * 220,
                  height: (photo.image.naturalHeight / box.size) * 220,
                  left: (-box.x / box.size) * 220,
                  top: (-box.y / box.size) * 220,
                }}
              />
              <span className="v-profile-crop-guide" />
            </button>
            <div className="v-profile-crop-controls">
              <label>
                Zoom <output>{crop.zoom.toFixed(1)}×</output>
                <input
                  aria-label="Zoom da foto"
                  type="range"
                  min={1}
                  max={3}
                  step={0.01}
                  value={crop.zoom}
                  disabled={pending}
                  onChange={(event) =>
                    setCrop((value) => ({
                      ...value,
                      zoom: Number(event.target.value),
                    }))
                  }
                />
              </label>
              <label>
                Posição horizontal
                <input
                  aria-label="Posição horizontal da foto"
                  type="range"
                  min={-1}
                  max={1}
                  step={0.01}
                  value={crop.x}
                  disabled={pending}
                  onChange={(event) =>
                    setCrop((value) => ({
                      ...value,
                      x: Number(event.target.value),
                    }))
                  }
                />
              </label>
              <label>
                Posição vertical
                <input
                  aria-label="Posição vertical da foto"
                  type="range"
                  min={-1}
                  max={1}
                  step={0.01}
                  value={crop.y}
                  disabled={pending}
                  onChange={(event) =>
                    setCrop((value) => ({
                      ...value,
                      y: Number(event.target.value),
                    }))
                  }
                />
              </label>
              <div className="v-profile-crop-buttons">
                <button
                  className="btn ghost sm"
                  type="button"
                  onClick={discard}
                  disabled={pending}
                >
                  Cancelar recorte
                </button>
                <button
                  className="btn primary sm"
                  type="button"
                  disabled={disabled}
                  onClick={() => void savePhoto()}
                >
                  <Save size={14} />
                  {pending ? "Salvando…" : "Salvar foto"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (pending) return;
          setPending(true);
          setError("");
          setNotice("");
          void client
            .setName(name)
            .then(() => setNotice("Nome salvo."))
            .catch((reason) => setError(roomErrorMessage(reason)))
            .finally(() => setPending(false));
        }}
      >
        <label>
          Seu nome para os participantes
          <input
            className="input"
            aria-label="Seu nome para os participantes"
            value={name}
            onChange={(event) => {setName(event.target.value);if(notice==='Nome salvo.')setNotice('');}}
            minLength={1}
            maxLength={40}
            required
            disabled={pending}
          />
        </label>
        <button className="btn primary sm" type="submit" disabled={disabled}>
          {notice==='Nome salvo.' ? <Check size={15}/> : <Save size={15} />}
          {pending ? "Salvando…" : notice==='Nome salvo.' ? "Salvo" : "Salvar nome"}
        </button>
      </form>
      {(error || state.error) && (
        <p className="v-field-error" role="alert">
          {error || state.error}
        </p>
      )}
      {notice && notice!=='Nome salvo.' && (
        <p className="v-profile-notice" role="status">
          {notice}
        </p>
      )}
    </section>
  );
}
