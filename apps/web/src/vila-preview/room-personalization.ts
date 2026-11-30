import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type { Room, RoomVisualData } from "./rooms";
export type { RoomVisualData } from "./rooms";
import { normalizeHex, makeAccentPalette } from "./appearance";

// Scope the room's identity to its surfaces; never change the app's accent.
export function roomAccentStyle(visual: RoomVisualData = {}): CSSProperties {
  const color = normalizeHex(visual.color);
  return color
    ? ({
        "--room-color": color,
        "--room-soft": color + "14",
        "--room-line": color + "80",
        "--room-ink": makeAccentPalette(color,'dark').ink,
      } as CSSProperties)
    : {};
}
const prefix = "oleaf.rooms.v1.";
const change = "oleaf-room-preferences";
function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(prefix + key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  localStorage.setItem(prefix + key, JSON.stringify(value));
  window.dispatchEvent(new Event(change));
}
export const readRoomVisual = (id: string) =>
  read<RoomVisualData>("visual." + id, {});
export const saveRoomVisual = (id: string, visual: RoomVisualData) =>
  write("visual." + id, visual);
export function moveRoom(ids: string[], from: string, to: string) {
  const a = ids.indexOf(from),
    b = ids.indexOf(to);
  if (a < 0 || b < 0 || a === b) return ids;
  const result = ids.slice();
  result.splice(a, 1);
  result.splice(b, 0, from);
  return result;
}
export function saveRoomOrder(ids: string[]) {
  write("order", ids);
}
export function usePersonalRooms(rooms: Room[]) {
  const [revision, refresh] = useState(0);
  useEffect(() => {
    const changed = () => refresh((n) => n + 1);
    window.addEventListener(change, changed);
    window.addEventListener("storage", changed);
    return () => {
      window.removeEventListener(change, changed);
      window.removeEventListener("storage", changed);
    };
  }, []);
  return useMemo(() => {
    const ids = read<string[]>("order", []);
    const positions = new Map(
      (Array.isArray(ids) ? ids : []).map((id, index) => [id, index]),
    );
    return rooms
      .map((room) => ({ ...room, visual: room.visual ?? (room.canManage ? readRoomVisual(room.id) : {}) }))
      .sort(
        (a, b) =>
          (positions.get(a.id) ?? Infinity) - (positions.get(b.id) ?? Infinity),
      );
  }, [rooms, revision]);
}
