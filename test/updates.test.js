'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { newer, check, cleanReleaseNotes, parseChangelog, createController } = require('../app/updates');

test('only newer stable versions trigger the manual download prompt', () => {
  assert.ok(newer('v0.1.10', '0.1.9'));
  for (const tag of ['v0.1.5', 'v0.0.99', 'v0.2.0-beta', 'invalid']) {
    assert.equal(newer(tag, '0.1.5'), false);
  }
});

test('cleanReleaseNotes strips HTML safely into markdown and parseChangelog reads sections', () => {
  const html = '<h3>Highlights</h3><ul><li><strong>Fast</strong> canvas &amp; <code>brief</code></li></ul>';
  const cleaned = cleanReleaseNotes(html);
  assert.match(cleaned, /### Highlights/);
  assert.match(cleaned, /- \*\*Fast\*\* canvas & `brief`/);
  assert.ok(!cleaned.includes('<'));

  const entries = parseChangelog('# Changelog\n\n## 1.2.0 — 2026-12-25\n\n- Item A\n\n## 1.1.1 — 2026-12-19\n\n- Item B\n');
  assert.equal(entries.length, 2);
  assert.equal(entries[0].version, '1.2.0');
  assert.equal(entries[0].date, '2026-12-25');
  assert.equal(entries[0].notes, '- Item A');
  assert.equal(entries[1].version, '1.1.1');
});

test('auto-updater emits themed update-state events with release notes and installs on demand', async () => {
  const sent = [];
  const remembered = [];
  const calls = [];
  const win = {
    isDestroyed: () => false,
    isFocused: () => true,
    webContents: { send: (ch, payload) => sent.push([ch, payload]) }
  };
  const updater = new EventEmitter();
  updater.quitAndInstall = (...args) => calls.push(args);
  updater.checkForUpdates = async () => {
    updater.emit('update-available', { version: '1.2.0', releaseNotes: '<ul><li>Added brief</li></ul>', releaseDate: '2026-12-25T00:00:00Z' });
    updater.emit('download-progress', { percent: 55 });
    updater.emit('update-downloaded', { version: '1.2.0', releaseNotes: '<ul><li>Added brief</li></ul>' });
  };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'forkline-upd-'));
  const cl = path.join(tmp, 'CHANGELOG.md');
  fs.writeFileSync(cl, '## 1.1.1 — 2026-12-19\n- macOS restored\n');
  try {
    const ctl = createController({
      win,
      remember: (v) => remembered.push(v),
      electron: { shell: { openExternal: async () => {} }, net: { fetch: async () => ({ ok: false }) } },
      getUpdater: () => updater,
      platform: 'win32',
      isPackaged: true,
      currentVersion: '1.1.1',
      changelogPath: cl
    });
    assert.equal(ctl.getChangelog().entries[0].version, '1.1.1');
    await ctl.check();
    const last = sent.at(-1);
    assert.equal(last[0], 'update-state');
    assert.equal(last[1].status, 'downloaded');
    assert.equal(last[1].version, '1.2.0');
    assert.equal(last[1].autoOpen, true);
    assert.match(last[1].notes, /Added brief/);
    assert.equal(ctl.install(), true);
    assert.deepEqual(remembered, ['1.2.0']);
    assert.deepEqual(calls, [[true, true]]);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('unpackaged builds check GitHub silently without auto-opening modal', async () => {
  const sent = [];
  const win = {
    isDestroyed: () => false,
    isFocused: () => true,
    webContents: { send: (ch, payload) => sent.push([ch, payload]) }
  };
  const ctl = createController({
    win,
    electron: {
      shell: { openExternal: async () => {} },
      net: {
        fetch: async () => ({
          ok: true,
          json: async () => ({ tag_name: 'v1.2.0', published_at: '2026-12-25T10:00:00Z', body: '- Awesome update' })
        })
      }
    },
    platform: 'win32',
    isPackaged: false,
    currentVersion: '1.1.1'
  });
  await ctl.check({ manual: false });
  assert.equal(sent.length, 1);
  assert.equal(sent[0][1].status, 'available');
  assert.equal(sent[0][1].version, '1.2.0');
  assert.equal(sent[0][1].autoOpen, false);
  assert.equal(sent[0][1].notes, '- Awesome update');
});

test('legacy check helper works cleanly with mocked window', async () => {
  const sent = [];
  const updater = new EventEmitter();
  updater.quitAndInstall = () => {};
  updater.checkForUpdates = async () => { updater.emit('update-downloaded', { version: '0.2.0' }); };
  await check(
    { isDestroyed: () => false, isFocused: () => true, webContents: { send: (ch, p) => sent.push(p) } },
    true, () => {},
    { app: { getVersion: () => '0.1.0' }, shell: { openExternal: async () => {} }, net: { fetch: async () => ({ ok: false }) } },
    () => updater, 'win32'
  );
  assert.equal(updater.autoInstallOnAppQuit, true);
  assert.equal(updater.autoDownload, true);
  assert.equal(updater.allowDowngrade, false);
  assert.equal(sent.at(-1)?.status, 'downloaded');
});
