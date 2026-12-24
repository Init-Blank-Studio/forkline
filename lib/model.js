/*
 * Forkline model — pure reducer shared by the CLI (Node) and the app renderer (browser).
 *
 * The source of truth is an append-only event log (.forkline/events.jsonl).
 * Events are replayed in the order they *happened*: an event may carry `at` (when it really
 * occurred — e.g. a decision imported from an old conversation) in addition to `ts` (when it was
 * written). Replaying the first N events of that order gives the state at any moment in history.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ForklineModel = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const OPTION_STATUS = ['proposed', 'chosen', 'parked', 'rejected', 'failed'];
  const STEP_STATUS = ['active', 'done', 'failed', 'blocked'];

  /** When the event happened (imported history keeps its original time). */
  const evTime = (ev) => ev.at || ev.ts;
  const timeMs = (ev) => { const t = Date.parse(evTime(ev)); return Number.isFinite(t) ? t : 0; };

  function optionKey(o, index) { return String(o.key || String.fromCharCode(65 + index)).toUpperCase(); }

  /** Node ids an event creates. */
  function provides(e) {
    if (e.op === 'decide') return [e.id, ...(e.options || []).map((o, k) => e.id + '.' + optionKey(o, k))];
    if (e.op === 'step') return [e.id];
    if (e.op === 'option') return [e.id + '.' + String(e.key || '').toUpperCase()];
    return [];
  }
  /** Node ids an event needs to exist first. */
  function needs(e) {
    if (e.op === 'relink' && Array.isArray(e.links)) return e.links.flatMap(l => l ? [l.target, l.from, l.after].flat().filter(Boolean) : []);
    if (e.op === 'decide' || e.op === 'step') return e.after ? [e.after] : [];
    if (e.op === 'option') return [e.id];
    if (e.target) return [e.target];
    return [];
  }

  /**
   * Chronological order (by `at`/`ts`, stable), but never before the nodes an event refers to:
   * an imported "choose" stamped slightly before its decision still replays after it.
   */
  function chronological(events) {
    const sorted = events.map((e, i) => ({ e, i, t: timeMs(e) }))
      .sort((a, b) => a.t - b.t || a.i - b.i).map((x) => x.e);
    const exists = new Set();
    for (const e of sorted) provides(e).forEach((id) => exists.add(id));
    const created = new Set(), waiting = new Map(), out = [];
    const emit = (e) => {
      out.push(e);
      for (const id of provides(e)) {
        created.add(id);
        const w = waiting.get(id);
        if (w) { waiting.delete(id); w.forEach(tryEmit); }
      }
    };
    const tryEmit = (e) => {
      const miss = needs(e).find((id) => exists.has(id) && !created.has(id));
      if (!miss) return emit(e);
      if (!waiting.has(miss)) waiting.set(miss, []);
      waiting.get(miss).push(e);
    };
    sorted.forEach(tryEmit);
    for (const w of waiting.values()) w.forEach((e) => out.push(e)); // cycles / malformed: keep, reducer ignores
    return out;
  }

  function parseLog(text) {
    const events = [];
    let bad = 0;
    for (const line of String(text || '').split(/\r?\n/)) {
      if (!line.trim()) continue;
      try {
        const ev = JSON.parse(line);
        if (ev && typeof ev === 'object' && ev.op) events.push(ev);
        else bad++;
      } catch (_) { bad++; }
    }
    // seq is the event's identity: unique and increasing in file order (repairs hand edits and git merges)
    let last = 0;
    for (const e of events) {
      if (typeof e.seq !== 'number' || e.seq <= last) e.seq = last + 1;
      last = e.seq;
    }
    return { events: chronological(events), bad, maxSeq: last };
  }

  function emptyState() {
    return {
      meta: { name: '', createdAt: null },
      nodes: new Map(),     // id -> node
      roots: [],            // ids with no parent, in creation order
      children: new Map(),  // parentId -> [childIds]
      head: null,
      agentHeads: new Map(), // agent -> last node id touched
      agents: new Map(),    // agent -> count
      lastEvent: null
    };
  }

  /** Code anchors (file paths, commit hashes, URLs) attached by any event touching the node. */
  function addRefs(node, ev) {
    if (!Array.isArray(ev.refs)) return;
    for (const r of ev.refs) {
      const v = typeof r === 'string' ? r.trim().slice(0, 300) : '';
      if (v && !node.refs.includes(v)) node.refs.push(v);
    }
  }

  function touch(node, ev) {
    node.updatedAt = evTime(ev);
    node.updatedBy = ev.agent;
    node.history.push(ev.seq);
    addRefs(node, ev);
    if (ev.source && !node.sources.includes(ev.source)) node.sources.push(ev.source);
  }

  function makeNode(type, id, ev, extra) {
    const node = Object.assign({
      id, type, title: '', detail: '', status: null, why: '', reasons: [], revisit: '', notes: [], refs: [], sources: [],
      createdAt: evTime(ev), createdBy: ev.agent, updatedAt: evTime(ev), updatedBy: ev.agent,
      history: [ev.seq], after: null
    }, extra || {});
    addRefs(node, ev);
    if (ev.source) node.sources.push(ev.source);
    return node;
  }

  function recordReason(node, status, ev, reset) {
    if (reset) node.reasons = [];
    const text = typeof ev.why === 'string' ? ev.why.trim() : '';
    if (!text) return;
    if (!reset && node.why && !node.reasons.length) {
      node.reasons.push({
        why: node.why, status, agent: node.updatedBy || node.createdBy || 'unknown',
        ts: node.updatedAt || node.createdAt, seq: node.history[node.history.length - 1]
      });
    }
    node.why = text;
    if (!node.reasons.some((r) => r.status === status && r.why === text)) {
      node.reasons.push({ why: text, status, agent: ev.agent || 'unknown', ts: evTime(ev), seq: ev.seq });
    }
  }

  const STALE_DAYS = 14;
  function staleDays(node, now = Date.now()) {
    if (!node || node.type !== 'option' || node.status !== 'parked') return 0;
    const t = Date.parse(node.updatedAt || node.createdAt);
    if (!Number.isFinite(t)) return 0;
    const days = Math.floor((now - t) / 86400000);
    return days >= STALE_DAYS ? days : 0;
  }

  function predecessors(node) {
    return node.parents || (node.after ? [node.after] : []);
  }

  function attach(state, node) {
    if (!state.nodes.has(node.after)) node.after = null;
    if (!node.after) state.roots.push(node.id);
    for (const id of predecessors(node)) {
      if (!state.children.has(id)) state.children.set(id, []);
      state.children.get(id).push(node.id);
    }
  }

  function decisionStatus(state, d) {
    return d.options.some((o) => state.nodes.get(o).status === 'chosen') ? 'resolved' : 'open';
  }

  // Validate the final graph as a unit so inserting into an edge is one reversible edit.
  function canRelink(state, links) {
    if (!Array.isArray(links) || !links.length || links.length > 2) return false;
    const parents = new Map();
    for (const link of links) {
      if (!link) return false;
      const n = state.nodes.get(link.target);
      if (!n || n.type === 'option' || parents.has(n.id)) return false;
      const before = predecessors(n);
      const from = [link.from].flat().filter(id => id !== null);
      const after = [link.after].flat().filter(id => id !== null);
      if (before.length !== from.length || before.some((id, i) => id !== from[i])) return false;
      if (after.length === from.length && after.every((id, i) => id === from[i])) return false;
      if (new Set(after).size !== after.length || after.some(id => !state.nodes.has(id))) return false;
      parents.set(n.id, after);
    }
    for (const id of parents.keys()) {
      const seen = new Set();
      const pending = [...parents.get(id)];
      while (pending.length) {
        const p = pending.pop();
        if (p === id) return false;
        if (seen.has(p)) continue;
        seen.add(p);
        pending.push(...(parents.get(p) || parentIds(state, p)));
      }
    }
    return true;
  }

  function apply(state, ev) {
    const N = state.nodes;
    const agent = ev.agent || 'unknown';
    state.agents.set(agent, (state.agents.get(agent) || 0) + 1);
    state.lastEvent = ev;

    switch (ev.op) {
      case 'relink': {
        if (!canRelink(state, ev.links)) break;
        for (const { target, after } of ev.links) {
          const n = N.get(target);
          const ids = [after].flat().filter(id => id !== null);
          n.after = ids[0] || null;
          if (ids.length > 1) n.parents = ids;
          else delete n.parents;
          n.history.push(ev.seq);
        }
        state.roots = [];
        state.children.clear();
        for (const n of N.values()) if (n.type !== 'option') attach(state, n);
        break;
      }
      case 'init':
        state.meta.name = ev.name || state.meta.name;
        state.meta.createdAt = evTime(ev);
        break;

      case 'decide': {
        if (N.has(ev.id)) break;
        const d = makeNode('decision', ev.id, ev, { title: ev.title || '', detail: ev.context || '', after: ev.after || null, options: [] });
        N.set(d.id, d);
        attach(state, d);
        (ev.options || []).forEach((o) => addOption(state, d, o, ev));
        d.status = decisionStatus(state, d);
        state.head = d.id;
        state.agentHeads.set(agent, d.id);
        break;
      }

      case 'option': {
        const d = N.get(ev.id);
        if (!d || d.type !== 'decision') break;
        addOption(state, d, ev, ev);
        touch(d, ev);
        d.status = decisionStatus(state, d);
        break;
      }

      case 'choose':
        choose(state, ev);
        break;

      case 'status': {
        const n = N.get(ev.target);
        if (!n) break;
        if (n.type === 'option' && ev.status === 'chosen') { choose(state, ev); break; }
        const valid = n.type === 'option' ? OPTION_STATUS : n.type === 'step' ? STEP_STATUS : [];
        if (!valid.includes(ev.status)) break;
        const changed = n.status !== ev.status;
        n.status = ev.status;
        recordReason(n, ev.status, ev, changed);
        if (typeof ev.revisit === 'string') n.revisit = ev.revisit.trim().slice(0, 300);
        else if (ev.status === 'rejected') n.revisit = '';
        touch(n, ev);
        if (n.type === 'option') { const d = N.get(n.decision); d.status = decisionStatus(state, d); }
        if (ev.status === 'active') { state.head = n.id; state.agentHeads.set(agent, n.id); }
        break;
      }

      case 'step': {
        if (N.has(ev.id)) break;
        const s = makeNode('step', ev.id, ev, {
          title: ev.title || '', detail: ev.detail || '', after: ev.after || null,
          status: STEP_STATUS.includes(ev.status) ? ev.status : 'active'
        });
        N.set(s.id, s);
        attach(state, s);
        state.head = s.id;
        state.agentHeads.set(agent, s.id);
        break;
      }

      case 'note': {
        const n = N.get(ev.target);
        if (!n) break;
        n.notes.push({ text: ev.text || '', agent, ts: evTime(ev), seq: ev.seq, source: ev.source || null });
        touch(n, ev);
        break;
      }

      case 'edit': {
        const n = N.get(ev.target);
        if (!n) break;
        if (typeof ev.title === 'string') n.title = ev.title;
        if (typeof ev.detail === 'string') n.detail = ev.detail;
        touch(n, ev);
        break;
      }

      case 'focus':
        if (N.has(ev.target)) { state.head = ev.target; state.agentHeads.set(agent, ev.target); }
        break;
    }
    return state;
  }

  function choose(state, ev) {
    const N = state.nodes;
    const o = N.get(ev.target);
    if (!o || o.type !== 'option') return;
    const d = N.get(o.decision);
    for (const oid of d.options) {
      if (oid === o.id) continue;
      const other = N.get(oid);
      if (other.status === 'proposed' || other.status === 'chosen') {
        if (other.status === 'chosen') { other.why = ''; other.reasons = []; other.revisit = ''; } // the old "why chosen" no longer describes it
        other.status = 'parked';
        touch(other, ev);
      }
    }
    const changed = o.status !== 'chosen';
    o.status = 'chosen';
    o.revisit = '';
    recordReason(o, 'chosen', ev, changed);
    touch(o, ev);
    touch(d, ev);
    d.status = decisionStatus(state, d);
    state.head = o.id;
    state.agentHeads.set(ev.agent || 'unknown', o.id);
  }

  function addOption(state, d, o, ev) {
    const key = optionKey(o, d.options.length);
    const id = d.id + '.' + key;
    if (state.nodes.has(id)) return;
    const status = OPTION_STATUS.includes(o.status) ? o.status : 'proposed';
    const why = o.why || '';
    const node = makeNode('option', id, ev, {
      key, decision: d.id, title: o.title || '', detail: o.detail || '',
      status, why,
      reasons: why ? [{ why, status, agent: ev.agent || 'unknown', ts: evTime(ev), seq: ev.seq }] : [],
      revisit: typeof o.revisit === 'string' ? o.revisit.trim().slice(0, 300) : ''
    });
    state.nodes.set(id, node);
    d.options.push(id);
  }

  function reduce(events, upto) {
    const state = emptyState();
    const n = upto == null ? events.length : Math.min(upto, events.length);
    for (let i = 0; i < n; i++) apply(state, events[i]);
    return state;
  }

  /** Parent in the lineage: step/decision -> after, option -> its decision. */
  function parentOf(state, id) {
    const n = state.nodes.get(id);
    if (!n) return null;
    return n.type === 'option' ? n.decision : n.after;
  }

  function parentIds(state, id) {
    const n = state.nodes.get(id);
    if (!n) return [];
    return n.type === 'option' ? [n.decision] : predecessors(n);
  }

  // Derive branch tips from the current snapshot, independently of the default write target.
  function headings(state) {
    const tips = new Set();
    for (const n of state.nodes.values()) {
      if (state.children.get(n.id)?.length) continue;
      if (n.type === 'option' && n.status !== 'chosen') continue;
      if (n.type === 'decision' && n.status !== 'open') continue;
      if (n.status !== 'failed') tips.add(n.id);
    }
    return tips;
  }

  function lineage(state, id) {
    return upstream(state, [id]);
  }

  function upstream(state, ids) {
    const out = [], seen = new Set(), stack = Array.from(ids, id => ({ id }));
    while (stack.length) {
      const item = stack.pop();
      if (item.done) { out.push(item.id); continue; }
      if (seen.has(item.id) || !state.nodes.has(item.id)) continue;
      seen.add(item.id);
      stack.push({ id: item.id, done: true });
      for (const p of parentIds(state, item.id).slice().reverse()) stack.push({ id: p });
    }
    return out;
  }

  function resolveTip(state, id) {
    const n = state.nodes.get(id);
    if (!n) return null;
    if (n.type === 'decision') return n.options.find((o) => state.nodes.get(o).status === 'chosen') || n.id;
    return n.id;
  }

  /** Where new work should attach by default: the agent's own active branch tip when parallel branches exist, else HEAD. */
  function defaultAnchor(state, agent) {
    const tips = headings(state);
    if (agent && tips.size > 1 && state.agentHeads) {
      const mine = resolveTip(state, state.agentHeads.get(agent));
      if (mine && tips.has(mine)) return mine;
    }
    return resolveTip(state, state.head);
  }

  function activeBranches(state) {
    const list = [];
    for (const id of headings(state)) {
      const n = state.nodes.get(id);
      if (!n) continue;
      list.push({
        id, title: n.title, type: n.type, status: n.status,
        agent: n.updatedBy || n.createdBy || 'unknown',
        updatedAt: n.updatedAt || n.createdAt || ''
      });
    }
    return list.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  }

  /** For imported history: the latest step / chosen option / decision that existed at time `at`. */
  function anchorAt(state, at) {
    const limit = Date.parse(at);
    let best = null, bestT = -Infinity;
    for (const n of state.nodes.values()) {
      if (n.type === 'option' && n.status !== 'chosen') continue;
      const t = Date.parse(n.createdAt);
      if (Number.isFinite(t) && t <= limit && t >= bestT) { best = n; bestT = t; }
    }
    if (!best) return null;
    if (best.type === 'decision') return best.options.find((o) => state.nodes.get(o).status === 'chosen') || best.id;
    return best.id;
  }

  function nextId(state, prefix) {
    let max = 0;
    for (const id of state.nodes.keys()) {
      const m = new RegExp('^' + prefix + '(\\d+)$').exec(id);
      if (m) max = Math.max(max, +m[1]);
    }
    return prefix + (max + 1);
  }

  return {
    OPTION_STATUS, STEP_STATUS, STALE_DAYS, staleDays, canRelink, predecessors, headings, activeBranches, upstream,
    parseLog, chronological, reduce, apply, emptyState, parentOf, lineage, defaultAnchor, anchorAt, nextId, evTime
  };
});
