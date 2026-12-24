'use strict';
// Runs in a sandboxed renderer: only `electron`'s contextBridge/ipcRenderer are available here.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('forkline', {
  initial: () => ipcRenderer.invoke('initial'),
  openDemo: lang => ipcRenderer.invoke('open-demo', lang),
  exportMermaid: root => ipcRenderer.invoke('export-mermaid', root),
  exportBrief: (root, opts) => ipcRenderer.invoke('export-brief', root, opts),
  openProject: (dir) => ipcRenderer.invoke('open-project', dir),
  closeProject: root => ipcRenderer.invoke('close-project', root),
  refreshHistory: (root, settings, lang) => ipcRenderer.invoke('refresh-history', root, settings, lang),
  cancelRefresh: root => ipcRenderer.invoke('cancel-refresh', root),
  onRefresh: fn => ipcRenderer.on('refresh-state', (_e, state) => fn(state)),
  onUpdate: fn => ipcRenderer.on('update-state', (_e, state) => fn(state)),
  updateInstall: () => ipcRenderer.invoke('update-install'),
  updateOpenDownloads: () => ipcRenderer.invoke('update-open-downloads'),
  updateCheck: () => ipcRenderer.invoke('update-check'),
  getChangelog: () => ipcRenderer.invoke('get-changelog'),
  onSystemTheme: fn => ipcRenderer.on('system-theme', (_e, theme) => fn(theme)),
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  initProject: (dir, lang) => ipcRenderer.invoke('init-project', dir, lang),
  setupInspect: (opts) => ipcRenderer.invoke('setup-inspect', opts),
  setupApply: (req) => ipcRenderer.invoke('setup-apply', req),
  discoverWorkspaces: () => ipcRenderer.invoke('discover-workspaces'),
  projectAliases: (req) => ipcRenderer.invoke('project-aliases', req),
  append: (body) => ipcRenderer.invoke('append', body),
  setPref: (key, value) => ipcRenderer.invoke('set-pref', key, value),
  copy: (text) => ipcRenderer.invoke('copy', text),
  reveal: () => ipcRenderer.invoke('reveal'),
  exportPng: () => ipcRenderer.invoke('export-png'),
  exportSvg: (svg) => ipcRenderer.invoke('export-svg', svg),
  onLog: (fn) => ipcRenderer.on('log-changed', (_e, root, text) => fn(root, text)),
  onOpenDir: (fn) => ipcRenderer.on('open-dir', (_e, dir) => fn(dir))
});
