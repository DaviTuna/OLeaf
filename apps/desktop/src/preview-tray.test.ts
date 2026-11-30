import { it, expect } from "vitest";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
const { attachBackgroundClose, registerTray } = createRequire(import.meta.url)(
  "../preview-tray.cjs",
);
it("hides on X and allows explicit quit to release the same window", () => {
  const app = new EventEmitter();
  const window = Object.assign(new EventEmitter(), { hide: () => hidden++ });
  let hidden = 0,
    prevented = 0;
  const state = attachBackgroundClose(app, window);
  window.emit("close", { preventDefault: () => prevented++ });
  expect(hidden).toBe(1);
  expect(prevented).toBe(1);
  expect(state.quitting()).toBe(false);
  app.emit("before-quit");
  window.emit("close", { preventDefault: () => prevented++ });
  expect(hidden).toBe(1);
  expect(prevented).toBe(1);
  expect(state.quitting()).toBe(true);
});
it("recreates a closed custom menu and accepts status only from the owner", async () => {
  const windows: FakeWindow[] = [];
  let deliveredStatus:any;
  let tray: EventEmitter;
  class FakeWindow extends EventEmitter {
    visible = false;
    dead = false;
    webContents = Object.assign(new EventEmitter(), {
      mainFrame: {},
      send: (name: string, value: any) => {
        if(name==='oleaf:tray:status'){deliveredStatus=value;ipc.emit('oleaf:tray:layout',
          {sender:this.webContents,senderFrame:this.webContents.mainFrame},
          {revision:value.layoutRevision,height:234});}
      },
      setWindowOpenHandler: () => {},
    });
    constructor() {
      super();
      windows.push(this);
    }
    loadFile() {
      return Promise.resolve();
    }
    isVisible() {
      if (this.dead) throw Error("destroyed");
      return this.visible;
    }
    isDestroyed() {
      return this.dead;
    }
    hide() {
      this.visible = false;
    }
    show() {
      this.visible = true;
    }
    focus() {}
    setBounds() {}
    destroy() {
      this.dead = true;
      this.emit("closed");
    }
  }
  class FakeTray extends EventEmitter {
    constructor() {
      super();
      tray = this;
    }
    setToolTip() {}
    getBounds() {
      return { x: 990, y: 720 };
    }
    destroy() {}
  }
  const ipc = new EventEmitter() as EventEmitter & {
    handle: (key: string, fn: Function) => void;
  };
  const handlers = new Map<string, Function>();
  ipc.handle = (key, fn) => {
    handlers.set(key, fn);
  };
  const owner = Object.assign(new FakeWindow(), {
    isMinimized: () => false,
    restore: () => {},
  });
  windows.length = 0;
  registerTray({
    app: Object.assign(new EventEmitter(), { quit: () => {} }),
    window: owner,
    Tray: FakeTray,
    BrowserWindow: FakeWindow,
    nativeImage: { createFromPath: () => ({ resize: () => ({}) }) },
    screen: {
      getDisplayNearestPoint: () => ({
        workArea: { x: 0, y: 0, width: 1000, height: 720 },
      }),
    },
    ipcMain: ipc,
  });
  tray!.emit("right-click");
  await flush();
  expect(windows).toHaveLength(1);
  expect(windows[0]!.visible).toBe(true);
  windows[0]!.destroy();
  tray!.emit("right-click");
  await flush();
  expect(windows).toHaveLength(2);
  expect(() =>
    handlers.get("oleaf:tray:status")!(
      { sender: {}, senderFrame: {} },
      { rooms: 1 },
    ),
  ).toThrow();
  expect(() =>
    handlers.get("oleaf:tray:status")!(
      { sender: owner.webContents, senderFrame: owner.webContents.mainFrame },
      { rooms: 2, screen: true },
    ),
  ).not.toThrow();
  handlers.get("oleaf:tray:status")!(
    {sender:owner.webContents,senderFrame:owner.webContents.mainFrame},
    {rooms:2,screen:true,appearance:{theme:"secret",accent:"#EBC469",onAccent:"#141414"}},
  );
  expect(deliveredStatus.appearance).toEqual({theme:"secret",accent:"#EBC469",onAccent:"#141414"});
  handlers.get("oleaf:tray:status")!(
    {sender:owner.webContents,senderFrame:owner.webContents.mainFrame},
    {rooms:2,screen:true,appearance:{theme:"dark",accent:"#5895F8",onAccent:"#141414"}},
  );
  expect(deliveredStatus.appearance.accent).toBe("#5895F8");
});

async function flush(){await Promise.resolve();await Promise.resolve();}
