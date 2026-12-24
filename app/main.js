'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, nativeTheme, screen, Menu, nativeImage } = require('electron');
// Guard against an MCP/CLI client invoking the Electron binary without ELECTRON_RUN_AS_NODE=1.
const argvMcpIdx = process.argv.indexOf('mcp');
if (argvMcpIdx >= 0 && process.argv.some((a) => /(?:^|[\\/])forkline\.js$/i.test(a))) {
  const flag = (name) => {
    const i = process.argv.indexOf(name);
    return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : undefined;
  };
  require('../lib/mcp').serve({ agent: flag('--agent') || null, dir: flag('--dir') });
} else {
app.setName('Forkline');
app.commandLine.appendSwitch('force-color-profile', 'srgb');
if (process.platform === 'win32') {
  app.setAppUserModelId('io.github.initblankstudio.forkline');
  app.commandLine.appendSwitch('disable-direct-composition-video-overlays');
}
const fs = require('fs');
const path = require('path');
const Store = require('../lib/store');
const Model = require('../lib/model');
const I18n = require('../lib/i18n');
const { openDemo, exportMermaid } = require('./demo-project');
const demoRoots = new Set();

const userFile = (name) => path.join(app.getPath('userData'), name);
const SHOT = (process.argv.find((a) => a.startsWith('--screenshot=')) || '').split('=')[1];
const GIF = (process.argv.find((a) => a.startsWith('--record-gif=')) || '').split('=')[1];
const HEADLESS = process.env.FORKLINE_HEADLESS === '1';
const OFFSCREEN = !!(SHOT || GIF || HEADLESS);

let win = null;
let updateCtl = null;
let windowShown = false;
const pendingLaunches = new Set();
function confirmLaunch(id) {
  if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) return;
  if (!windowShown) { pendingLaunches.add(id); return; }
  const file = path.join(require('os').tmpdir(), 'forkline-ui-' + id + '.ready');
  try { fs.writeFileSync(file, '', { flag: 'wx', mode: 0o600 }); } catch (e) { console.error(e.message); }
}
const projects = new Map();
let watched = null; // active tab only

// ───────── persistence ─────────
function readJSON(name, fallback) { try { return JSON.parse(fs.readFileSync(userFile(name), 'utf8')); } catch (_) { return fallback; } }
function writeJSON(name, value) {
  try { fs.mkdirSync(app.getPath('userData'), { recursive: true }); fs.writeFileSync(userFile(name), JSON.stringify(value)); } catch (_) {}
}
function pushRecent(dir) { writeJSON('recent.json', [dir, ...readJSON('recent.json', []).filter((d) => d !== dir)].slice(0, 12)); }

function argDir() {
  const args = process.argv.slice(app.isPackaged ? 1 : 2).filter((a) => !a.startsWith('--') && a !== '.');
  const resume = readJSON('update-resume.json', null);
  if (resume) writeJSON('update-resume.json', null);
  if (args[0]) return path.resolve(args[0]);
  return resume?.version === app.getVersion() && resume.root && fs.existsSync(resume.root) ? resume.root : null;
}

function windowBounds() {
  const saved = readJSON('window.json', null);
  const fallback = { width: 1480, height: 920 };
  if (!saved || OFFSCREEN) return fallback;
  const visible = screen.getAllDisplays().some(({ workArea: a }) =>
    saved.x < a.x + a.width - 100 && saved.x + saved.width > a.x + 100 && saved.y >= a.y - 20 && saved.y < a.y + a.height - 100);
  return visible ? saved : fallback;
}

// ───────── window ─────────
const resolveTheme = (pref) => (pref === 'light' || pref === 'dark') ? pref : (nativeTheme.shouldUseDarkColors ? 'dark' : 'light');
const titleBarOverlay = (light) => ({
  color: process.platform === 'linux' ? (light ? '#fcfdff' : '#07080c') : '#00000000',
  symbolColor: light ? '#4f5870' : '#8b90a0',
  height: 44
});
function createWindow() {
  const themePref = readJSON('prefs.json', {}).theme;
  nativeTheme.themeSource = (themePref === 'light' || themePref === 'dark') ? themePref : 'system';
  const light = resolveTheme(themePref) === 'light';
  const b = windowBounds();
  const iconPath = path.join(__dirname, '..', 'build', 'icon.png');
  const winIcon = fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : null;
  win = new BrowserWindow({
    ...b, minWidth: 980, minHeight: 640,
    ...(winIcon && !winIcon.isEmpty() ? { icon: winIcon } : {}),
    ...(OFFSCREEN ? { x: -4000, y: 0, width: 1480, height: 920, skipTaskbar: true, focusable: false } : {}),
    backgroundColor: light ? '#f3f5fa' : '#07080c',
    title: 'Forkline',
    titleBarStyle: 'hidden',
    ...(process.platform === 'darwin' ? { trafficLightPosition: { x: 14, y: 14 } } : { titleBarOverlay: titleBarOverlay(light) }),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: !OFFSCREEN,
      ...(HEADLESS ? { offscreen: true } : {})
    }
  });
  if (readJSON('window.json', {}).maximized && !OFFSCREEN) win.maximize();

  // The renderer is a local, static UI: it never navigates or opens windows.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));

  updateCtl = require('./updates').createController({
    win,
    remember: (version) => { if (watched) writeJSON('update-resume.json', { version, root: watched.root }); },
    isPackaged: app.isPackaged,
    currentVersion: app.getVersion(),
    changelogPath: path.join(__dirname, '..', 'CHANGELOG.md')
  });
  nativeTheme.on('updated', () => {
    const pref = readJSON('prefs.json', {}).theme;
    if (pref === 'light' || pref === 'dark') return;
    if (!win || win.isDestroyed()) return;
    const t = nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
    win.setBackgroundColor(t === 'light' ? '#f3f5fa' : '#07080c');
    if (process.platform !== 'darwin') win.setTitleBarOverlay?.(titleBarOverlay(t === 'light'));
    win.webContents.send('system-theme', t);
  });

  win.webContents.once('did-finish-load', () => {
    if (HEADLESS) return;
    if (OFFSCREEN) return win.showInactive();
    win.show();
    windowShown = true;
    confirmLaunch(process.env.FORKLINE_LAUNCH_ID);
    for (const id of pendingLaunches) confirmLaunch(id);
    pendingLaunches.clear();
    if (process.env.FORKLINE_NO_UPDATE !== '1') {
      updateCtl.check({ manual: false }).catch(e => console.warn('Update check failed:', e.message));
    }
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html')).catch((e) => {
    console.error(e.message);
    app.exit(1);
  });

  const saveBounds = () => { if (!win || OFFSCREEN) return; writeJSON('window.json', { ...win.getNormalBounds(), maximized: win.isMaximized() }); };
  win.on('close', saveBounds);

  if (SHOT) {
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      if (process.env.FORKLINE_SHOT_EVAL) { // dev: put the UI into a state before capturing
        await win.webContents.executeJavaScript(process.env.FORKLINE_SHOT_EVAL);
        await new Promise((r) => setTimeout(r, 1200));
      }
      fs.writeFileSync(SHOT, (await win.webContents.capturePage()).toPNG());
      app.quit();
    }, +(process.env.FORKLINE_SHOT_DELAY || 4200)));
  }
  if (GIF) require('./record').recordGif(win, GIF).then(() => app.quit(), (e) => { console.error(e); app.quit(); });
}

// ───────── file watching ─────────
function stopWatch(root) {
  const w = projects.get(root);
  if (!w) return;
  projects.delete(root);
  w.refresh.close();
  w.watcher?.close();
  clearTimeout(w.debounce);
  clearInterval(w.poll);
  if (watched === w) {
    watched = null;
    if (win && !win.isDestroyed()) win.setTitle('Forkline');
  }
}

function startWatch(root) {
  if (projects.has(root)) return projects.get(root);
  const file = Store.logPath(root);
  const w = { root, size: -1, mtime: 0, refresh: require('./history-refresh').attach(win, root, readJSON, writeJSON) };
  projects.set(root, w);
  const check = () => {
    if (projects.get(root) !== w) return;
    try {
      const st = fs.statSync(file);
      if (st.size === w.size && st.mtimeMs === w.mtime) return;
      if (win && !win.isDestroyed()) win.webContents.send('log-changed', root, watched === w ? fs.readFileSync(file, 'utf8') : null);
      w.size = st.size; w.mtime = st.mtimeMs;
    } catch (_) {}
  };
  try { const st = fs.statSync(file); w.size = st.size; w.mtime = st.mtimeMs; } catch (_) {}
  try { w.watcher = fs.watch(path.dirname(file), () => { clearTimeout(w.debounce); w.debounce = setTimeout(check, 60); }); } catch (_) {}
  w.poll = setInterval(check, 3000); // fallback for network drives and editors that swap files
  return w;
}

// ───────── IPC ─────────
const isStr = (v, max = 4000) => typeof v === 'string' && v.length <= max;

/** The UI may only perform the handful of writes its buttons offer — validate everything. */
function validateBody(root, body) {
  if (!body || typeof body !== 'object') return null;
  const { state } = Store.load(root);
  const n = isStr(body.target, 64) && state.nodes.get(body.target);
  if (!n) return null;
  if (body.op === 'choose' && n.type === 'option') return { op: 'choose', target: n.id, why: isStr(body.why) ? body.why : '' };
  if (body.op === 'note' && isStr(body.text) && body.text.trim()) return { op: 'note', target: n.id, text: body.text.trim() };
  if (body.op === 'edit') {
    const out = { op: 'edit', target: n.id };
    if (isStr(body.title, 160) && body.title.trim()) out.title = body.title.trim();
    if (isStr(body.detail)) out.detail = body.detail.trim();
    if (out.title !== undefined || out.detail !== undefined) return out;
    return null;
  }
  if (body.op === 'status') {
    const ok = n.type === 'option' ? Model.OPTION_STATUS : n.type === 'step' ? Model.STEP_STATUS : [];
    if (ok.includes(body.status) && body.status !== 'chosen') {
      const out = { op: 'status', target: n.id, status: body.status, why: isStr(body.why) ? body.why : '' };
      if (n.type === 'option' && isStr(body.revisit, 300) && body.revisit.trim()) out.revisit = body.revisit.trim();
      return out;
    }
  }
  return null;
}

ipcMain.handle('open-project', (_e, dir) => {
  if (!isStr(dir, 4096)) return { error: 'bad-path' };
  let root = Store.findRoot(dir);
  if (!root) return { error: 'no-forkline', dir };
  let text;
  try {
    root = fs.realpathSync.native(root);
    text = fs.readFileSync(Store.logPath(root), 'utf8');
  } catch (_) { return { error: 'unavailable' }; }
  if (!demoRoots.has(root)) pushRecent(root);
  watched = startWatch(root);
  win.setTitle(`Forkline — ${path.basename(root)}`);
  const samples = demoRoots.has(root) ? require('./demo-project').samplesFor(text) : undefined;
  return { root, text, minutes: watched.refresh.minutes, samples };
});

ipcMain.handle('open-demo', (e, lang) => {
  if (e.sender !== win.webContents || !I18n.supports(lang)) return null;
  const root = openDemo(app.getPath('userData'), lang);
  demoRoots.add(root);
  return root;
});

ipcMain.handle('export-mermaid', (e, root) => {
  if (e.sender !== win.webContents || !isStr(root, 4096)) return false;
  const chart = exportMermaid(root, watched, readJSON('prefs.json', {}).lang, demoRoots.has(root));
  if (!chart) return false;
  clipboard.writeText(chart);
  return true;
});

ipcMain.handle('export-brief', async (e, root, opts) => {
  if (e.sender !== win.webContents || !isStr(root, 4096)) return false;
  const focus = opts && isStr(opts.focus, 64) ? opts.focus : null;
  const md = require('./demo-project').exportBrief(root, watched, readJSON('prefs.json', {}).lang, demoRoots.has(root), focus);
  if (!md) return false;
  if (opts && opts.save === true) {
    const r = await dialog.showSaveDialog(win, { defaultPath: 'forkline-brief.md', filters: [{ name: 'Markdown', extensions: ['md'] }] });
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, md, 'utf8');
    return r.filePath;
  }
  clipboard.writeText(md);
  return true;
});

ipcMain.handle('close-project', (_e, root) => {
  stopWatch(root);
  return readJSON('recent.json', []);
});

ipcMain.handle('refresh-history', (_e, root, settings, lang) => {
  if (!watched || root !== watched.root) return;
  if (I18n.supports(lang)) return watched.refresh.request(settings === true, lang);
});

ipcMain.handle('cancel-refresh', (_e, root) => {
  if (watched && root === watched.root) watched.refresh.cancel();
  return true;
});

ipcMain.handle('pick-folder', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('init-project', (_e, dir, lang) => {
  if (!isStr(dir, 4096) || !fs.existsSync(dir)) return null;
  const r = Store.init(dir, null, 'human');
  require('../lib/protocol').install(r.root, { lang: I18n.normalize(lang) });
  return r.root;
});

ipcMain.handle('initial', () => {
  const prefs = readJSON('prefs.json', {});
  return {
    dir: argDir(), recent: readJSON('recent.json', []), prefs,
    resolvedTheme: resolveTheme(prefs.theme),
    version: app.getVersion(),
    offscreen: OFFSCREEN, select: process.env.FORKLINE_SHOT_SELECT || null, focus: process.env.FORKLINE_SHOT_FOCUS || null,
    lang: process.env.FORKLINE_LANG || null, platform: process.platform
  };
});

ipcMain.handle('update-install', (e) => {
  if (e.sender !== win.webContents || !updateCtl) return false;
  return updateCtl.install();
});
ipcMain.handle('update-open-downloads', (e) => {
  if (e.sender !== win.webContents || !updateCtl) return false;
  return updateCtl.openDownloads();
});
ipcMain.handle('update-check', (e) => {
  if (e.sender !== win.webContents || !updateCtl) return null;
  return updateCtl.check({ manual: true });
});
ipcMain.handle('get-changelog', (e) => {
  if (e.sender !== win.webContents || !updateCtl) return { currentVersion: app.getVersion(), entries: [] };
  return updateCtl.getChangelog();
});

ipcMain.handle('set-pref', (_e, key, value) => {
  if (!['lang', 'sidebar', 'theme', 'minimap'].includes(key)) return false;
  if (key === 'lang' && !I18n.supports(value)) return false;
  if (key === 'theme') {
    if (value !== 'light' && value !== 'dark') return false;
    nativeTheme.themeSource = value;
    win?.setBackgroundColor(value === 'light' ? '#f3f5fa' : '#07080c');
    if (process.platform !== 'darwin') win?.setTitleBarOverlay?.(titleBarOverlay(value === 'light'));
  }
  const p = readJSON('prefs.json', {}); p[key] = value; writeJSON('prefs.json', p);
  return true;
});

ipcMain.handle('append', (_e, body) => {
  if (!watched) return { error: 'no project' };
  if (body?.root !== watched.root) return { error: 'Project changed' };
  if (body.op === 'step') {
    if (!isStr(body.title, 160) || !body.title.trim() || !isStr(body.detail)) return { error: 'Invalid block' };
    try {
      const ev = Store.append(watched.root, 'human', state => {
        const after = isStr(body.after, 64) && state.nodes.has(body.after) ? body.after : null;
        return {
          op: 'step', id: Model.nextId(state, 'S'), after, status: 'active',
          title: body.title.trim(), detail: body.detail.trim()
        };
      });
      return { ev, text: fs.readFileSync(Store.logPath(watched.root), 'utf8') };
    } catch (e) { return { error: e.message }; }
  }
  if (body.op === 'decide') {
    if (!isStr(body.title, 160) || !body.title.trim() || !isStr(body.context || '') || !Array.isArray(body.options)) return { error: 'Invalid decision' };
    const options = body.options
      .filter(o => o && isStr(o.title, 160) && o.title.trim() && isStr(o.detail || '', 2000))
      .slice(0, 8)
      .map((o, i) => ({ key: String.fromCharCode(65 + i), title: o.title.trim(), detail: (o.detail || '').trim() }));
    if (options.length < 2) return { error: 'At least two options required' };
    try {
      const ev = Store.append(watched.root, 'human', state => {
        const after = isStr(body.after, 64) && state.nodes.has(body.after) ? body.after : null;
        return {
          op: 'decide', id: Model.nextId(state, 'D'), title: body.title.trim(),
          context: (body.context || '').trim(), after, options
        };
      });
      return { ev, text: fs.readFileSync(Store.logPath(watched.root), 'utf8') };
    } catch (e) { return { error: e.message }; }
  }
  if (body.op === 'option') {
    if (!isStr(body.id, 64) || !isStr(body.title, 160) || !body.title.trim() || !isStr(body.detail || '', 2000)) return { error: 'Invalid option' };
    try {
      const ev = Store.append(watched.root, 'human', state => {
        const d = state.nodes.get(body.id);
        if (!d || d.type !== 'decision') throw new Error('Decision not found');
        if (d.options.length >= 8) throw new Error('Maximum 8 options');
        let key = null;
        for (let c = 65; c < 91 && !key; c++) {
          const k = String.fromCharCode(c);
          if (!d.options.includes(d.id + '.' + k)) key = k;
        }
        return { op: 'option', id: d.id, key, title: body.title.trim(), detail: (body.detail || '').trim() };
      });
      return { ev, text: fs.readFileSync(Store.logPath(watched.root), 'utf8') };
    } catch (e) { return { error: e.message }; }
  }
  if (body?.op === 'relink') {
    try {
      const ev = Store.append(watched.root, 'human', (state) => {
        if (!Model.canRelink(state, body.links)) throw new Error('Links changed or would form a cycle');
        return { op: 'relink', links: body.links.map(({ target, from, after }) => ({ target, from, after })) };
      });
      return { ev, text: fs.readFileSync(Store.logPath(watched.root), 'utf8') };
    } catch (e) { return { error: e.message }; }
  }
  const clean = validateBody(watched.root, body);
  if (!clean) return { error: 'rejected' };
  try { return { ev: Store.append(watched.root, 'human', () => clean) }; } catch (e) { return { error: e.message }; }
});

ipcMain.handle('setup-inspect', (e, opts) => {
  if (e.sender !== win.webContents) return null;
  const Setup = require('../lib/setup');
  return { items: Setup.run({ dry: true, fast: !!(opts && opts.fast) }) };
});

ipcMain.handle('setup-apply', (e, req) => {
  if (e.sender !== win.webContents || !req || typeof req !== 'object') return { error: 'invalid' };
  const ALLOWED = new Set(['claude', 'claude-hook', 'codex', 'gemini', 'antigravity', 'cursor']);
  const only = Array.isArray(req.agents) ? req.agents.filter(a => ALLOWED.has(a)) : [];
  if (!only.length) return { error: 'none' };
  const Setup = require('../lib/setup');
  return { items: Setup.run({ dry: false, remove: req.remove === true, only }) };
});

ipcMain.handle('discover-workspaces', (e) => {
  if (e.sender !== win.webContents) return [];
  try { return require('../lib/history').discoverWorkspaces({ limit: 8 }); } catch (_) { return []; }
});

ipcMain.handle('project-aliases', (e, req) => {
  if (e.sender !== win.webContents || !watched || !req || req.root !== watched.root) return { error: 'no project', aliases: [] };
  const H = require('../lib/history');
  try {
    if (req.action === 'add') {
      if (!isStr(req.dir, 4096) || !fs.existsSync(req.dir)) return { error: 'bad-path', aliases: H.getAliases(watched.root) };
      return { aliases: H.addAlias(watched.root, req.dir) };
    }
    if (req.action === 'remove') {
      if (!isStr(req.dir, 4096)) return { error: 'bad-path', aliases: H.getAliases(watched.root) };
      return { aliases: H.removeAlias(watched.root, req.dir) };
    }
    return { aliases: H.getAliases(watched.root) };
  } catch (err) { return { error: err.message, aliases: [] }; }
});

ipcMain.handle('copy', (_e, text) => { if (isStr(text, 20000)) clipboard.writeText(text); return true; });
ipcMain.handle('reveal', () => { if (watched) shell.showItemInFolder(Store.logPath(watched.root)); return true; });

ipcMain.handle('export-png', async () => {
  const img = await win.webContents.capturePage();
  const r = await dialog.showSaveDialog(win, { defaultPath: 'forkline.png', filters: [{ name: 'PNG', extensions: ['png'] }] });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, img.toPNG());
  return r.filePath;
});

ipcMain.handle('export-svg', async (e, svgText) => {
  if (e.sender !== win.webContents || !isStr(svgText, 2000000) || !svgText.trim().startsWith('<svg')) return null;
  const r = await dialog.showSaveDialog(win, { defaultPath: 'forkline.svg', filters: [{ name: 'SVG', extensions: ['svg'] }] });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, svgText, 'utf8');
  return r.filePath;
});

// ───────── lifecycle ─────────
if (!OFFSCREEN && !app.requestSingleInstanceLock({ launchId: process.env.FORKLINE_LAUNCH_ID || '' })) app.quit();
else {
  app.on('second-instance', (_e, argv, _cwd, data) => {
    if (argv.some((a) => /(?:^|[\\/])forkline\.js$/i.test(a) || a === 'mcp')) return;
    confirmLaunch(data?.launchId);
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    const dir = argv.slice(1).filter((a) => !a.startsWith('--') && a !== '.').pop();
    if (dir && fs.existsSync(dir)) win.webContents.send('open-dir', path.resolve(dir));
  });
  app.whenReady().then(() => {
    if (process.platform === 'darwin') {
      const iconPath = path.join(__dirname, '..', 'build', 'icon.png');
      if (fs.existsSync(iconPath) && app.dock) {
        const img = nativeImage.createFromPath(iconPath);
        if (!img.isEmpty()) app.dock.setIcon(img);
      }
      Menu.setApplicationMenu(Menu.buildFromTemplate([
        { label: 'Forkline', submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] },
        { role: 'editMenu' },
        { role: 'windowMenu' }
      ]));
    }
    createWindow();
  });
  app.on('window-all-closed', () => { for (const root of projects.keys()) stopWatch(root); app.quit(); });
}
}
