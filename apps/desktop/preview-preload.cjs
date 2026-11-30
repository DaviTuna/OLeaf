const { contextBridge, ipcRenderer } = require("electron");
// about:blank can inherit parent preferences in Chromium. Expose no bridge in
// mini players, subframes or any page other than the app's local owner page.
const bridgePage = (() => {
  try {
    const url = new URL(globalThis.location.href);
    return (
      process.isMainFrame === true &&
      ["http:", "https:"].includes(url.protocol) &&
      ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) &&
      url.pathname === "/preview.html"
    );
  } catch {
    return false;
  }
})();
if (bridgePage) {
  contextBridge.exposeInMainWorld(
    "vilaPilot",
    Object.freeze({ getConfig: () => ipcRenderer.invoke("vila:pilot:config") }),
  );
  contextBridge.exposeInMainWorld("oleafDirect",Object.freeze({
    makeInvite:(grant)=>ipcRenderer.invoke("oleaf:direct:invite",grant),
    listSavedRooms:()=>ipcRenderer.invoke('oleaf:direct:saved'),
    readImageSource:(crop)=>ipcRenderer.invoke('oleaf:direct:image-source-read',crop),
    saveImageSource:(payload)=>ipcRenderer.invoke('oleaf:direct:image-source-write',payload),
    internetInfo:()=>ipcRenderer.invoke('oleaf:direct:internet-info'),
    connectInternet:(payload)=>ipcRenderer.invoke('oleaf:direct:internet-connect',payload),
    resumeLocalRoom:(id)=>ipcRenderer.invoke('oleaf:direct:resume-local',id),
    resumeExistingRoom:(id)=>ipcRenderer.invoke('oleaf:direct:resume-existing',id),
    migrateLegacy:(proofs)=>ipcRenderer.invoke('oleaf:direct:migrate',proofs),
    authorizeRoomMutation:(payload)=>ipcRenderer.invoke('oleaf:direct:authorize',payload),
    updateSavedRoom:(payload)=>ipcRenderer.invoke('oleaf:direct:update-saved',payload),
    resumeSavedRoom:(id)=>ipcRenderer.invoke('oleaf:direct:resume',id),
    connectInvite:(text)=>ipcRenderer.invoke("oleaf:direct:connect",text),
    disconnectInvite:(key)=>ipcRenderer.invoke("oleaf:direct:disconnect",key),
    prepareSuccession:(payload)=>ipcRenderer.invoke('oleaf:direct:prepare',payload),
    activateSuccession:(payload)=>ipcRenderer.invoke('oleaf:direct:activate',payload),
    releaseSuccession:(payload)=>ipcRenderer.invoke('oleaf:direct:release',payload),
  }));
  contextBridge.exposeInMainWorld(
    "vilaWindow",
    Object.freeze({
      platform: process.platform,
      copyInvitation: (text) => ipcRenderer.invoke('oleaf:invitation:copy', text),
      onVisibilityChanged: (listener) => {
        const handler = (_event, visible) => listener(visible === true);
        ipcRenderer.on('oleaf:window:visibility', handler);
        return () => ipcRenderer.removeListener('oleaf:window:visibility', handler);
      },
      openCreatorInstagram: () => ipcRenderer.invoke('oleaf:creator:instagram'),
      appearance: (theme) =>
        ipcRenderer.invoke("vila:window:appearance", { theme }),
      authorizeMini: () => ipcRenderer.invoke("vila:window:mini:authorize"),
      trayStatus: (status) => ipcRenderer.invoke("oleaf:tray:status", status),
      onTrayCommand: (listener) => {
        const handler = (_event, action) => listener(action);
        ipcRenderer.on("oleaf:tray:command", handler);
        return () => ipcRenderer.removeListener("oleaf:tray:command", handler);
      },
    }),
  );
  contextBridge.exposeInMainWorld(
    "vilaCapture",
    Object.freeze({
      authorizeCamera: () => ipcRenderer.invoke("vila:camera:authorize"),
      listSources: () => ipcRenderer.invoke("vila:capture:list"),
      selectSource: (selection) =>
        ipcRenderer.invoke("vila:capture:select", selection),
      clearSelection: () => ipcRenderer.invoke("vila:capture:clear"),
      listAudioApps: () => ipcRenderer.invoke("vila:audio:list"),
      startAudio: (route) => ipcRenderer.invoke("vila:audio:start", route),
      commitAudio: (id) => ipcRenderer.invoke("vila:audio:commit", id),
      stopAudio: (id) => ipcRenderer.invoke("vila:audio:stop", id),
      onAudioChunk: (listener) => {
        const handler = (_event, packet) => {
          try {
            listener(packet);
          } finally {
            ipcRenderer.send("vila:audio:ack", {
              id: packet.id,
              sequence: packet.sequence,
            });
          }
        };
        ipcRenderer.on("vila:audio:chunk", handler);
        return () => ipcRenderer.removeListener("vila:audio:chunk", handler);
      },
      onAudioError: (listener) => {
        const handler = (_event, packet) => listener(packet);
        ipcRenderer.on("vila:audio:error", handler);
        return () => ipcRenderer.removeListener("vila:audio:error", handler);
      },
    }),
  );
}
