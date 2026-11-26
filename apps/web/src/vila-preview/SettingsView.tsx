import {
  Check,
  Info,
  Monitor,
  Moon,
  Palette,
  Sparkles,
  Sun,
} from "lucide-react";
import { useRef, useState, type ReactNode, type MouseEvent } from "react";
import { type Preferences, type Theme } from "./appearance";
import { Switch, Modal } from "./components";
import { LeafMark } from "./LeafArtwork";
import { oleafVersion } from "./version";
import { ColorPicker } from "./ColorPicker";
import creditsPhoto from "./assets/credits.jpg";
import creditsSunglasses from "./assets/credits-sunglasses.png";
const colors = [
  ["Vermelho padrão", null],
  ["Azul", "#5895F8"],
  ["Turquesa", "#24C2B8"],
  ["Verde", "#7BD18D"],
  ["Roxo", "#A681F8"],
  ["Rosa", "#F48AC5"],
  ["Laranja", "#F6A567"],
] as const;
export function SettingsView({
  preferences,
  onChange,
  draft,
  onPreview,
  onSaveColor,
  onCancelColor,
  reduced,
  storageError,
  connection,
  onConnectionHelp,
}: {
  preferences: Preferences;
  onChange(value: Preferences): void;
  draft: string | null | undefined;
  onPreview(value: string | null): void;
  onSaveColor(): void;
  onCancelColor(): void;
  reduced: boolean;
  storageError: boolean;
  connection?: ReactNode;
  onConnectionHelp?(event:MouseEvent<HTMLButtonElement>):void;
}) {
  const [custom, setCustom] = useState(false),
    [credits, setCredits] = useState(false);
  const creditsButton = useRef<HTMLButtonElement>(null),
    customButton = useRef<HTMLButtonElement>(null);
  const current = draft === undefined ? preferences.accent : draft;
  const cancel = () => {
    onCancelColor();
    setCustom(false);
  };
  return (
    <div className="of-settings">
      <header className="v-page-header">
        <div>
          <div className="v-breadcrumb">
            Seu espaço <span>/</span> Preferências
          </div>
          <h1>Configurações</h1>
          <p>Deixe o OLeaf com a sua cara.</p>
        </div>
      </header>
      {connection}
      {storageError && (
        <p className="v-warning" role="alert">
          Não foi possível salvar as preferências. Elas continuam aplicadas
          nesta sessão.
        </p>
      )}
      <div className="v-settings-grid">
        <section>
          <h2 className="v-settings-heading">
            <Sparkles size={15} />
            Aparência
          </h2>
          <div className="v-setting-card">
            <strong>Tema</strong>
            <p>Um ambiente para cada momento.</p>
            <div className="v-segments" role="group" aria-label="Tema">
              {(
                [
                  ["dark", "Escuro", Moon],
                  ["ultra", "Ultra escuro", Moon],
                  ["light", "Claro", Sun],
                  ["system", "Sistema", Monitor],
                ] as const
              ).map(([value, label, Icon]) => (
                <button
                  key={value}
                  className={preferences.theme === value ? "selected" : ""}
                  aria-pressed={preferences.theme === value}
                  onClick={() =>
                    onChange({ ...preferences, theme: value as Theme })
                  }
                >
                  <Icon size={14} />
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="v-setting-card o-color-card">
            <strong>Cor de destaque</strong>
            <p>Escolha uma cor pronta ou encontre a sua.</p>
            <div
              className="v-color-row"
              role="group"
              aria-label="Cor de destaque"
            >
              {colors.map(([label, value]) => (
                <button
                  key={label}
                  className={"v-swatch " + (current === value ? "chosen" : "")}
                  style={
                    { "--swatch": value ?? "#F0525A" } as React.CSSProperties
                  }
                  aria-label={label}
                  aria-pressed={current === value}
                  onClick={() => onPreview(value)}
                >
                  {current === value && <Check size={18} />}
                </button>
              ))}
              <button
                ref={customButton}
                className={"v-swatch custom " + (custom ? "chosen" : "")}
                aria-label="Cor personalizada"
                aria-expanded={custom}
                onClick={() => {
                  if (custom) cancel();
                  else setCustom(true);
                }}
              >
                <Palette size={17} />
              </button>
            </div>
            {custom && (
              <ColorPicker
                anchor={customButton.current}
                color={current ?? "#F0525A"}
                onPreview={onPreview}
                onSave={() => {
                  onSaveColor();
                  setCustom(false);
                }}
                onCancel={cancel}
              />
            )}
            {draft !== undefined && !custom && (
              <div className="v-color-actions">
                <small>Prévia da cor</small>
                <button className="btn ghost sm" onClick={cancel}>
                  Cancelar
                </button>
                <button className="btn primary sm" onClick={onSaveColor}>
                  Salvar cor
                </button>
              </div>
            )}
          </div>
          <div className="v-setting-card">
            <Switch
              checked={preferences.animations}
              onChange={(animations) =>
                onChange({ ...preferences, animations })
              }
              label="Animações"
              description="Movimentos leves em painéis e controles."
            />
            {reduced && (
              <p className="v-reduced-note">
                A preferência de movimento reduzido do sistema está ativa.
              </p>
            )}
          </div>
          <div className="v-setting-card">
            <Switch
              checked={preferences.sounds}
              onChange={(sounds) => onChange({ ...preferences, sounds })}
              label="Sons do aplicativo"
              description="Avisos ao entrar, sair, compartilhar a tela e usar a câmera."
            />
          </div>
          <div className="v-setting-card">
            <Switch checked={!!preferences.showStats}
              onChange={(showStats)=>onChange({...preferences,showStats})}
              label="Mostrar estatísticas da transmissão"
              description="Resolução e FPS do vídeo selecionado, sobre a imagem." />
          </div>
        </section>
        <section>
          <h2 className="v-settings-heading">
            <Info size={15} />
            Sobre o OLeaf
          </h2>
          <div className="v-setting-card v-about-card">
            <span className="o-about-logo">
              <LeafMark />
            </span>
            <h2>OLeaf</h2>
            <p>Sua tela. Sua companhia.</p>
            {onConnectionHelp&&<button type="button" className="btn ghost sm" onClick={onConnectionHelp}>Ajuda de conexão</button>}
            <small>Versão {oleafVersion}</small>
          </div>
          <button
            ref={creditsButton}
            aria-label="Créditos"
            className="v-setting-card o-credits-button"
            onClick={() => setCredits(true)}
          >
            <strong>Créditos</strong>
            <span>Conheça quem está por trás do OLeaf →</span>
          </button>
        </section>
      </div>
      {credits && creditsButton.current && (
        <Modal
          title="Créditos"
          origin={null}
          returnFocus={creditsButton.current}
          motion={preferences.animations && !reduced}
          onClose={() => setCredits(false)}
          className="o-credits-modal"
        >
          <div className="v-modal-body o-credits-body">
            <div
              className={
                "o-photo-scene " +
                (reduced || !preferences.animations ? "paused" : "")
              }
            >
              <div className="o-photo-spin">
                <img
                  className="o-photo-front"
                  src={creditsPhoto}
                  alt="Foto de Davi Tuna"
                />
                <img className="o-photo-back" src={creditsSunglasses} alt="Foto de Davi Tuna de óculos" />
              </div>
            </div>
            <h3>Davi Tuna / tiotukas</h3>
            <p>
              Discord: <strong>tiotukas_</strong>
            </p>
            <p>visual: mkrbv</p>
            <span className="o-production">TTKPRODUCTIONS</span>
          </div>
        </Modal>
      )}
    </div>
  );
}
