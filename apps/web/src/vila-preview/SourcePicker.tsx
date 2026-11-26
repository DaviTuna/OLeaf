import {
  ArrowLeft,
  Check,
  Monitor,
  PanelTop,
  RefreshCw,
  Search,
  Volume2,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatedSelect } from "./AnimatedSelect";
import { Modal, type ModalHandle, Switch } from "./components";
import type {
  AudioApp,
  AudioRoute,
  CaptureAudio,
  CaptureDesktop,
  CaptureSource,
} from "./capture-session";
import { QualityControls } from "./QualityControls";
import { loadQuality, saveQuality, type Quality } from "./quality";
export function SourcePicker({
  desktop,
  origin,
  opener,
  motion,
  pending,
  captureError,
  initialRoute,
  initialSource,
  onStart,
  onClosing,
  onClose,
  roomName,
  initialStep = "source",
  receiverCount,
}: {
  desktop?: CaptureDesktop;
  origin: DOMRect;
  opener: HTMLElement;
  motion: boolean;
  pending: boolean;
  captureError: string;
  initialRoute?: AudioRoute | null;
  initialSource?: CaptureSource | null;
  onStart(
    source: CaptureSource,
    audio: CaptureAudio,
    quality: Quality,
  ): Promise<boolean>;
  onClosing(): void;
  onClose(): void;
  roomName?: string;
  initialStep?: "source" | "settings";
  receiverCount?:number;
}) {
  const modal = useRef<ModalHandle>(null),
    busy = useRef(false);
  const [sources, setSources] = useState<CaptureSource[]>([]),
    [tab, setTab] = useState<"window" | "screen">(
      initialSource?.type ?? "window",
    );
  const [selected, setSelected] = useState<CaptureSource | null>(
      initialSource ?? null,
    ),
    [step, setStep] = useState<"source" | "settings">(initialStep);
  const [audio, setAudio] = useState<CaptureAudio>(
      initialRoute && ["all", "include", "exclude"].includes(initialRoute.mode)
        ? initialRoute
        : { mode: "all", apps: [] },
    ),
    [withAudio, setWithAudio] = useState(
      !!initialRoute && initialRoute.mode !== "none",
    );
  const [quality, setQuality] = useState(loadQuality),
    [apps, setApps] = useState<AudioApp[]>([]),
    [audioLoading, setAudioLoading] = useState(false),
    [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [refresh, setRefresh] = useState(0),
    [audioRefresh, setAudioRefresh] = useState(0);
  useEffect(() => {
    let cancelled = false;
    busy.current = true;
    setLoading(true);
    setError("");
    if (!desktop) {
      setLoading(false);
      busy.current = false;
      return;
    }
    desktop
      .listSources()
      .then((items) => {
        if (cancelled) return;
        setSources(items);
        setSelected((old) =>
          old && items.some((s) => s.id === old.id)
            ? items.find((s) => s.id === old.id)!
            : null,
        );
      })
      .catch(() => {
        if (!cancelled)
          setError("Não foi possível listar as fontes. Tente atualizar.");
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          busy.current = false;
        }
      });
    return () => {
      cancelled = true;
    };
  }, [desktop, refresh]);
  useEffect(() => {
    if (step !== "source") return;
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (
        event.key.toLowerCase() === "r" &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        !event.repeat &&
        !target.closest('input,textarea,select,[contenteditable="true"]')
      ) {
        event.preventDefault();
        if (!busy.current) setRefresh((v) => v + 1);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [step]);
  const windowAudio = selected?.type === "window";
  const filtered = !windowAudio && (audio.mode === "include" || audio.mode === "exclude");
  useEffect(() => {
    if (step !== "settings" || !withAudio || !filtered || !desktop) return;
    let cancelled = false;
    setAudioLoading(true);
    desktop
      .listAudioApps()
      .then((items) => {
        if (!cancelled) setApps(items);
      })
      .catch(() => {
        if (!cancelled)
          setError(
            "Não foi possível listar os aplicativos de áudio. Atualize e tente novamente.",
          );
      })
      .finally(() => {
        if (!cancelled) setAudioLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [desktop, withAudio, filtered, step, audioRefresh]);
  const content = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const body = content.current, container = viewport.current;
    if (!body || !container) return;
    const measure = () => {
      const maximum = Number.parseFloat(getComputedStyle(container).maxHeight);
      const height = Number.isFinite(maximum)
        ? Math.min(body.offsetHeight, maximum)
        : body.offsetHeight;
      container.style.height = height + "px";
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);
  const choices = [
      ...apps,
      ...audio.apps
        .filter((name) => !apps.some((a) => a.name === name))
        .map((name) => ({
          name,
          label: name.replace(/\.exe$/i, ""),
          playing: false,
        })),
    ],
    items = sources.filter((s) => s.type === tab);
  const start = async () => {
    if (!selected || pending) return;
    const route: AudioRoute = withAudio
      ? windowAudio ? { mode: "window", apps: [] } : { mode: audio.mode, apps: filtered ? audio.apps : [] }
      : { mode: "none", apps: [] };
    saveQuality(quality);
    if (await onStart(selected, route, quality)) modal.current?.close();
  };
  return (
    <Modal
      title="Transmitir tela"
      description={
        step === "source"
          ? "Escolha o que você quer compartilhar."
          : "Sua transmissão, do seu jeito."
      }
      origin={origin}
      returnFocus={opener}
      motion={motion}
      onClose={onClose}
      onClosing={onClosing}
      controllerRef={modal}
      className={
        "o-share-modal " +
        (step === "source" && items.length <= 1 ? "o-compact" : "")
      }
    >
      <div ref={viewport} className="o-share-viewport" data-motion={motion}><div ref={content} className="v-modal-body o-share-body"><div key={step} className="o-share-step" data-step={step}>
        {step === "source" ? (
          <>
            <div className="o-source-toolbar">
              <div
                className="o-source-tabs"
                role="tablist"
                aria-label="Fontes de transmissão"
              >
                {(
                  [
                    ["window", "Aplicativos", PanelTop],
                    ["screen", "Telas", Monitor],
                  ] as const
                ).map(([value, label, Icon]) => (
                  <button
                    role="tab"
                    aria-selected={tab === value}
                    className={tab === value ? "selected" : ""}
                    key={value}
                    onClick={() => setTab(value)}
                  >
                    <Icon size={15} />
                    {label}
                  </button>
                ))}
              </div>
              <button
                className="v-icon-button"
                title="Atualizar fontes (R)"
                aria-label="Atualizar fontes (R)"
                disabled={loading}
                onClick={() => setRefresh((v) => v + 1)}
              >
                <RefreshCw size={17} className={loading ? "o-spinning" : ""} />
              </button>
            </div>
            {loading ? (
              <div className="o-source-loading" role="status">
                <div className="o-skeleton" />
                <p>Buscando suas janelas…</p>
              </div>
            ) : desktop ? (
              <div className="o-source-grid" data-count={items.length}>
                {items.map((source) => (
                  <button
                    className={
                      "o-source-tile " +
                      (selected?.id === source.id ? "selected" : "")
                    }
                    aria-pressed={selected?.id === source.id}
                    key={source.id}
                    onClick={() => {
                      setSelected(source);
                      setStep("settings");
                    }}
                  >
                    <span className="o-source-image">
                      <img
                        src={source.thumbnail}
                        alt=""
                        decoding="async"
                        loading="lazy"
                      />
                      {selected?.id === source.id && (
                        <span className="o-source-check">
                          <Check size={22} />
                        </span>
                      )}
                    </span>
                    <strong title={source.name}>{source.name}</strong>
                  </button>
                ))}
                {!items.length && (
                  <p className="o-empty-inline">
                    Nenhuma {tab === "window" ? "janela" : "tela"} disponível.
                    Atualize a lista.
                  </p>
                )}
              </div>
            ) : (
              <button
                className="btn primary"
                onClick={() => {
                  setSelected({
                    id: "browser",
                    name: "Fonte escolhida no navegador",
                    type: "screen",
                    thumbnail: "",
                  });
                  setStep("settings");
                }}
              >
                Escolher fonte no navegador
              </button>
            )}
          </>
        ) : (
          <>
            <small className="o-source-heading">O QUE VOCÊ VAI TRANSMITIR</small>
            <div className="o-source-summary">
              <Monitor size={19} />
              <div>
                <strong>{selected?.name}</strong>
              </div>
              <button
                className="btn ghost sm"
                onClick={() => setStep("source")}
              >
                Trocar
              </button>
            </div>
            <Switch
              checked={withAudio}
              onChange={setWithAudio}
              label="Compartilhar áudio"
            />
            {windowAudio ? <p className="v-helper">Áudio do aplicativo desta janela</p> : <div className="o-audio-fold" data-open={withAudio} inert={!withAudio}><div><div className="o-audio-inner">
                <AnimatedSelect
                  label="Como compartilhar"
                  value={audio.mode}
                  motion={motion}
                  options={[
                    { value: "all", label: "Todos os aplicativos" },
                    {
                      value: "include",
                      label: "Somente os aplicativos escolhidos",
                      disabled: !desktop,
                    },
                    {
                      value: "exclude",
                      label: "Todos, exceto os aplicativos escolhidos",
                      disabled: !desktop,
                    },
                  ]}
                  onChange={(mode) => setAudio((route) => ({ ...route, mode }))}
                />
                <div className="o-audio-fold" data-open={filtered} inert={!filtered}><div>
                  <section className="o-audio-selection">
                    <div className="o-audio-caption">
                      <strong>
                        {audio.mode === "exclude"
                          ? "Tirar o som destes aplicativos"
                          : "Transmitir somente estes aplicativos"}
                      </strong>
                      <small>{audio.apps.length} selecionados</small>
                    </div>
                    <label className="v-search">
                      <Search size={15} />
                      <input
                        aria-label="Buscar aplicativo"
                        placeholder="Buscar aplicativo…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </label>
                    {audioLoading ? (
                      <p role="status">Buscando aplicativos…</p>
                    ) : (
                      choices
                        .filter((a) =>
                          (a.name + " " + a.label)
                            .toLowerCase()
                            .includes(search.toLowerCase()),
                        )
                        .map((app) => (
                          <label className="o-audio-row" key={app.name}>
                            <input
                              type="checkbox"
                              checked={audio.apps.includes(app.name)}
                              onChange={() =>
                                setAudio((v) => ({
                                  ...v,
                                  apps: v.apps.includes(app.name)
                                    ? v.apps.filter((a) => a !== app.name)
                                    : [...v.apps, app.name],
                                }))
                              }
                            />
                            <Volume2 size={17} />
                            <span>
                              <strong>{app.label}</strong>
                              <small>{app.name}</small>
                            </span>
                            <small>
                              {app.playing ? "Tocando" : "Em pausa"}
                            </small>
                          </label>
                        ))
                    )}
                    {!audioLoading && !choices.length && (
                      <p className="v-helper">
                        Reproduza um som no aplicativo para encontrá-lo aqui.
                      </p>
                    )}
                    <button
                      className="btn ghost sm"
                      onClick={() => setAudioRefresh((v) => v + 1)}
                    >
                      <RefreshCw size={14} />
                      Atualizar aplicativos
                    </button>
                  </section>
                </div></div>
              </div></div></div>}
            <QualityControls value={quality} onChange={setQuality} receiverCount={receiverCount} />
          </>
        )}
        {(error || captureError) && (
          <p className="v-field-error" role="alert">
            {error || captureError}
          </p>
        )}
      </div></div></div>
      <div className="v-modal-footer">
        {step === "settings" && (
          <button
            className="btn ghost o-back"
            onClick={() => setStep("source")}
            disabled={pending}
          >
            <ArrowLeft size={16} />
            Voltar
          </button>
        )}
        <button className="btn ghost" onClick={() => modal.current?.close()}>
          Cancelar
        </button>
        {step === "settings" && (
          <button
            className="btn primary"
            onClick={() => void start()}
            disabled={
              pending ||
              !selected ||
              (withAudio && filtered && (!audio.apps.length || audioLoading))
            }
          >
            <Monitor size={16} />
            {pending ? "Iniciando…" : "Transmitir"}
          </button>
        )}
      </div>
    </Modal>
  );
}
