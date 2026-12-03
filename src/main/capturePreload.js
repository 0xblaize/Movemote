const { contextBridge, ipcRenderer } = require('electron');

// Bridge between the hidden capture renderer (which owns the WebRTC peer and
// the screen MediaStream) and the main process (which talks to the relay).
contextBridge.exposeInMainWorld('cap', {
  onStart: (cb) => ipcRenderer.on('peer-start', (_e, cid) => cb(cid)),
  onStop: (cb) => ipcRenderer.on('peer-stop', (_e, cid) => cb(cid)),
  onSignal: (cb) => ipcRenderer.on('peer-signal', (_e, d) => cb(d)),
  sendSignal: (cid, data) => ipcRenderer.send('peer-signal-out', { cid, data }),
});
