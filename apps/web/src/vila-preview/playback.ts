export type PlaybackLevel = Readonly<{ muted: boolean; volume: number }>;
export type PlaybackSnapshot = Readonly<{
  levels: Readonly<Record<string, PlaybackLevel>>;
  visibleId: string | null;
}>;
export const defaultPlayback: PlaybackLevel = Object.freeze({
  muted: true,
  volume: 80,
});
export function createPlaybackStore() {
  let state: PlaybackSnapshot = { levels: {}, visibleId: null };
  const listeners = new Set<() => void>();
  const publish = (next: PlaybackSnapshot) => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  const getSnapshot = () => state;
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const getPlayback = (id: string) => state.levels[id] ?? defaultPlayback;
  const setPlayback = (id: string, patch: Partial<PlaybackLevel>) => {
    if (!id) return;
    const previous = getPlayback(id),
      volume = Number.isFinite(patch.volume)
        ? Math.max(0, Math.min(200, Math.round(patch.volume!)))
        : previous.volume;
    const muted =
      typeof patch.muted === "boolean" ? patch.muted : previous.muted;
    if (previous.volume === volume && previous.muted === muted) return;
    publish({ ...state, levels: { ...state.levels, [id]: { volume, muted } } });
  };
  const setVisible = (visibleId: string | null) => {
    if (visibleId !== state.visibleId) publish({ ...state, visibleId });
  };
  return { getSnapshot, subscribe, getPlayback, setPlayback, setVisible };
}
export const { getSnapshot, subscribe, getPlayback, setPlayback, setVisible } =
  createPlaybackStore();
