import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CallView } from "./CallView";
import { SourcePicker } from "./SourcePicker";
import { SettingsView } from "./SettingsView";
import { VideoSurface } from "./VideoSurface";
import { Switch } from "./components";
import { AnimatedSelect } from "./AnimatedSelect";
import { normalizePreferences } from "./appearance";
import type { CaptureSource } from "./capture-session";
import type { Room } from "./rooms";

// Exercise the real component handlers without adding a DOM runtime or mounting media.
// The hook host preserves state/refs and runs effects only when their dependencies change.
const host = vi.hoisted(() => ({ slots: [] as any[], cursor: 0, effects: [] as (() => unknown)[] }));
vi.mock("react", async (original) => ({
  ...await original<typeof React>(),
  useState(initial: any) {
    const index = host.cursor++;
    if (!(index in host.slots)) host.slots[index] = typeof initial === "function" ? initial() : initial;
    return [host.slots[index], (value: any) => {
      host.slots[index] = typeof value === "function" ? value(host.slots[index]) : value;
    }];
  },
  useRef(initial: any) {
    const index = host.cursor++;
    return host.slots[index] ??= { current: initial };
  },
  useEffect(effect: () => unknown, dependencies?: unknown[]) {
    const index = host.cursor++, previous = host.slots[index];
    if (!previous || !dependencies || dependencies.some((value, i) => !Object.is(value, previous[i]))) host.effects.push(effect);
    host.slots[index] = dependencies;
  },
  useLayoutEffect() { host.cursor++; },
  useSyncExternalStore(_subscribe: unknown, snapshot: () => unknown) { host.cursor++; return snapshot(); },
}));

type Element = React.ReactElement<any>;
function nodes(value: React.ReactNode): Element[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!React.isValidElement(value)) return [];
  const element = value as Element;
  return [element, ...nodes(element.props.children)];
}
function render(component: () => React.ReactNode) {
  host.cursor = 0;
  const element = component() as Element;
  return nodes(typeof element.type === "function" ? (element.type as (props: any) => React.ReactNode)(element.props) : element);
}
function text(value: React.ReactNode): string {
  if (Array.isArray(value)) return value.map(text).join("");
  if (React.isValidElement(value)) return text((value as Element).props.children);
  return value == null || typeof value === "boolean" ? "" : String(value);
}
function button(tree: Element[], label: string) {
  const result = tree.find(node => node.type === "button" && text(node.props.children).trim() === label);
  expect(result, `button ${label}`).toBeDefined();
  return result!;
}
function stage(tree: Element[]) {
  const result = tree.find(node => node.props.className === "o-stage")!;
  result.props.ref.current = {
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    querySelector: () => ({ focus: vi.fn() }),
  };
  return result;
}
const event = () => ({ preventDefault: vi.fn(), stopPropagation: vi.fn(), clientX: 20, clientY: 60,
  target: { closest: () => null }, currentTarget: { focus: vi.fn(), getBoundingClientRect: () => ({ left: 0, top: 0 }) } });

beforeEach(() => {
  host.slots = []; host.cursor = 0; host.effects = [];
  vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
});

describe("room thumbnail controls", () => {
  let roomNumber = 0;
  function fixture() {
    const local = {} as MediaStream, camera = {} as MediaStream, remote = {} as MediaStream;
    const room: Room = { id: `thumbnail-room-${++roomNumber}`, name: "Sala", description: "", kind: "screen", capacity: 4,
      code: "ABCDEFGH", ownerId: "me", createdAt: 1, updatedAt: 1, canManage: true, label: "Sala",
      people: [{ id: "me", name: "Davi", initials: "DA", color: "gold" }, { id: "friend", name: "Ana", initials: "AN", color: "blue" }] };
    const callbacks = { onStop: vi.fn(), onWatching: vi.fn(), onMini: vi.fn(), onReturnMini: vi.fn() };
    const props = { room, selfId: "me", cameraStream: camera, miniId: undefined as string | undefined,
      capture: { stream: local, source: null, pending: false, error: "", route: null },
      media: { shares: [{ id: "friend:screen", peerId: "friend", name: "Ana", sourceName: "Tela 1", stream: remote, roomId: room.id }],
        peers: [], diagnostics: [], error: "", stoppedIds: [] },
      roomBusy: false, onLeave() {}, onRooms() {}, onShare() {}, onInvite() {}, onEdit() {}, ...callbacks };
    return { props, callbacks, local, remote, draw: () => render(() => <CallView {...props} />) };
  }
  const thumbnails = (tree: Element[]) => tree.filter(node => node.props['data-thumbnail']===true&&!node.props.hidden);
  const main = (tree: Element[]) => tree.find(node => String(node.props.className).startsWith("o-video-tile")&&String(node.props.className).includes('chosen'))!;

  it("hides a remote thumbnail from its context menu without changing the main video or capture/subscription/mini player", () => {
    const f = fixture();
    let tree = f.draw();
    main(tree).props.onClick(); // Focus the local screen so Ana stays in the strip.
    tree = f.draw();
    stage(tree);
    const remote = thumbnails(tree).find(node => node.props["data-source-id"] === "friend:screen")!;
    expect(remote.props.onContextMenu).toBeTypeOf("function");
    remote.props.onContextMenu(event());
    tree = f.draw();
    button(tree, "Ocultar esta miniatura").props.onClick();
    tree = f.draw();
    expect(thumbnails(tree).map(node => node.props["data-source-id"])).toEqual(["local-camera"]);
    expect(main(tree).props["aria-label"]).toBe("Sua tela");
    expect(nodes(main(tree)).find(node => node.type === VideoSurface)!.props.stream).toBe(f.local);
    for (const callback of Object.values(f.callbacks)) expect(callback).not.toHaveBeenCalled();
    stage(tree).props.onContextMenu(event());
    tree = f.draw();
    button(tree, "Mostrar miniatura: Ana · Tela 1").props.onClick();
    tree = f.draw();
    expect(nodes(thumbnails(tree).find(node => node.props["data-source-id"] === "friend:screen")!).find(node => node.type === VideoSurface)!.props.stream).toBe(f.remote);
  });

  it("hides and restores the local camera independently while keeping hidden sources selectable in the grid", () => {
    const f = fixture();
    let tree = f.draw();
    main(tree).props.onClick(); tree = f.draw(); stage(tree);
    const camera = thumbnails(tree).find(node => node.props["data-source-id"] === "local-camera")!;
    expect(camera.props.onContextMenu).toBeTypeOf("function");
    camera.props.onContextMenu(event()); tree = f.draw();
    button(tree, "Ocultar esta miniatura").props.onClick(); tree = f.draw();
    expect(thumbnails(tree).map(node => node.props["data-source-id"])).toEqual(["friend:screen"]);
    tree.find(node => node.props["aria-label"] === "Modo grade")!.props.onClick(); tree = f.draw();
    expect(tree.filter(node => String(node.props.className).startsWith("o-video-tile"))).toHaveLength(3);
    tree.find(node => node.props["aria-label"] === "Sua câmera")!.props.onClick(); tree = f.draw();
    expect(main(tree).props["aria-label"]).toBe("Sua câmera");
    stage(tree).props.onContextMenu(event()); tree = f.draw();
    button(tree, "Mostrar miniatura: Sua câmera").props.onClick(); tree = f.draw();
    main(tree).props.onClick(); tree = f.draw();
    tree.find(node => node.props["aria-label"] === "Sua tela")!.props.onClick(); tree = f.draw();
    expect(thumbnails(tree).map(node => node.props["data-source-id"])).toContain("local-camera");
  });

  it("keeps thumbnail visibility controls out of global settings", () => {
    const tree = render(() => <SettingsView preferences={normalizePreferences({})} draft={undefined} reduced storageError={false}
      onChange={() => {}} onPreview={() => {}} onSaveColor={() => {}} onCancelColor={() => {}} />);
    expect(tree.filter(node => node.type === Switch).map(node => node.props.label)).not.toContain("Mostrar minhas miniaturas");
  });

  it("hides the local screen independently, preserves room choices across remounts, and leaves a floating source open", () => {
    const f = fixture();
    f.props.miniId = "local-screen";
    let tree = f.draw();
    tree.find(node => node.props["aria-label"] === "Ana · Tela 1")!.props.onClick();
    tree = f.draw(); stage(tree);
    const localScreen = thumbnails(tree).find(node => node.props["data-source-id"] === "local-screen")!;
    localScreen.props.onContextMenu(event()); tree = f.draw();
    button(tree, "Ocultar esta miniatura").props.onClick(); tree = f.draw();
    expect(thumbnails(tree).map(node => node.props["data-source-id"])).toEqual(["local-camera"]);
    expect(main(tree).props["aria-label"]).toBe("Ana · Tela 1");
    for (const callback of Object.values(f.callbacks)) expect(callback).not.toHaveBeenCalled();
    host.slots = []; // A room visit remounts CallView, but session preferences remain scoped to its ID.
    tree = f.draw();
    expect(thumbnails(tree).map(node => node.props["data-source-id"])).toEqual(["local-camera"]);
    host.slots = [];
    const other = fixture(); tree = other.draw();
    tree.find(node => node.props["aria-label"] === "Ana · Tela 1")!.props.onClick(); tree = other.draw();
    expect(thumbnails(tree).map(node => node.props["data-source-id"])).toEqual(["local-screen", "local-camera"]);
  });
});

describe("window share audio", () => {
  const windowSource: CaptureSource = { id: "window:22", name: "Jogo", type: "window", thumbnail: "" };
  const screenSource: CaptureSource = { id: "screen:0", name: "Tela 1", type: "screen", thumbnail: "" };
  function fixture(source = windowSource, route = { mode: "exclude", apps: ["chat.exe"] }) {
    const desktop = { listSources: vi.fn(async () => [windowSource, screenSource]), listAudioApps: vi.fn(async () => []) } as any;
    const onStart = vi.fn(async () => false);
    const draw = () => render(() => <SourcePicker desktop={desktop} origin={{} as DOMRect} opener={{} as HTMLElement}
      motion={false} pending={false} captureError="" initialSource={source} initialRoute={route as any} initialStep="settings"
      onStart={onStart} onClosing={() => {}} onClose={() => {}} />);
    return { desktop, onStart, draw };
  }
  async function effects() { const pending = host.effects.splice(0); for (const effect of pending) effect(); await Promise.resolve(); await Promise.resolve(); }

  it("shows a fixed window audio description, does not enumerate unrelated apps, and routes only its application", async () => {
    const f = fixture();
    let tree = f.draw();
    expect(tree.find(node => node.type === AnimatedSelect && node.props.label === "Como compartilhar")).toBeUndefined();
    expect(tree.some(node => text(node.props.children) === "Áudio do aplicativo desta janela")).toBe(true);
    expect(tree.some(node => node.props["aria-label"] === "Buscar aplicativo")).toBe(false);
    await effects();
    expect(f.desktop.listAudioApps).not.toHaveBeenCalled();
    tree = f.draw();
    await button(tree, "Transmitir").props.onClick();
    expect(f.onStart).toHaveBeenLastCalledWith(windowSource, { mode: "window", apps: [] }, expect.any(Object));
    tree.find(node => node.type === Switch && node.props.label === "Compartilhar áudio")!.props.onChange(false);
    tree = f.draw(); await button(tree, "Transmitir").props.onClick();
    expect(f.onStart).toHaveBeenLastCalledWith(windowSource, { mode: "none", apps: [] }, expect.any(Object));
  });

  it("keeps full-screen audio choices when switching to a window and back", async () => {
    const f = fixture(screenSource);
    let tree = f.draw(); await effects(); tree = f.draw();
    expect(tree.find(node => node.type === AnimatedSelect && node.props.label === "Como compartilhar")!.props.value).toBe("exclude");
    await button(tree, "Transmitir").props.onClick();
    expect(f.onStart).toHaveBeenLastCalledWith(screenSource, { mode: "exclude", apps: ["chat.exe"] }, expect.any(Object));
    button(tree, "Trocar").props.onClick(); tree = f.draw();
    tree.find(node => node.props.role === "tab" && text(node.props.children) === "Aplicativos")!.props.onClick(); tree = f.draw();
    const appEnumerations = f.desktop.listAudioApps.mock.calls.length;
    button(tree, "Jogo").props.onClick(); tree = f.draw(); await effects();
    expect(f.desktop.listAudioApps).toHaveBeenCalledTimes(appEnumerations);
    expect(tree.find(node => node.type === AnimatedSelect && node.props.label === "Como compartilhar")).toBeUndefined();
    await button(tree, "Transmitir").props.onClick();
    expect(f.onStart).toHaveBeenLastCalledWith(windowSource, { mode: "window", apps: [] }, expect.any(Object));
    button(tree, "Trocar").props.onClick(); tree = f.draw();
    tree.find(node => node.props.role === "tab" && text(node.props.children) === "Telas")!.props.onClick(); tree = f.draw();
    button(tree, "Tela 1").props.onClick(); tree = f.draw();
    await button(tree, "Transmitir").props.onClick();
    expect(f.onStart).toHaveBeenLastCalledWith(screenSource, { mode: "exclude", apps: ["chat.exe"] }, expect.any(Object));
  });

  it("initializes screen choices safely when reopening a window-bound route", async () => {
    const f = fixture(windowSource, { mode: "window", apps: [] });
    let tree = f.draw(); await effects(); tree = f.draw();
    button(tree, "Trocar").props.onClick(); tree = f.draw();
    tree.find(node => node.props.role === "tab" && text(node.props.children) === "Telas")!.props.onClick(); tree = f.draw();
    button(tree, "Tela 1").props.onClick(); tree = f.draw();
    expect(tree.find(node => node.type === AnimatedSelect && node.props.label === "Como compartilhar")!.props.value).toBe("all");
    await button(tree, "Transmitir").props.onClick();
    expect(f.onStart).toHaveBeenLastCalledWith(screenSource, { mode: "all", apps: [] }, expect.any(Object));
  });
});
