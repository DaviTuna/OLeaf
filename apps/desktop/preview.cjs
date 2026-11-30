const {
  mkdirSync,
  mkdtempSync,
  existsSync,
  readFileSync,
  writeFileSync,
  statSync,
} = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { nativeWindowOptions, updateWindowAppearance, applicationMenu } = require('./preview-platform.cjs');

function titleBarAppearance(theme = "dark") {
  const palettes = {
    dark: { color: "#0a0a0b", symbolColor: "#ececef" },
    light: { color: "#f7f5ef", symbolColor: "#27272b" },
    ultra: { color: "#000000", symbolColor: "#f5f5f6" },
    secret: { color: "#050505", symbolColor: "#d8ac53" },
  };
  if (!Object.hasOwn(palettes, theme))
    throw new Error("Tema da janela inválido.");
  return { ...palettes[theme], height: 38 };
}

function previewProfile({ appData, portable, config, env = process.env }) {
  if (env.OLEAF_TEST_PROFILE) {
    if (!path.isAbsolute(env.OLEAF_TEST_PROFILE))
      throw new Error("O perfil de teste precisa usar um caminho absoluto.");
    const profile = path.resolve(env.OLEAF_TEST_PROFILE),
      production = path.resolve(appData, "VilaConexoes-P2P");
    if (profile.toLowerCase() === production.toLowerCase())
      throw new Error("O teste precisa de um perfil separado do usuário.");
    return profile;
  }
  if (env.OLEAF_TEST_HEADLESS === "1")
    return mkdtempSync(path.join(tmpdir(), "oleaf-test-"));
  return portable || config
    ? path.join(appData, "VilaConexoes-P2P")
    : path.resolve(__dirname, "../../.risk/vila-preview/desktop-profile");
}

function validMiniBounds(value) {
  if (
    !value ||
    typeof value !== "object" ||
    !["x", "y", "width", "height"].every((key) => Number.isInteger(value[key]))
  )
    return null;
  const { x, y, width, height } = value;
  if (
    Math.abs(x) > 100000 ||
    Math.abs(y) > 100000 ||
    width < 320 ||
    height < 180 ||
    width > 7680 ||
    height > 4320
  )
    return null;
  return { x, y, width, height };
}

function miniBoundsStore(file) {
  return {
    load() {
      try {
        return statSync(file).size <= 1024
          ? validMiniBounds(JSON.parse(readFileSync(file, "utf8")))
          : null;
      } catch {
        return null;
      }
    },
    save(value) {
      const bounds = validMiniBounds(value);
      if (bounds)
        try {
          writeFileSync(file, JSON.stringify(bounds), "utf8");
        } catch {
          /* A locked profile must not prevent playback. */
        }
    },
  };
}

function clampMiniBounds(value, workArea) {
  const bounds = validMiniBounds(value);
  if (
    !bounds ||
    !workArea ||
    !["x", "y", "width", "height"].every((key) =>
      Number.isFinite(workArea[key]),
    ) ||
    workArea.width < 1 ||
    workArea.height < 1
  )
    return bounds;
  let { width } = bounds;
  let height = Math.round(width * 9 / 16);
  if (width > workArea.width || height > workArea.height) {
      const scale = Math.min(
      workArea.width / width,
        workArea.height / height,
    );
    width = Math.max(1, Math.floor(width * scale));
    height = Math.max(1, Math.floor(height * scale));
  }
  return {
    x: Math.round(
      Math.min(
        Math.max(bounds.x, workArea.x),
        workArea.x + workArea.width - width,
      ),
    ),
    y: Math.round(
      Math.min(
        Math.max(bounds.y, workArea.y),
        workArea.y + workArea.height - height,
      ),
    ),
    width,
    height,
  };
}

function registerWindowPolicy({
  ipcMain,
  window,
  pageUrl,
  boundsStore,
  screen,
  headless = process.env.OLEAF_TEST_HEADLESS === "1",
  platform = process.platform,
  openExternal = (url) => require('electron').shell.openExternal(url),
  writeInvitation = (text) => require('electron').clipboard.writeText(text),
}) {
  let mini = null,
    grant = null,
    reservedUntil = 0;
  const contents = window.webContents,
    page = new URL(pageUrl);
  const hiddenNative = () => {
    if (!window.isDestroyed()) contents.send?.('oleaf:window:visibility', false);
  };
  window.on('hide', hiddenNative);
  window.on('minimize', hiddenNative);
  const trustedPage = (value) => {
    try {
      const url = new URL(value);
      return url.origin === page.origin && url.pathname === page.pathname;
    } catch {
      return false;
    }
  };
  const trustedReferrer = (value) => {
    try {
      return new URL(value).origin === page.origin;
    } catch {
      return false;
    }
  };
  const owner = (event) =>
    !window.isDestroyed() &&
    event.sender === contents &&
    event.senderFrame === contents.mainFrame &&
    trustedPage(event.senderFrame.url) &&
    trustedPage(contents.getURL());
  function assertOwner(event) {
    if (!owner(event)) throw new Error("Origem da janela não autorizada.");
  }
  function monitorBounds(bounds) {
    try {
      return clampMiniBounds(
        bounds,
        screen?.getDisplayMatching(bounds)?.workArea,
      );
    } catch {
      return clampMiniBounds(bounds, screen?.getPrimaryDisplay?.()?.workArea);
    }
  }
  function restoreBounds() {
    let saved;
    try {
      saved = validMiniBounds(boundsStore?.load());
    } catch {}
    if (saved) return monitorBounds(saved);
    const ownerBounds = window.getBounds?.();
    return screen
      ? monitorBounds({
          x: (ownerBounds?.x ?? 0) + 24,
          y: (ownerBounds?.y ?? 0) + 72,
          width: 520,
          height: 293,
        })
      : { width: 520, height: 293 };
  }
  ipcMain.handle("vila:window:appearance", (event, input) => {
    assertOwner(event);
    updateWindowAppearance(window, titleBarAppearance(input?.theme), platform);
  });
  ipcMain.handle('oleaf:creator:instagram', (event) => {
    assertOwner(event);
    return openExternal('https://www.instagram.com/tuna_/');
  });
  ipcMain.handle('oleaf:invitation:copy', (event, text) => {
    assertOwner(event);
    if (typeof text !== 'string' || text.length > 4096 ||
        !(/^[A-HJ-NP-Z2-9]{4}-?[A-HJ-NP-Z2-9]{4}$/.test(text) || /^OLEAF1\.[A-Za-z0-9_-]+$/.test(text))) {
      throw new Error('Convite inválido.');
    }
    writeInvitation(text);
  });
  ipcMain.handle("vila:window:mini:authorize", (event) => {
    assertOwner(event);
    if (mini && !mini.isDestroyed())
      throw new Error("O mini player já está aberto.");
    grant = { frame: event.senderFrame, expires: Date.now() + 3000 };
  });
  contents.setWindowOpenHandler((details) => {
    const allowed =
      details.url === "about:blank" &&
      details.frameName === "oleaf-mini" &&
      trustedReferrer(details.referrer?.url) &&
      trustedPage(contents.getURL()) &&
      !window.isDestroyed() &&
      (!mini || mini.isDestroyed()) &&
      reservedUntil <= Date.now() &&
      grant &&
      grant.expires >= Date.now() &&
      grant.frame === contents.mainFrame &&
      trustedPage(grant.frame.url);
    if (!allowed) return { action: "deny" };
    grant = null;
    reservedUntil = Date.now() + 3000;
    return {
      action: "allow",
      overrideBrowserWindowOptions: {
        title: "OLeaf · Mini player",
        ...restoreBounds(),
        minWidth: 320,
        minHeight: 180,
        frame: false,
        hasShadow: false,
        thickFrame: false,
        show: !headless,
        skipTaskbar: headless,
        alwaysOnTop: true,
        autoHideMenuBar: true,
        backgroundColor: "#0a0a0b",
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          nodeIntegrationInSubFrames: false,
          webviewTag: false,
          preload: undefined,
        },
      },
    };
  });
  contents.on("did-create-window", (child, details) => {
    reservedUntil = 0;
    if (
      details.url !== "about:blank" ||
      details.frameName !== "oleaf-mini" ||
      (mini && !mini.isDestroyed())
    ) {
      child.destroy();
      return;
    }
    mini = child;
    child.setAlwaysOnTop(true);
    child.setAspectRatio?.(16 / 9);
    const initialBounds=child.getBounds?.();
    if(initialBounds && child.setSize) child.setSize(initialBounds.width,Math.round(initialBounds.width*9/16));
    let saveTimer = null,
      pendingBounds = null;
    const flush = () => {
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = null;
      if (pendingBounds) {
        try {
          boundsStore?.save(pendingBounds);
        } catch {}
        pendingBounds = null;
      }
    };
    const remember = () => {
      if (child.isDestroyed()) return;
      pendingBounds = validMiniBounds(child.getBounds?.());
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(flush, 200);
    };
    const keepVisible = () => {
      if (child.isDestroyed()) return;
      const current = child.getBounds?.(),
        safe = monitorBounds(current);
      if (safe && JSON.stringify(safe) !== JSON.stringify(current))
        child.setBounds(safe);
      remember();
    };
    child.on("move", remember);
    child.on("resize", remember);
    child.on("close", () => {
      remember();
      flush();
    });
    screen?.on("display-removed", keepVisible);
    screen?.on("display-metrics-changed", keepVisible);
    child.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    const deny = (event) => event.preventDefault();
    child.webContents.on("will-navigate", deny);
    child.webContents.on("will-frame-navigate", deny);
    child.webContents.on("will-redirect", deny);
    child.webContents.on("will-attach-webview", deny);
    child.on("closed", () => {
      flush();
      screen?.removeListener("display-removed", keepVisible);
      screen?.removeListener("display-metrics-changed", keepVisible);
      if (mini === child) mini = null;
    });
  });
  const localNavigation = (event, target) => {
    if (!trustedPage(target)) event.preventDefault();
  };
  contents.on("will-navigate", localNavigation);
  contents.on("will-redirect", localNavigation);
  contents.on("will-attach-webview", (event) => event.preventDefault());
  contents.on("did-start-navigation", (_event, _url, inPlace, mainFrame) => {
    if (mainFrame && !inPlace) grant = null;
  });
  window.once("closed", () => {
    window.removeListener('hide', hiddenNative);
    window.removeListener('minimize', hiddenNative);
    grant = null;
    if (mini && !mini.isDestroyed()) mini.destroy();
    mini = null;
  });
}

function launch() {
  const {
    app,
    BrowserWindow,
    Menu,
    session,
    ipcMain,
    desktopCapturer,
    dialog,
    screen,
    Tray,
    nativeImage,
  } = require("electron");
  const { registerCapture } = require("./preview-capture.cjs");
  const {
    readStartupPilotConfig,
    registerPilotConfig,
  } = require("./preview-config.cjs");
  const { startPreviewWeb } = require("./preview-web.cjs");
  const { startLocalPilot } = require("./preview-local-pilot.cjs");
  const portable = existsSync(path.join(__dirname, "web/preview.html"));
  const headless = process.env.OLEAF_TEST_HEADLESS === "1";
  let config = null,
    startupError = "";
  try {
    // Explicitly provisioned signaling restores short codes. Without a profile,
    // retain direct mode. Headless tests never consume the user's profile.
    config = readStartupPilotConfig({appDirectory:__dirname,portable});
  } catch (error) {
    startupError = error.message;
  }
  let pageUrl = "http://127.0.0.1:1470/preview.html";
  const profile = previewProfile({
    appData: app.getPath("appData"),
    portable,
    config,
  });
  mkdirSync(profile, { recursive: true });
  app.setPath("userData", profile);
  app.setName("OLeaf");
  // Preserve the existing identity and data folder during the brand migration.
  if (process.platform === 'win32') app.setAppUserModelId("local.vila.preview");
  let window, web, localPilot, directRuntime;
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }
  app.on("second-instance", () => {
    if (!window || headless) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  });
  app.on('activate', () => {
    if (!window || window.isDestroyed() || headless) return;
    if (window.isMinimized()) window.restore();
    window.show(); window.focus();
  });
  app
    .whenReady()
    .then(async () => {
      if (startupError) {
        if (headless) console.error(startupError);
        else
          dialog.showErrorBox("Não foi possível abrir o OLeaf", startupError);
        app.quit();
        return;
      }
      const template = applicationMenu(process.platform);
      Menu.setApplicationMenu(template ? Menu.buildFromTemplate(template) : null);
      if (config) {
        localPilot=await startLocalPilot(config, undefined, path.join(app.getPath("userData"), "oleaf-pilot-rooms.json"));
        config=localPilot.config;
      } else {
        directRuntime=await require("./preview-direct.cjs").startDirectRuntime({profilePath:app.getPath("userData")});
        config=directRuntime.config;
      }
      if (portable || config) {
        web = await startPreviewWeb({
          root: portable
            ? path.join(__dirname, "web")
            : path.resolve(__dirname, "../web/dist"),
          signalUrl: config?.signalUrl,
          direct: !!directRuntime,
          port: headless ? 0 : 1472,
        });
        pageUrl = web.url;
      }
      window = new BrowserWindow({
        width: 1280,
        height: 850,
        minWidth: 800,
        minHeight: 600,
        title: "OLeaf",
        icon: path.join(__dirname, "build/icon.png"),
        ...nativeWindowOptions(process.platform, titleBarAppearance()),
        backgroundColor: "#0a0a0b",
        show: false,
        autoHideMenuBar: true,
        skipTaskbar: headless,
        webPreferences: {
          preload: path.join(__dirname, "preview-preload.cjs"),
          // This renderer owns rendezvous/tunnel heartbeats even in the tray.
          backgroundThrottling: false,
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
          webviewTag: false,
        },
      });
      registerPilotConfig(
        ipcMain,
        () => window,
        () => pageUrl,
        config,
      );
      require("./preview-direct-ipc.cjs").registerDirectIPC(ipcMain,()=>window,()=>pageUrl,directRuntime);
      if (!headless) require("./preview-tray.cjs").registerTray({app,window,Tray,BrowserWindow,nativeImage,screen,ipcMain});
      registerWindowPolicy({
        ipcMain,
        window,
        pageUrl,
        screen,
        boundsStore: miniBoundsStore(
          path.join(app.getPath("userData"), "oleaf-mini.json"),
        ),
      });
      const capture = registerCapture({
        ipcMain,
        desktopCapturer,
        session: session.defaultSession,
        getWindow: () => window,
        pageUrl,
        audioExecutable: portable
          ? path.join(__dirname, process.platform === 'darwin' ? "bin/oleaf-audio" : "bin/vila-audio-router.exe")
          : undefined,
      });
      window.webContents.on(
        "did-start-navigation",
        (_event, _url, inPlace, mainFrame) => {
          if (mainFrame && !inPlace) capture.clear();
        },
      );
      window.webContents.on("before-input-event", (event, input) => {
        if (
          input.type === "keyDown" &&
          (input.control || process.platform === 'darwin' && input.meta) &&
          input.key.toLowerCase() === "r"
        ) {
          event.preventDefault();
          window.webContents.reload();
        }
      });
      window.webContents.on("render-process-gone", (_event, details) => {
        capture.clear();
        console.error("Renderer encerrou:", details.reason);
      });
      window.once("ready-to-show", () => {
        if (!headless) {
          window.show();
          window.focus();
        }
      });
      window.on("closed", () => {
        capture.clear();
        window = undefined;
      });
      try {
        await window.loadURL(pageUrl);
      } catch (error) {
        console.error("Falha ao carregar a prévia:", error.message);
        app.exit(1);
      }
    })
    .catch((error) => {
      console.error(error);
      app.exit(1);
    });
  app.on("window-all-closed", () => app.quit());
  app.on("will-quit", () => {
    void web?.close();
    void localPilot?.close();
    void directRuntime?.close();
  });
}

module.exports = {
  titleBarAppearance,
  previewProfile,
  registerWindowPolicy,
  validMiniBounds,
  clampMiniBounds,
  miniBoundsStore,
  launch,
};
if (require.main === module) launch();
