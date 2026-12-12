'use strict';
/*
 * File-backed store: <project>/.forkline/events.jsonl (append-only, one JSON event per line).
 * Safe for several agents writing at once: every write takes a short lock file,
 * re-reads the log, allocates ids, appends a single line, releases.
 */
const fs = require('fs');
const path = require('path');
const Model = require('./model');

const DIR = '.forkline';
const LOG = 'events.jsonl';

function findRoot(start) {
  let dir = path.resolve(start || process.cwd());
  for (;;) {
    if (fs.existsSync(path.join(dir, DIR, LOG))) return dir;
    const up = path.dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

function logPath(root) { return path.join(root, DIR, LOG); }

function readEvents(root) {
  const p = logPath(root);
  if (!fs.existsSync(p)) return { events: [], bad: 0, maxSeq: 0 };
  return Model.parseLog(fs.readFileSync(p, 'utf8'));
}

function load(root) {
  const { events, bad } = readEvents(root);
  return { events, bad, state: Model.reduce(events) };
}

function sleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

function withLock(root, fn) {
  const lock = path.join(root, DIR, '.lock');
  const deadline = Date.now() + 10000;
  let fd = null;
  while (fd === null) {
    try { fd = fs.openSync(lock, 'wx'); }
    catch (e) {
      // EEXIST: someone holds the lock. On Windows a lock file that is being deleted by its previous
      // owner reports EPERM / EACCES / EBUSY for a moment — that is contention too, not a failure.
      if (!['EEXIST', 'EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 10000) fs.unlinkSync(lock); } catch (_) {}
      if (Date.now() > deadline) throw new Error(require('./i18n').t('cli.locked'));
      sleep(15 + Math.random() * 40);
    }
  }
  try { return fn(); }
  finally {
    try { fs.closeSync(fd); } catch (_) {}
    try { fs.unlinkSync(lock); } catch (_) {}
  }
}

/**
 * Append one event. `build(state, events)` returns the event body (without seq/ts)
 * or throws an Error with a user-facing message.
 */
function append(root, agent, build) {
  return withLock(root, () => {
    const { events, maxSeq } = readEvents(root);
    const state = Model.reduce(events);
    const body = build(state, events);
    if (body === null) return null; // Another writer already recorded this source.
    const seq = (maxSeq || 0) + 1;
    const ev = Object.assign({ v: 1, seq, ts: new Date().toISOString(), agent: agent || 'unknown' }, body);
    const file = logPath(root);
    let prefix = '';
    try {
      const st = fs.statSync(file);
      if (st.size > 0) { // never glue two events onto one line if the file was edited by hand
        const fd = fs.openSync(file, 'r');
        const b = Buffer.alloc(1);
        fs.readSync(fd, b, 0, 1, st.size - 1);
        fs.closeSync(fd);
        if (b[0] !== 0x0a) prefix = '\n';
      }
    } catch (_) {}
    fs.appendFileSync(file, prefix + JSON.stringify(ev) + '\n', 'utf8');
    return ev;
  });
}

/**
 * .gitignore: the lock file is local state.
 * .gitattributes: git's built-in union merge keeps both sides' lines when two branches append events,
 * so the log never produces merge conflicts (seq is renumbered on read).
 */
function ensureGitFiles(root) {
  // add each line if it's missing, keeping anything the user put there
  const ensure = (name, lines) => {
    const f = path.join(root, DIR, name);
    const cur = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
    const have = new Set(cur.split(/\r?\n/).map((l) => l.trim()));
    const add = lines.filter((l) => !have.has(l));
    if (add.length) fs.writeFileSync(f, (cur && !cur.endsWith('\n') ? cur + '\n' : cur) + add.join('\n') + '\n', 'utf8');
  };
  ensure('.gitignore', ['.lock', 'history.json']); // history.json: per-machine import cursors
  ensure('.gitattributes', ['events.jsonl merge=union text eol=lf']);
}

function init(dir, name, agent) {
  const root = path.resolve(dir);
  fs.mkdirSync(path.join(root, DIR), { recursive: true });
  const p = logPath(root);
  if (fs.existsSync(p) && fs.statSync(p).size > 0) { ensureGitFiles(root); return { root, created: false }; }
  fs.writeFileSync(p, '', 'utf8');
  append(root, agent || 'human', () => ({ op: 'init', name: name || path.basename(root) }));
  ensureGitFiles(root);
  return { root, created: true };
}

module.exports = { DIR, LOG, findRoot, logPath, readEvents, load, append, init };
