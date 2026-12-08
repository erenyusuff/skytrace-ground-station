const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('skytraceDesktop', {
  listPorts: () => ipcRenderer.invoke('serial:list'),
  openPort: (settings) => ipcRenderer.invoke('serial:open', settings),
  closePort: () => ipcRenderer.invoke('serial:close'),
  onData: (callback) => { const handler = (_event, data) => callback(data); ipcRenderer.on('serial:data', handler); return () => ipcRenderer.removeListener('serial:data', handler); },
  onError: (callback) => { const handler = (_event, message) => callback(message); ipcRenderer.on('serial:error', handler); return () => ipcRenderer.removeListener('serial:error', handler); }
});
