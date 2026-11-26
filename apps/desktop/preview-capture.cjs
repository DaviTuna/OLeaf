// Display selection and camera each have independent, owner-scoped one-use grants. Microphone is always denied.
const { NativeAudioRouter, normalizeRoute } = require("./preview-audio.cjs");
function registerCapture({
  ipcMain,
  desktopCapturer,
  session,
  getWindow,
  pageUrl,
  audioRouter,
  audioExecutable,
  platform = process.platform,
}) {
  const normalizeAudio = platform === 'darwin' ? require('./preview-mac-audio.cjs').normalizeMacRoute : normalizeRoute;
  const AudioRouter = platform === 'darwin' ? require('./preview-mac-audio.cjs').MacAudioRouter : NativeAudioRouter;
  let pending = null;
  let audioGrant = null;
  let cameraGrant = null;
  let revision = 0;
  const known = new Set();
  const origin = new URL(pageUrl).origin;
  function trustedOrigin(value) {
    try {
      return new URL(value).origin === origin;
    } catch {
      return false;
    }
  }
  function trustedPage(value) {
    try {
      const url = new URL(value);
      return (
        url.origin === origin && url.pathname === new URL(pageUrl).pathname
      );
    } catch {
      return false;
    }
  }
  function owner(event) {
    const window = getWindow();
    return (
      window &&
      !window.isDestroyed() &&
      event.sender === window.webContents &&
      event.senderFrame === window.webContents.mainFrame &&
      trustedPage(event.senderFrame.url)
    );
  }
  function assertOwner(event) {
    if (!owner(event)) throw new Error("Origem de captura não autorizada.");
  }
  ipcMain.handle("vila:camera:authorize", (event) => {
    assertOwner(event);
    cameraGrant = { frame: event.senderFrame, expires: Date.now() + 10000 };
  });
  audioRouter ??= new AudioRouter({
    executable: audioExecutable,
    send: (channel, data) => {
      const window = getWindow();
      if (!window || window.isDestroyed()) throw new Error("Janela encerrada.");
      window.webContents.send(channel, data);
    },
  });
  ipcMain.handle("vila:audio:list", (event) => {
    assertOwner(event);
    return audioRouter.list();
  });
  ipcMain.handle("vila:audio:start", (event, selection) => {
    assertOwner(event);
    const grant = audioGrant;
    audioGrant = null;
    const route = normalizeAudio(selection);
    if (
      !grant ||
      grant.expires < Date.now() ||
      JSON.stringify(grant.route) !== JSON.stringify(route)
    )
      throw new Error("Selecione a tela e o áudio novamente antes de iniciar.");
    return audioRouter.start(route, route.mode === "window" ? grant.sourceId : undefined);
  });
  ipcMain.handle("vila:audio:commit", (event, id) => {
    assertOwner(event);
    if (typeof id !== "string" || !id || id.length > 100)
      throw new Error("Captura inválida.");
    return audioRouter.commit(id);
  });
  ipcMain.handle("vila:audio:stop", (event, id) => {
    assertOwner(event);
    if (typeof id !== "string" || !id || id.length > 100)
      throw new Error("Captura inválida.");
    return audioRouter.stop(id);
  });
  ipcMain.on("vila:audio:ack", (event, packet) => {
    if (owner(event)) audioRouter.acknowledge(packet);
  });
  ipcMain.handle("vila:capture:list", async (event) => {
    assertOwner(event);
    const sources = await desktopCapturer.getSources({
      types: ["window", "screen"],
      thumbnailSize: { width: 300, height: 170 },
      fetchWindowIcons: false,
    });
    known.clear();
    sources.forEach((source) => known.add(source.id));
    return sources.map((source) => ({
      id: source.id,
      name: source.name,
      type: source.id.startsWith("screen:") ? "screen" : "window",
      thumbnail: source.thumbnail.toDataURL(),
    }));
  });
  ipcMain.handle("vila:capture:select", (event, selection) => {
    assertOwner(event);
    pending = null;
    audioGrant = null;
    revision++;
    if (
      !selection ||
      typeof selection.sourceId !== "string" ||
      !known.has(selection.sourceId)
    )
      throw new Error("Selecione uma fonte disponível.");
    const route = normalizeAudio(selection.audio);
    if (selection.sourceId.startsWith("window:") && route.mode !== "none") {
      route.mode = "window";
      route.apps = [];
    } else if (route.mode === "window") {
      throw new Error("Áudio de janela requer uma janela selecionada.");
    }
    pending = {
      id: selection.sourceId,
      route,
      expires: Date.now() + 15000,
      revision,
    };
  });
  ipcMain.handle("vila:capture:clear", (event) => {
    assertOwner(event);
    revision++;
    pending = null;
    audioGrant = null;
    cameraGrant = null;
    audioRouter.cancelPending();
  });
  session.setPermissionRequestHandler(
    (contents, permission, callback, details) => {
      const window = getWindow();
      // Electron 43.4 reports getDisplayMedia as `media` with an EMPTY mediaTypes
      // array. Device requests require the separate video-only camera grant below.
      // This compatibility grant is scoped to the exact owner frame and a live,
      // explicitly selected source; the one-use display handler still selects it.
      const legacyDisplay =
        permission === "media" &&
        details.isMainFrame === true &&
        trustedPage(details.requestingUrl) &&
        trustedOrigin(details.securityOrigin) &&
        Array.isArray(details.mediaTypes) &&
        details.mediaTypes.length === 0 &&
        pending &&
        pending.expires >= Date.now() &&
        known.has(pending.id);
      let camera = false;
      if (
        permission === "media" &&
        window &&
        contents === window.webContents &&
        details.isMainFrame === true &&
        trustedPage(details.requestingUrl) &&
        trustedOrigin(details.securityOrigin) &&
        Array.isArray(details.mediaTypes) &&
        details.mediaTypes.length
      ) {
        const grant = cameraGrant;
        cameraGrant = null;
        camera = Boolean(
          grant &&
            grant.expires >= Date.now() &&
            grant.frame === window.webContents.mainFrame &&
            trustedPage(grant.frame.url) &&
            details.mediaTypes.length === 1 &&
            details.mediaTypes[0] === "video",
        );
      }
      callback(
        Boolean(
          window &&
            contents === window.webContents &&
            trustedPage(contents.getURL()) &&
            details.isMainFrame !== false &&
            ([
              "display-capture",
              "fullscreen",
              "clipboard-sanitized-write",
            ].includes(permission) ||
              legacyDisplay ||
              camera),
        ),
      );
    },
  );
  session.setPermissionCheckHandler(
    (contents, permission, requestingOrigin, details = {}) => {
      const window = getWindow();
      // Return false for `media` so every device request reaches and consumes the one-use request handler.
      return Boolean(
        window &&
          contents === window.webContents &&
          trustedPage(contents.getURL()) &&
          details.isMainFrame !== false &&
          trustedOrigin(requestingOrigin) &&
          [
            "display-capture",
            "fullscreen",
            "clipboard-sanitized-write",
          ].includes(permission),
      );
    },
  );
  session.setDisplayMediaRequestHandler(async (request, callback) => {
    const selection = pending;
    pending = null;
    const window = getWindow();
    if (
      !selection ||
      selection.expires < Date.now() ||
      !window ||
      request.frame !== window.webContents.mainFrame ||
      !trustedPage(request.frame.url) ||
      !trustedOrigin(request.securityOrigin) ||
      !request.videoRequested ||
      request.audioRequested
    ) {
      callback({});
      return;
    }
    try {
      const sources = await desktopCapturer.getSources({
        types: ["screen", "window"],
        thumbnailSize: { width: 0, height: 0 },
      });
      if (
        selection.revision !== revision ||
        getWindow() !== window ||
        window.isDestroyed() ||
        request.frame !== window.webContents.mainFrame ||
        !trustedPage(request.frame.url)
      ) {
        callback({});
        return;
      }
      const source = sources.find((item) => item.id === selection.id);
      if (!source) {
        callback({});
        return;
      }
      audioGrant = { route: selection.route, sourceId: selection.id, expires: Date.now() + 15000 };
      callback({ video: source });
    } catch (error) {
      console.error("Falha de captura:", error.message);
      callback({});
    }
  });
  return {
    clear: () => {
      revision++;
      pending = null;
      audioGrant = null;
      cameraGrant = null;
      known.clear();
      audioRouter.close();
    },
  };
}
module.exports = { registerCapture };
