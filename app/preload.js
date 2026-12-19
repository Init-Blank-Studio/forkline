'use strict';
// Runs in a sandboxed renderer: only `electron`'s contextBridge/ipcRenderer are available here.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('forkline', {
  initial: () => ipcRenderer.invoke('initial'),
  openDemo: lang => ipcRenderer.invoke('open-demo', lang),
  exportMermaid: root => ipcRenderer.invoke('export-mermaid', root),
  openProject: (dir) => ipcRenderer.invoke('open-project', dir),
  closeProject: root => ipcRenderer.invoke('close-project', root),
  refreshHistory: (root, settings, lang) => ipcRenderer.invoke('refresh-history', root, settings, lang),
  onRefresh: fn => ipcRenderer.on('refresh-state', (_e, state) => fn(state)),
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  initProject: (dir, lang) => ipcRenderer.invoke('init-project', dir, lang),
  setupInspect: (opts) => ipcRenderer.invoke('setup-inspect', opts),
  setupApply: (req) => ipcRenderer.invoke('setup-apply', req),
  append: (body) => ipcRenderer.invoke('append', body),
  setPref: (key, value) => ipcRenderer.invoke('set-pref', key, value),
  copy: (text) => ipcRenderer.invoke('copy', text),
  reveal: () => ipcRenderer.invoke('reveal'),
  exportPng: () => ipcRenderer.invoke('export-png'),
  exportSvg: (svg) => ipcRenderer.invoke('export-svg', svg),
  onLog: (fn) => ipcRenderer.on('log-changed', (_e, root, text) => fn(root, text)),
  onOpenDir: (fn) => ipcRenderer.on('open-dir', (_e, dir) => fn(dir))
});
