'use strict';
const fs = require('node:fs');
const path = require('node:path');
const demo = require('../lib/demo');
const Store = require('../lib/store');

function openDemo(home, lang) {
  if (lang !== 'en' && lang !== 'zh') throw new Error('Invalid demo language');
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

function exportMermaid(root, current, lang) {
  if (!current || typeof root !== 'string' || root !== current.root) return null;
  const i18n = require('../lib/i18n');
  const previous = i18n.getLang();
  try {
    if (lang === 'en' || lang === 'zh') i18n.setLang(lang);
    return require('../lib/commands').commands.export(root, 'human', { markdown: true });
  } finally { i18n.setLang(previous); }
}

module.exports = { openDemo, exportMermaid };
