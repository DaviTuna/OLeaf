const path = require("node:path");
function normalizeTrayAppearance(value) {
  const color=(input,fallback)=>typeof input==='string'&&/^#[a-f\d]{6}$/i.test(input)?input.toUpperCase():fallback;
  return {theme:['dark','ultra','light','secret'].includes(value?.theme)?value.theme:'dark',accent:color(value?.accent,'#7ED491'),onAccent:color(value?.onAccent,'#141414')};
}
function attachBackgroundClose(app, window) {
  let quitting = false;
  app.on("before-quit", () => {
    quitting = true;
  });
  window.on("close", (event) => {
    if (!quitting) {
      event.preventDefault();
      window.hide();
    }
  });
  return { quitting: () => quitting };
}
function registerTray({
  app,
  window,
  Tray,
  BrowserWindow,
  nativeImage,
  screen,
  ipcMain,
}) {
  const icon = nativeImage.createFromPath(
    path.join(__dirname, "build/icon.png"),
  );
  const tray = new Tray(icon.resize({ width: 20, height: 20 }));
  tray.setToolTip("OLeaf · Sua tela, sua companhia");
  let popup = null, loading = null, ready = false, wantsOpen = false, generation = 0,
    revision = 0, origin = null, lastBounds = null, prepareTimer = null, stopping = false,
    status = { rooms: 0, screen: false, camera: false, roomName: "", audio: false };
  const hide = () => {
    wantsOpen = false;
    generation++;
    revision++;
    if (popup && !popup.isDestroyed()) popup.hide();
  };
  const requestLayout = () => {
    if (ready && wantsOpen && popup && !popup.isDestroyed())
      popup.webContents.send("oleaf:tray:status", {...status, layoutRevision: ++revision});
  };
  const show = () => {
    if (window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
    hide();
  };
  const prepare = () => {
    if (stopping || window.isDestroyed()) return Promise.resolve();
    if (popup?.isDestroyed()) popup = null;
    if (!popup) {
      ready = false;
      lastBounds = null;
      popup = new BrowserWindow({
        width: 320,
        height: 344,
        show: false,
        frame: false,
        transparent: true,
        backgroundColor: "#00000000",
        hasShadow: false,
        thickFrame: false,
        resizable: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        webPreferences: {
          preload: path.join(__dirname, "tray-preload.cjs"),
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
        },
      });
      const created = popup;
      created.once("closed", () => {
        if (popup === created) { popup = null; loading = null; ready = false; lastBounds = null; wantsOpen = false; generation++; }
      });
      popup.on("blur", () => { if (popup === created) hide(); });
      popup.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      popup.webContents.on("will-navigate", (e) => e.preventDefault());
      // Catch even an idle preparation failure; a later right click may retry.
      loading = popup.loadFile(path.join(__dirname, "tray.html")).then(
        () => { if (popup === created && !created.isDestroyed()) ready = true; },
        () => { if (popup === created) { hide(); created.destroy(); } },
      );
    }
    return loading;
  };
  // Prepare one reusable renderer after startup, never on every status update.
  // This stays hidden and avoids paying renderer startup in the first click.
  window.webContents.once("did-finish-load", () => {
    if (stopping) return;
    prepareTimer = setTimeout(() => { prepareTimer = null; void prepare(); }, 1500);
    prepareTimer.unref?.();
  });
  const stopPreparing = () => { stopping = true; clearTimeout(prepareTimer); prepareTimer = null; };
  app.on("before-quit", stopPreparing);
  window.once("closed", stopPreparing);
  const menu = async () => {
    if (stopping || window.isDestroyed()) return;
    if (wantsOpen || (popup && !popup.isDestroyed() && popup.isVisible())) {
      hide();
      return;
    }
    wantsOpen = true;
    const token = ++generation;
    // Windows overflow icon bounds can differ from the click. Keep DIP coords.
    let cursor;
    try { cursor = screen.getCursorScreenPoint?.(); } catch {}
    origin = cursor && Number.isFinite(cursor.x) && Number.isFinite(cursor.y)
      ? { x: cursor.x, y: cursor.y }
      : tray.getBounds();
    const pending = prepare();
    const created = popup;
    await pending;
    if (!created || !ready || token !== generation || !wantsOpen || popup !== created || created.isDestroyed() || window.isDestroyed()) return;
    requestLayout();
  };
  ipcMain.on("oleaf:tray:layout", (event, value) => {
    if (!popup || popup.isDestroyed() || !wantsOpen || !origin ||
        event.sender !== popup.webContents || event.senderFrame !== popup.webContents.mainFrame ||
        value?.revision !== revision || !Number.isInteger(value?.height) || value.height < 100 || value.height > 2000) return;
    const area = screen.getDisplayNearestPoint({x: origin.x, y: origin.y}).workArea;
    const width = Math.min(320, area.width), height = Math.min(value.height, area.height);
    // The renderer reserves an 8 DIP transparent margin around the visible menu.
    // Anchor that menu edge, rather than the outer transparent window edge.
    const x = Math.max(
      area.x,
      Math.min(origin.x - 8, area.x + area.width - width),
    );
    const preferredY = origin.y - 8 + height <= area.y + area.height
      ? origin.y - 8 : origin.y - height + 8;
    const y = Math.max(
      area.y,
      Math.min(preferredY, area.y + area.height - height),
    );
    const bounds = {
      x: Math.round(x),
      y: Math.round(y),
      width,
      height,
    };
    if (!lastBounds || Object.keys(bounds).some(key => bounds[key] !== lastBounds[key])) {
      popup.setBounds(bounds);
      lastBounds = bounds;
    }
    if (!popup.isVisible()) { popup.show(); popup.focus(); popup.webContents.send('oleaf:tray:shown'); }
  });
  tray.on("click", show);
  tray.on("right-click", () => void menu());
  tray.on("double-click", show);
  ipcMain.on("oleaf:tray:action", (event, action) => {
    if (
      !popup ||
      popup.isDestroyed() ||
      event.sender !== popup.webContents ||
      event.senderFrame !== popup.webContents.mainFrame
    )
      return;
    if (action === "open") show();
    else if (action === "hide") hide();
    else if (action === "quit") app.quit();
    else if (["screen", "camera", "settings", "room"].includes(action)) {
      if (action === "settings" || action === "room") show();
      else hide();
      window.webContents.send("oleaf:tray:command", action);
    }
  });
  ipcMain.handle("oleaf:tray:status", (event, value) => {
    if (
      event.sender !== window.webContents ||
      event.senderFrame !== window.webContents.mainFrame
    )
      throw Error("Unauthorized tray status");
    const nextStatus = {
      rooms: Number.isInteger(value?.rooms)
        ? Math.max(0, Math.min(100000, value.rooms))
        : 0,
      screen: value?.screen === true,
      camera: value?.camera === true,
      roomName: typeof value?.roomName === "string" ? value.roomName.slice(0,40) : "",
      audio: value?.audio === true,
      animations: value?.animations !== false,
      appearance: normalizeTrayAppearance(value?.appearance),
    };
    if (Object.keys(nextStatus).every(key => key==='appearance'?JSON.stringify(nextStatus[key])===JSON.stringify(status[key]):nextStatus[key] === status[key])) return;
    status = nextStatus;
    tray.setToolTip(
      `OLeaf${status.screen ? " · Transmitindo" : ""}${status.camera ? " · Câmera ligada" : ""}`,
    );
    requestLayout();
  });
  attachBackgroundClose(app, window);
  app.on("will-quit", () => {
    hide();
    tray.destroy();
    popup?.destroy();
  });
  return { show };
}
module.exports = { attachBackgroundClose, registerTray, normalizeTrayAppearance };
