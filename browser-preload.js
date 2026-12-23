// 內建瀏覽器的分頁列和網址列：只能控制瀏覽器本身
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('b', {
  go: u => ipcRenderer.send('b:go', String(u)), add: () => ipcRenderer.send('b:new'), close: id => ipcRenderer.send('b:close', id),
  select: id => ipcRenderer.send('b:select', id), cmd: c => ipcRenderer.send('b:cmd', c), ready: () => ipcRenderer.send('b:ready'),
  onState: f => ipcRenderer.on('state', (_e, s) => f(s)), onFocusUrl: f => ipcRenderer.on('focus-url', f),
});
