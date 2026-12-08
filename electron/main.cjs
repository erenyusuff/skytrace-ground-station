const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');

let windowRef;
let port;

function createWindow() {
  windowRef = new BrowserWindow({
    width: 1500, height: 960, minWidth: 1080, minHeight: 700,
    backgroundColor: '#0a1018', title: 'Skytrace Ground Station',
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

app.whenReady().then(createWindow);
app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (event, target) => {
    const allowed = app.isPackaged ? target.startsWith('file://') : target.startsWith('http://127.0.0.1:5173');
    if (!allowed) event.preventDefault();
  });
});
app.on('window-all-closed', () => { if (port?.isOpen) port.close(); if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
