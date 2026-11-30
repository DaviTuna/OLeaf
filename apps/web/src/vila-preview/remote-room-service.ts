import { PilotClientPort } from "./pilot-client";
import { RoomError, type RoomInput, type RoomService, type RoomSync } from "./rooms";
export class RemoteRoomService implements RoomService {
  constructor(readonly client: PilotClientPort) {}
  private async checkVisuals(input: RoomInput) {
    await this.client.connect();
    if(input.visual !== undefined && !this.client.supportsRoomVisuals)
      throw new RoomError("SERVER_UPDATE_REQUIRED", "O servidor de salas precisa ser atualizado para compartilhar cor, ícone e banner. Nenhuma alteração foi enviada.");
  }
  async list() {
    return ((await this.client.request("list", {})) as unknown[]).map(
      this.client.readRoom,
    );
  }
  async create(input: RoomInput) {
    await this.checkVisuals(input);
    return this.client.readRoom(await this.client.request("create", {...input, join:false}));
  }
  async lookup(code: string) {
    return this.client.readRoom(await this.client.request("lookup", { code }));
  }
  async join(code: string) {
    return this.client.readRoom(await this.client.request("join", { code }));
  }
  async leave(roomId: string) {
    await this.client.request("leave", { roomId });
  }
  async focus(roomId: string) {
    await this.client.focusRoom(roomId);
  }
  async update(id: string, input: RoomInput) {
    await this.checkVisuals(input);
    return this.client.readRoom(
      await this.client.request("update", { id, input }),
    );
  }
  async remove(id: string) {
    await this.client.request("remove", { id });
  }
  watch(listener: (snapshot: RoomSync) => void) {
    return this.client.subscribe(() => {
      const state = this.client.getSnapshot();
      if (state.status !== "idle" && state.status !== "connecting")
        listener({
          rooms: state.rooms,
          activeRoomId: state.activeRoomId,
          joinedRoomIds: state.joinedRoomIds,
          error: state.error,
        });
    });
  }
}
