const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld(
  "oleafTray",
  Object.freeze({
    action: (action) => ipcRenderer.send("oleaf:tray:action", action),
    onShown: (listener) => {
      const handler=()=>listener();ipcRenderer.on('oleaf:tray:shown',handler);
      return ()=>ipcRenderer.removeListener('oleaf:tray:shown',handler);
    },
    layout: (size) => ipcRenderer.send("oleaf:tray:layout", size),
    onStatus: (listener) => {
      const handler = (_e, value) => listener(value);
      ipcRenderer.on("oleaf:tray:status", handler);
      return () => ipcRenderer.removeListener("oleaf:tray:status", handler);
    },
  }),
);
