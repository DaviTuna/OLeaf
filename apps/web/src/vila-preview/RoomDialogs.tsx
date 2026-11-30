import {copyInvitation} from "./copy-invitation";
import {
  Check,
  Copy,
  DoorOpen,
  FolderOpen,
  Link,
  Plus,
  Save,
  Trash2,
  Users,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Modal, type ModalHandle } from "./components";
import {
  formatRoomCode,
  roomErrorMessage,
  type Room,
  type RoomInput,
  type RoomRecord,
} from "./rooms";

import { RoomVisualEditor } from "./RoomVisualEditor";
import {descriptionAllowed} from './room-image-crop';
import { readRoomVisual, type RoomVisualData } from "./room-personalization";
import {directInviteInfo} from './direct-client';
import { invitationFileExtension, makeInvitationFile, readInvitationFile } from "./invitation-file";

function downloadInvitation(invitation: string) {
  const url = URL.createObjectURL(makeInvitationFile(invitation));
  const link = document.createElement("a");
  link.href = url;
  link.download = `OLeaf-convite${invitationFileExtension}`;
  try {
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

type PanelBase = { origin: DOMRect; opener: HTMLButtonElement };
export type RoomPanel = PanelBase &
  (
    | { kind: "create" | "join" }
    | { kind: "edit" | "invite" | "delete"; roomId: string }
    | { kind: "switch"; target: RoomRecord }
  );
export function RoomDialogs({
  panel,
  room: currentRoom,
  motion,
  busy,
  sharing,
  onSave,
  onJoin,
  onDelete,
  onSwitch,
  onClose,
  remote = false,
  direct = false,
  internet = false,
  onInvitation,
}: {
  panel: RoomPanel;
  room?: Room;
  motion: boolean;
  busy: boolean;
  sharing: boolean;
  remote?: boolean;
  direct?: boolean;
  internet?: boolean;
  onInvitation?(roomId:string,address?:string):Promise<string>;
  onSave(input: RoomInput, visual: RoomVisualData): Promise<void>;
  onJoin(code: string): Promise<boolean | void>;
  onDelete(): Promise<void>;
  onSwitch(): Promise<void>;
  onClose(): void;
}) {
  // Keep the deleted room's content mounted until its exit animation completes.
  const initialRoom = useRef(currentRoom);
  const room = currentRoom ?? initialRoom.current;
  const [visual, setVisual] = useState<RoomVisualData>(() =>
    room && panel.kind === "edit" ? room.visual ?? readRoomVisual(room.id) : {},
  );
  const [imagePending, setImagePending] = useState(false);
  const [fields, setFields] = useState<RoomInput>(() =>
    room
      ? {
          name: room.name,
          description: room.description,
          kind: room.kind,
          capacity: room.capacity,
        }
      : { name: "", description: "", kind: "screen" },
  );
  const [code, setCode] = useState(""),
    [error, setError] = useState(""),
    [pending, setPending] = useState(false),
    [copied, setCopied] = useState(false);
  const mounted = useRef(true),
    working = useRef(false),
    fieldId = useId();
  const modal = useRef<ModalHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [readingFile, setReadingFile] = useState(false);
  const [fileLoaded, setFileLoaded] = useState(false);
  const [invitation,setInvitation]=useState(''),[address,setAddress]=useState('');
  const legacyDirect = direct && !internet;
  const invitationInfo = legacyDirect && invitation ? directInviteInfo(invitation) : null;
  const makeInvitation=useRef(onInvitation);
  useEffect(()=>{
    if(panel.kind!=='invite'||!room||!direct||!makeInvitation.current)return;
    let cancelled=false;setPending(true);
    void makeInvitation.current(room.id).then(text=>{if(!cancelled)setInvitation(text);},reason=>{if(!cancelled)setError(roomErrorMessage(reason));})
      .finally(()=>{if(!cancelled)setPending(false);});
    return()=>{cancelled=true;};
  },[panel.kind,room?.id,direct]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const blocked = pending || busy || imagePending;
  const run = async (
    action: () => Promise<boolean | void>,
    dismiss = false,
  ) => {
    if (working.current || busy) return;
    working.current = true;
    setPending(true);
    setError("");
    try {
      const completed = await action();
      if (dismiss && completed !== false && mounted.current)
        modal.current?.close();
    } catch (reason) {
      if (mounted.current) setError(roomErrorMessage(reason));
    } finally {
      working.current = false;
      if (mounted.current) setPending(false);
    }
  };
  const openInvitationFile = (file: File) => run(async () => {
    setReadingFile(true);
    setFileLoaded(false);
    setCode("");
    try {
      const invitation = await readInvitationFile(file);
      if (mounted.current) {
        setCode(invitation);
        setFileLoaded(true);
      }
    } finally {
      if (mounted.current) setReadingFile(false);
    }
  });
  const filePicker = direct && (
    <>
      <input
        ref={fileInput}
        type="file"
        accept={invitationFileExtension}
        hidden
        disabled={blocked}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file && !blocked) void openInvitationFile(file);
        }}
      />
      <button
        className="btn ghost"
        type="button"
        onClick={() => fileInput.current?.click()}
        disabled={blocked}
        aria-busy={readingFile}
        data-autofocus={legacyDirect || undefined}
      >
        <FolderOpen size={16} />
        {readingFile ? "Lendo convite…" : "Abrir arquivo de convite"}
      </button>
    </>
  );
  const title =
    panel.kind === "create"
      ? "Criar uma sala"
      : panel.kind === "join"
        ? legacyDirect ? "Entrar com convite" : "Entrar com código"
        : panel.kind === "edit"
          ? "Editar sala"
          : panel.kind === "invite"
            ? "Convidar para a sala"
            : panel.kind === "delete"
              ? "Excluir sala?"
              : "Trocar de sala?";
  const fieldError = error && (
    <p className="v-field-error" role="alert">
      {error}
    </p>
  );
  const joinHelp = internet ? "Digite o código de 8 caracteres. Para entrar, alguém da sala precisa estar online." : legacyDirect ? "Abra o arquivo recebido ou cole o convite em texto. Para entrar, alguém da sala precisa estar online e acessível pela rede." : remote
    ? "Digite o código de 8 caracteres enviado por quem criou a sala."
    : "Digite o código de 8 caracteres. Por enquanto, ele encontra salas salvas neste dispositivo.";
  const inviteHelp = internet ? "Compartilhe este código com quem você quer convidar. Algumas redes podem bloquear a conexão direta mesmo quando alguém da sala está online." : legacyDirect ? "Salve o arquivo de convite e envie-o a quem você quer convidar. Ele vale por até 24 horas. Depois de entrar, a sala fica salva no OLeaf." : remote
    ? "Compartilhe este código com quem você quer convidar. A outra pessoa precisa usar o aplicativo conectado ao mesmo servidor."
    : "Este é o código de convite da sua sala. A entrada em outro computador estará disponível quando o servidor estiver conectado.";
  const close = (
    <button
      className="btn ghost"
      type="button"
      onClick={() => modal.current?.close()}
      disabled={blocked}
    >
      Cancelar
    </button>
  );
  return (
    <Modal
      title={title}
      origin={panel.origin}
      returnFocus={panel.opener}
      motion={motion}
      onClose={onClose}
      dismissible={!blocked}
      controllerRef={modal}
    >
      {(panel.kind === "create" || (panel.kind === "edit" && room)) && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!blocked) void run(() => {
              if(!descriptionAllowed(fields.description,panel.kind==='edit'?room?.description:undefined))throw Error('Use até 100 caracteres na descrição.');
              return onSave(fields, visual);
            }, true);
          }}
        >
          <div className="v-modal-body v-room-form">

            <label className="v-field-label" htmlFor={`${fieldId}-name`}>
              Nome da sala
            </label>
            <input
              id={`${fieldId}-name`}
              className="input"
              value={fields.name}
              onChange={(event) => {
                setFields((value) => ({ ...value, name: event.target.value }));
                setError("");
              }}
              minLength={3}
              maxLength={40}
              required
              placeholder="Como vai chamar o seu espaço?"
              disabled={blocked}
              data-autofocus
            />
            <label className="v-field-label" htmlFor={`${fieldId}-description`}>
              Descrição <small>opcional</small>
            </label>
            <textarea
              id={`${fieldId}-description`}
              className="input"
              value={fields.description}
              onChange={(event) =>
                setFields((value) => ({
                  ...value,
                  description: event.target.value,
                }))
              }
              maxLength={100}
              rows={2}
              placeholder="O que vocês vão compartilhar?"
              disabled={blocked}
            />
            <RoomVisualEditor
              kind={fields.kind}
              value={visual}
              onChange={setVisual}
              disabled={blocked}
              onPending={setImagePending}
            />
            {panel.kind === "create" && (
              <p className="v-helper">
                A sala fica salva neste computador. Entre quando quiser;
                suas outras salas continuam conectadas.
              </p>
            )}
            {fieldError}
          </div>
          <div className="v-modal-footer">
            {close}
            <button
              className="btn primary"
              type="submit"
              disabled={blocked}
              aria-busy={blocked}
            >
              {panel.kind === "create" ? (
                <Plus size={16} />
              ) : (
                <Save size={16} />
              )}{" "}
              {blocked
                ? "Salvando…"
                : panel.kind === "create"
                  ? "Criar sala"
                  : "Salvar alterações"}
            </button>
          </div>
        </form>
      )}
      {panel.kind === "join" && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!blocked) void run(() => onJoin(code), true);
          }}
        >
          <div className="v-modal-body v-room-form">
            <span className="v-about-symbol">
              <Link size={26} />
            </span>
            {legacyDirect && filePicker}
            <label className="v-field-label" htmlFor={`${fieldId}-code`}>
              {legacyDirect ? "Convite em texto" : "Código da sala"}
            </label>
            <input
              id={`${fieldId}-code`}
              className={legacyDirect?'input v-direct-code':'input v-code-input'}
              value={internet && fileLoaded ? "" : code}
              onChange={(event) => {
                setCode(event.target.value);
                setFileLoaded(false);
                setError("");
              }}
              maxLength={legacyDirect?8192:20}
              placeholder={legacyDirect?'OLEAF1.…':'ABCD-EFGH'}
              required={!fileLoaded}
              autoComplete="off"
              spellCheck={false}
              disabled={blocked}
              data-autofocus={legacyDirect ? undefined : true}
            />
            <p className="v-helper" role={fileLoaded ? "status" : undefined}>
              {fileLoaded ? "Convite carregado. Confirme para entrar na sala." : joinHelp}
            </p>
            {internet && filePicker}
            {fieldError}
          </div>
          <div className="v-modal-footer">
            {close}
            <button
              className="btn primary"
              type="submit"
              disabled={blocked || !code.trim()}
              aria-busy={blocked && !readingFile}
            >
              <DoorOpen size={16} />
              {blocked && !readingFile ? "Entrando…" : "Entrar na sala"}
            </button>
          </div>
        </form>
      )}
      {panel.kind === "invite" && room && (
        <>
          <div className="v-modal-body">
            <span className="v-about-symbol">
              <Users size={27} />
            </span>
            <h3 className="v-invite-room-name">{room.name}</h3>
            <p className="v-helper">{inviteHelp}</p>
            {legacyDirect && (
              <button
                className="btn primary"
                type="button"
                disabled={blocked || !invitation}
                onClick={() => void run(async () => downloadInvitation(invitation))}
              >
                <Save size={16} />
                Salvar convite
              </button>
            )}
            <label
              className="v-field-label v-invite-code-label"
              htmlFor={`${fieldId}-invite`}
            >
              {legacyDirect?'Convite direto':'Código da sala'}
            </label>
            <div className={'v-invite-code'+(legacyDirect?' v-direct-invite':'')}>
              <input
                id={`${fieldId}-invite`}
                aria-label={legacyDirect?'Convite direto':'Código da sala'}
                value={internet?(invitation?formatRoomCode(invitation):''):legacyDirect?invitation:formatRoomCode(room.code)}
                placeholder={direct&&pending?'Preparando convite…':undefined}
                readOnly
                onFocus={(event) => event.currentTarget.select()}
              />
              <button
                className={legacyDirect ? "btn ghost" : "btn primary"}
                disabled={blocked||(direct&&!invitation)}
                onClick={() =>
                  void run(async () => {
                    try {
                      await copyInvitation(
                        direct?invitation:formatRoomCode(room.code),
                      );
                      setCopied(true);
                    } catch {
                      throw new Error("clipboard");
                    }
                  })
                }
              >
                {copied ? <Check size={17} /> : <Copy size={17} />}{" "}
                {copied ? "Copiado" : legacyDirect?'Copiar convite':"Copiar código"}
              </button>
            </div>
            {internet && (
              <button className="btn ghost" type="button" disabled={blocked || !onInvitation}
                onClick={() => void run(async () => {
                  if (onInvitation) downloadInvitation(await onInvitation(room.id, ""));
                })}>
                <Save size={16} />
                Salvar arquivo de convite
              </button>
            )}
            {legacyDirect&&<>
              {invitationInfo&&<p className="v-helper">Válido até {new Date(invitationInfo.expiresAt).toLocaleString('pt-BR')}.</p>}
              <p className="v-helper">Funciona em rede local ou com IP diretamente acessível. Na internet, CGNAT e bloqueios do roteador podem impedir a conexão. Nenhum servidor externo é usado.</p>
              {room.canManage&&<details className="v-helper"><summary>Usar outro endereço de conexão</summary>
                <p>Endereços locais atuais: {invitationInfo?.endpoints.map(e=>`${e.host.includes(':')?'['+e.host+']':e.host}:${e.port}`).join(', ')||'Gere um convite para ver a porta.'}</p>
                <p>Se você já configura encaminhamento TCP, a porta pública informada deve apontar para a porta local acima. Ela pode mudar ao reabrir o app. A mídia WebRTC também precisa de acesso direto entre os participantes. Isso não altera o roteador nem libera o firewall.</p>
                <label className="v-field-label" htmlFor={`${fieldId}-address`}>IP acessível e porta (opcional)</label>
                <input id={`${fieldId}-address`} className="input" value={address} onChange={e=>setAddress(e.target.value)} maxLength={80} placeholder="192.168.1.10:50000 ou [IPv6]:50000"/>
                <button type="button" className="btn ghost" disabled={blocked} onClick={()=>void run(async()=>{
                  if(onInvitation){setInvitation(await onInvitation(room.id,address));setCopied(false);}
                })}>Atualizar convite</button>
              </details>}
            </>}
            <p className="v-helper">{room.label}</p>
            {error && (
              <p className="v-field-error" role="alert">
                {direct?error:'Não foi possível copiar. Selecione o código acima para copiar manualmente.'}
              </p>
            )}
          </div>
          <div className="v-modal-footer">
            <button
              className="btn primary"
              onClick={() => modal.current?.close()}
              disabled={blocked}
            >
              Pronto
            </button>
          </div>
        </>
      )}
      {panel.kind === "delete" && room && (
        <>
          <div className="v-modal-body">
            <p className="v-confirm-text">
              A sala <strong>{room.name}</strong> será excluída junto com seu
              código de convite.
            </p>
            <p className="v-helper">
              Esta ação não pode ser desfeita.
              {sharing ? " O compartilhamento desta sala será encerrado." : ""}
            </p>
            {fieldError}
          </div>
          <div className="v-modal-footer">
            {close}
            <button
              className="btn danger"
              onClick={() => void run(onDelete, true)}
              disabled={blocked}
              aria-busy={blocked}
            >
              <Trash2 size={16} />
              {blocked ? "Excluindo…" : "Excluir sala"}
            </button>
          </div>
        </>
      )}
      {panel.kind === "switch" && (
        <>
          <div className="v-modal-body">
            <p className="v-confirm-text">
              Entrar em <strong>{panel.target.name}</strong>?
            </p>
            <p className="v-helper">
              Seu compartilhamento atual será encerrado ao trocar de sala.
            </p>
            {fieldError}
          </div>
          <div className="v-modal-footer">
            {close}
            <button
              className="btn primary"
              onClick={() => void run(onSwitch, true)}
              disabled={blocked}
              aria-busy={blocked}
            >
              <DoorOpen size={16} />
              {blocked ? "Entrando…" : "Trocar de sala"}
            </button>
          </div>
        </>
      )}
      {"roomId" in panel && !room && (
        <>
          <div className="v-modal-body">
            <p className="v-helper">Esta sala não está mais disponível.</p>
          </div>
          <div className="v-modal-footer">
            <button
              className="btn primary"
              onClick={() => modal.current?.close()}
            >
              Fechar
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
