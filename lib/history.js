'use strict';
/*
 * Reads past agent conversations about this project (Claude Code, Codex, Antigravity) so an agent can
 * backfill the decision map. Forkline only finds, filters and excerpts; the agent does the understanding
 * and records decisions with their original time (`--at`) and source (`--source`).
 *
 * A session belongs to the project when
 *   • its working directory is inside the project ("cwd" match), or
 *   • it mentions the project's absolute path many times ("mentions" match) — desktop apps often run each
 *     chat in its own scratch folder and reach the project through absolute paths.
 * Full-text scans are cached per file (size + mtime) in .forkline/history.json, which is per-machine
 * and git-ignored. Everything stays local; excerpts are redacted for common secret formats.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = () => process.env.FORKLINE_HOME || os.homedir();
const STATE_FILE = 'history.json';
const WIN = process.platform === 'win32';
const MENTION_THRESHOLD = 25;

// ───────────── paths ─────────────
function normPath(p) {
  if (!p) return '';
  let s = String(p);
  if (s.startsWith('file://')) { try { s = decodeURIComponent(s.slice(7)).replace(/^\/(?=[A-Za-z]:)/, ''); } catch (_) {} }
  s = s.replace(/\\/g, '/').replace(/\/+$/, '');
  if (/^[a-zA-Z]:/.test(s) || WIN) s = s.toLowerCase();
  return s;
}
const within = (child, root) => { const c = normPath(child), r = normPath(root); return !!c && (c === r || c.startsWith(r + '/')); };
/** A path and the path it really points to (symlinks, macOS /var → /private/var, NTFS junctions). */
function variants(p) {
  const out = [p];
  try { const real = fs.realpathSync.native(p); if (normPath(real) !== normPath(p)) out.push(real); } catch (_) {}
  // macOS exposes /var, /tmp and /etc as symlinks into /private — transcripts may use either spelling
  for (const x of [...out]) {
    const m = /^\/private(\/(?:var|tmp|etc)(?:\/.*)?)$/.exec(x);
    if (m && !out.includes(m[1])) out.push(m[1]);
  }
  return out;
}
const withinAny = (child, roots) => {
  if (!child) return false;
  const kids = /^file:/.test(child) ? [child] : variants(child);
  return kids.some((c) => roots.some((r) => within(c, r)));
};

/** Byte patterns (lowercase) under which a path shows up inside a JSONL transcript. */
function mentionPatterns(roots) {
  const out = new Set();
  for (const r of roots) {
    const fwd = normPath(r).toLowerCase();
    if (fwd.length < 4) continue;
    out.add(fwd);                                   // d:/jianxia
    out.add(fwd.replace(/\//g, '\\\\'));            // d:\\jianxia  (JSON-escaped backslashes)
    out.add(fwd.replace(/^([a-z]):/, '$1%3a'));     // d%3a/jianxia (file URIs)
  }
  return [...out];
}

function walk(dir, out = [], depth = 0) {
  let list = [];
  try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return out; }
  for (const d of list) {
    const p = path.join(dir, d.name);
    if (d.isDirectory() && depth < 6) walk(p, out, depth + 1);
    else if (d.isFile() && d.name.endsWith('.jsonl')) out.push(p);
  }
  return out;
}

const statOf = (f) => { try { const s = fs.statSync(f); return { size: s.size, mtime: Math.round(s.mtimeMs) }; } catch (_) { return null; } };

/** Synchronous, chunked line reader — transcripts can be far larger than a JS string allows. */
function eachLine(file, fn, { maxBytes = Infinity } = {}) {
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch (_) { return; }
  const buf = Buffer.alloc(Math.max(65536, Math.min(4 * 1024 * 1024, maxBytes)));
  let rest = Buffer.alloc(0), pos = 0, stop = false;
  try {
    while (!stop && pos < maxBytes) {
      const n = fs.readSync(fd, buf, 0, buf.length, pos);
      if (n <= 0) break;
      pos += n;
      let data = Buffer.concat([rest, buf.subarray(0, n)]);
      let start = 0, nl;
      while ((nl = data.indexOf(10, start)) >= 0) {
        if (fn(data.toString('utf8', start, nl)) === false) { stop = true; break; }
        start = nl + 1;
      }
      rest = Buffer.from(data.subarray(start));
    }
    if (!stop && rest.length) fn(rest.toString('utf8'));
  } finally { fs.closeSync(fd); }
}

function firstJson(file, pred, maxBytes = 262144) {
  let found = null;
  eachLine(file, (line) => {
    if (!line.trim()) return;
    let o; try { o = JSON.parse(line); } catch (_) { return; }
    if (pred(o)) { found = o; return false; }
  }, { maxBytes });
  return found;
}

const MAX_PARSE_LINE = 512 * 1024;
const SAMPLE_THRESHOLD = 16 * 1024 * 1024;
const SAMPLE_CHUNK = 8 * 1024 * 1024;

/** Parses ISO dates or relative durations ("24h", "7d", "2w") into epoch ms. */
function parseSince(val) {
  if (!val) return null;
  const s = String(val).trim();
  const rel = /^(\d+(?:\.\d+)?)\s*([hdw])$/i.exec(s);
  if (rel) {
    const unit = rel[2].toLowerCase();
    const mult = unit === 'h' ? 3600000 : unit === 'd' ? 86400000 : 7 * 86400000;
    return Date.now() - Number(rel[1]) * mult;
  }
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

/** Counts pattern occurrences, stopping once `cap` is reached. Files >16MB sample head+tail (8MB each). */
function countMentions(file, pats, cap) {
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch (_) { return 0; }
  const bufSize = 1024 * 1024;
  const buf = Buffer.alloc(bufSize), keep = Math.max(...pats.map((p) => p.length), 1);
  let n = 0;
  const scanRange = (start, end) => {
    let pos = start, tail = '';
    while (pos < end && n < cap) {
      const toRead = Math.min(bufSize, end - pos);
      const r = fs.readSync(fd, buf, 0, toRead, pos);
      if (r <= 0) break;
      pos += r;
      const s = tail + buf.toString('latin1', 0, r).toLowerCase();
      for (const p of pats) { let i = s.indexOf(p); while (i >= 0) { if (i + p.length > tail.length) n++; i = s.indexOf(p, i + 1); } }
      tail = s.slice(-keep);
    }
  };
  try {
    const size = fs.fstatSync(fd).size;
    if (size > SAMPLE_THRESHOLD) {
      scanRange(0, SAMPLE_CHUNK);
      if (n < cap) scanRange(size - SAMPLE_CHUNK, size);
    } else {
      scanRange(0, size);
    }
  } finally { fs.closeSync(fd); }
  return n;
}

/** Reads cwd and customTitle from a Claude JSONL header in a single file open. */
function claudeHeader(file, maxBytes = 262144) {
  let cwd = null, title = '';
  eachLine(file, (line) => {
    if (!line.trim() || line.length > MAX_PARSE_LINE) return;
    if (cwd && title) return false;
    if ((!cwd && line.indexOf('"cwd"') < 0) && (title || line.indexOf('custom-title') < 0)) return;
    let o; try { o = JSON.parse(line); } catch (_) { return; }
    if (!cwd && o.cwd) cwd = o.cwd;
    if (!title && o.type === 'custom-title' && o.customTitle) title = o.customTitle;
    if (cwd && title) return false;
  }, { maxBytes });
  return { cwd, title };
}

// ───────────── text cleanup ─────────────
const NOISE_TAGS = /<(system-reminder|environment_context|user_instructions|permissions[^>]*|INSTRUCTIONS|local-command-[a-z]+|command-[a-z]+|ide_[a-z_]+|turn_aborted|user_shell_command)>[\s\S]*?<\/\1>/g;
function clean(text) {
  return String(text || '').replace(NOISE_TAGS, ' ').replace(/<\/?pasted_content[^>]*>/g, '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim();
}
function looksInjected(text) {
  return /^(# AGENTS\.md|<environment_context|<user_instructions|<INSTRUCTIONS|Caveat: The messages below|\[Request interrupted)/.test(text);
}

const SECRETS = [
  /\b(sk-ant-[A-Za-z0-9_-]{16,}|sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|xox[abprs]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{8,})/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g
];
function redact(text) {
  let s = text;
  for (const re of SECRETS) s = s.replace(re, '[redacted]');
  return s.replace(/((?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key)\s*[:=]\s*)["']?[^\s"',;]{6,}/gi, '$1[redacted]');
}

// ───────────── matching (cwd or mentions, cached) ─────────────
function matchFile(ctx, file, cwds) {
  const stat = statOf(file);
  if (!stat) return null;
  if (cwds.some((d) => withinAny(d, ctx.roots))) return { stat, match: 'cwd' };
  const c = ctx.cache[file];
  if (c && c.size === stat.size && c.mtime === stat.mtime) return c.n >= MENTION_THRESHOLD ? { stat, match: 'mentions' } : null;
  if (!ctx.scan) { ctx.unscanned++; return null; }
  const n = countMentions(file, ctx.pats, MENTION_THRESHOLD);
  ctx.cache[file] = { size: stat.size, mtime: stat.mtime, n };
  ctx.dirty = true;
  return n >= MENTION_THRESHOLD ? { stat, match: 'mentions' } : null;
}

// ───────────── sources ─────────────
const sources = {
  claude: {
    sessions(ctx) {
      const base = path.join(HOME(), '.claude', 'projects');
      const out = [];
      let dirs = [];
      try { dirs = fs.readdirSync(base); } catch (_) { return out; }
      for (const d of dirs) {
        let files = [];
        try { files = fs.readdirSync(path.join(base, d)).filter((f) => f.endsWith('.jsonl')); } catch (_) { continue; }
        for (const f of files) {
          const file = path.join(base, d, f);
          const { cwd, title } = claudeHeader(file);
          const m = matchFile(ctx, file, cwd ? [cwd] : []);
          if (m) out.push({ source: 'claude', id: f.replace(/\.jsonl$/, ''), file, title, ...m });
        }
      }
      return out;
    },
    messages(s) {
      const msgs = [];
      eachLine(s.file, (line) => {
        if (line.length > MAX_PARSE_LINE) return;
        if (line.indexOf('"type":"user"') < 0 && line.indexOf('"type":"assistant"') < 0) return;
        let o; try { o = JSON.parse(line); } catch (_) { return; }
        if ((o.type !== 'user' && o.type !== 'assistant') || o.isSidechain || o.isMeta || !o.message) return;
        const c = o.message.content;
        let t = '';
        if (typeof c === 'string') t = c;
        else if (Array.isArray(c)) {
          if (c.some((x) => x.type === 'tool_result')) return;
          t = c.filter((x) => x.type === 'text').map((x) => x.text).join('\n');
        }
        t = clean(t);
        if (!t || looksInjected(t)) return;
        const last = msgs[msgs.length - 1];
        if (last && o.type === 'assistant' && last.role === 'assistant') { last.text += '\n' + t; last.ts = o.timestamp || last.ts; return; }
        msgs.push({ role: o.type, ts: o.timestamp, text: t });
      });
      return msgs;
    }
  },

  codex: {
    sessions(ctx) {
      const base = path.join(HOME(), '.codex');
      const out = [];
      for (const file of [...walk(path.join(base, 'sessions')), ...walk(path.join(base, 'archived_sessions'))]) {
        const meta = firstJson(file, (o) => o.type === 'session_meta');
        if (!meta) continue;
        const p = meta.payload || {};
        const m = matchFile(ctx, file, [p.cwd, ...(p.runtime_workspace_roots || [])].filter(Boolean));
        if (m) out.push({ source: 'codex', id: String(p.id || p.session_id || path.basename(file, '.jsonl')), file, title: '', ...m });
      }
      return out;
    },
    messages(s) {
      const msgs = [];
      eachLine(s.file, (line) => {
        if (line.length > MAX_PARSE_LINE) return;
        if (line.indexOf('"response_item"') < 0 || line.indexOf('"message"') < 0) return;
        let o; try { o = JSON.parse(line); } catch (_) { return; }
        const p = o.payload;
        if (o.type !== 'response_item' || !p || p.type !== 'message' || (p.role !== 'user' && p.role !== 'assistant')) return;
        const t = clean((p.content || []).map((x) => x.text || '').join('\n'));
        if (!t || looksInjected(t)) return;
        msgs.push({ role: p.role, ts: o.timestamp, text: t });
      });
      return msgs;
    }
  },

  antigravity: {
    // Experimental: Antigravity keeps a plain-text search index next to its (protobuf) conversations.
    db(folder = 'antigravity') {
      let sqlite;
      try { sqlite = require('node:sqlite'); } catch (_) { return null; } // Node >= 22.5
      const file = path.join(HOME(), '.gemini', folder, 'conversation_summaries.db');
      if (!fs.existsSync(file)) return null;
      try { return new sqlite.DatabaseSync(file, { readOnly: true }); } catch (_) { return null; }
    },
    sessions(ctx) {
      const found = new Map();
      for (const folder of ['antigravity', 'antigravity-cli']) {
        for (const s of this.list(ctx, folder)) if (!found.has(s.id)) found.set(s.id, s);
      }
      return [...found.values()];
    },
    list(ctx, folder) {
      const db = this.db(folder);
      if (!db) return [];
      const out = [];
      try {
        const summary = !db.prepare("SELECT name FROM sqlite_master WHERE name='conversations_fts'").get();
        for (const r of db.prepare('SELECT conversation_id, title, workspace_uris, last_modified_time FROM conversation_summaries').all()) {
          let uris = [];
          try { uris = JSON.parse(r.workspace_uris || '[]'); } catch (_) {}
          if (!uris.some((u) => withinAny(u, ctx.roots))) continue;
          const mtime = Date.parse(String(r.last_modified_time).replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1')) || 0;
          out.push({ source: 'antigravity', folder, summary, id: r.conversation_id, title: r.title || '', file: null, stat: { size: 0, mtime }, match: 'cwd' });
        }
      } catch (_) {} finally { db.close(); }
      return out;
    },
    messages(s) {
      const db = this.db(s.folder);
      if (!db) return [];
      const msgs = [];
      const fallback = new Date(s.stat.mtime || Date.now()).toISOString();
      try {
        if (s.summary) {
          const row = db.prepare('SELECT preview FROM conversation_summaries WHERE conversation_id = ?').get(s.id);
          const text = clean(row?.preview);
          return text ? [{ role: 'user', ts: fallback, text: '[Summary only] ' + text }] : [];
        }
        const rows = db.prepare('SELECT chunk_index, last_step_created_at, user_body, agent_body FROM conversations_fts WHERE conversation_id = ? ORDER BY chunk_index').all(s.id);
        for (const r of rows) {
          let t = Number(r.last_step_created_at);
          t = t > 1e12 ? t : t > 1e9 ? t * 1000 : NaN; // ms or s; otherwise unknown
          const ts = Number.isFinite(t) ? new Date(t).toISOString() : fallback;
          const u = clean(r.user_body), a = clean(r.agent_body);
          if (u) msgs.push({ role: 'user', ts, text: u });
          if (a) msgs.push({ role: 'assistant', ts, text: a });
        }
      } catch (_) {} finally { db.close(); }
      return msgs;
    }
  }
};

// ───────────── relevance filter ─────────────
const OPTION_LINE = /^\s*(?:[-*>#]+\s*)?(?:\*\*)?(?:(?:方案|选项|路线|思路|做法|Option|Approach|Plan|Alternative|Path)\s*[A-Z一二三四五1-9]|[A-E][.:、)）]\s|[1-5][.)、]\s)/im;
const DECISION_WORDS = /方案|取舍|权衡|推荐|建议|选择|对比|优缺点|trade-?offs?|option|approach|alternative|recommend|pros and cons|versus|\bvs\.?\b/i;
const FAILURE_WORDS = /失败|行不通|走不通|不可行|回退|回滚|放弃|废弃|撤销|根因|踩坑|doesn'?t work|did not work|failed|fails|revert|roll ?back|abandon|dead end|root cause|won'?t work/i;

function relevant(m) {
  if (m.role === 'user') return true; // user turns carry the choices; they are short
  const optionLines = m.text.split('\n').filter((l) => OPTION_LINE.test(l)).length;
  return (optionLines >= 2 && DECISION_WORDS.test(m.text)) || FAILURE_WORDS.test(m.text);
}

function excerpt(m) {
  const max = m.role === 'user' ? 600 : 1800;
  let t = m.text;
  if (t.length > max && m.role === 'assistant') {
    // keep the lines that carry options / failures plus a little context
    const lines = t.split('\n'), keep = new Set();
    lines.forEach((l, i) => { if (OPTION_LINE.test(l) || FAILURE_WORDS.test(l) || DECISION_WORDS.test(l)) for (let k = i - 1; k <= i + 2; k++) if (k >= 0 && k < lines.length) keep.add(k); });
    const picked = [...keep].sort((a, b) => a - b).map((i) => lines[i]);
    if (picked.length) t = lines.slice(0, 2).concat(['…'], picked).join('\n');
  }
  if (t.length > max) t = t.slice(0, max) + '…';
  return redact(t);
}

// ───────────── state ─────────────
function statePath(root) { return path.join(root, '.forkline', STATE_FILE); }
function loadState(root) {
  let s = null;
  try { s = JSON.parse(fs.readFileSync(statePath(root), 'utf8')); } catch (_) {}
  s = s && typeof s === 'object' ? s : {};
  return Object.assign({ v: 1, sessions: {}, scan: {}, aliases: [] }, s);
}
function saveState(root, st) { fs.writeFileSync(statePath(root), JSON.stringify(st, null, 2) + '\n', 'utf8'); }

const keyOf = (s) => `${s.source}:${s.id}`;
const shortId = (id) => String(id).slice(0, 8);

function discover(root, { only, scan = true } = {}) {
  const st = loadState(root);
  const roots = [...new Set([root, ...(st.aliases || [])].flatMap(variants))];
  const ctx = { roots, pats: mentionPatterns(roots), cache: st.scan, scan, unscanned: 0, dirty: false };
  const out = [];
  for (const [name, src] of Object.entries(sources)) {
    if (only && !only.includes(name)) continue;
    try { out.push(...src.sessions(ctx)); } catch (_) {}
  }
  if (ctx.dirty) { st.scan = ctx.cache; saveState(root, st); }
  return { sessions: out, unscanned: ctx.unscanned, st };
}

const isPending = (st, s) => {
  const seen = st.sessions[keyOf(s)];
  return !seen || !s.stat || s.stat.size !== seen.size || s.stat.mtime !== seen.mtime;
};

/** Sessions with conversation not reviewed yet. `scan: false` never reads whole files (fast, for resume). */
function pending(root, opts = {}) {
  const { sessions, unscanned, st } = discover(root, opts);
  const list = sessions.filter((s) => isPending(st, s));
  const by = {};
  list.forEach((s) => { by[s.source] = (by[s.source] || 0) + 1; });
  const changed = list.filter((s) => st.sessions[keyOf(s)]?.size !== undefined).length;
  return { sessions: list, bySource: by, changed, unscanned, total: sessions.length };
}

/**
 * Next batch of excerpts, oldest sessions first so the map is rebuilt in chronological order.
 * Returns { sections: [{ session, items }], token, remaining }; pass `token` to ack() once recorded.
 */
function nextBatch(root, { budget = 12000, only, since, projectOnly = false, order = 'oldest' } = {}) {
  const { sessions, st } = discover(root, { only, scan: !projectOnly });
  const sinceMs = parseSince(since);
  const newest = order === 'newest';
  const todo = sessions
    .filter((s) => (!projectOnly || s.match === 'cwd') && isPending(st, s) && !(sinceMs && s.stat && s.stat.mtime && s.stat.mtime < sinceMs))
    .sort((a, b) => newest ? ((b.stat.mtime || 0) - (a.stat.mtime || 0)) : ((a.stat.mtime || 0) - (b.stat.mtime || 0)));

  const sections = [], acks = [];
  let used = 0, remaining = 0;
  for (const s of todo) {
    if (used >= budget) { remaining++; continue; }
    const msgs = sources[s.source].messages(s);
    if (projectOnly && !msgs.length) continue;
    const seen = st.sessions[keyOf(s)] || {};
    const afterT = seen.lastTs ? Date.parse(seen.lastTs) : -Infinity;
    const afterI = Number.isInteger(seen.lastIndex) ? seen.lastIndex : -1;
    // new = later than the cursor, or the same instant but further along (some stores share timestamps)
    const isFresh = (m, i) => {
      const t = Date.parse(m.ts);
      if (sinceMs && t < sinceMs) return false;
      if (!Number.isFinite(t) || !Number.isFinite(afterT)) return i > afterI;
      return t > afterT || (t === afterT && i > afterI);
    };
    const items = [];
    let lastTs = seen.lastTs || '', lastIndex = afterI, done = true;
    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      if (!isFresh(m, i)) continue;
      if (relevant(m) || (projectOnly && m.role === 'assistant' && /完成|已实现|已发布|已上线|已通过|已修复|\b(implemented|released|completed|fixed|shipped)\b/i.test(m.text))) {
        const text = excerpt(m);
        if (used && used + text.length + 60 > budget) { done = false; break; }
        items.push({ index: i, role: m.role, ts: m.ts, text });
        used += text.length + 60;
      }
      lastTs = m.ts || lastTs;
      lastIndex = i;
    }
    if (items.length) sections.push({ session: s, items });
    // a finished session also records size/mtime so it stops counting as pending
    if (done || lastIndex > afterI) acks.push(`${keyOf(s)}@${done ? `${s.stat.size}:${s.stat.mtime}` : ''}@${lastTs}@${lastIndex}`);
    if (!done) remaining++;
  }
  return { sections, token: acks.join(','), remaining };
}

function ack(root, token) {
  const st = loadState(root);
  let n = 0;
  for (const part of String(token || '').split(',')) {
    const m = /^([a-z]+:[^@]+)@([^@]*)@([^@]*)@(-?\d+)$/.exec(part.trim());
    if (!m) continue;
    const [, key, stat, lastTs, lastIndex] = m;
    const cur = st.sessions[key] || {};
    if (cur.lastTs && lastTs && (Date.parse(cur.lastTs) > Date.parse(lastTs) ||
        (cur.lastTs === lastTs && cur.lastIndex > +lastIndex))) continue;
    if (lastTs) cur.lastTs = lastTs;
    cur.lastIndex = +lastIndex;
    if (stat) { const [size, mtime] = stat.split(':').map(Number); cur.size = size; cur.mtime = mtime; }
    cur.reviewedAt = new Date().toISOString();
    st.sessions[key] = cur;
    n++;
  }
  saveState(root, st);
  return n;
}

/** Mark everything currently found as reviewed (the user chose not to import it). */
function skipAll(root, opts = {}) {
  const { sessions, st } = discover(root, opts);
  for (const s of sessions) st.sessions[keyOf(s)] = { lastTs: new Date().toISOString(), lastIndex: 1e9, size: s.stat.size, mtime: s.stat.mtime, skipped: true };
  saveState(root, st);
  return sessions.length;
}

function getAliases(root) {
  return loadState(root).aliases || [];
}

function addAlias(root, alias) {
  const st = loadState(root);
  const a = path.resolve(alias);
  if (!st.aliases.some((x) => normPath(x) === normPath(a))) st.aliases.push(a);
  st.scan = {}; // new patterns → rescan
  saveState(root, st);
  return st.aliases;
}

function removeAlias(root, alias) {
  const st = loadState(root);
  const target = normPath(path.resolve(alias));
  st.aliases = (st.aliases || []).filter((x) => normPath(x) !== target);
  st.scan = {};
  saveState(root, st);
  return st.aliases;
}

function uriToPath(u) {
  if (!u) return '';
  let s = String(u);
  if (s.startsWith('file://')) {
    try { s = decodeURIComponent(s.slice(7)).replace(/^\/(?=[A-Za-z]:)/, ''); } catch (_) {}
  }
  return s;
}

/** Fast header-only scan listing existing local directories seen in agent histories. */
function discoverWorkspaces({ limit = 8 } = {}) {
  const map = new Map();
  const add = (raw, agent, mtime) => {
    if (!raw) return;
    const p = uriToPath(raw);
    if (!p || !path.isAbsolute(p)) return;
    let resolved;
    try {
      if (!fs.existsSync(p) || !fs.statSync(p).isDirectory()) return;
      resolved = fs.realpathSync.native(p);
    } catch (_) { return; }
    const k = normPath(resolved);
    let entry = map.get(k);
    if (!entry) {
      entry = {
        dir: resolved,
        name: path.basename(resolved) || resolved,
        count: 0,
        agents: new Set(),
        mtime: 0,
        hasForkline: fs.existsSync(path.join(resolved, '.forkline', 'events.jsonl'))
      };
      map.set(k, entry);
    }
    entry.count++;
    entry.agents.add(agent);
    if (mtime > entry.mtime) entry.mtime = mtime;
  };

  // Claude Code headers
  try {
    const base = path.join(HOME(), '.claude', 'projects');
    for (const d of fs.readdirSync(base)) {
      let files = [];
      try { files = fs.readdirSync(path.join(base, d)).filter((f) => f.endsWith('.jsonl')); } catch (_) { continue; }
      for (const f of files) {
        const file = path.join(base, d, f);
        const st = statOf(file);
        const { cwd } = claudeHeader(file);
        if (cwd) add(cwd, 'claude', st ? st.mtime : 0);
      }
    }
  } catch (_) {}

  // Codex session_meta headers
  try {
    const base = path.join(HOME(), '.codex');
    for (const file of [...walk(path.join(base, 'sessions')), ...walk(path.join(base, 'archived_sessions'))]) {
      const meta = firstJson(file, (o) => o.type === 'session_meta');
      if (!meta || !meta.payload) continue;
      const st = statOf(file);
      const cwds = [meta.payload.cwd, ...(meta.payload.runtime_workspace_roots || [])].filter(Boolean);
      for (const c of new Set(cwds)) add(c, 'codex', st ? st.mtime : 0);
    }
  } catch (_) {}

  // Antigravity SQLite summaries (optional on Node < 22.5)
  for (const folder of ['antigravity', 'antigravity-cli']) {
    let db;
    try {
      db = sources.antigravity.db(folder);
      if (!db) continue;
      for (const r of db.prepare('SELECT workspace_uris, last_modified_time FROM conversation_summaries').all()) {
        let uris = [];
        try { uris = JSON.parse(r.workspace_uris || '[]'); } catch (_) {}
        const mtime = Date.parse(String(r.last_modified_time).replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1')) || 0;
        for (const u of uris) add(u, 'antigravity', mtime);
      }
    } catch (_) {} finally { try { db?.close(); } catch (_) {} }
  }

  return [...map.values()]
    .sort((a, b) => b.mtime - a.mtime || b.count - a.count)
    .slice(0, limit)
    .map((e) => ({ dir: e.dir, name: e.name, count: e.count, agents: [...e.agents], mtime: e.mtime, hasForkline: e.hasForkline }));
}

module.exports = { discover, pending, nextBatch, ack, skipAll, getAliases, addAlias, removeAlias, discoverWorkspaces, keyOf, shortId, normPath, within, redact, relevant, mentionPatterns, countMentions, parseSince, sources, MENTION_THRESHOLD };
