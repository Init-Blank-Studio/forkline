'use strict';
const fs = require('node:fs');
const path = require('node:path');

const REPO = 'Init-Blank-Studio/forkline';
const RELEASE_URL = `https://github.com/${REPO}/releases/latest`;
const API_BASE = `https://api.github.com/repos/${REPO}/releases/`;

function newer(tag, current) {
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) return false;
  if (!/^\d+\.\d+\.\d+$/.test(String(current || ''))) return false;
  const parts = current.split('.').map(Number);
  for (const [i, n] of tag.slice(1).split('.').map(Number).entries()) {
    if (n !== parts[i]) return n > parts[i];
  }
  return false;
}

function decodeEntities(s) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function cleanReleaseNotes(raw) {
  if (Array.isArray(raw)) {
    return raw
      .map((entry) => {
        if (!entry || typeof entry !== 'object') return '';
        const body = cleanReleaseNotes(entry.note || '');
        return entry.version ? `### v${String(entry.version).replace(/^v/, '')}\n${body}` : body;
      })
      .filter(Boolean)
      .join('\n\n');
  }
  if (typeof raw !== 'string') return '';
  let s = raw.replace(/\r\n/g, '\n').trim();
  if (!s) return '';
  if (/<[a-z][\s\S]*>/i.test(s)) {
    s = s
      .replace(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/gi, '\n### $1\n')
      .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '- $1\n')
      .replace(/<(?:strong|b)[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, '**$1**')
      .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$1`')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:p|div|ul|ol)>/gi, '\n\n')
      .replace(/<[^>]+>/g, '');
    s = decodeEntities(s);
  }
  return s.replace(/\n{3,}/g, '\n\n').trim();
}

function parseChangelog(md) {
  if (typeof md !== 'string' || !md.trim()) return [];
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const entries = [];
  let cur = null;
  for (const line of lines) {
    const h = /^##\s+(.+)$/.exec(line);
    if (h) {
      if (cur) entries.push({ ...cur, notes: cur.lines.join('\n').trim() });
      const raw = h[1].trim();
      const parts = raw.split(/\s+[—–-]\s+/);
      const version = (parts[0] || raw).replace(/^v/, '').trim();
      const date = (parts[1] || '').trim();
      cur = { version, date, lines: [] };
      continue;
    }
    if (cur) cur.lines.push(line);
  }
  if (cur) entries.push({ ...cur, notes: cur.lines.join('\n').trim() });
  return entries.map(({ version, date, notes }) => ({ version, date, notes }));
}

function whenFocused(win, fn) {
  if (!win || win.isDestroyed()) return;
  if (typeof win.isFocused !== 'function' || win.isFocused()) return fn();
  win.once('focus', () => { if (!win.isDestroyed()) fn(); });
}

async function fetchRelease(net, slug = 'latest') {
  if (!net || typeof net.fetch !== 'function') return null;
  try {
    const res = await net.fetch(API_BASE + slug, {
      headers: { Accept: 'application/vnd.github+json' }
    });
    if (!res.ok) return null;
    const data = await res.json();
    const tag = typeof data?.tag_name === 'string' ? data.tag_name : '';
    const version = tag.replace(/^v/, '');
    const date = typeof data?.published_at === 'string' ? data.published_at.slice(0, 10) : '';
    const notes = cleanReleaseNotes(data?.body || '');
    return { tag, version, date, notes };
  } catch (_) {
    return null;
  }
}

function createController({
  win,
  remember = () => {},
  electron = require('electron'),
  getUpdater = () => require('electron-updater').autoUpdater,
  platform = process.platform,
  isPackaged = electron?.app?.isPackaged ?? false,
  currentVersion = electron?.app?.getVersion?.() || '0.0.0',
  changelogPath = path.join(__dirname, '..', 'CHANGELOG.md')
} = {}) {
  const { shell, net } = electron || {};
  let updater = null;
  let bound = false;
  let lastProgressAt = 0;
  let lastProgressPct = -1;
  let checking = false;

  const state = {
    status: 'idle',
    currentVersion,
    version: null,
    notes: '',
    date: '',
    percent: 0,
    mode: 'manual',
    error: ''
  };

  function send(autoOpen = false) {
    if (!win || win.isDestroyed() || !win.webContents) return;
    const payload = { ...state, autoOpen };
    if (autoOpen) {
      whenFocused(win, () => {
        if (!win.isDestroyed()) win.webContents.send('update-state', payload);
      });
    } else {
      win.webContents.send('update-state', payload);
    }
  }

  function update(patch, autoOpen = false) {
    Object.assign(state, patch);
    send(autoOpen);
  }

  function getChangelog() {
    try {
      const raw = fs.readFileSync(changelogPath, 'utf8');
      return { currentVersion, entries: parseChangelog(raw) };
    } catch (_) {
      return { currentVersion, entries: [] };
    }
  }

  function ensureUpdater() {
    if (bound) return updater;
    updater = getUpdater();
    bound = true;
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = true;
    updater.disableWebInstaller = true;
    updater.disableDifferentialDownload = true;
    updater.allowPrerelease = false;
    updater.allowDowngrade = false;
    updater.on('error', (e) => {
      console.warn('Update unavailable:', e.message);
      if (state.status === 'checking' || state.status === 'downloading') {
        update({ status: 'error', error: String(e.message || 'error') }, false);
      }
    });
    updater.on('update-available', (info = {}) => {
      const version = String(info.version || '').replace(/^v/, '');
      const notes = cleanReleaseNotes(info.releaseNotes);
      const date = info.releaseDate ? String(info.releaseDate).slice(0, 10) : '';
      lastProgressAt = 0;
      lastProgressPct = -1;
      update({ status: 'downloading', version, notes, date, percent: 0, mode: 'auto', error: '' }, false);
    });
    updater.on('download-progress', (p = {}) => {
      const pct = Math.max(0, Math.min(100, Math.round(Number(p.percent) || 0)));
      const now = Date.now();
      if (pct < 100 && pct - lastProgressPct < 5 && now - lastProgressAt < 400) return;
      lastProgressAt = now;
      lastProgressPct = pct;
      update({ status: 'downloading', percent: pct, mode: 'auto' }, false);
    });
    updater.on('update-not-available', () => {
      if (state.status === 'checking') update({ status: 'up-to-date', error: '' }, false);
    });
    updater.on('update-downloaded', async (info = {}) => {
      const version = String(info.version || state.version || '').replace(/^v/, '');
      let notes = cleanReleaseNotes(info.releaseNotes) || state.notes;
      let date = (info.releaseDate ? String(info.releaseDate).slice(0, 10) : '') || state.date;
      if (!notes && version) {
        const rel = await fetchRelease(net, 'tags/v' + version);
        if (rel?.notes) notes = rel.notes;
        if (!date && rel?.date) date = rel.date;
      }
      update({ status: 'downloaded', version, notes, date, percent: 100, mode: 'auto', error: '' }, true);
    });
    return updater;
  }

  async function check({ manual = false } = {}) {
    if (checking) return { ...state };
    checking = true;
    const canAuto = isPackaged && (platform === 'win32' || (platform === 'linux' && !!process.env.APPIMAGE));
    try {
      if (manual) update({ status: 'checking', error: '' }, false);
      if (canAuto) {
        const u = ensureUpdater();
        const result = await u.checkForUpdates();
        if (result?.downloadPromise) await result.downloadPromise;
        if (state.status === 'checking') update({ status: 'up-to-date' }, false);
        return { ...state };
      }
      const rel = await fetchRelease(net, 'latest');
      if (rel && newer(rel.tag, currentVersion)) {
        const autoOpen = manual || (platform === 'darwin' && isPackaged);
        update({ status: 'available', version: rel.version, notes: rel.notes, date: rel.date, mode: 'manual', percent: 0, error: '' }, autoOpen);
      } else if (manual) {
        update({ status: rel ? 'up-to-date' : 'error', error: rel ? '' : 'network' }, false);
      }
      return { ...state };
    } catch (e) {
      if (manual) update({ status: 'error', error: String(e.message || 'error') }, false);
      return { ...state };
    } finally {
      checking = false;
    }
  }

  function install() {
    if (state.status !== 'downloaded' || !updater) return false;
    remember(state.version);
    updater.quitAndInstall(true, true);
    return true;
  }

  async function openDownloads() {
    if (!shell || typeof shell.openExternal !== 'function') return false;
    await shell.openExternal(RELEASE_URL);
    return true;
  }

  return {
    check,
    install,
    openDownloads,
    getChangelog,
    getState: () => ({ ...state })
  };
}

async function check(win, language, remember, electron = require('electron'), getUpdater = () => require('electron-updater').autoUpdater, platform = process.platform) {
  const ctl = createController({
    win, remember, electron, getUpdater, platform,
    isPackaged: true,
    currentVersion: electron?.app?.getVersion?.() || '0.0.0'
  });
  return ctl.check({ manual: false });
}

module.exports = { check, newer, cleanReleaseNotes, parseChangelog, createController, RELEASE_URL };
