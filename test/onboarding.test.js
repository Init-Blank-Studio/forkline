'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDemo, exportMermaid } = require('../app/demo-project');
const Store = require('../lib/store');
const { commands } = require('../lib/commands');

function home(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forkline-demo-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('open-demo isolates languages, resets only the requested sample and rejects paths', t => {
  const dir = home(t);
  assert.throws(() => openDemo(dir, '../other'));
  const en = openDemo(dir, 'en'), zh = openDemo(dir, 'zh');
  assert.equal(path.basename(en), 'demo-en');
  assert.equal(path.basename(zh), 'demo-zh');
  assert.notEqual(Store.load(en).state.meta.name, Store.load(zh).state.meta.name);
  const before = Store.load(en).events;
  for (const root of [en, zh]) Store.append(root, 'human', () => ({ op: 'note', target: 'S1', text: 'extra' }));
  openDemo(dir, 'en');
  assert.deepEqual(Store.load(en).events, before);
  assert.equal(Store.load(zh).events.length, before.length + 1);
  assert.ok(!fs.existsSync(path.join(dir, 'recent.json')));
});

test('desktop Mermaid export matches CLI markdown and refuses inactive projects', t => {
  const root = openDemo(home(t), 'en');
  assert.equal(exportMermaid(root, null), null);
  assert.equal(exportMermaid(root + '/other', { root }), null);
  const chart = exportMermaid(root, { root });
  assert.equal(chart, commands.export(root, 'human', { markdown: true }));
  assert.match(chart, /^```mermaid\nflowchart TD\n[\s\S]+\n```$/);
  assert.match(chart, /D1_A --> S3/);
  assert.match(chart, /S2 --> S3/);
  assert.notEqual(exportMermaid(root, { root }, 'zh'), exportMermaid(root, { root }, 'en'));
});
