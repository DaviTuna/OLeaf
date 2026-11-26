import { useEffect, useRef, useState } from "react";
import { ChevronDown, DoorOpen } from "lucide-react";
import type { Room } from "./rooms";
import { RoomVisual } from "./RoomVisual";
import { readRoomVisual, roomAccentStyle } from "./room-personalization";
export function ConnectedRooms({
  rooms,
  activeRoomId,
  onFocus,
  onLeave,
  busy,
}: {
  rooms: Room[];
  activeRoomId: string | null;
  onFocus(room: Room): void;
  onLeave(room: Room): void;
  busy?: boolean;
}) {
  const [open, setOpen] = useState(false),
    [search, setSearch] = useState(""),
    [exiting,setExiting]=useState(false);
  const wrapper = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(open){setExiting(false);queueMicrotask(()=>wrapper.current?.querySelector<HTMLElement>('.of-connected-panel input,.of-connected-room')?.focus());return;}
    setExiting(true);
    const timer=setTimeout(()=>setExiting(false),140);
    return ()=>clearTimeout(timer);
  },[open]);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", out);
    return () => document.removeEventListener("pointerdown", out);
  }, [open]);
  const matches = rooms.filter((room) =>
    room.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  );
  return (
    <div
      className="of-connected"
      ref={wrapper}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        className="of-connected-trigger"
        ref={trigger}
        aria-expanded={open}
        onClick={() => {
          setSearch("");
          setOpen(!open);
        }}
      >
        {rooms.length}{" "}
        {rooms.length === 1 ? "sala conectada" : "salas conectadas"}
        <ChevronDown size={15} />
      </button>
      {(open||exiting) && (
        <div className="of-connected-panel" data-open={open} inert={!open} aria-label="Salas conectadas">
          <strong className="of-connected-heading">Suas conexões <small>{rooms.length}</small></strong>
          {rooms.length>4 && <input
            autoFocus
            className="input"
            value={search}
            placeholder="Buscar sala conectada"
            aria-label="Buscar sala conectada"
            onChange={(e) => setSearch(e.target.value)}
          />}
          <div className="of-connected-results">
            {matches.map((room) => (
              <div key={room.id} style={roomAccentStyle(room.visual ?? readRoomVisual(room.id))}>
                <button
                  className="of-connected-room"
                  disabled={busy}
                  aria-current={room.id === activeRoomId ? "true" : undefined}
                  onClick={() => {
                    setOpen(false);
                    onFocus(room);
                  }}
                >
                  <RoomVisual
                    kind={room.kind}
                    visual={room.visual ?? readRoomVisual(room.id)}
                  />
                  <span className="of-connected-name" title={room.name}>{room.name}</span>
                  {room.id === activeRoomId && <small className="of-connected-current">Em foco</small>}
                </button>
                <button
                  disabled={busy}
                  aria-label={"Sair de " + room.name}
                  onClick={() => onLeave(room)}
                >
                  <DoorOpen size={16} />
                </button>
              </div>
            ))}
            {!matches.length && (
              <p>
                {search ? "Nenhuma sala encontrada" : "Nenhuma sala conectada"}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
