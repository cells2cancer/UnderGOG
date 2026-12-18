'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('uc', {
  call: async (name, ...args) => { const r = await ipcRenderer.invoke('uc', name, ...args); if (r.error) throw new Error(r.error); return r.ok; },
  on: fn => { ipcRenderer.on('uc', (_e, ch, d) => fn(ch, d)); },
});
