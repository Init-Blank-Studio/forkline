'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const I = require('../lib/i18n');
const localized = require('../lib/locales');
const Demo = require('../app/demo-project');
const Store = require('../lib/store');
const vars = s => (s.match(/\{\w+\}/g) || []).sort();

test('switch demo language without rewriting notes, links or real projects', t => {
  const home = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'forkline-tour-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const root = Demo.openDemo(home, 'zh');
  Store.append(root, 'human', () => ({ op: 'note', target: 'S1', text: 'keep me' }));
  const before = fs.readFileSync(Store.logPath(root), 'utf8');
  const samples = Demo.samplesFor(before);
  assert.equal(Demo.samplesFor(before.replace('Canvasly', 'External')), undefined);
  for (const lang of I.languages) {
    const graph = Demo.exportMermaid(root, { root }, lang, true);
    assert.ok(graph.includes(samples[lang][1].title));
    assert.match(graph, /S2 --> S3/);
    assert.ok(Demo.exportMermaid(root, { root }, lang).includes(samples.zh[1].title));
  }
  assert.equal(fs.readFileSync(Store.logPath(root), 'utf8'), before);
});

test('all guide animations stay within the package budget', () => {
  let bytes = 0;
  for (const name of ['move', 'select', 'pan', 'connect', 'detach', 'replay']) {
    const gif = fs.readFileSync(path.join(__dirname, '../app/renderer/guide', name + '.gif'));
    assert.equal(gif.subarray(0, 6).toString(), 'GIF89a');
    assert.ok(gif.includes('NETSCAPE2.0') && gif.length <= 350000);
    bytes += gif.length;
  }
  assert.ok(bytes <= 1500000);
});

test('locales are normalized but demo directory arguments must be exact language codes', () => {
  assert.equal(I.normalize('de_DE.UTF-8'), 'de');
  assert.equal(I.normalize('es-MX'), 'es');
  assert.equal(I.normalize('en-GB'), 'en');
  assert.equal(I.normalize('unknown'), 'en');
  for (const bad of ['__proto__', 'constructor', '../de', 'fr-FR', ['ja']]) assert.equal(I.supports(bad), false);
});

const src = fs.readFileSync(path.resolve(__dirname, '../lib/i18n.js'), 'utf8').split('    zh: {')[0];
const keys = [...src.matchAll(/'([\w.]+\.[\w.]+)':/g)].map(m => m[1]);
for (const [locale, messages] of Object.entries(localized)) {
  test(locale + ' has complete desktop strings, correct placeholders and localized demo', t => {
    for (const key of keys) {
      assert.ok(messages[key], key);
      assert.deepEqual(vars(messages[key]), vars(I.translate('en', key)), key);
    }
    const home = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'forkline-lang-'));
    t.after(() => fs.rmSync(home, { recursive: true, force: true }));
    const root = Demo.openDemo(home, locale);
    const { state } = Store.load(root);
    assert.equal(path.basename(root), 'demo-' + locale);
    assert.notEqual(state.nodes.get('S1').title, 'Scaffold the monorepo');
    assert.match(Demo.exportMermaid(root, { root }, locale), /S2 --> S3/);
    assert.ok(I.translate(locale, 'ui.setupPrompt').includes('/AGENT_SETUP.md'));
    assert.ok(I.translate(locale, 'prompt.revive', { id: 'D1.B' }).includes('forkline revive D1.B'));
  });
}
