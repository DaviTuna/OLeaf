import { Link, MonitorUp, Plus, RefreshCw, Search } from "lucide-react";
import {
  useMemo,
  useLayoutEffect,
  useState,
  useRef,
  type MouseEvent,
} from "react";
import { Avatar } from "./components";
import type { Room } from "./rooms";
import { RoomMenu, type RoomAction as Action } from "./RoomMenu";
import { RoomVisual } from "./RoomVisual";
import {
  usePersonalRooms,
  moveRoom,
  saveRoomOrder,
  roomAccentStyle,
} from "./room-personalization";
export function RoomsView({
  rooms,
  onJoin,
  onCreate,
  onJoinCode,
  joinedRoomIds = [],
  onEdit,
  onInvite,
  onDelete,
  loading,
  error,
  busy,
  onRetry,
  onRetryAssets,
  onCopyInvite,
}: {
  rooms: Room[];
  selected: string | null;
  activeRoomId: string | null;
  onJoin: Action;
  onCreate(event: MouseEvent<HTMLButtonElement>): void;
  onJoinCode(event: MouseEvent<HTMLButtonElement>): void;
  joinedRoomIds?: string[];
  onSelect(id: string): void;
  onEdit: Action;
  onInvite: Action;
  onDelete: Action;
  loading: boolean;
  error: string;
  busy: boolean;
  onRetry(): void;
  onRetryAssets?(): void;
  onCopyInvite?(roomId:string):Promise<string>;
}) {
  const [search, setSearch] = useState("");
  const ordered = usePersonalRooms(rooms);
  const [drag, setDrag] = useState("");
  const [target, setTarget] = useState("");
  const [notice, setNotice] = useState("");
  const suppressClick = useRef(0);
  const listRef = useRef<HTMLElement>(null);
  const previousPositions = useRef(new Map<string, DOMRect>());
  useLayoutEffect(() => {
    const cards =
      listRef.current?.querySelectorAll<HTMLElement>("[data-room-id]");
    if (!cards) return;
    const previous = previousPositions.current;
    previousPositions.current = new Map();
    for (const card of cards) {
      const id = card.dataset.roomId!;
      const rect = card.getBoundingClientRect();
      previousPositions.current.set(id, rect);
      const before = previous.get(id);
      if (!before || document.documentElement.classList.contains("no-anim"))
        continue;
      const dx = before.left - rect.left,
        dy = before.top - rect.top;
      if (Math.abs(dx) + Math.abs(dy) > 4)
        card.animate?.(
          [
            { transform: "translate(" + dx + "px," + dy + "px)" },
            { transform: "none" },
          ],
          { duration: 150, easing: "ease-out" },
        );
    }
  }, [ordered]);
  const move = (from: string, to: string) => {
    const ids = ordered.map((room) => room.id);
    const next = moveRoom(ids, from, to);
    if (next === ids) return;
    try {
      saveRoomOrder(next);
      setNotice("Ordem das salas atualizada.");
    } catch {
      setNotice("Não foi possível salvar a ordem das salas.");
    }
  };
  const filtered = useMemo(() => {
    const query = search.toLocaleLowerCase("pt-BR");
    return ordered.filter((room) =>
      `${room.name} ${room.description}`
        .toLocaleLowerCase("pt-BR")
        .includes(query),
    );
  }, [ordered, search]);
  const disabled = loading || busy || !!error;
  const header = (
    <header className="v-page-header">
      <div>
        <div className="v-breadcrumb">
          Seu espaço <span>/</span> Conexões
        </div>
        <h1>Salas</h1>
        <p>Seu espaço para compartilhar tela.</p>
      </div>
      <div className="v-page-actions">
        <button className="btn ghost" onClick={onJoinCode} disabled={disabled}>
          <Link size={16} />
          Entrar com código
        </button>
        <button className="btn primary" onClick={onCreate} disabled={disabled}>
          <Plus size={17} />
          Nova sala
        </button>
      </div>
    </header>
  );
  if (loading)
    return (
      <>
        {header}
        <div className="v-room-state" role="status">
          Carregando suas salas…
        </div>
      </>
    );
  if (error)
    return (
      <>
        {header}
        <div className="v-empty v-empty-large" role="alert">
          <h2>Não foi possível carregar suas salas</h2>
          <p>{error}</p>
          <button className="btn primary" onClick={onRetry}>
            <RefreshCw size={16} />
            Tentar novamente
          </button>
        </div>
      </>
    );
  if (!rooms.length)
    return (
      <>
        {header}
        <div className="v-empty v-empty-large v-first-room">
          <MonitorUp size={38} />
          <h2>Crie sua primeira sala</h2>
          <p>
            Um espaço para compartilhar sua tela e acompanhar quem está junto.
          </p>
          <div className="v-empty-actions">
            <button className="btn primary" onClick={onCreate} disabled={busy}>
              <Plus size={17} />
              Criar minha primeira sala
            </button>
            <button className="btn ghost" onClick={onJoinCode} disabled={busy}>
              <Link size={16} />
              Já tenho um código
            </button>
          </div>
        </div>
      </>
    );
  return (
    <>
      {header}
      <div className="v-room-toolbar">
        <label className="v-search">
          <Search size={16} />
          <input
            placeholder="Buscar uma sala…"
            aria-label="Buscar uma sala"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      <div className="of-room-layout">
        <span className="of-sr" role="status">
          {notice}
        </span>
        <section ref={listRef} className="of-room-list" aria-label="Salas">
          {filtered.map((room, index) => (
            <article
              key={room.id}
              data-room-id={room.id}
              style={roomAccentStyle(room.visual)}
              className={"of-card" + (target === room.id ? " drop-target" : "")}
              onDragOver={(e) => {
                if (drag) {
                  e.preventDefault();
                  setTarget(room.id);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (drag) move(drag, room.id);
                setDrag("");
                setTarget("");
              }}
            >
              <button
                className="of-card-open"
                draggable={!busy}
                disabled={busy}
                aria-label={"Abrir " + room.name}
                aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                title="Ver prévia da sala · Alt + ↑ ou ↓ para reordenar"
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/plain", room.id);
                  e.dataTransfer.effectAllowed = "move";
                  setDrag(room.id);
                }}
                onDragEnd={() => {
                  suppressClick.current = performance.now() + 180;
                  setDrag("");
                  setTarget("");
                }}
                onClick={(e) => {
                  if (performance.now() >= suppressClick.current)
                    onJoin(room, e);
                }}
                onKeyDown={(e) => {
                  if (
                    e.altKey &&
                    [
                      "ArrowUp",
                      "ArrowDown",
                      "ArrowLeft",
                      "ArrowRight",
                    ].includes(e.key)
                  ) {
                    e.preventDefault();
                    const neighbor =
                      filtered[
                        index +
                          (["ArrowUp", "ArrowLeft"].includes(e.key) ? -1 : 1)
                      ];
                    if (neighbor) move(room.id, neighbor.id);
                  }
                }}
              >
                <span className="of-card-head">
                  {room.visual.banner && (
                    <img
                      className="of-banner"
                      src={room.visual.banner}
                      alt=""
                      draggable={false}
                    />
                  )}
                  <RoomVisual kind={room.kind} visual={room.visual} />
                </span>
                <strong>{room.name}</strong>
                {room.description && (
                  <span className="of-description">{room.description}</span>
                )}
                <span className="of-card-foot">
                  <span
                    className="of-stack"
                    aria-label={room.people.length + " participantes"}
                  >
                    {room.people.slice(0, 5).map((person) => (
                      <Avatar
                        key={person.id ?? person.name}
                        person={person}
                        small
                      />
                    ))}
                    {room.people.length > 5 && (
                      <small>+{room.people.length - 5}</small>
                    )}
                  </span>
                  <span>
                    {joinedRoomIds.includes(room.id)
                      ? "Você está nessa sala"
                      : room.offline ? "Salva neste computador" : "Sala disponível"}
                  </span>
                </span>
              </button>
              {room.connectionError && <div className="of-asset-error" role="status">{room.connectionError}</div>}
              {room.assetError && <div className="of-asset-error" role="status"><span>{room.assetError}</span><button type="button" onClick={onRetryAssets}>Tentar novamente</button></div>}
              <RoomMenu
                {...{ room, busy, onJoin, onEdit, onInvite, onDelete, onCopyInvite }}
              />
            </article>
          ))}
          {filtered.length === 0 && (
            <div className="v-empty">
              <Search size={26} />
              <h2>Nenhuma sala encontrada</h2>
              <p>Tente outro nome ou limpe a busca.</p>
              <button className="btn ghost" onClick={() => setSearch("")}>
                Limpar busca
              </button>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
