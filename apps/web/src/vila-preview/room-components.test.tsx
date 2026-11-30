import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { RoomsView } from "./RoomsView";
import { RoomDialogs, type RoomPanel } from "./RoomDialogs";
import type { Room } from "./rooms";

const room: Room = {
  id: "room-1",
  name: "Minha sala",
  description: "Minha descrição",
  kind: "screen",
  capacity: 4,
  code: "ABCDEFGH",
  ownerId: "local-user",
  createdAt: 1,
  updatedAt: 1,
  canManage: true,
  people: [{ id: "local-user", name: "Você", initials: "VO", color: "gold" }],
  label: "Compartilhar & acompanhar",
};
const props = {
  rooms: [] as Room[],
  selected: null,
  activeRoomId: null,
  onJoin: vi.fn(),
  onCreate: vi.fn(),
  onJoinCode: vi.fn(),
  onSelect: vi.fn(),
  onEdit: vi.fn(),
  onInvite: vi.fn(),
  onDelete: vi.fn(),
  loading: false,
  error: "",
  busy: false,
  onRetry: vi.fn(),
};
describe("room interface rendered without a browser", () => {
  it("handles an empty room collection without dereferencing a missing room", () => {
    const html = renderToStaticMarkup(<RoomsView {...props} />);
    expect(html).toContain("Crie sua primeira sala");
    expect(html).toContain("Já tenho um código");
    expect(html).not.toContain("Sala da galera");
  });
  it("shows the actual joined room and invitation actions without a capacity quota", () => {
    const html = renderToStaticMarkup(
      <RoomsView
        {...props}
        rooms={[room]}
        selected={room.id}
        activeRoomId={room.id}
        joinedRoomIds={[room.id]}
      />,
    );
    expect(html).toContain("Você está nessa sala");
    expect(html).toContain("Ver prévia da sala");
    expect(html).not.toContain("1/4");
    expect(html).toContain('data-room-context="Minha sala"');
    expect(html).not.toContain('class="of-dots"');
    expect(html).not.toContain("Todas as salas");
    expect(html).not.toContain("v-room-detail");
    expect(html).not.toMatch(/demonstração|simulad[ao]/i);
  });
  it("has loading/error recovery views instead of presenting an empty successful result", () => {
    expect(renderToStaticMarkup(<RoomsView {...props} loading />)).toContain(
      "Carregando suas salas",
    );
    const html = renderToStaticMarkup(
      <RoomsView {...props} error="Falha ao ler os dados" />,
    );
    expect(html).toContain("Tentar novamente");
    expect(html).toContain("Falha ao ler os dados");
  });
  it("hides management actions from a participant without ownership", () => {
    const html = renderToStaticMarkup(
      <RoomsView
        {...props}
        rooms={[{ ...room, canManage: false }]}
        selected={room.id}
      />,
    );
    expect(html).toContain('data-room-context="Minha sala"');
    expect(html).not.toContain("Editar sala");
    expect(html).not.toContain("Excluir sala");
  });
  it("renders the complete create form and stable, copyable invitation code", () => {
    const base = {
      origin: { left: 0, top: 0, width: 100, height: 30 } as DOMRect,
      opener: {} as HTMLButtonElement,
    };
    const actions = {
      motion: false,
      busy: false,
      sharing: false,
      onSave: async () => {},
      onJoin: async () => {},
      onDelete: async () => {},
      onSwitch: async () => {},
      onClose: () => {},
    };
    const create = renderToStaticMarkup(
      <RoomDialogs
        {...actions}
        panel={{ ...base, kind: "create" } as RoomPanel}
      />,
    );
    expect(create).toContain("Nome da sala");
    expect(create).toContain("Descrição");
    expect(create).not.toContain("Capacidade");
    expect(create).toContain("Criar sala");
    expect(create).not.toContain("Criar e entrar");
    const invite = renderToStaticMarkup(
      <RoomDialogs
        {...actions}
        room={room}
        panel={{ ...base, kind: "invite", roomId: room.id } as RoomPanel}
      />,
    );
    expect(invite).toContain("ABCD-EFGH");
    expect(invite).toContain("Copiar código");
    expect(invite).toContain("servidor estiver conectado");
    const join = renderToStaticMarkup(
      <RoomDialogs
        {...actions}
        panel={{ ...base, kind: "join" } as RoomPanel}
      />,
    );
    expect(join).toContain("salas salvas neste dispositivo");
  });
  it("offers short internet codes and a legacy invitation file fallback", () => {
    const base = { origin: {} as DOMRect, opener: {} as HTMLButtonElement };
    const actions = {
      direct: true, internet: true, motion: false, busy: false, sharing: false,
      onSave: async () => {}, onJoin: async () => {}, onDelete: async () => {}, onSwitch: async () => {}, onClose: () => {},
    };
    const join = renderToStaticMarkup(<RoomDialogs {...actions} panel={{ ...base, kind: "join" }} />);
    expect(join).toContain("Entrar com código");
    expect(join).toContain('placeholder="ABCD-EFGH"');
    expect(join).toContain('accept=".oleaf-invite"');
    expect(join).not.toContain("OLEAF1");

    const invite = renderToStaticMarkup(<RoomDialogs {...actions} room={room} panel={{ ...base, kind: "invite", roomId: room.id }} />);
    expect(invite).toContain("Copiar código");
    expect(invite).toContain("Salvar arquivo de convite");
    expect(invite).not.toContain("Nenhum servidor externo é usado");
  });
});
