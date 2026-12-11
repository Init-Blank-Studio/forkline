/*
 * Forkline model — pure reducer shared by the CLI (Node) and the app renderer (browser).
 *
 * The source of truth is an append-only event log (.forkline/events.jsonl).
 * Replaying the first N events gives the exact state at any moment in history.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ForklineModel = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const OPTION_STATUS = ['proposed', 'chosen', 'parked', 'rejected', 'failed'];
  const STEP_STATUS = ['active', 'done', 'failed', 'blocked'];

  function parseLog(text) {
    const events = [];
    let bad = 0;
    const lines = String(text || '').split(/\r?\n/);
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const ev = JSON.parse(line);
        if (ev && typeof ev === 'object' && ev.op) events.push(ev);
        else bad++;
      } catch (_) { bad++; }
    }
    // seq must be unique and increasing; repair logs that were hand-edited or merged
    let last = 0;
    for (const e of events) {
      if (typeof e.seq !== 'number' || e.seq <= last) e.seq = last + 1;
      last = e.seq;
    }
    return { events, bad };
  }

  function emptyState() {
    return {
      meta: { name: '', createdAt: null },
      nodes: new Map(),     // id -> node
      roots: [],            // ids with no parent, in creation order
      children: new Map(),  // parentId -> [childIds]
      head: null,
      agents: new Map(),    // agent -> count
      lastEvent: null
    };
  }

  function touch(node, ev) {
    node.updatedAt = ev.ts;
    node.updatedBy = ev.agent;
    node.history.push(ev.seq);
    addRefs(node, ev);
  }

  /** Code anchors (file paths, commit hashes, URLs) attached by any event touching the node. */
  function addRefs(node, ev) {
    if (!Array.isArray(ev.refs)) return;
    for (const r of ev.refs) {
      const v = typeof r === 'string' ? r.trim().slice(0, 300) : '';
      if (v && !node.refs.includes(v)) node.refs.push(v);
    }
  }

  function makeNode(type, id, ev, extra) {
    return Object.assign({
      id, type, title: '', detail: '', status: null, why: '', notes: [], refs: [],
      createdAt: ev.ts, createdBy: ev.agent, updatedAt: ev.ts, updatedBy: ev.agent,
      history: [ev.seq], after: null
    }, extra || {});
  }

  function created(node, ev) { addRefs(node, ev); return node; }

  function attach(state, node) {
    if (node.after && state.nodes.has(node.after)) {
      if (!state.children.has(node.after)) state.children.set(node.after, []);
      state.children.get(node.after).push(node.id);
    } else {
      node.after = null;
      state.roots.push(node.id);
    }
  }

  function decisionStatus(state, d) {
    return d.options.some(o => state.nodes.get(o).status === 'chosen') ? 'resolved' : 'open';
  }

  function apply(state, ev) {
    const N = state.nodes;
    const agent = ev.agent || 'unknown';
    state.agents.set(agent, (state.agents.get(agent) || 0) + 1);
    state.lastEvent = ev;

    switch (ev.op) {
      case 'init':
        state.meta.name = ev.name || state.meta.name;
        state.meta.createdAt = ev.ts;
        break;

      case 'decide': {
        if (N.has(ev.id)) break;
        const d = created(makeNode('decision', ev.id, ev, {
          title: ev.title || '', detail: ev.context || '', after: ev.after || null, options: []
        }), ev);
        N.set(d.id, d);
        attach(state, d);
        for (const o of ev.options || []) addOption(state, d, o, ev);
        d.status = decisionStatus(state, d);
        state.head = d.id;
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

      case 'choose': {
        choose(state, ev);
        break;
      }

      case 'status': {
        const n = N.get(ev.target);
        if (!n) break;
        if (n.type === 'option' && ev.status === 'chosen') { choose(state, ev); break; }
        const valid = n.type === 'option' ? OPTION_STATUS : n.type === 'step' ? STEP_STATUS : [];
        if (!valid.includes(ev.status)) break;
        n.status = ev.status;
        if (ev.why) n.why = ev.why;
        touch(n, ev);
        if (n.type === 'option') {
          const d = N.get(n.decision);
          d.status = decisionStatus(state, d);
        }
        if (ev.status === 'active') state.head = n.id;
        break;
      }

      case 'step': {
        if (N.has(ev.id)) break;
        const s = created(makeNode('step', ev.id, ev, {
          title: ev.title || '', detail: ev.detail || '', after: ev.after || null,
          status: STEP_STATUS.includes(ev.status) ? ev.status : 'active'
        }), ev);
        N.set(s.id, s);
        attach(state, s);
        state.head = s.id;
        break;
      }

      case 'note': {
        const n = N.get(ev.target);
        if (!n) break;
        n.notes.push({ text: ev.text || '', agent, ts: ev.ts, seq: ev.seq });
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

      case 'focus': {
        if (N.has(ev.target)) state.head = ev.target;
        break;
      }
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
        if (other.status === 'chosen') other.why = ''; // the old "why chosen" no longer describes it
        other.status = 'parked';
        touch(other, ev);
      }
    }
    o.status = 'chosen';
    if (ev.why) o.why = ev.why;
    touch(o, ev);
    touch(d, ev);
    d.status = decisionStatus(state, d);
    state.head = o.id;
  }

  function addOption(state, d, o, ev) {
    const key = String(o.key || String.fromCharCode(65 + d.options.length)).toUpperCase();
    const id = d.id + '.' + key;
    if (state.nodes.has(id)) return;
    const node = makeNode('option', id, ev, {
      key, decision: d.id, title: o.title || '', detail: o.detail || '',
      status: OPTION_STATUS.includes(o.status) ? o.status : 'proposed', why: o.why || ''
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

  function lineage(state, id) {
    const out = [];
    let cur = id, guard = 0;
    while (cur && guard++ < 10000) { out.unshift(cur); cur = parentOf(state, cur); }
    return out;
  }

  /** Where new work should attach by default: the head, or the chosen option of a resolved head decision. */
  function defaultAnchor(state) {
    const h = state.nodes.get(state.head);
    if (!h) return null;
    if (h.type === 'decision') {
      const chosen = h.options.find(o => state.nodes.get(o).status === 'chosen');
      return chosen || h.id;
    }
    return h.id;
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
    OPTION_STATUS, STEP_STATUS,
    parseLog, reduce, apply, emptyState, parentOf, lineage, defaultAnchor, nextId
  };
});
