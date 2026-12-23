// Wi-Fi 視窗：只能搜尋和連線 Wi-Fi
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('wifi', { scan: () => ipcRenderer.invoke('w:scan'), connect: (ssid, pass) => ipcRenderer.invoke('w:connect', String(ssid), pass == null ? null : String(pass)), settings: () => ipcRenderer.send('w:settings'), done: () => ipcRenderer.send('w:done') });
