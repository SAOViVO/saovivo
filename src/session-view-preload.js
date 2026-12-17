const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sessionView', {
  onUpdate: callback => ipcRenderer.on('session:view', (_event, session) => callback(session))
});
