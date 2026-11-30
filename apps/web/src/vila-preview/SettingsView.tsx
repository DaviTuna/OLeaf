import {
  Check,
  Info,
  LockKeyhole,
  Play,
  Volume2,
  ChartNoAxesColumn,
  Leaf,
  Palette,
  Sparkles,
} from "lucide-react";
import { useRef, useState, type ReactNode, type MouseEvent } from "react";
import { environments, selectEnvironment, selectTheme, unlockSecret, type Preferences } from "./appearance";
import { Switch } from "./components";
import { LeafMark } from "./LeafArtwork";
import { oleafVersion } from "./version";
import { ColorPicker } from "./ColorPicker";
import { CreditLeaves, CreditsPanel } from "./CreditsPanel";
import "./settings-refinement.css";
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
  const illustrated = preferences.theme === "dark";
  const environment = environments.find(env => env.id === preferences.environment)!;
  const customAccentSelected = illustrated ? current !== environment.accent : !environments.some(env => env.accent === current);
  const cancel = () => {
    onCancelColor();
    setCustom(false);
  };
  return (
    <div className="of-settings">
      <header className="v-page-header">
        <div>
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
          <div className="appearance-panel"><div className="v-setting-card">
            <strong>Tema</strong>
            <p>Um ambiente para cada momento.</p>
            <div className="theme-choices" role="group" aria-label="Tema">
              {(
                [
                  ["dark", "Modo Oleaf"],
                  ["ultra", "Ultra escuro"],
                  ["light", "Claro"],
                  ["secret", "Tema secreto"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  className={preferences.theme === value ? "selected" : ""}
                  disabled={value === "secret" && !preferences.secretUnlocked}
                  aria-label={value === "secret" && !preferences.secretUnlocked ? "Tema secreto bloqueado" : label}
                  aria-description={value === "secret" && preferences.theme === "secret" ? (preferences.secretVariant === "grove" ? "Bosque dourado. Selecione novamente para usar preto liso." : "Preto liso. Selecione novamente para usar o bosque dourado.") : undefined}
                  title={value === "secret" && preferences.theme === "secret" ? "Alternar entre bosque dourado e preto liso" : undefined}
                  aria-pressed={preferences.theme === value}
                  onClick={() => {
                    cancel();
                    onChange(selectTheme(preferences, value));
                  }}
                >
                  <span className={"theme-sample " + value} aria-hidden="true"
                    data-secret={value === "secret" ? (preferences.secretUnlocked ? preferences.secretVariant : "locked") : undefined}>
                    {value === "secret" && !preferences.secretUnlocked ? <LockKeyhole size={18}/> : <><i/><b/><em/></>}
                    {preferences.theme === value && <Check size={15}/>}
                  </span>
                  {label}
                </button>
              ))}
            </div>
          </div>
          {preferences.theme !== "secret" && <div className="v-setting-card o-color-card">
            <strong>{illustrated ? "Ambiente" : "Cor de destaque"}</strong>
            <p>{illustrated ? environment.label : "Escolha uma cor pronta ou encontre a sua."}</p>
            <div
              className="v-color-row"
              role="group"
              aria-label={illustrated ? "Ambiente" : "Cor de destaque"}
            >
              {environments.map(env => {
                const selected = illustrated ? environment.id === env.id : current === env.accent;
                const label = illustrated ? `${env.label}, ${env.color}` : env.color;
                return (
                <button
                  key={label}
                  className={"v-swatch " + (selected ? "chosen" : "")}
                  style={
                    { "--swatch": env.accent ?? "#7ED491" } as React.CSSProperties
                  }
                  aria-label={label}
                  title={label}
                  aria-pressed={selected}
                  onClick={() => {
                    if (illustrated) {
                      cancel();
                      onChange(selectEnvironment(preferences, env.id));
                    } else onPreview(env.accent);
                  }}
                >
                  {selected && <Check size={18} />}
                </button>
              );})}
              <button
                ref={customButton}
                className={"v-swatch custom " + (customAccentSelected ? "chosen" : "")}
                aria-label="Cor personalizada"
                aria-pressed={customAccentSelected}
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
                color={current ?? "#7ED491"}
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
          </div>}
          <div className="v-setting-card setting-toggle">
            <Play aria-hidden="true" size={19}/>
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
          <div className="v-setting-card setting-toggle">
            <Volume2 aria-hidden="true" size={19}/>
            <Switch
              checked={preferences.sounds}
              onChange={(sounds) => onChange({ ...preferences, sounds })}
              label="Sons do aplicativo"
              description="Avisos ao entrar, sair, compartilhar a tela e usar a câmera."
            />
          </div>
          <div className="v-setting-card setting-toggle">
            <ChartNoAxesColumn aria-hidden="true" size={19}/>
            <Switch checked={!!preferences.showStats}
              onChange={(showStats)=>onChange({...preferences,showStats})}
              label="Mostrar estatísticas da transmissão"
              description="Resolução e FPS do vídeo selecionado, sobre a imagem." />
          </div>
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
            <small>Versão {oleafVersion}</small>
            {onConnectionHelp&&<button type="button" className="btn ghost sm" onClick={onConnectionHelp}>Ajuda de conexão</button>}
          </div>
          <div className="v-setting-card credits-entry">
            <CreditLeaves variant="entry" motion={preferences.animations && !reduced && !credits}/>
            <div><strong>Créditos</strong><p>Conheça quem está por trás do OLeaf.</p></div>
            <button ref={creditsButton} aria-label="Créditos" className="credits-launch" onClick={() => setCredits(true)}><Leaf size={18}/>Créditos</button>
          </div>
        </section>
      </div>
      {credits && creditsButton.current && (
        <CreditsPanel opener={creditsButton.current} motion={preferences.animations && !reduced}
          onUnlock={() => {
            cancel();
            onChange(unlockSecret(preferences));
          }}
          secretUnlocked={preferences.secretUnlocked}
          onClose={() => setCredits(false)}/>
      )}
    </div>
  );
}
