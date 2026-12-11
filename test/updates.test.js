'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { newer, check } = require('../app/updates');

test('only newer stable versions trigger the manual download prompt', () => {
  assert.ok(newer('v0.1.10', '0.1.9'));
  for (const tag of ['v0.1.5', 'v0.0.99', 'v0.2.0-beta', 'invalid']) {
    assert.equal(newer(tag, '0.1.5'), false);
  }
});

for (const response of [0, 1]) test('download then ' + (response ? 'restart' : 'install on exit'), async () => {
  const calls = [];
  const updater = new EventEmitter();
  updater.quitAndInstall = (...args) => calls.push(args);
  updater.checkForUpdates = async () => {
    updater.emit('update-downloaded', { version: '0.2.0' });
  };
  await check({ isDestroyed: () => false }, true, version => calls.push(version),
    { dialog: { showMessageBox: async () => ({ response }) } }, () => updater, 'win32');
  assert.equal(updater.autoInstallOnAppQuit, true);
  assert.equal(updater.autoDownload, true);
  assert.equal(updater.allowDowngrade, false);
  assert.deepEqual(calls, response ? ['0.2.0', [true, true]] : []);
});
