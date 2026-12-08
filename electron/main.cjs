const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');
const dgram = require('node:dgram');

let windowRef;
let port;
let mavlinkSocket;
let mavlinkPeer;

function createWindow() {
  windowRef = new BrowserWindow({
    width: 1500, height: 960, minWidth: 900, minHeight: 620,
    backgroundColor: '#eef1f3', title: 'Skytrace Ground Station',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  if (!app.isPackaged) windowRef.loadURL('http://127.0.0.1:5173');
  else windowRef.loadFile(path.join(__dirname, '../dist/index.html'));
}

ipcMain.handle('serial:list', async () => {
  try {
    const { SerialPort } = require('serialport');
    return (await SerialPort.list()).map(({ path: devicePath, manufacturer, vendorId, productId }) => ({ devicePath, manufacturer, vendorId, productId }));
  } catch (error) {
    throw new Error(`Seri port modülü yüklenemedi: ${error.message}`);
  }
});

ipcMain.handle('serial:open', async (_event, { devicePath, baudRate }) => {
  if (port?.isOpen) await new Promise((resolve) => port.close(resolve));
  const { SerialPort } = require('serialport');
  port = new SerialPort({ path: devicePath, baudRate, autoOpen: false });
  await new Promise((resolve, reject) => port.open((error) => error ? reject(error) : resolve()));
  port.on('data', (data) => windowRef?.webContents.send('serial:data', data.toString('base64')));
  port.on('error', (error) => windowRef?.webContents.send('serial:error', error.message));
  return true;
});

ipcMain.handle('serial:close', async () => {
  if (!port?.isOpen) return true;
  await new Promise((resolve) => port.close(resolve));
  return true;
});
ipcMain.handle('serial:write', async (_event, encoded) => {
  if (!port?.isOpen) throw new Error('Seri port açık değil.');
  await new Promise((resolve, reject) => port.write(Buffer.from(encoded, 'base64'), (error) => error ? reject(error) : resolve()));
  return true;
});

ipcMain.handle('mavlink:open', async (_event, { port: udpPort }) => {
  if (mavlinkSocket) await new Promise((resolve) => mavlinkSocket.close(resolve));
  mavlinkSocket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  mavlinkSocket.on('message', (message, remote) => { mavlinkPeer = { address: remote.address, port: remote.port }; windowRef?.webContents.send('mavlink:data', message.toString('base64')); });
  mavlinkSocket.on('error', (error) => { windowRef?.webContents.send('serial:error', `MAVLink UDP: ${error.message}`); mavlinkSocket?.close(); mavlinkSocket = undefined; });
  await new Promise((resolve, reject) => { mavlinkSocket.once('error', reject); mavlinkSocket.bind(udpPort, '0.0.0.0', resolve); });
  return true;
});
ipcMain.handle('mavlink:close', async () => { if (!mavlinkSocket) return true; const current = mavlinkSocket; mavlinkSocket = undefined; await new Promise((resolve) => current.close(resolve)); return true; });
ipcMain.handle('mavlink:send', async (_event, encoded) => {
  if (!mavlinkSocket || !mavlinkPeer) throw new Error('UDP telemetri kaynağı henüz görülmedi; önce araçtan MAVLink paketi bekleyin.');
  const packet = Buffer.from(encoded, 'base64');
  await new Promise((resolve, reject) => mavlinkSocket.send(packet, mavlinkPeer.port, mavlinkPeer.address, (error) => error ? reject(error) : resolve()));
  return true;
});

app.whenReady().then(createWindow);
app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (event, target) => {
    const allowed = app.isPackaged ? target.startsWith('file://') : target.startsWith('http://127.0.0.1:5173');
    if (!allowed) event.preventDefault();
  });
});
app.on('window-all-closed', () => { if (port?.isOpen) port.close(); if (mavlinkSocket) mavlinkSocket.close(); if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
