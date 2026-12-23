// What the game may ask of the app around it. Without the app (browser, Android) window.kamarkosApp does not exist.
const { contextBridge, ipcRenderer } = require('electron');
let mode = ipcRenderer.sendSync('window-mode');
const told = [];
ipcRenderer.on('window-mode', (e, m) => {
  mode = m;
  for (const f of told) f(m);
});
contextBridge.exposeInMainWorld('kamarkosApp', {
  modes: ['window', 'borderless', 'full'],
  mode: () => mode,
  setMode: (m) => ipcRenderer.send('window-set', String(m)),
  onMode: (f) => void told.push(f),
  quit: () => ipcRenderer.send('app-quit'),
});
