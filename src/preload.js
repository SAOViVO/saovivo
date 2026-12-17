const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('saovivo', {
  openSessionWindow: id => ipcRenderer.invoke('session:open', id),
  outputChatEnabled: () => ipcRenderer.invoke('output-chat:enabled'),
  outputChatModels: () => ipcRenderer.invoke('output-chat:models'),
  outputChatStatus: () => ipcRenderer.invoke('output-chat:status'),
  connectOutputChat: () => ipcRenderer.invoke('output-chat:connect'),
  disconnectOutputChat: () => ipcRenderer.invoke('output-chat:disconnect'),
  askOutputChat: request => ipcRenderer.invoke('output-chat:ask', request),
  loadState: () => ipcRenderer.invoke('state:load'),
  remoteControl: action => ipcRenderer.invoke('remote:control', action),
  getAppVersion: () => ipcRenderer.invoke('app:version'),
  saveState: (state) => ipcRenderer.invoke('state:save', state),
  ingestYouTube: (payload) => ipcRenderer.invoke('youtube:ingest', payload),
  connectCodex: () => ipcRenderer.invoke('codex:connect'),
  onDraftProgress: callback => ipcRenderer.on('draft:progress', (_, data) => callback(data)),
  resolveDraft: id => ipcRenderer.invoke('draft:resolve', id),
  finishDraft: (id, reject) => ipcRenderer.invoke('draft:finish', id, reject),
  pending: () => ipcRenderer.invoke('inbox:list'),
  approve: id => ipcRenderer.invoke('inbox:approve', id),
  finish: (id, reject) => ipcRenderer.invoke('inbox:finish', id, reject),
  selectLocalFiles: (options) => ipcRenderer.invoke('local:select', options),
  prepareItems: (items, retryYouTube) => ipcRenderer.invoke('queue:prepare', items, retryYouTube),
  startStream: (payload) => ipcRenderer.invoke('stream:start', payload),
  stopStream: () => ipcRenderer.invoke('stream:stop'),
  updateLoop: (enabled) => ipcRenderer.invoke('stream:loop', enabled),
  navigateStream: (direction) => ipcRenderer.invoke('stream:navigate', direction),
  updateStreamQueue: (queue, context) => ipcRenderer.invoke('stream:queue', queue, context),
  getStreamStatus: () => ipcRenderer.invoke('stream:status'),
  openDataFolder: () => ipcRenderer.invoke('data:open'),
  showStreamKeyContextMenu: () => ipcRenderer.send('stream-key:context-menu'),
  onEngineEvent: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('engine:event', handler);
    return () => ipcRenderer.removeListener('engine:event', handler);
  }
});
