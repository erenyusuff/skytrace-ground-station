const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('skytraceDesktop', {
  listPorts: () => ipcRenderer.invoke('serial:list'),
  openPort: (settings) => ipcRenderer.invoke('serial:open', settings),
  closePort: () => ipcRenderer.invoke('serial:close'),
  writeSerial: (encoded) => ipcRenderer.invoke('serial:write', encoded),
  onData: (callback) => { const handler = (_event, data) => callback(data); ipcRenderer.on('serial:data', handler); return () => ipcRenderer.removeListener('serial:data', handler); },
  onError: (callback) => { const handler = (_event, message) => callback(message); ipcRenderer.on('serial:error', handler); return () => ipcRenderer.removeListener('serial:error', handler); },
  openMavlinkUdp: (settings) => ipcRenderer.invoke('mavlink:open', settings),
  sendMavlink: (encoded) => ipcRenderer.invoke('mavlink:send', encoded),
  closeMavlinkUdp: () => ipcRenderer.invoke('mavlink:close'),
  onMavlinkData: (callback) => { const handler = (_event, data) => callback(data); ipcRenderer.on('mavlink:data', handler); return () => ipcRenderer.removeListener('mavlink:data', handler); }
});
