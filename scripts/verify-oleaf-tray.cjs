const { app, BrowserWindow, ipcMain } = require("electron"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  assert = require("node:assert/strict");
app.setPath(
  "userData",
  fs.mkdtempSync(path.join(os.tmpdir(), "oleaf-tray-ui-")),
);
app
  .whenReady()
  .then(async () => {
    let action = "";
    ipcMain.on("oleaf:tray:action", (_e, value) => {
      action = value;
    });
    const w = new BrowserWindow({
      width: 320,
      height: 460,
      show: false,
      frame: false,
      transparent: true,
      webPreferences: {
        offscreen: true,
        backgroundThrottling: false,
        preload: path.join(__dirname, "../apps/desktop/tray-preload.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    w.webContents.setFrameRate(60);
    await w.loadFile(path.join(__dirname, "../apps/desktop/tray.html"));
    w.webContents.send("oleaf:tray:status", {
      rooms: 2,
      screen: true,
      camera: true,
      roomName: "Sala compartilhada",
      audio: true,
    });
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(
      await w.webContents.executeJavaScript(
        "document.getElementById('status').textContent",
      ),
      "2 salas conectadas",
    );
    await w.webContents.executeJavaScript(
      "document.querySelector('[data-action=screen]').click()",
      true,
    );
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(action, "screen");
    assert.equal(await w.webContents.executeJavaScript("document.getElementById('activity-name').textContent"), "Sala compartilhada");
    await w.webContents.executeJavaScript("document.querySelector('[data-action=room]').click()",true);
    await new Promise(r=>setTimeout(r,50));
    assert.equal(action,"room");
    assert.equal(await w.webContents.executeJavaScript("document.documentElement.scrollHeight<=innerHeight"),true);
    assert.equal(
      await w.webContents.executeJavaScript(
        "!window.vilaCapture&&!window.vilaPilot",
      ),
      true,
    );
    const output = path.join(__dirname, "../../../outputs/oleaf-validacao");
    fs.writeFileSync(
      path.join(output, "11-bandeja.png"),
      (await w.webContents.capturePage()).toPNG(),
    );
    console.log(JSON.stringify({ passed: 6, customTray: true, hidden: true }));
    app.exit(0);
  })
  .catch((e) => {
    console.error(e);
    app.exit(1);
  });
