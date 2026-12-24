'use strict';
const fs = require('node:fs');
const path = require('node:path');
const demo = require('../lib/demo');
const Store = require('../lib/store');
const i18n = require('../lib/i18n');

function openDemo(home, lang) {
  if (!i18n.supports(lang)) throw new Error('Invalid demo language');
  const root = path.join(home, 'demo-' + lang);
  // Never follow a redirected directory or overwrite a linked file during reset.
  for (const dir of [root, path.dirname(Store.logPath(root))]) {
    fs.mkdirSync(dir, { recursive: true });
    if (!fs.lstatSync(dir).isDirectory()) throw new Error('Invalid demo directory');
  }
  const log = fs.lstatSync(Store.logPath(root), { throwIfNoEntry: false });
  if (log && (!log.isFile() || log.nlink !== 1)) throw new Error('Invalid demo log');
  demo.create(root, lang);
  // Show the parallel design and rendering work converging in the desktop tour.
  Store.append(root, 'human', (_, events) => ({
    op: 'relink', ts: events.at(-1).ts,
    links: [{ target: 'S3', from: 'D1.A', after: ['D1.A', 'S2'] }]
  }));
  return fs.realpathSync.native(root);
}

function samplesFor(text) {
  const samples = Object.fromEntries(i18n.languages.map(l => [l, demo.events(l)]));
  // Only replace an exact, unedited seed in a session-owned demo.
  return Object.values(samples).some(events => text.startsWith(events.map(e => JSON.stringify(e)).join('\n') + '\n'))
    ? samples : undefined;
}

function resolveExportState(root, current, lang, isDemo) {
  if (!current || typeof root !== 'string' || root !== current.root) return null;
  if (i18n.supports(lang)) i18n.setLang(lang);
  if (isDemo) {
    const text = fs.readFileSync(Store.logPath(root), 'utf8');
    const sample = samplesFor(text)?.[i18n.getLang()];
    const model = require('../lib/model');
    if (sample) return model.reduce(sample.concat(model.parseLog(text).events.slice(sample.length)));
  }
  return undefined;
}

function exportMermaid(root, current, lang, isDemo = false) {
  if (!current || typeof root !== 'string' || root !== current.root) return null;
  const previous = i18n.getLang();
  try {
    const state = resolveExportState(root, current, lang, isDemo);
    return require('../lib/commands').commands.export(root, 'human', { markdown: true }, state);
  } finally { i18n.setLang(previous); }
}

function exportBrief(root, current, lang, isDemo = false, focus = null) {
  if (!current || typeof root !== 'string' || root !== current.root) return null;
  const previous = i18n.getLang();
  try {
    const state = resolveExportState(root, current, lang, isDemo);
    return require('../lib/commands').commands.brief(root, 'human', { id: focus || undefined }, state);
  } finally { i18n.setLang(previous); }
}

module.exports = { openDemo, exportMermaid, exportBrief, samplesFor };
