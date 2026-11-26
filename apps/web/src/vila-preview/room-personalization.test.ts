import { describe, expect, it, vi, afterEach } from "vitest";
import {
  moveRoom,
  readRoomVisual,
  saveRoomVisual,
} from "./room-personalization";
afterEach(() => vi.unstubAllGlobals());
describe("preferências pessoais das salas", () => {
  it("move só a sala escolhida preservando as outras posições relativas", () => {
    const ids = ["a", "b", "c", "d"];
    expect(moveRoom(ids, "a", "c")).toEqual(["b", "c", "a", "d"]);
    expect(moveRoom(ids, "d", "b")).toEqual(["a", "d", "b", "c"]);
    expect(moveRoom(ids, "x", "a")).toBe(ids);
    expect(ids).toEqual(["a", "b", "c", "d"]);
  });
  it("persiste o visual por ID e propaga falhas ao salvar", () => {
    const db = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => db.get(key),
      setItem: (key: string, value: string) => db.set(key, value),
    });
    vi.stubGlobal("window", new EventTarget());
    saveRoomVisual("a", { color: "#a10000", icon: "cinema" });
    expect(readRoomVisual("b")).toEqual({});
    expect(readRoomVisual("a")).toEqual({ color: "#a10000", icon: "cinema" });
    vi.stubGlobal("localStorage", {
      setItem() {
        throw Error("quota");
      },
    });
    expect(() => saveRoomVisual("a", {})).toThrow("quota");
  });
});
