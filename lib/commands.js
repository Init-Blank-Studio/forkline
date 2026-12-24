'use strict';
/*
 * Command layer shared by the CLI and the MCP server.
 * Every command takes a plain object and returns text; user errors are thrown as Error.
 */
const Model = require('./model');
const Store = require('./store');
const { t, status: L } = require('./i18n');

const str = (v) => (typeof v === 'string' ? v : v == null || v === true ? '' : String(v));

function fail(key, vars) { const e = new Error(t(key, vars)); e.user = true; throw e; }

function requireNode(state, id, types) {
  const n = state.nodes.get(String(id || ''));
  if (!n) fail('cli.notFound', { id });
  if (types && !types.includes(n.type)) fail('cli.wrongType', { id, type: t('type.' + n.type), types: types.map((x) => t('type.' + x)).join('/') });
  return n;
}

function resolveAfter(state, after) {
  if (after === 'none' || after === 'root') return null;
  if (after) { requireNode(state, after); return String(after); }
  return Model.defaultAnchor(state);
}

/** "A: title :: details" → { key, title, detail } */
function parseOption(s) {
  if (s && typeof s === 'object') return { key: s.key ? String(s.key).toUpperCase().slice(0, 1) : null, title: str(s.title).trim(), detail: str(s.detail).trim() };
  let text = str(s).trim(), key = null;
  const m = /^([A-Za-z])\s*[:：.、)]\s*/.exec(text);
  if (m) { key = m[1].toUpperCase(); text = text.slice(m[0].length); }
  const [title, ...rest] = text.split('::');
  return { key, title: title.trim(), detail: rest.join('::').trim() };
}

function normalizeOptions(list) {
  const used = new Set();
  return (list || []).map(parseOption).filter((o) => o.title).map((o) => {
    let key = o.key && !used.has(o.key) ? o.key : null;
    for (let c = 65; !key; c++) { const k = String.fromCharCode(c); if (!used.has(k)) key = k; }
    used.add(key);
    return Object.assign(o, { key });
  });
}

// ───────────── text rendering ─────────────
const MARK = { chosen: '✓', proposed: '○', parked: '⏸', rejected: '✕', failed: '✗', active: '▶', done: '●', blocked: '■', open: '◆', resolved: '◆' };

function whyOf(n) {
  if (n.reasons && n.reasons.length > 1) return n.reasons.map((r) => r.why).join(' · ');
  if (n.why) return n.why;
  return n.type === 'option' && n.status === 'parked' ? t('parked.default') : '';
}

function revisitTag(n) {
  const days = Model.staleDays(n);
  const parts = [];
  if (days) parts.push(t('cli.staleDays', { n: days }));
  if (n.revisit) parts.push(t('cli.revisitInline', { text: n.revisit }));
  return parts.length ? ' [' + parts.join(' · ') + ']' : '';
}

function line(n) {
  const st = n.status ? `[${L(n.status)}]` : '';
  const who = n.createdBy ? ` (${n.createdBy})` : '';
  if (n.type === 'option') {
    const why = n.status !== 'proposed' && whyOf(n) ? ` — ${whyOf(n)}` : '';
    return `${MARK[n.status] || '○'} ${n.id} ${n.title} ${st}${why}`;
  }
  return `${MARK[n.status] || '·'} ${n.id} ${n.title} ${st}${who}`;
}

function renderTree(state) {
  const headings = Model.headings(state);
  const out = [];
  const walk = (id, prefix, isLast, isRoot) => {
    const n = state.nodes.get(id);
    out.push(prefix + (isRoot ? '' : isLast ? '└─ ' : '├─ ') + line(n) + (headings.has(id) ? '   ◀ HEADING' : ''));
    const p = prefix + (isRoot ? '' : isLast ? '   ' : '│  ');
    const kids = [...(n.type === 'decision' ? n.options : []), ...(state.children.get(id) || [])];
    kids.forEach((k, i) => {
      const child = state.nodes.get(k);
      if (child.parents && child.after !== id) out.push(p + (i === kids.length - 1 ? '└─ ' : '├─ ') + '↪ ' + k);
      else walk(k, p, i === kids.length - 1, false);
    });
  };
  state.roots.forEach((r) => walk(r, '', true, true));
  return out.join('\n') || t('cli.empty');
}

function indent(s) { return '    ' + s.replace(/\n/g, '\n    '); }

function renderContext(state, id) {
  const n = requireNode(state, id);
  const out = [`# ${n.id} ${n.title}`, t('cli.ctx.meta', { type: t('type.' + n.type), status: L(n.status) || '-', agent: n.createdBy, time: n.createdAt })];
  if (n.detail) out.push('', n.detail);
  if (n.reasons && n.reasons.length > 1) {
    out.push('', t('cli.ctx.reasons'));
    n.reasons.forEach((r) => out.push(`- [${r.agent}] ${r.why}`));
  } else if (whyOf(n)) out.push('', t('cli.ctx.why', { why: whyOf(n) }));
  const stale = Model.staleDays(n);
  if (n.revisit || stale) {
    const bits = [n.revisit && t('cli.ctx.revisit', { text: n.revisit }), stale && t('cli.ctx.stale', { n: stale })].filter(Boolean);
    out.push('', bits.join(' · '));
  }
  if (n.refs && n.refs.length) out.push('', t('cli.ctx.refs'), ...n.refs.map((r) => '- ' + r));
  out.push('', t('cli.ctx.lineage'));
  Model.lineage(state, n.id).forEach((x, i) => out.push('  '.repeat(i) + line(state.nodes.get(x))));
  const listOptions = (ids) => ids.forEach((o) => { const x = state.nodes.get(o); out.push(line(x)); if (x.detail) out.push(indent(x.detail)); });
  if (n.type === 'option') {
    const d = state.nodes.get(n.decision);
    out.push('', t('cli.ctx.siblings', { id: d.id, title: d.title }));
    if (d.detail) out.push(t('cli.ctx.context', { text: d.detail }));
    listOptions(d.options.filter((o) => o !== n.id));
  }
  if (n.type === 'decision') { out.push('', t('cli.ctx.options')); listOptions(n.options); }
  const kids = state.children.get(n.id) || [];
  if (kids.length) { out.push('', t('cli.ctx.next')); kids.forEach((k) => out.push(line(state.nodes.get(k)))); }
  if (n.notes.length) { out.push('', t('cli.ctx.notes')); n.notes.forEach((x) => out.push(`- [${x.agent}] ${x.text}`)); }
  return out.join('\n');
}

function renderBrief(state, opts = {}) {
  const focus = opts.focus && state.nodes.has(String(opts.focus)) ? String(opts.focus) : null;
  let scope = null;
  if (focus) {
    scope = new Set(Model.lineage(state, focus));
    for (const id of [...scope]) {
      const n = state.nodes.get(id);
      if (!n) continue;
      if (n.type === 'decision') for (const o of n.options) scope.add(o);
      if (n.type === 'option' && state.nodes.has(n.decision)) {
        scope.add(n.decision);
        for (const o of state.nodes.get(n.decision).options) scope.add(o);
      }
    }
  }
  const inScope = (n) => !scope || scope.has(n.id);
  const all = [...state.nodes.values()].filter(inScope);
  const decisions = all.filter((n) => n.type === 'decision');
  const steps = all.filter((n) => n.type === 'step');
  const parkedOpts = all.filter((n) => n.type === 'option' && n.status === 'parked');
  const failedNodes = all.filter((n) => n.status === 'failed');
  const today = new Date().toISOString().slice(0, 10);
  const name = state.meta.name || 'Forkline';

  const out = [`# ${name} — ${t('brief.title')}`];
  if (focus) {
    const fn = state.nodes.get(focus);
    out.push('', `_${t('brief.branchOf', { id: fn.id, title: fn.title })}_`);
  }
  out.push('', `> ${t('brief.summary', { date: today, d: decisions.length, s: steps.length, p: parkedOpts.length, f: failedNodes.length })}`);

  const allHeadings = [...Model.headings(state)];
  const tips = focus ? [focus] : allHeadings;
  if (tips.length) {
    out.push('', `## ${t('brief.route')}`);
    for (const tip of tips) {
      const chain = Model.lineage(state, tip).map((id) => {
        const n = state.nodes.get(id);
        return n ? `\`${n.id}\` (${n.title})` : `\`${id}\``;
      });
      const tn = state.nodes.get(tip);
      const stLbl = tn?.status ? ` _[${L(tn.status)}]_` : '';
      out.push(`- ${chain.join(' → ')}${stLbl}`);
    }
  }

  if (decisions.length) {
    out.push('', `## ${t('brief.decisions')}`);
    for (const d of decisions) {
      out.push('', `### ${d.id} · ${d.title}`);
      if (d.detail) out.push('', d.detail);
      const optsList = d.options.map((o) => state.nodes.get(o)).filter(Boolean);
      const chosen = optsList.find((o) => o.status === 'chosen');
      out.push('');
      if (chosen) {
        const why = whyOf(chosen);
        const detail = chosen.detail ? ` — ${chosen.detail}` : '';
        out.push(`- **${t('brief.chosen')}**: **${chosen.key} · ${chosen.title}**${why ? ` (${why})` : ''}${detail}`);
      } else {
        out.push(`- **${t('brief.chosen')}**: _${t('brief.open')}_`);
      }
      const rest = optsList.filter((o) => o !== chosen);
      if (rest.length) {
        out.push(`- **${t('brief.notTaken')}**:`);
        for (const o of rest) {
          const why = o.status !== 'proposed' ? whyOf(o) : '';
          const parts = [`\`${o.key}\` **${o.title}** _[${L(o.status)}]_`];
          if (why) parts.push(`— ${why}`);
          else if (o.detail) parts.push(`— ${o.detail}`);
          if (o.revisit) parts.push(`_(${t('brief.revisit', { text: o.revisit })})_`);
          out.push(`  - ${parts.join(' ')}`);
        }
      }
    }
  }

  const notes = [];
  for (const n of all) {
    for (const x of (n.notes || [])) notes.push({ id: n.id, agent: x.agent, text: x.text });
  }
  if (failedNodes.length || notes.length) {
    out.push('', `## ${t('brief.pitfalls')}`);
    for (const n of failedNodes) {
      const why = whyOf(n) || n.detail || '';
      out.push(`- ✗ \`${n.id}\` **${n.title}**${why ? ` — ${why}` : ''}`);
    }
    for (const x of notes) {
      out.push(`- ✎ \`${x.id}\` (${x.agent}): ${x.text}`);
    }
  }

  const openOrBlocked = all.filter((n) => (n.type === 'decision' && n.status === 'open') || (n.type === 'step' && (n.status === 'blocked' || n.status === 'active')));
  if (openOrBlocked.length) {
    out.push('', `## ${t('brief.openBlocked')}`);
    for (const n of openOrBlocked) {
      const detail = n.detail ? ` — ${n.detail}` : '';
      out.push(`- \`${n.id}\` **${n.title}** _[${L(n.status)}]_` + detail);
    }
  }

  out.push('', '---', `_${t('brief.footer')}_`);
  return out.join('\n');
}

// ───────────── input helpers ─────────────
const write = (root, agent, build) => Store.append(root, agent, build);

/** File paths / commit hashes / URLs that anchor a node to the code. */
function refsOf(a) {
  const list = Array.isArray(a.refs) ? a.refs : a.refs ? [a.refs] : [];
  return list.map((r) => str(r).trim()).filter(Boolean).slice(0, 20);
}
const withRefs = (body, a) => { const r = refsOf(a); if (r.length) body.refs = r; return body; };

/** Imported history: when it really happened and where it came from. */
function stamp(body, a) {
  if (a.at) {
    const t = Date.parse(str(a.at));
    if (!Number.isFinite(t)) fail('cli.badTime', { at: a.at });
    body.at = new Date(t).toISOString();
  }
  const src = str(a.source).trim().slice(0, 160);
  if (src) body.source = src;
  return withRefs(body, a);
}
/** New nodes attach after the agent's active branch tip (or HEAD) — or, for imported history, after whatever existed at that time. */
function anchor(state, a, agent) {
  if (a.after) return resolveAfter(state, a.after);
  if (a.at && Number.isFinite(Date.parse(str(a.at)))) return Model.anchorAt(state, new Date(Date.parse(str(a.at))).toISOString());
  return Model.defaultAnchor(state, agent);
}

function branchNote(state, attachedId, explicitAfter) {
  if (explicitAfter) return '';
  const branches = Model.activeBranches(state);
  if (branches.length <= 1) return '';
  const others = branches.filter((b) => b.id !== attachedId).slice(0, 4)
    .map((b) => `${b.id} (${b.agent}: ${str(b.title).slice(0, 28)})`).join(', ');
  return '\n' + t('cli.branchNote', { n: branches.length, after: attachedId || 'root', others });
}

/** "Title :: details" in a single argument is split, the same way options are. */
function splitTitle(text, detail) {
  text = str(text).trim();
  if (!str(detail) && text.includes('::')) {
    const [head, ...rest] = text.split('::');
    return [head.trim(), rest.join('::').trim()];
  }
  return [text, str(detail)];
}

const LONG = 48;
function longHint(title, detail) {
  return title.length > LONG && !detail ? '\n' + t('cli.longTitle', { n: title.length }) : '';
}

// ───────────── commands ─────────────

const commands = {
  decide(root, agent, a) {
    const [question, context] = splitTitle(a.question, a.context);
    if (!question) fail('cli.needQuestion');
    const options = normalizeOptions(a.options);
    if (!options.length) fail('cli.needOption');
    let snap;
    const ev = write(root, agent, (state) => {
      snap = state;
      return stamp({
        op: 'decide', id: Model.nextId(state, 'D'), title: question, context,
        after: anchor(state, a, agent), options
      }, a);
    });
    const hints = longHint(question, context) || options.map((o) => longHint(o.title, o.detail)).find(Boolean) || '';
    const bNote = !a.after && !a.at ? branchNote(snap, ev.after, false) : '';
    return t('cli.decided', { id: ev.id, n: ev.options.length }) + bNote + hints;
  },

  option(root, agent, a) {
    const ev = write(root, agent, (state) => {
      const d = requireNode(state, a.id, ['decision']);
      const o = parseOption(a.option);
      if (!o.title) fail('cli.needOption');
      if (!o.key) { for (let c = 65; ; c++) { const k = String.fromCharCode(c); if (!d.options.includes(`${d.id}.${k}`)) { o.key = k; break; } } }
      if (d.options.includes(`${d.id}.${o.key}`)) fail('cli.optionExists', { id: `${d.id}.${o.key}` });
      return Object.assign({ op: 'option', id: d.id }, o);
    });
    return t('cli.optionAdded', { id: `${ev.id}.${ev.key}` });
  },

  choose(root, agent, a) {
    write(root, agent, (state) => { requireNode(state, a.id, ['option']); return stamp({ op: 'choose', target: String(a.id), why: str(a.why) }, a); });
    return t('cli.chosen', { id: a.id });
  },

  status(root, agent, a) {
    const s = str(a.status);
    write(root, agent, (state) => {
      const n = requireNode(state, a.id, ['option', 'step']);
      const valid = n.type === 'option' ? Model.OPTION_STATUS : Model.STEP_STATUS;
      if (!valid.includes(s)) fail('cli.invalidStatus', { id: a.id, list: valid.join(', ') });
      const body = s === 'chosen' ? { op: 'choose', target: n.id, why: str(a.why) } : { op: 'status', target: n.id, status: s, why: str(a.why) };
      if (s !== 'chosen' && typeof a.revisit === 'string' && a.revisit.trim()) body.revisit = a.revisit.trim().slice(0, 300);
      return stamp(body, a);
    });
    return t('cli.statusSet', { id: a.id, status: L(s) });
  },

  step(root, agent, a) {
    const [title, detail] = splitTitle(a.title, a.detail);
    if (!title) fail('cli.needStepTitle');
    const s = Model.STEP_STATUS.includes(a.status) ? a.status : 'active';
    let snap;
    const ev = write(root, agent, (state) => {
      snap = state;
      return stamp({
        op: 'step', id: Model.nextId(state, 'S'), title, detail, after: anchor(state, a, agent), status: s
      }, a);
    });
    const bNote = !a.after && !a.at ? branchNote(snap, ev.after, false) : '';
    return t('cli.stepAdded', { id: ev.id }) + (ev.after ? t('cli.stepAfter', { after: ev.after }) : '') + bNote + longHint(title, detail);
  },

  note(root, agent, a) {
    const text = str(a.text).trim();
    if (!text) fail('cli.noteUsage');
    write(root, agent, (state) => { requireNode(state, a.id); return stamp({ op: 'note', target: String(a.id), text }, a); });
    return t('cli.noteAdded', { id: a.id });
  },

  /** One compact screen for an agent waking up after a compact: route, pitfalls, alternatives, open forks. */
  resume(root) {
    const { state, events } = Store.load(root);
    const nodes = [...state.nodes.values()];
    const short = (s, n = 90) => { s = str(s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
    const out = [t('cli.resume.head', { name: state.meta.name, head: state.head || '-', events: events.length })];

    const route = state.head ? Model.lineage(state, state.head).map((id) => state.nodes.get(id)).filter((n) => n.type !== 'decision') : [];
    if (route.length) {
      out.push('', t('cli.resume.route'));
      route.slice(-8).forEach((n) => out.push(`${MARK[n.status] || '·'} ${n.id} ${short(n.title, 70)}${n.refs.length ? '  [' + n.refs.slice(0, 2).join(', ') + ']' : ''}`));
      if (route.length > 8) out.splice(out.length - 8, 0, `  … ${route.length - 8} earlier`);
    }

    const branches = Model.activeBranches(state);
    if (branches.length > 1) {
      out.push('', t('cli.resume.branches'));
      branches.forEach((b) => out.push(`${MARK[b.status] || '·'} ${b.id} ${short(b.title, 60)} (${b.agent})`));
      out.push(t('cli.resume.branchesHint'));
    }

    const open = nodes.filter((n) => n.type === 'decision' && n.status === 'open');
    if (open.length) {
      out.push('', t('cli.resume.open'));
      open.forEach((d) => out.push(`◆ ${d.id} ${short(d.title, 70)} — ${d.options.map((o) => o.split('.').pop() + ': ' + short(state.nodes.get(o).title, 30)).join(' | ')}`));
    }

    const pits = [];
    for (const n of nodes) {
      if (n.status === 'failed') pits.push({ ts: n.updatedAt, text: `✗ ${n.id} ${short(n.title, 50)} — ${short(n.why || n.detail, 80)}` });
      for (const x of n.notes) pits.push({ ts: x.ts, text: `✎ ${n.id} ${short(x.text, 100)}` });
    }
    if (pits.length) {
      out.push('', t('cli.resume.pitfalls'));
      pits.sort((x, y) => String(y.ts).localeCompare(String(x.ts))).slice(0, 6).forEach((p) => out.push(p.text));
    }

    const alts = nodes.filter((n) => n.type === 'option' && n.status === 'parked');
    if (alts.length) {
      out.push('', t('cli.resume.alts'));
      alts.forEach((n) => out.push(`⏸ ${n.id} ${short(n.title, 50)}${n.detail ? ' — ' + short(n.detail, 70) : ''}${revisitTag(n)}`));
    }
    try {
      const h = require('./history').pending(root, { scan: false });
      if (h.sessions.length) out.push('', t('cli.resume.history', { n: h.sessions.length, by: Object.entries(h.bySource).map(([k, v]) => `${k} ${v}`).join(', ') }));
      else if (h.unscanned) out.push('', t('cli.resume.unchecked'));
    } catch (_) {}
    out.push('', t('cli.resume.next'));
    return out.join('\n');
  },

  /** Hands the agent the next batch of past-conversation excerpts to turn into decisions. */
  backfill(root, _agent, a) {
    const H = require('./history');
    const only = a.sources ? String(a.sources).split(',').map((x) => x.trim()).filter(Boolean) : undefined;
    if (a.alias) return t('cli.bf.alias', { list: H.addAlias(root, a.alias).join(', ') });
    if (a.skip) return t('cli.bf.skipped', { n: H.skipAll(root, { only }) });
    if (a.ack) return t('cli.bf.acked', { n: H.ack(root, a.ack) });
    const p = H.pending(root, { only, scan: true });
    const by = Object.entries(p.bySource).map(([k, v]) => `${k} ${v}`).join(', ') || '-';
    const totalBytes = p.sessions.reduce((sum, s) => sum + ((s.stat && s.stat.size) || 0), 0);
    const largeTip = !a.recent && !a.since && (p.sessions.length > 8 || totalBytes > 15 * 1024 * 1024)
      ? '\n' + t('cli.bf.large', { n: p.sessions.length, mb: Math.max(1, Math.round(totalBytes / 1048576)) })
      : '';
    const summary = t('cli.bf.summary', { n: p.sessions.length, total: p.total, by })
      + (p.changed ? '\n' + t('cli.bf.changed', { n: p.changed }) : '')
      + largeTip;
    if (a.status || !p.sessions.length) {
      let extra = '';
      if (!p.sessions.length) {
        try {
          const norm = H.normPath(root);
          const ws = H.discoverWorkspaces({ limit: 5 }).filter((w) => H.normPath(w.dir) !== norm);
          if (ws.length) {
            const list = ws.map((w) => `  • ${w.dir} (${w.agents.join(', ')}, ${w.count})`).join('\n');
            extra = '\n' + t('cli.bf.scatteredHint', { list });
          }
        } catch (_) {}
      }
      return summary + (p.sessions.length ? '' : '\n' + t('cli.bf.none')) + extra;
    }
    const b = H.nextBatch(root, { budget: a.budget ? Math.max(2000, Number(a.budget)) || undefined : undefined, only, since: a.since, order: a.recent ? 'newest' : 'oldest' });
    const out = [summary, '', t('cli.bf.instructions'), ''];
    for (const sec of b.sections) {
      const s = sec.session, src = `${s.source}:${H.shortId(s.id)}`;
      out.push(t('cli.bf.session', { source: s.source, id: H.shortId(s.id), title: s.title || '-', match: s.match, src }));
      for (const it of sec.items) out.push(`[${src}#${it.index} · ${String(it.ts || '').replace('T', ' ').slice(0, 16)} · ${it.role}] ${it.text}`, '');
    }
    if (!b.sections.length) out.push(t('cli.bf.nothingRelevant'));
    out.push('', t('cli.bf.ack', { token: b.token }));
    if (b.remaining) out.push(t('cli.bf.more', { n: b.remaining }));
    return out.join('\n');
  },

  /** Mermaid flowchart, ready to paste into a PR, issue or README. */
  export(root, _agent, a, state = Store.load(root).state) {
    const id = (x) => x.replace(/[^A-Za-z0-9_]/g, '_');
    const lbl = (s) => str(s).replace(/&/g, '#amp;').replace(/"/g, '#quot;').replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    const out = ['flowchart TD'];
    for (const n of state.nodes.values()) {
      if (n.type === 'step') out.push(`  ${id(n.id)}(["${n.id} · ${lbl(n.title)}"]):::${n.status}`);
      if (n.type === 'decision') {
        out.push(`  subgraph ${id(n.id)}["◆ ${n.id} · ${lbl(n.title)}"]`, '    direction LR');
        n.options.forEach((o) => { const x = state.nodes.get(o); out.push(`    ${id(o)}["${x.key} · ${lbl(x.title)}<br/><i>${L(x.status)}</i>"]:::${x.status}`); });
        out.push('  end');
      }
    }
    for (const n of state.nodes.values()) {
      for (const parent of Model.predecessors(n)) {
        const from = state.nodes.get(parent);
        const dashed = from.type === 'option' && ['failed', 'rejected', 'parked'].includes(from.status);
        out.push(`  ${id(parent)} ${dashed ? '-.->' : '-->'} ${id(n.id)}`);
      }
    }
    out.push(
      '  classDef chosen fill:#1b2140,stroke:#8ea6ff,color:#e8ebff,stroke-width:2px',
      '  classDef parked fill:#241d10,stroke:#efb75e,color:#f5e6c8,stroke-dasharray:4 3',
      '  classDef failed fill:#2a1216,stroke:#ff6f7d,color:#ffd9dd',
      '  classDef rejected fill:#15161c,stroke:#555a68,color:#8a8f9e,stroke-dasharray:2 3',
      '  classDef proposed fill:#15171f,stroke:#6a6f80,color:#c9ccd6',
      '  classDef done fill:#10201b,stroke:#5fd6a8,color:#d6f5ea',
      '  classDef active fill:#1d1636,stroke:#a48cff,color:#ebe5ff,stroke-width:2px',
      '  classDef blocked fill:#2a1c10,stroke:#ff9f5a,color:#ffe4cc'
    );
    for (const tip of Model.headings(state)) out.push(`  style ${id(tip)} stroke-width:3px`);
    const chart = out.join('\n');
    return a.markdown ? '```mermaid\n' + chart + '\n```' : chart;
  },

  /** Markdown decision brief ready to paste into PRs, Feishu, Notion or handoffs. */
  brief(root, _agent, a, state = Store.load(root).state) {
    const focus = a && a.id ? str(a.id).trim() : null;
    if (focus) requireNode(state, focus);
    return renderBrief(state, { focus });
  },

  edit(root, agent, a) {
    const hasTitle = typeof a.title === 'string', hasDetail = typeof a.detail === 'string';
    if (!hasTitle && !hasDetail) fail('cli.editNothing');
    write(root, agent, (state) => {
      requireNode(state, a.id);
      const ev = { op: 'edit', target: String(a.id) };
      if (hasTitle) ev.title = a.title;
      if (hasDetail) ev.detail = a.detail;
      return ev;
    });
    return t('cli.edited', { id: a.id });
  },

  relink(root, agent, a) {
    const target = str(a.target || a.id).trim();
    const rawAfter = a.after;
    let afterIds;
    if (Array.isArray(rawAfter)) afterIds = rawAfter.map((x) => str(x).trim()).filter((x) => x && x !== 'root' && x !== 'none');
    else {
      const s = str(rawAfter).trim();
      afterIds = !s || s === 'root' || s === 'none' ? [] : s.split(',').map((x) => x.trim()).filter(Boolean);
    }
    write(root, agent, (state) => {
      const n = requireNode(state, target, ['step', 'decision']);
      for (const id of afterIds) requireNode(state, id);
      const from = n.parents || n.after;
      const after = afterIds.length === 0 ? null : afterIds.length === 1 ? afterIds[0] : afterIds;
      const links = [{ target: n.id, from, after }];
      if (!Model.canRelink(state, links)) fail('cli.relinkInvalid', { target: n.id });
      return { op: 'relink', links };
    });
    return t('cli.relinked', { target, after: afterIds.length ? afterIds.join(', ') : 'root' });
  },

  focus(root, agent, a) {
    write(root, agent, (state) => { requireNode(state, a.id); return { op: 'focus', target: String(a.id) }; });
    return t('cli.focus', { id: a.id });
  },

  show(root, _agent, a) {
    const { state, events } = Store.load(root);
    if (a.json) return JSON.stringify({ name: state.meta.name, head: state.head, headings: [...Model.headings(state)], nodes: [...state.nodes.values()] }, null, 2);
    return t('cli.showHeader', { name: state.meta.name, nodes: state.nodes.size, events: events.length, head: state.head || '-' }) + '\n\n' + renderTree(state);
  },

  context(root, _agent, a) {
    const { state } = Store.load(root);
    return renderContext(state, a.id || state.head);
  },

  parked(root) {
    const { state } = Store.load(root);
    const list = [...state.nodes.values()].filter((n) => n.type === 'option' && (n.status === 'parked' || n.status === 'failed'));
    if (!list.length) return t('cli.noParked');
    const out = [];
    for (const n of list) {
      const d = state.nodes.get(n.decision);
      out.push(line(n) + revisitTag(n), `    ${t('cli.decision')}: ${d.id} ${d.title}`);
      if (n.reasons && n.reasons.length > 1) n.reasons.forEach((r) => out.push(`    - [${r.agent}] ${r.why}`));
      if (n.detail) out.push(indent(n.detail));
    }
    out.push('', t('cli.reviveHint'));
    return out.join('\n');
  },

  log(root, _agent, a) {
    const { events } = Store.load(root);
    const n = Math.max(1, +(a.n || 20));
    return events.slice(-n).map((e) => {
      const tgt = e.id || e.target || '';
      const txt = e.title || e.text || e.why || e.status || e.name || '';
      return `#${e.seq} ${String(e.ts).replace('T', ' ').slice(0, 19)} ${String(e.agent).padEnd(11)} ${String(e.op).padEnd(7)} ${tgt} ${txt}`;
    }).join('\n');
  }
};

commands.revive = commands.choose;
commands.park = (r, ag, a) => commands.status(r, ag, Object.assign({}, a, { status: 'parked' }));
commands.reject = (r, ag, a) => commands.status(r, ag, Object.assign({}, a, { status: 'rejected' }));
commands.fail = (r, ag, a) => commands.status(r, ag, Object.assign({}, a, { status: 'failed' }));
commands.done = (r, ag, a) => commands.status(r, ag, Object.assign({}, a, { status: 'done' }));

module.exports = { commands, parseOption, renderTree, renderContext, renderBrief, line };
