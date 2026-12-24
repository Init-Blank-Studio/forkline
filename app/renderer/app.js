'use strict';
/* Forkline renderer — layout, diffed DOM with transitions, camera, timeline, drawer. */
const M = window.ForklineModel;
const I = window.ForklineI18n;
const t = I.t, L = I.status;
const $ = (s) => document.querySelector(s);

const api = window.forkline || (location.protocol.startsWith('http') ? devApi() : null);
function devApi() { // browser preview harness: reads the demo project over http
  const q = new URLSearchParams(location.search);
  const url = q.get('log') || '../../demo-project/.forkline/events.jsonl';
  return {
    initial: async () => ({ dir: 'demo-project', recent: [], prefs: {}, select: q.get('select'), focus: q.get('focus'), lang: q.get('lang') }),
    openProject: async () => ({ root: 'demo-project', text: await (await fetch(url, { cache: 'no-store' })).text() }),
    pickFolder: async () => null, initProject: async () => null, setPref: async () => true,
    append: async () => ({ error: 'read-only preview' }), copy: async () => true, reveal: async () => true, exportPng: async () => null, exportSvg: async () => null, exportBrief: async () => false,
    setupInspect: async () => ({ items: [] }), setupApply: async () => ({ items: [] }),
    discoverWorkspaces: async () => [], projectAliases: async () => ({ aliases: [] }),
    getChangelog: async () => ({ currentVersion: '0.0.0', entries: [] }),
    updateCheck: async () => null, updateInstall: async () => false, updateOpenDownloads: async () => false,
    onLog: () => {}, onOpenDir: () => {}, onUpdate: () => {}, onSystemTheme: () => {}
  };
}

const appEl = $('#app'), stage = $('#stage'), world = $('#world'), grid = $('#grid');
const blocksEl = $('#blocks'), cardsEl = $('#cards'), edgeLayer = $('#edgeLayer');
const SVGNS = 'http://www.w3.org/2000/svg';

const S = { stepW: 256, stepH: 112, optW: 224, optH: 136, pad: 16, head: 64, optGap: 12, hGap: 48, vGap: 84 };

const AGENT_COLORS = { claude: '#e08a65', codex: '#4fd1a1', antigravity: '#6ea8ff', gemini: '#6ea8ff', cursor: '#c9cdd8', copilot: '#b48cff', windsurf: '#5ccfe6', human: '#f2f3f7', unknown: '#8b90a0' };
const AGENT_NAME = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity', gemini: 'Gemini', cursor: 'Cursor', copilot: 'Copilot', windsurf: 'Windsurf' };
const STATUS_COLOR = { chosen: 'var(--chosen)', proposed: 'var(--proposed)', parked: 'var(--parked)', rejected: 'var(--rejected)', failed: 'var(--failed)', active: 'var(--active)', done: 'var(--done)', blocked: 'var(--blocked)', open: 'var(--parked)', resolved: 'var(--violet)' };

function agentColor(a) {
  a = String(a || 'unknown').toLowerCase();
  if (AGENT_COLORS[a]) return AGENT_COLORS[a];
  let h = 0; for (const c of a) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `hsl(${h} 70% 70%)`;
}
const agentName = (a) => (a === 'human' || a === 'unknown' ? t('agent.' + a) : AGENT_NAME[a] || a);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const chip = (a) => `<span class="chip" style="--c:${agentColor(a)}"><i></i>${esc(agentName(a))}</span>`;
function fmt(ts, long) {
  if (!ts) return '';
  const d = new Date(ts), p = (n) => String(n).padStart(2, '0');
  const s = `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  return long ? `${d.getFullYear()}-${s}` : s;
}
const whyOf = (n) => {
  if (n.reasons && n.reasons.length > 1) return n.reasons.map((r) => r.why).join(' · ');
  return n.why || (n.type === 'option' && n.status === 'parked' ? t('parked.default') : '');
};

const st = {
  root: null, events: [], cursor: 0, live: true, model: null, layout: null,
  _modelKey: '', _layoutKey: '', seqMap: new Map(),
  sel: null, editing: null, addingOpt: null, query: '', hits: [], hitIdx: -1, agent: null, statusFilter: null, playing: null, playSpeed: 900, lastInteract: 0,
  spacePan: false, spaceDragged: false, selectTool: false, minimap: true, statCycle: {},
  collapsedDays: new Set(), hideParked: false, version: ''
};
let stageW = 0, stageH = 0;
const els = new Map();   // node id -> element
const edges = new Map(); // edge key -> <g>

/* ───────────────────────── i18n ───────────────────────── */
function applyTheme(theme) {
  const button = $('#btnTheme');
  document.documentElement.dataset.theme = theme;
  button.dataset.i18nTitle = theme === 'light' ? 'ui.dark' : 'ui.light';
  button.title = t(button.dataset.i18nTitle);
  button.setAttribute('aria-label', button.title);
  window.drawMinimap?.();
}
function applyStatic() {
  document.documentElement.lang = I.getLang() === 'zh' ? 'zh-CN' : I.getLang();
  document.querySelectorAll('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n)));
  document.querySelectorAll('[data-i18n-html]').forEach((el) => (el.innerHTML = t(el.dataset.i18nHtml)));
  document.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); el.setAttribute('aria-label', el.title); });
  document.querySelectorAll('[data-i18n-ph]').forEach((el) => (el.placeholder = t(el.dataset.i18nPh)));
  $('#btnLang').textContent = I.getLang().toUpperCase();
  $('#search').setAttribute('aria-label', t('keys.search'));
  $('#languageMenu').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.lang === I.getLang())));
  if (st.pendingDir && !$('#initBox').hidden) $('#initMsg').innerHTML = t('ui.initMissing', { dir: esc(st.pendingDir) });
  if (st.root && st.model) $('#projName').textContent = st.model.meta.name || st.root.split(/[\\/]/).pop();
  syncFoldUi();
}
function setLang(l) {
  const draft = $('#noteIn')?.value;
  I.setLang(l);
  if (tabs.get(st.root)?.samples) st.events = localizedEvents(st.events);
  applyStatic();
  drawTabs();
  api.setPref('lang', l);
  for (const el of els.values()) el.firstElementChild._html = null; // force re-render of card text
  document.querySelectorAll('.port-add').forEach((btn) => {
    btn.title = t('ui.portHint');
    btn.setAttribute('aria-label', btn.title);
  });
  window.updateMultiBar?.();
  if (st.aliases) renderAliasChips(st.aliases);
  if (st.discovered) renderDiscovered(st.discovered);
  $('#alts')._k = null; $('#tlTicks')._n = null; $('#drawerBody')._k = null;
  if (st.root) render();
  if (tabs.get(st.root)?.samples) $('#projName').textContent = st.events[0].name;
  if (draft && $('#noteIn')) $('#noteIn').value = draft;
}

/* ───────────────────────── layout ───────────────────────── */
const foldKey = root => 'forkline:fold:' + root;
function loadFoldState(root) {
  st.collapsedDays = new Set();
  st.hideParked = false;
  try {
    const raw = JSON.parse(localStorage.getItem(foldKey(root)) || 'null');
    if (raw && Array.isArray(raw.days)) st.collapsedDays = new Set(raw.days);
    if (raw && raw.hideParked === true) st.hideParked = true;
  } catch (_) {}
  syncFoldUi();
}
function saveFoldState() {
  if (!st.root) return;
  try {
    localStorage.setItem(foldKey(st.root), JSON.stringify({ days: [...st.collapsedDays], hideParked: st.hideParked }));
  } catch (_) {}
}
function syncFoldUi() {
  const btn = $('#btnFoldParked');
  if (!btn) return;
  btn.setAttribute('aria-pressed', String(st.hideParked));
  btn.title = t(st.hideParked ? 'ui.showParked' : 'ui.foldParked');
  btn.setAttribute('aria-label', btn.title);
}
function toggleFoldParked() {
  if (!st.root) return;
  st.hideParked = !st.hideParked;
  saveFoldState();
  syncFoldUi();
  st._layoutKey = '';
  render();
}
function expandAllDays() {
  if (!st.root || !st.collapsedDays.size) return;
  st.collapsedDays.clear();
  saveFoldState();
  st._layoutKey = '';
  render();
}
window.toggleFoldParked = toggleFoldParked;
window.expandAllDays = expandAllDays;

function dayOfNode(n) {
  const d = new Date(n?.createdAt);
  if (!Number.isFinite(d.getTime())) return '—';
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-');
}
function revealIfFolded(id) {
  if (!st.model || !st.model.nodes.has(id) || (st.layout && st.layout.pos.has(id))) return false;
  const n = st.model.nodes.get(id);
  const owner = n.type === 'option' ? st.model.nodes.get(n.decision) : n;
  const date = dayOfNode(owner || n);
  let changed = false;
  if (st.collapsedDays.delete(date)) changed = true;
  if (st.hideParked) { st.hideParked = false; changed = true; }
  if (changed) { saveFoldState(); syncFoldUi(); st._layoutKey = ''; render(); }
  return changed;
}

function layout(m) { return dayLayout(m, M, S, mapOffsets, { collapsedDays: st.collapsedDays, hideParked: st.hideParked }); }

// Keep dates legible and anchored to the viewport while panning horizontally.
function renderDays() {
  const layer = $('#dayLines');
  const days = st.layout?.days || [];
  const height = stageH || stage.clientHeight;
  const visible = days.filter(d => {
    const y = cam.y + d.y * cam.k;
    return y >= -24 && y <= height + 24;
  });
  while (layer.childElementCount > visible.length) layer.lastChild.remove();
  visible.forEach((day, i) => {
    let line = layer.children[i];
    if (!line) {
      line = document.createElement('div');
      line.appendChild(document.createElement('span'));
      layer.appendChild(line);
    }
    const span = line.firstChild;
    const text = day.collapsed ? `▸ ${day.date} · ${day.count}` : `▾ ${day.date}`;
    if (span.textContent !== text) span.textContent = text;
    if (span.dataset.date !== day.date) span.dataset.date = day.date;
    span.className = day.collapsed ? 'collapsed' : '';
    span.title = day.collapsed ? t('ui.foldedDay', { n: day.count }) : day.date;
    line.className = day.collapsed ? 'collapsed' : '';
    line.style.transform = 'translateY(' + Math.round(cam.y + day.y * cam.k) + 'px)';
  });
}

/* ───────────────────────── rendering ───────────────────────── */
const nodeStatus = (n) => (n.type === 'decision' ? n.status : n.status || 'active');

function matches(n, q) {
  return [n.id, n.title, n.detail, n.why, ...(n.notes || []).map((x) => x.text)].join('\n').toLowerCase().includes(q);
}

function cardHTML(heading, n, foldedCount) {
  const s = nodeStatus(n);
  const head = heading ? '<div class="pulse"></div><span class="headtag">HEADING</span>' : '';
  const foldedPill = foldedCount ? `<button type="button" class="fold-pill" data-unfold-parked="1" title="${esc(t('ui.showParked'))}">${esc(t('ui.foldedCount', { n: foldedCount }))}</button>` : '';
  const notes = (n.notes.length ? `<span>✎ ${n.notes.length}</span>` : '') + (n.sources && n.sources.length ? `<span class="imp" title="${esc(t('dr.source'))}">↺</span>` : '');
  if (n.type === 'step') {
    return `${head}<div class="c-top"><i class="dot"></i><span class="sid">${esc(n.id)}</span>${chip(n.updatedBy || n.createdBy)}<span class="drag-grip" aria-hidden="true"></span></div>
      <div class="c-title">${esc(n.title)}</div>${n.detail ? `<div class="c-detail">${esc(n.detail)}</div>` : ''}
      <div class="c-foot"><span class="st">${L(s)}</span>${notes}<span class="tm">${fmt(n.updatedAt)}</span></div>`;
  }
  return `${s === 'chosen' ? '<div class="ring"></div>' : ''}${head}
    <div class="c-top"><span class="key">${esc(n.key)}</span><span class="sid">${esc(n.id)}</span>${s !== 'proposed' ? chip(n.updatedBy) : ''}</div>
    <div class="c-title">${esc(n.title)}</div>${n.detail ? `<div class="c-detail">${esc(n.detail)}</div>` : ''}
    <div class="c-foot"><span class="st">${L(s)}</span>${foldedPill}${notes}<span class="tm">${s === 'proposed' ? '' : fmt(n.updatedAt)}</span></div>`;
}

function blockHTML(heading, n) {
  const head = heading ? '<span class="headtag">HEADING</span>' : '';
  return `${head}<div class="bh"><span class="diamond"><i></i></span>
    <div class="ttl"><b><span class="sid">${esc(n.id)}</span> ${esc(n.title)}</b><span>${esc(n.detail || t('ui.blockBy', { agent: agentName(n.createdBy), time: fmt(n.createdAt) }))}</span></div>
    <span class="bst">${L(n.status)}</span><span class="drag-grip" aria-hidden="true"></span></div>`;
}

function edgePath(e) {
  if (e.horizontal) {
    const dx = (e.x2 - e.x1) * 0.55;
    return `M${e.x1},${e.y1} C${e.x1 + dx},${e.y1} ${e.x2 - dx},${e.y2} ${e.x2},${e.y2}`;
  }
  const dy = (e.y2 - e.y1) * 0.55;
  return `M${e.x1},${e.y1} C${e.x1},${e.y1 + dy} ${e.x2},${e.y2 - dy} ${e.x2},${e.y2}`;
}
const setD = (p, d) => { p.style.d = `path("${d}")`; };

function render(opts = {}) {
  const evLen = st.events.length;
  const lastSeq = evLen ? st.events[evLen - 1].seq : 0;
  const modelKey = `${st.root}|${evLen}|${lastSeq}|${st.cursor}|${I.getLang()}`;
  const m = st._modelKey === modelKey && st.model ? st.model : (st._modelKey = modelKey, st.model = M.reduce(st.events, st.cursor));
  if (!st.live && linking) setLinkMode(false);
  appEl.classList.toggle('not-live', !st.live);
  $('#mapHint').hidden = !st.live;
  $('#newBlock').disabled = !st.live || mapBusy;
  $('#connectBlocks').disabled = !st.live || mapBusy || m.nodes.size < 2;
  $('#undoMap').disabled = !st.live || !mapUndo.length || mapBusy;
  $('#redoMap').disabled = !st.live || !mapRedo.length || mapBusy;
  $('#tidyMap').disabled = !st.live || !m.nodes.size || mapBusy;
  if (!st.live) mapSelection.clear();
  const foldSig = `${st.hideParked ? 1 : 0}:${[...st.collapsedDays].sort().join(',')}`;
  const layoutKey = `${modelKey}|${mapOffsetsVer}|${foldSig}`;
  const Lo = st._layoutKey === layoutKey && st.layout ? st.layout : (st._layoutKey = layoutKey, st.layout = layout(m));
  renderDays();
  appEl.classList.toggle('blank', m.nodes.size === 0);
  $('#copySetup').hidden = !st.live;
  const headings = M.headings(m);
  const active = new Set(M.upstream(m, headings));
  const trace = new Set(st.sel && m.nodes.has(st.sel) ? M.lineage(m, st.sel) : []);
  const q = st.query.trim().toLowerCase();
  const hitSet = new Set(q ? [...m.nodes.values()].filter((n) => matches(n, q)).map((n) => n.id) : []);
  st.hits = Lo.order.filter((id) => hitSet.has(id));
  const isDim = (n) => (q ? !hitSet.has(n.id) : st.agent ? n.createdBy !== st.agent && n.updatedBy !== st.agent : st.statusFilter ? nodeStatus(n) !== st.statusFilter : false);

  const seen = new Set();
  let idx = 0;
  for (const id of Lo.order) {
    const n = m.nodes.get(id), p = Lo.pos.get(id);
    seen.add(id);
    let el = els.get(id);
    const fresh = !el;
    if (fresh) {
      el = document.createElement('div');
      el.dataset.id = id;
      el.innerHTML = n.type === 'decision'
        ? '<div class="bx"></div>'
        : `<div class="card"></div><button type="button" class="port-add" data-port="${esc(id)}" tabindex="-1" aria-label="${esc(t('ui.portHint'))}" title="${esc(t('ui.portHint'))}"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 2.5v7M2.5 6h7"/></svg></button>`;
      el._entering = true;
      (n.type === 'decision' ? blocksEl : cardsEl).appendChild(el);
      els.set(id, el);
    }
    const s = nodeStatus(n);
    let dim = isDim(n);
    if (n.type === 'decision' && dim) dim = n.options.every((o) => isDim(m.nodes.get(o)));
    const cls = [n.type === 'decision' ? 'block' : 'node ' + n.type, s,
      headings.has(id) && 'head', st.sel === id && 'sel', dim && 'dim', q && hitSet.has(id) && 'hit',
      mapSelection.has(id) && 'picked', linkSource === id && 'linkSource', el._entering && 'enter', fresh && 'nomove'].filter(Boolean).join(' ');
    if (el.className !== cls) el.className = cls;
    const scVal = STATUS_COLOR[s] || 'var(--ink-3)';
    if (el._sc !== scVal) { el.style.setProperty('--sc', scVal); el._sc = scVal; }
    const tr = `translate3d(${p.x}px,${p.y}px,0)`;
    if (el._tr !== tr) { el.style.transform = tr; el._tr = tr; }
    const pw = p.w + 'px', ph = p.h + 'px';
    if (el._w !== pw) { el.style.width = pw; el._w = pw; }
    if (el._h !== ph) { el.style.height = ph; el._h = ph; }
    const inner = el.firstElementChild;
    if (n.type !== 'option') inner.title = st.live ? [t('ui.dragMap'), n.after && t('ui.detachHint')].filter(Boolean).join('\n') : '';
    const foldedCount = Lo.foldedCounts ? Lo.foldedCounts.get(id) || 0 : 0;
    const html = n.type === 'decision' ? blockHTML(headings.has(id), n) : cardHTML(headings.has(id), n, foldedCount);
    if (inner._html !== html) { inner.innerHTML = html; inner._html = html; }
    if (fresh) {
      const delay = opts.stagger ? Math.min(idx * 34, 1100) : 0;
      inner.style.transitionDelay = delay + 'ms';
      requestAnimationFrame(() => requestAnimationFrame(() => {
        el._entering = false;
        el.classList.remove('enter', 'nomove');
        setTimeout(() => { inner.style.transitionDelay = ''; }, delay + 900);
      }));
    }
    idx++;
  }
  for (const [id, el] of els) {
    if (seen.has(id)) continue;
    els.delete(id);
    el.classList.add('leave');
    setTimeout(() => el.remove(), 650);
  }

  const eSeen = new Set();
  Lo.edges.forEach((e, i) => {
    eSeen.add(e.key);
    let g = edges.get(e.key);
    const d = edgePath(e);
    const from = m.nodes.get(e.from), to = m.nodes.get(e.to);
    const on = active.has(e.from) && active.has(e.to);
    const tr = !on && trace.has(e.from) && trace.has(e.to);
    const failed = (from.type === 'option' && from.status === 'failed') || (to.type === 'step' && to.status === 'failed');
    const dead = from.type === 'option' && from.status === 'rejected';
    const cls = ['edge', on && 'on', tr && 'trace', !on && failed && 'failed', !on && dead && 'dead'].filter(Boolean).join(' ');
    if (!g) {
      g = document.createElementNS(SVGNS, 'g');
      const base = document.createElementNS(SVGNS, 'path'), flow = document.createElementNS(SVGNS, 'path');
      base.setAttribute('class', 'base'); flow.setAttribute('class', 'flow');
      const hit = document.createElementNS(SVGNS, 'path');
      hit.setAttribute('class', 'chain-hit');
      g.dataset.from = e.from; g.dataset.to = e.to;
      g.append(base, flow, hit);
      edgeLayer.appendChild(g);
      edges.set(e.key, g);
      const seed = `M${e.x1},${e.y1} C${e.x1},${e.y1} ${e.x1},${e.y1} ${e.x1},${e.y1}`;
      for (const p of [base, flow]) { p.style.transition = 'none'; setD(p, seed); }
      const delay = opts.stagger ? Math.min(i * 34 + 120, 1200) : 120;
      setTimeout(() => requestAnimationFrame(() => {
        for (const p of [base, flow]) { p.style.transition = ''; setD(p, g._d); }
      }), delay);
    } else if (g._d !== d) {
      for (const p of g.children) setD(p, d);
    }
    g._d = d;
    if (g.getAttribute('class') !== cls) g.setAttribute('class', cls);
  });
  for (const [k, g] of edges) {
    if (eSeen.has(k)) continue;
    edges.delete(k);
    g.classList.add('leave');
    setTimeout(() => g.remove(), 600);
  }

  renderSidebar(m);
  renderFilterChip(q);
  renderTimeline();
  if (st.sel) { if (m.nodes.has(st.sel)) renderDrawer(); else closeDrawer(); }
  window.drawMinimap?.();
}

function renderFilterChip(q) {
  const el = $('#filterChip');
  let label = '';
  let nav = '';
  if (q) {
    label = t('ui.filterSearch', { q: esc(st.query.trim()), n: st.hits.length });
    if (st.hits.length > 0) {
      const cur = st.hitIdx >= 0 && st.hitIdx < st.hits.length ? st.hitIdx + 1 : 0;
      nav = `<span class="hit-nav"><button type="button" class="ibtn" data-act="hit-prev" aria-label="Previous"><svg class="ico-x" viewBox="0 0 12 12" aria-hidden="true"><path d="M7.5 2.5 4 6l3.5 3.5"/></svg></button><b>${cur ? cur + ' / ' + st.hits.length : st.hits.length}</b><button type="button" class="ibtn" data-act="hit-next" aria-label="Next"><svg class="ico-x" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 2.5 8 6 4.5 9.5"/></svg></button></span>`;
    }
  } else if (st.agent) {
    label = t('ui.filterAgent', { agent: `<span class="chip" style="--c:${agentColor(st.agent)}"><i></i>${esc(agentName(st.agent))}</span>` });
  } else if (st.statusFilter) {
    label = t('ui.filterStatus', { status: `<span class="chip" style="--c:${STATUS_COLOR[st.statusFilter] || 'var(--ink-3)'}"><i></i>${esc(L(st.statusFilter))}</span>` });
  }
  el.hidden = !label;
  if (label) el.innerHTML = `<span>${label}</span>${nav}<button class="ibtn" data-act="clear-filter" title="${t('ui.clearFilter')}" aria-label="${t('ui.clearFilter')}"><svg class="ico-x" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3 3 9"/></svg></button>`;
}
function clearFilter() {
  st.agent = null; st.statusFilter = null; st.query = ''; st.hitIdx = -1; $('#search').value = '';
  render();
}

/* ───────────────────────── sidebar ───────────────────────── */
function renderSidebar(m) {
  const nodes = [...m.nodes.values()];
  const count = (f) => nodes.filter(f).length;
  const alts = nodes.filter((n) => n.type === 'option' && (n.status === 'parked' || n.status === 'failed'))
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  const statsEl = $('#stats');
  const statsData = [
    ['ui.steps', count((n) => n.type === 'step'), 'step'],
    ['ui.decisions', count((n) => n.type === 'decision'), 'decision'],
    ['ui.parked', count((n) => n.status === 'parked'), 'parked'],
    ['ui.failed', count((n) => n.status === 'failed'), 'failed']
  ];
  const statsKey = I.getLang() + '|' + statsData.map((x) => x[1]).join(',');
  if (statsEl._k !== statsKey) {
    statsEl._k = statsKey;
    statsEl.innerHTML = statsData.map(([k, v, kind]) => `<button type="button" class="stat" data-stat="${kind}" ${v ? '' : 'disabled'}><b>${v}</b><span>${t(k)}</span></button>`).join('');
  }
  $('#altCount').textContent = alts.length;
  const altKey = I.getLang() + alts.map((n) => n.id + n.status + whyOf(n) + (n.revisit || '') + M.staleDays(n)).join('|');
  const altBox = $('#alts');
  if (altBox._k !== altKey) {
    altBox._k = altKey;
    altBox.innerHTML = alts.length ? alts.map((n, i) => {
      const d = m.nodes.get(n.decision);
      const stale = M.staleDays(n);
      const badge = n.revisit || stale ? `<span class="alt-tag">${stale ? esc(t('cli.staleDays', { n: stale })) : ''}${stale && n.revisit ? ' · ' : ''}${n.revisit ? esc(n.revisit) : ''}</span>` : '';
      return `<button class="alt ${n.status}" data-go="${esc(n.id)}" style="animation-delay:${i * 40}ms"><span class="ic">${n.status === 'failed' ? '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3 3 9"/></svg>' : esc(n.key)}</span>
        <span class="t">${esc(n.title)}</span><span class="s">${esc(n.id)} · ${esc(d.title)}${whyOf(n) ? ' · ' + esc(whyOf(n)) : ''}</span>${badge}</button>`;
    }).join('') : `<div class="none">${t('ui.altsNone')}</div>`;
  }
  const agents = [...m.agents.entries()].sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...agents.map((a) => a[1]));
  const agEl = $('#agents');
  const agKey = I.getLang() + '|' + (st.agent || '') + '|' + agents.map(([a, n]) => a + ':' + n).join(',');
  if (agEl._k !== agKey) {
    agEl._k = agKey;
    agEl.innerHTML = agents.map(([a, n]) => `<button class="agent-row ${st.agent && st.agent !== a ? 'off' : ''}" data-agent="${esc(a)}" style="--c:${agentColor(a)}">
      <i></i><span>${esc(agentName(a))}</span><span class="bar"><i style="width:${(n / max) * 100}%;background:${agentColor(a)}"></i></span><span class="n">${n}</span></button>`).join('');
  }
  document.querySelectorAll('#sidebar .legend [data-status]').forEach((el) => {
    el.classList.toggle('on', el.dataset.status === st.statusFilter);
  });
}

/* ───────────────────────── timeline ───────────────────────── */
function describe(ev) {
  if (ev.op === 'relink') return t('ev.relink', { links: (ev.links || []).map(l => l.after ? l.after + ' → ' + l.target : l.target).join(', ') });
  const v = Object.assign({}, ev, { status: L(ev.status) });
  let base = t('ev.' + ev.op, v);
  if ((ev.op === 'choose' || ev.op === 'status') && ev.why) base += ` — ${ev.why}`;
  return ev.source ? `↺ ${base}` : base;
}
const when = (ev) => ev.at || ev.ts;
const evTarget = (ev) => (['choose', 'status', 'note', 'edit', 'focus'].includes(ev.op) ? ev.target : ev.id);

function renderTimeline() {
  const n = st.events.length;
  const ratio = (i) => (n <= 1 ? 1 : i / (n - 1));
  const ticks = $('#tlTicks');
  if (ticks._n !== n) {
    ticks._n = n;
    const dense = n > 400; // keep the DOM light on long histories: only forks and choices get ticks
    ticks.innerHTML = st.events.map((e, i) => {
      const big = e.op === 'decide' || e.op === 'choose';
      return dense && !big ? '' : `<i data-i="${i}" style="left:${ratio(i) * 100}%;--c:${agentColor(e.agent)}" class="${big ? 'big' : ''}"></i>`;
    }).join('');
  }
  for (const tk of ticks.children) tk.classList.toggle('past', +tk.dataset.i < st.cursor);
  const r = st.cursor ? ratio(st.cursor - 1) : 0;
  $('#tlFill').style.width = r * 100 + '%';
  $('#tlHandle').style.left = r * 100 + '%';
  const ev = st.events[st.cursor - 1];
  $('#tlText').innerHTML = ev ? `${chip(ev.agent)}<span class="mono" style="color:var(--ink-3)">#${ev.seq}</span>&nbsp; ${esc(describe(ev))}` : '—';
  $('#tlTime').textContent = ev ? fmt(when(ev), true) : '';
  $('#tlLive').classList.toggle('on', st.live);
  $('#tlPlay').classList.toggle('on', !!st.playing);
  const prevBtn = $('#tlPrev'), nextBtn = $('#tlNext');
  if (prevBtn) prevBtn.disabled = st.cursor <= 1;
  if (nextBtn) nextBtn.disabled = st.cursor >= n;
}

function setCursor(c, { live } = {}) {
  const n = st.events.length;
  c = Math.max(1, Math.min(n, c));
  st.cursor = c;
  st.live = live != null ? live : c === n;
  render();
}

function trackIndex(clientX) {
  const r = $('#tlTrack').getBoundingClientRect();
  const x = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
  return { idx: Math.round(x * Math.max(0, st.events.length - 1)), x };
}

function startPlayTimer() {
  clearInterval(st.playing);
  st.playing = setInterval(() => {
    if (st.cursor >= st.events.length) { clearInterval(st.playing); st.playing = null; st.live = true; renderTimeline(); return; }
    setCursor(st.cursor + 1, { live: false });
    const id = evTarget(st.events[st.cursor - 1]);
    if (id) ensureVisible(id);
  }, st.playSpeed);
}
function play() {
  if (st.playing) { clearInterval(st.playing); st.playing = null; renderTimeline(); return; }
  if (st.cursor >= st.events.length) st.cursor = 1;
  st.live = false;
  render();
  fit();
  startPlayTimer();
  renderTimeline();
}

/* ───────────────────────── drawer ───────────────────────── */
function select(id, { focus } = {}) {
  if (st.sel !== id) { st.editing = null; st.addingOpt = null; }
  st.sel = id;
  revealIfFolded(id);
  appEl.classList.add('drawer-open');
  $('#drawer').setAttribute('aria-hidden', 'false');
  render();
  renderDrawer(true);
  if (focus) focusNode(id); else setTimeout(() => ensureVisible(id), 60);
}
function closeDrawer() {
  st.sel = null;
  st.editing = null;
  st.addingOpt = null;
  appEl.classList.remove('drawer-open');
  $('#drawer').setAttribute('aria-hidden', 'true');
  render();
}

function agentPrompt(n) {
  const v = { id: n.id, title: n.title };
  if (n.type === 'option') return t(n.status === 'chosen' ? 'prompt.chosen' : 'prompt.revive', v);
  return t(n.type === 'decision' ? 'prompt.decision' : 'prompt.step', v);
}

function renderDrawer(animate) {
  const m = st.model, n = m.nodes.get(st.sel);
  if (!n) return;
  const body = $('#drawerBody');
  const s = nodeStatus(n);
  const sib = (o) => {
    const x = m.nodes.get(o);
    return `<button class="sib" data-go="${esc(o)}" style="--sc:${STATUS_COLOR[x.status]}"><div class="r"><span class="sid">${esc(x.id)}</span>${esc(x.title)}<span class="pill">${L(x.status)}</span></div>${x.detail ? `<p>${esc(x.detail)}</p>` : ''}${whyOf(x) && x.status !== 'proposed' ? `<p>${t('dr.whyPrefix')}${esc(whyOf(x))}</p>` : ''}</button>`;
  };
  const crumb = (id, me) => { const x = m.nodes.get(id); return `<button class="crumb ${me ? 'me' : ''}" data-go="${esc(id)}" style="--sc:${STATUS_COLOR[nodeStatus(x)]}"><i class="dot"></i><span class="sid">${esc(id)}</span>${esc(x.title)}</button>`; };
  const kids = m.children.get(n.id) || [];
  const hist = n.history.map((seq) => st.seqMap.get(seq)).filter(Boolean);
  const dec = n.type === 'option' ? m.nodes.get(n.decision) : null;

  let actions = '';
  if (!st.live) actions = `<div class="ro">${t('dr.readonly', { n: st.cursor })}</div>`;
  else if (n.type === 'option') {
    actions = `<div class="btns">
      ${n.status !== 'chosen' ? `<button class="abtn primary" data-act="choose">${t(n.status === 'proposed' ? 'act.choose' : 'act.revive')}</button>` : ''}
      ${['parked', 'rejected', 'failed'].filter((x) => x !== n.status).map((x) => `<button class="abtn" data-act="${x}">${t('act.' + x)}</button>`).join('')}</div>`;
  } else if (n.type === 'step') {
    actions = `<div class="btns">${['done', 'active', 'blocked', 'failed'].filter((x) => x !== n.status).map((x) => `<button class="abtn" data-act="${x}">${L(x)}</button>`).join('')}</div>`;
  }
  const writer = st.live;
  if (!writer && st.editing) st.editing = null;
  const editing = writer && st.editing === n.id;
  if (writer) for (const parent of M.predecessors(n)) actions += `<button class="detach-link" data-act="detach" data-parent="${esc(parent)}" title="${esc(t('ui.detachHint'))}">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="m8 13-2 2a3.5 3.5 0 0 0 5 5l2-2m3-7 2-2a3.5 3.5 0 0 0-5-5l-2 2M4 8l3 1M9 3l1 3m5 12 1 3m2-7 3 1"/></svg>
    <span>${esc(t('act.detach'))}</span><code>${esc(parent)} → ${esc(n.id)}</code></button>`;

  const multiReasons = n.reasons && n.reasons.length > 1;
  const whyHtml = multiReasons
    ? `<div class="dr-sec"><h4>${t('dr.reasons')}</h4><div class="notes">${n.reasons.map((r) => `<div class="note">${chip(r.agent)}<span class="mono reason-tm">${fmt(r.ts)}</span><div>${esc(r.why)}</div></div>`).join('')}</div></div>`
    : whyOf(n) ? `<div class="dr-sec"><h4>${t('dr.why')}</h4><div class="why">${esc(whyOf(n))}</div></div>` : '';
  const stale = M.staleDays(n);
  const revisitHtml = (n.revisit || stale)
    ? `<div class="dr-sec"><div class="revisitBox">${stale ? `<b>${esc(t('dr.stale', { n: stale }))}</b>` : ''}${n.revisit ? `<span>${esc(t('dr.revisit', { text: n.revisit }))}</span>` : ''}</div></div>`
    : '';
  const headEditBtn = writer && !editing
    ? `<button class="ibtn dr-edit-btn" data-act="edit-open" title="${esc(t('dr.edit'))}" aria-label="${esc(t('dr.edit'))}"><svg viewBox="0 0 20 20"><path d="M13.8 3.6a1.8 1.8 0 0 1 2.6 2.6L7.2 15.4 3.5 16.5l1.1-3.7 9.2-9.2Z"/></svg></button>`
    : '';
  const bodyTopHtml = editing
    ? `<div class="dr-edit-form">
        <label><span>${esc(t(n.type === 'decision' ? 'ui.questionTitle' : 'ui.blockTitle'))}</span><input id="editTitle" maxlength="160" value="${esc(n.title)}"></label>
        <label><span>${esc(t(n.type === 'decision' ? 'dr.context' : 'dr.detail'))}</span><textarea id="editDetail" rows="4" maxlength="4000">${esc(n.detail || '')}</textarea></label>
        <div class="btns"><button class="abtn primary" data-act="edit-save">${esc(t('dr.save'))}</button><button class="abtn" data-act="edit-cancel">${esc(t('ui.cancelBlock'))}</button></div>
      </div>`
    : `<div class="dr-title">${esc(n.title)}</div>
       <div class="dr-meta">${chip(n.createdBy)}<span>${t('dr.created', { time: fmt(n.createdAt, true) })}</span>${n.updatedAt !== n.createdAt ? `<span>${t('dr.updated', { agent: esc(agentName(n.updatedBy)), time: fmt(n.updatedAt) })}</span>` : ''}</div>
       ${n.sources && n.sources.length ? `<div class="dr-src">↺ ${t('dr.source')} · ${n.sources.map((x) => `<code>${esc(x)}</code>`).join(' ')}</div>` : ''}
       ${n.detail ? `<div class="dr-sec"><h4>${t(n.type === 'decision' ? 'dr.context' : 'dr.detail')}</h4><div class="prose">${esc(n.detail)}</div></div>` : ''}`;

  const addingOpt = writer && n.type === 'decision' && st.addingOpt === n.id;
  const addOptHtml = (writer && n.type === 'decision' && n.options.length < 8)
    ? addingOpt
      ? `<div class="dr-edit-form dr-opt-form">
          <label><span>${esc(t('ui.optionTitlePh'))}</span><input id="newOptTitle" maxlength="160" placeholder="${esc(t('ui.optionTitlePh'))}"></label>
          <label><span>${esc(t('ui.optionDetailPh'))}</span><textarea id="newOptDetail" rows="2" maxlength="2000" placeholder="${esc(t('ui.optionDetailPh'))}"></textarea></label>
          <div class="btns"><button class="abtn primary" data-act="opt-save">${esc(t('dr.save'))}</button><button class="abtn" data-act="opt-cancel">${esc(t('ui.cancelBlock'))}</button></div>
        </div>`
      : `<button class="abtn dr-add-opt" data-act="opt-open">${esc(t('ui.addOption'))}</button>`
    : '';
  const html = `
    <div class="dr-head" style="--sc:${STATUS_COLOR[s]}"><span class="pill">${t('type.' + n.type)} · ${L(s)}</span><span class="sid">${esc(n.id)}</span>
      ${headEditBtn}
      <button class="ibtn close" data-act="close" title="${t('dr.close')}" aria-label="${t('dr.close')}"><svg class="ico-x" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3 3 9"/></svg></button></div>
    ${bodyTopHtml}
    ${whyHtml}
    ${revisitHtml}
    ${n.refs && n.refs.length ? `<div class="dr-sec"><h4>${t('dr.refs')}</h4><div class="refs">${n.refs.map((r) => `<code>${esc(r)}</code>`).join('')}</div></div>` : ''}
    ${n.type === 'decision' ? `<div class="dr-sec"><h4>${t('dr.options', { n: n.options.length })}</h4><div class="sibs">${n.options.map(sib).join('')}</div>${addOptHtml}</div>` : ''}
    ${dec && dec.options.length > 1 ? `<div class="dr-sec"><h4>${t('dr.siblings')}</h4><div class="sibs">${dec.options.filter((o) => o !== n.id).map(sib).join('')}</div></div>` : ''}
    <div class="dr-sec"><h4>${t('dr.handoff')}</h4><div class="copybox"><p>${esc(agentPrompt(n))}</p><button class="abtn primary" data-act="copy">${t('dr.copy')}</button></div></div>
    <div class="dr-sec"><h4>${t('dr.actions')}</h4>${actions}
      ${writer ? `<textarea class="notein" id="noteIn" placeholder="${esc(t('dr.notePh'))}"></textarea>
      ${n.type === 'option' ? `<input class="revisitin" id="revisitIn" maxlength="300" value="${esc(n.revisit || '')}" placeholder="${esc(t('dr.revisitPh'))}">` : ''}
      <div class="btns" style="margin-top:8px"><button class="abtn" data-act="note">${t('act.note')}</button></div>` : ''}</div>
    <div class="dr-sec"><h4>${t('dr.lineage')}</h4><div class="crumbs">${M.lineage(m, n.id).map((id) => crumb(id, id === n.id)).join('')}</div></div>
    ${kids.length ? `<div class="dr-sec"><h4>${t('dr.next')}</h4><div class="crumbs">${kids.map((id) => crumb(id)).join('')}</div></div>` : ''}
    ${n.notes.length ? `<div class="dr-sec"><h4>${t('dr.notes', { n: n.notes.length })}</h4><div class="notes">${n.notes.map((x) => `<div class="note">${chip(x.agent)}<div>${esc(x.text)}</div></div>`).join('')}</div></div>` : ''}
    <div class="dr-sec"><h4>${t('dr.trace', { n: hist.length })}</h4><div class="hist">${hist.map((e) => `<button class="hev" data-seq="${e.seq}" style="--c:${agentColor(e.agent)}"><span class="tm">#${e.seq} · ${fmt(when(e), true)} · ${esc(agentName(e.agent))}${e.source ? ' · ↺ ' + esc(e.source) : ''}</span>${esc(describe(e))}</button>`).join('')}</div></div>`;

  const key = I.getLang() + (editing ? 'E:' : '') + (addingOpt ? 'O:' : '') + html;
  if (body._k === key) return;
  const keepNote = $('#noteIn') ? $('#noteIn').value : '';
  const keepRevisit = $('#revisitIn') ? $('#revisitIn').value : null;
  const sameNode = body._id === n.id;
  body._k = key; body._id = n.id;
  body.innerHTML = html;
  if (sameNode && $('#noteIn')) $('#noteIn').value = keepNote;
  if (sameNode && keepRevisit !== null && $('#revisitIn')) $('#revisitIn').value = keepRevisit;
  if (editing) $('#editTitle')?.focus();
  if (addingOpt) $('#newOptTitle')?.focus();
  if (sameNode && !animate) [...body.children].forEach((c) => (c.style.animation = 'none'));
  else body.scrollTop = 0;
}

async function act(name, parent) {
  if (name === 'clear-filter') return clearFilter();
  if (name === 'hit-prev' || name === 'hit-next') {
    if (!st.hits.length) return;
    const len = st.hits.length;
    st.hitIdx = name === 'hit-next'
      ? (st.hitIdx < 0 ? 0 : (st.hitIdx + 1) % len)
      : (st.hitIdx <= 0 ? len - 1 : st.hitIdx - 1);
    renderFilterChip(st.query.trim().toLowerCase());
    focusNode(st.hits[st.hitIdx]);
    ripple(st.hits[st.hitIdx], 'var(--teal)');
    return;
  }
  const n = st.model && st.model.nodes.get(st.sel);
  if (!n) return;
  if (name === 'close') return closeDrawer();
  if (name === 'detach') return detachBlock(n.id, parent);
  if (name === 'copy') { await api.copy(agentPrompt(n)); return toast(`<span>${t('toast.copied')}</span>`, 'var(--teal)'); }
  if (name === 'edit-open') { st.editing = n.id; return renderDrawer(); }
  if (name === 'edit-cancel') { st.editing = null; return renderDrawer(); }
  if (name === 'edit-save') {
    const title = ($('#editTitle')?.value || '').trim();
    const detail = ($('#editDetail')?.value || '').trim();
    if (!title) return $('#editTitle')?.focus();
    const root = st.root;
    const r = await api.append({ op: 'edit', target: n.id, title, detail, root });
    if (root !== st.root) return;
    if (r.error) return toast(esc(r.error), 'var(--failed)');
    st.editing = null;
    return renderDrawer();
  }
  if (name === 'opt-open') { st.addingOpt = n.id; return renderDrawer(); }
  if (name === 'opt-cancel') { st.addingOpt = null; return renderDrawer(); }
  if (name === 'opt-save') {
    const title = ($('#newOptTitle')?.value || '').trim();
    const detail = ($('#newOptDetail')?.value || '').trim();
    if (!title) return $('#newOptTitle')?.focus();
    const root = st.root;
    const r = await api.append({ op: 'option', id: n.id, title, detail, root });
    if (root !== st.root) return;
    if (r.error) return toast(esc(r.error), 'var(--failed)');
    st.addingOpt = null;
    if (r.text) onLog(r.text);
    const createdId = r.ev ? r.ev.id + '.' + r.ev.key : null;
    if (createdId) ripple(createdId, 'var(--teal)');
    return;
  }
  const text = ($('#noteIn') && $('#noteIn').value.trim()) || '';
  const revisit = ($('#revisitIn') && $('#revisitIn').value.trim()) || '';
  let body;
  if (name === 'note') { if (!text) return $('#noteIn').focus(); body = { op: 'note', target: n.id, text }; }
  else if (name === 'choose') body = { op: 'choose', target: n.id, why: text };
  else { body = { op: 'status', target: n.id, status: name, why: text }; if (revisit && (name === 'parked' || name === 'failed')) body.revisit = revisit; }
  const root = st.root;
  const r = await api.append({ ...body, root });
  if (root !== st.root) return;
  if (r.error) return toast(esc(r.error), 'var(--failed)');
  if ($('#noteIn')) $('#noteIn').value = '';
}

/* ───────────────────────── camera ───────────────────────── */
const cam = { x: 0, y: 0, k: 1, tx: 0, ty: 0, tk: 1, raf: 0, paintRaf: 0 };
function applyCam() {
  renderDays();
  world.style.transform = `translate3d(${cam.x}px,${cam.y}px,0) scale(${cam.k})`;
  const g = 26 * cam.k;
  grid.style.backgroundSize = `${g}px ${g}px`;
  grid.style.backgroundPosition = `${cam.x}px ${cam.y}px`;
  $('#zLabel').textContent = Math.round(cam.k * 100) + '%';
  world.classList.toggle('far', cam.k < 0.56);
  window.drawMinimap?.();
}
function scheduleCam() {
  if (cam.paintRaf) return;
  cam.paintRaf = requestAnimationFrame(() => { cam.paintRaf = 0; applyCam(); });
}
function animateCam() {
  if (cam.raf) return;
  const step = () => {
    const f = 0.16;
    cam.x += (cam.tx - cam.x) * f; cam.y += (cam.ty - cam.y) * f; cam.k += (cam.tk - cam.k) * f;
    const done = Math.abs(cam.tx - cam.x) < 0.3 && Math.abs(cam.ty - cam.y) < 0.3 && Math.abs(cam.tk - cam.k) < 0.0005;
    if (done) { cam.x = cam.tx; cam.y = cam.ty; cam.k = cam.tk; }
    applyCam();
    cam.raf = done ? 0 : requestAnimationFrame(step);
  };
  cam.raf = requestAnimationFrame(step);
}
function camTo(x, y, k, instant) {
  cam.tx = x; cam.ty = y; cam.tk = k;
  if (instant === 'frame') { cam.x = x; cam.y = y; cam.k = k; scheduleCam(); }
  else if (instant) { cam.x = x; cam.y = y; cam.k = k; applyCam(); }
  else animateCam();
}
function view() {
  const w = stageW || stage.clientWidth, h = stageH || stage.clientHeight;
  return { w: w - (appEl.classList.contains('drawer-open') ? 412 : 0), h: h - 90 };
}
function fit(instant) {
  if (!st.layout) return;
  const b = st.layout.bounds, v = view();
  const k = Math.max(0.18, Math.min(1.05, Math.min((v.w - 140) / b.w, (v.h - 120) / b.h)));
  camTo((v.w - b.w * k) / 2 - b.x * k, Math.max(40, (v.h - b.h * k) / 2) - b.y * k + 10, k, instant);
}
function focusNode(id, k) {
  revealIfFolded(id);
  const p = st.layout && st.layout.pos.get(id);
  if (!p) return;
  const v = view();
  k = k || Math.max(cam.tk, 0.85);
  camTo(v.w / 2 - (p.x + p.w / 2) * k, v.h / 2 - (p.y + p.h / 2) * k, k);
}
let headingCycle = null;
function returnToCurrent() {
  if (!st.root) return;
  const previous = st.live && headingCycle;
  clearInterval(st.playing);
  st.playing = null;
  setLinkMode(false);
  st.query = $('#search').value = '';
  st.agent = null;
  st.statusFilter = null;
  st.lastInteract = Date.now();
  setCursor(st.events.length, { live: true });
  const tips = M.headings(st.model);
  const ids = [...tips].reverse();
  if (tips.has(st.model.head)) ids.unshift(...ids.splice(ids.indexOf(st.model.head), 1));
  const key = JSON.stringify([st.root, st.events.length, ids]);
  const index = previous?.key === key && ids.length ? (previous.index + 1) % ids.length : 0;
  headingCycle = { key, index };
  const id = ids[index] || st.model.head;
  if (!id) return;
  const p = st.layout.pos.get(id), v = view();
  focusNode(id, Math.min(1.05, Math.max(.18, (v.w - 48) / p.w), Math.max(.18, (v.h - 80) / p.h)));
  ripple(id, 'var(--teal)');
}
function ensureVisible(id) {
  const p = st.layout && st.layout.pos.get(id);
  if (!p) return;
  const v = view();
  const sx = p.x * cam.tk + cam.tx, sy = p.y * cam.tk + cam.ty;
  if (sx < 40 || sy < 40 || sx + p.w * cam.tk > v.w - 40 || sy + p.h * cam.tk > v.h - 20) focusNode(id, cam.tk);
}
function zoomAt(f, mx, my) {
  const k = Math.max(0.15, Math.min(2.2, cam.tk * f));
  const px = (mx - cam.tx) / cam.tk, py = (my - cam.ty) / cam.tk;
  camTo(mx - px * k, my - py * k, k);
}

/* ───────────────────────── toasts ───────────────────────── */
function toast(html, color) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = html;
  if (color) el.style.boxShadow = `0 20px 40px -16px #000, inset 2px 0 0 ${color}`;
  $('#toasts').appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 500); }, 3800);
  const all = $('#toasts').children;
  if (all.length > 4) all[0].remove();
}
function ripple(id, color) {
  const el = els.get(id);
  if (!el) return;
  const r = document.createElement('span');
  r.className = 'ripple';
  r.style.setProperty('--c', color);
  el.firstElementChild.appendChild(r);
  setTimeout(() => r.remove(), 1700);
}

/* ───────────────────────── loading ───────────────────────── */
function clearCanvas() {
  els.clear(); edges.clear();
  blocksEl.innerHTML = ''; cardsEl.innerHTML = ''; edgeLayer.innerHTML = '';
}

// Only the built-in scenario changes language. Keep appended events and view state intact.
function localizedEvents(events) {
  const sample = tabs.get(st.root)?.samples?.[I.getLang()];
  return sample ? sample.concat(events.slice(sample.length)) : events;
}

function rebuildSeqMap() {
  st.seqMap = new Map();
  for (const e of st.events) st.seqMap.set(e.seq, e);
}

function load(root, text, viewState) {
  headingCycle = null;
  st.root = root;
  st._modelKey = '';
  st._layoutKey = '';
  loadMapEdits(root);
  loadFoldState(root);
  st.events = localizedEvents(M.parseLog(text).events);
  rebuildSeqMap();
  st.live = viewState?.live ?? true;
  st.cursor = st.live ? st.events.length : Math.min(st.events.length, viewState.cursor);
  st.sel = viewState?.sel || null; st.agent = viewState?.agent || null;
  st.statusFilter = viewState?.statusFilter || null;
  st.query = $('#search').value = viewState?.query || '';
  st.hitIdx = -1;
  if (viewState) { mapUndo = viewState.undo || []; mapRedo = viewState.redo || []; }
  appEl.classList.remove('no-project', 'drawer-open');
  appEl.classList.toggle('drawer-open', !!st.sel);
  $('#drawer').setAttribute('aria-hidden', String(!st.sel));
  const m0 = M.reduce(st.events);
  $('#projName').textContent = m0.meta.name || root.split(/[\\/]/).pop();
  $('#projPath').textContent = root;
  $('#projPath').title = root;
  clearCanvas();
  st.layout = layout(m0);
  if (viewState) camTo(viewState.x, viewState.y, viewState.k, true);
  else fit(true);
  render({ stagger: !viewState });
  loadAliases(root);
  if ($('#noteIn') && viewState?.note) $('#noteIn').value = viewState.note;
}

function onLog(text) {
  if (!st.root) return;
  const root = st.root;
  const prev = st.events.length;
  const next = localizedEvents(M.parseLog(text).events);
  if (next.length < prev) { st.events = next; rebuildSeqMap(); st.cursor = next.length; st.live = true; render(); return; }
  if (next.length === prev) return;
  st.events = next;
  rebuildSeqMap();
  const fresh = next.slice(prev);
  if (st.live) {
    st.cursor = next.length;
    render();
    fresh.slice(-3).forEach((ev, i) => setTimeout(() => {
      if (st.root !== root) return;
      toast(`${chip(ev.agent)}<span>${esc(describe(ev))}</span>`, agentColor(ev.agent));
      const id = evTarget(ev);
      if (id) ripple(id, agentColor(ev.agent));
    }, i * 220));
    const last = evTarget(fresh[fresh.length - 1]);
    if (last && Date.now() - st.lastInteract > 4000) setTimeout(() => st.root === root && ensureVisible(last), 300);
  } else {
    renderTimeline();
    toast(`<span>${t('toast.newEvents', { n: fresh.length })}</span>`, 'var(--teal)');
  }
}

function openDir(dir) { return navigate(() => openProject(dir)); }
async function openProject(dir) {
  const r = await api.openProject(dir);
  if (r.error) {
    if (r.error === 'unavailable' || tabs.has(dir)) return toast(esc(t('ui.unavailable')), 'var(--failed)');
    st.pendingDir = dir;
    appEl.classList.add('no-project');
    drawTabs();
    $('#initBox').hidden = false;
    $('#initMsg').innerHTML = t('ui.initMissing', { dir: esc(dir) });
    return;
  }
  $('#initBox').hidden = true;
  activateTab(r);
}

function renderScanBar(sources) {
  const bar = $('#scanBar');
  if (!bar) return;
  if (!sources || !Object.keys(sources).length) { bar.hidden = true; return; }
  const entries = Object.entries(sources);
  const weight = (s) => s.phase === 'done' || s.phase === 'idle' || s.phase === 'error' ? 1 : s.phase === 'summarize' ? 0.62 : 0.22;
  const pct = Math.max(12, Math.min(100, Math.round((entries.reduce((sum, [, s]) => sum + weight(s), 0) / Math.max(1, entries.length)) * 100)));
  const summarizing = entries.some(([, s]) => s.phase === 'summarize');
  const chips = entries.map(([src, s]) => {
    let lbl = '';
    let cls = '';
    if (s.phase === 'scan') lbl = t('scan.scanning');
    else if (s.phase === 'summarize') { lbl = t('scan.excerpts', { n: s.items || 0 }); cls = 'active'; }
    else if (s.phase === 'done') { lbl = s.added ? `+${s.added}` : '✓'; cls = 'done'; }
    else if (s.phase === 'idle') { lbl = '✓'; cls = 'done'; }
    else if (s.phase === 'error') { lbl = t('refresh.' + (s.error || 'failed')); cls = 'err'; }
    return `<span class="sc-chip ${cls}" style="--c:${agentColor(src)}"><i></i><b>${esc(agentName(src))}</b><span>${esc(lbl)}</span></span>`;
  }).join('');
  bar.innerHTML = `<div class="sc-row"><span class="sc-pulse"></span><span class="sc-lbl">${esc(t(summarizing ? 'scan.summarizing' : 'scan.running'))}</span><div class="sc-chips">${chips}</div><button type="button" class="sc-stop" id="stopRefresh">${esc(t('scan.stop'))}</button></div><div class="sc-track"><i style="width:${pct}%"></i></div>`;
  bar.hidden = false;
}

function showRefresh({ root, minutes, busy, manual, results, sources, canceled }) {
  const tab = tabs.get(root);
  if (tab) {
    tab.busy = !!busy;
    tab.scan = busy ? (sources || tab.scan || { claude: { phase: 'scan' }, codex: { phase: 'scan' }, antigravity: { phase: 'scan' } }) : null;
  }
  if (root !== st.root) return;
  const btn = $('#btnRefresh');
  btn.disabled = !api.refreshHistory;
  btn.classList.toggle('busy', !!busy);
  btn.classList.toggle('auto', !!minutes);
  renderScanBar(busy ? (tab?.scan || sources) : null);
  const lines = Object.entries(results || {}).map(([source, r]) => {
    const status = r.error ? t('refresh.' + r.error) : '+' + r.added + (r.remaining ? ' …' : '');
    return agentName(source) + ' ' + status;
  });
  btn.title = [t('ui.refresh'), minutes && t('refresh.interval', { n: minutes }), ...lines].filter(Boolean).join('\n');
  btn.setAttribute('aria-label', btn.title);
  if (canceled) {
    toast(esc(t('scan.stopped')), 'var(--ink-3)');
    return;
  }
  if (results && (manual || Object.values(results).some(r => r.error || r.added))) {
    toast(esc(lines.join(' · ')), Object.values(results).some(r => r.error) ? 'var(--failed)' : 'var(--teal)');
  }
}

async function pick() { const d = await api.pickFolder(); if (d) openDir(d); }

function renderRecent(list) {
  st.recent = list || [];
  $('#recent').innerHTML = list.length ? `<h5>${t('ui.recent')}</h5>` + list.slice(0, 6).map((d) => `<button class="rec" data-dir="${esc(d)}"><b>${esc(d.split(/[\\/]/).pop())}</b><span>${esc(d)}</span></button>`).join('') : '';
}

function renderDiscovered(list) {
  st.discovered = list || [];
  const box = $('#discovered');
  if (!box) return;
  const recentSet = new Set((st.recent || []).map((d) => d.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()));
  const filtered = st.discovered.filter((w) => !recentSet.has(w.dir.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase())).slice(0, 5);
  box.innerHTML = filtered.length
    ? `<h5>${esc(t('ui.discovered'))}</h5>` + filtered.map((w) => {
        const dots = (w.agents || []).map((a) => `<i style="--c:${agentColor(a)}" title="${esc(agentName(a))}"></i>`).join('');
        return `<button class="rec" data-dir="${esc(w.dir)}"><b>${esc(w.name)}</b><span class="rec-path">${esc(w.dir)}</span><span class="rec-meta"><span class="rec-dots">${dots}</span><span>${esc(t('ui.sessionsCount', { n: w.count }))}</span></span></button>`;
      }).join('')
    : '';
}

function renderAliasChips(aliases) {
  st.aliases = aliases || [];
  const el = $('#sbAliases');
  if (!el) return;
  const chips = st.aliases.map((d) => {
    const name = d.split(/[\\/]/).filter(Boolean).pop() || d;
    return `<span class="alias-chip" title="${esc(d)}"><span>+${esc(name)}</span><button type="button" data-rm-alias="${esc(d)}" aria-label="${esc(t('dr.close'))}"><svg viewBox="0 0 12 12"><path d="M3 3l6 6M9 3 3 9"/></svg></button></span>`;
  }).join('');
  el.innerHTML = chips + `<button type="button" class="alias-add" id="openAliasBtn">${esc(t('ui.linkFolder'))}</button>`;
}

async function loadAliases(root) {
  if (!api.projectAliases || !root) return renderAliasChips([]);
  try {
    const r = await api.projectAliases({ root, action: 'list' });
    if (st.root === root) renderAliasChips(r?.aliases || []);
  } catch (_) {
    if (st.root === root) renderAliasChips([]);
  }
}

function bindAliasDialog() {
  const dlg = $('#aliasDialog');
  if (!dlg) return;
  const curEl = $('#aliasCurrent'), detEl = $('#aliasDetected');
  const norm = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  async function paint() {
    if (!st.root) return;
    const listRes = await api.projectAliases({ root: st.root, action: 'list' });
    const aliases = listRes?.aliases || [];
    renderAliasChips(aliases);
    curEl.innerHTML = aliases.length
      ? aliases.map((d) => `<div class="agentCard ok"><div class="cn-row"><i class="cn-dot" style="--c:var(--teal)"></i><div class="cn-info"><div class="cn-top"><b>${esc(d.split(/[\\/]/).filter(Boolean).pop() || d)}</b></div><div class="cn-path" title="${esc(d)}">${esc(d)}</div></div><button type="button" class="abtn cn-disc" data-rm-dlg-alias="${esc(d)}">${esc(t('connect.disconnect'))}</button></div></div>`).join('')
      : `<div class="cn-empty">${esc(t('ui.linkedNone'))}</div>`;
    detEl.innerHTML = `<div class="cn-empty">${esc(t('connect.scanning'))}</div>`;
    const found = await api.discoverWorkspaces?.() || [];
    renderDiscovered(found);
    const linked = new Set([norm(st.root), ...aliases.map(norm)]);
    const candidates = found.filter((w) => !linked.has(norm(w.dir)));
    detEl.innerHTML = candidates.length
      ? candidates.map((w) => `<div class="agentCard ready"><div class="cn-row"><span class="rec-dots">${(w.agents || []).map((a) => `<i style="--c:${agentColor(a)}"></i>`).join('')}</span><div class="cn-info"><div class="cn-top"><b>${esc(w.name)}</b><span class="cn-pill">${esc(t('ui.sessionsCount', { n: w.count }))}</span></div><div class="cn-path" title="${esc(w.dir)}">${esc(w.dir)}</div></div><button type="button" class="abtn primary cn-disc" data-add-alias="${esc(w.dir)}">${esc(t('ui.linkAction'))}</button></div></div>`).join('')
      : `<div class="cn-empty">${esc(t('connect.none'))}</div>`;
  }
  async function add(dir) {
    if (!dir || !st.root) return;
    const r = await api.projectAliases({ root: st.root, action: 'add', dir });
    if (r && !r.error) toast(esc(t('toast.aliasAdded')), 'var(--teal)');
    await paint();
  }
  async function remove(dir) {
    if (!dir || !st.root) return;
    await api.projectAliases({ root: st.root, action: 'remove', dir });
    if (dlg.open) await paint();
    else await loadAliases(st.root);
  }
  $('#sbAliases')?.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-rm-alias]');
    if (rm) return remove(rm.dataset.rmAlias);
    if (e.target.closest('#openAliasBtn') && st.root) { dlg.showModal(); paint(); }
  });
  $('#closeAlias')?.addEventListener('click', () => dlg.close());
  $('#aliasClose')?.addEventListener('click', () => dlg.close());
  $('#aliasBrowse')?.addEventListener('click', async () => { const d = await api.pickFolder(); if (d) await add(d); });
  dlg.addEventListener('click', (e) => {
    const r = dlg.getBoundingClientRect();
    if (e.target === dlg && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) dlg.close();
    const addBtn = e.target.closest('[data-add-alias]');
    if (addBtn) return add(addBtn.dataset.addAlias);
    const rmBtn = e.target.closest('[data-rm-dlg-alias]');
    if (rmBtn) return remove(rmBtn.dataset.rmDlgAlias);
  });
}

/* ───────────────────────── interaction ───────────────────────── */
function bindWelcomeTools() {
  const help = $('#shortcuts'), menu = $('#exportMenu');
  const steps = ['move', 'select', 'pan', 'connect', 'detach', 'replay'];
  const keys = help.querySelector('details');
  let page = 0;
  function showStep(index) {
    page = index;
    const step = steps[page];
    $('#tour img').src = 'guide/' + step + '.gif';
    $('#tour h3').textContent = t('guide.' + step);
    $('#tour p').textContent = t('guide.' + step + 'Text');
    $('#tour footer span').textContent = (page + 1) + ' / ' + steps.length;
    $('#prevStep').disabled = page === 0;
    $('#nextStep').textContent = t(page + 1 === steps.length ? 'guide.done' : 'guide.next');
  }
  function openGuide(keyboard) {
    keys.open = keyboard;
    showStep(0);
    help.showModal();
    help.scrollTop = 0;
  }
  $('#btnHelp').onclick = () => openGuide(false);
  $('#prevStep').onclick = () => showStep(page - 1);
  $('#nextStep').onclick = () => page + 1 === steps.length ? help.close() : showStep(page + 1);
  help.onclose = () => $('#tour img').removeAttribute('src');
  help.querySelector('button').onclick = () => help.close();
  help.onclick = e => {
    const r = help.getBoundingClientRect();
    if (e.target === help && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) help.close();
  };
  window.addEventListener('keydown', e => {
    if (help.open || menu.matches(':popover-open') || $('#languageMenu').matches(':popover-open')) {
      if (help.open && !keys.open && ['ArrowLeft','ArrowRight'].includes(e.key)) {
        e.preventDefault();
        showStep(Math.max(0, Math.min(steps.length - 1, page + (e.key === 'ArrowLeft' ? -1 : 1))));
      }
      e.stopImmediatePropagation();
      return;
    }
    if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey || e.isComposing ||
        e.target.closest('input,textarea,select,dialog') || e.target.isContentEditable) return;
    e.preventDefault();
    openGuide(true);
  }, true);
  $('#btnDemo').onclick = () => navigate(async () => {
    const root = await api.openDemo(I.getLang());
    if (!root) throw new Error('demo');
    try { localStorage.removeItem(offsetsKey(root)); } catch {}
    await openProject(root);
    $('#btnDemo').blur();
  });
  $('#copySetup').onclick = async () => {
    await api.copy(t('ui.setupPrompt'));
    toast(esc(t('toast.copied')), 'var(--teal)');
  };
  $('#btnExport').popoverTargetElement = menu;
  menu.onbeforetoggle = () => {
    const empty = !st.root || !st.model?.nodes.size;
    $('#copyBrief').disabled = empty;
    $('#exportMd').disabled = empty;
    $('#copyMermaid').disabled = empty;
    $('#exportSvg').disabled = empty;
    menu.style.right = (innerWidth - $('#btnExport').getBoundingClientRect().right) + 'px';
  };
  const failed = () => toast(esc(t('toast.exportFail')), 'var(--failed)');
  function buildExportSvg() {
    if (!st.model || !st.layout || !st.model.nodes.size) return null;
    const light = document.documentElement.dataset.theme === 'light';
    const b = st.layout.bounds, pad = 48;
    const vw = Math.ceil(b.w + pad * 2), vh = Math.ceil(b.h + pad * 2 + 28);
    const ox = -b.x + pad, oy = -b.y + pad;
    const pal = light
      ? { bg: '#f4f6fb', blockFill: 'rgba(98,67,198,.055)', blockStroke: 'rgba(98,67,198,.28)', card: '#ffffff', stroke: 'rgba(30,45,80,.14)', ink: '#141a2b', ink2: '#4f5870', ink3: '#7c859e', edge: 'rgba(70,88,130,.35)', chosen: '#355ec7', done: '#087758', active: '#6740cc', parked: '#c08214', failed: '#be354a', rejected: '#8c94a6', blocked: '#c25e1e', proposed: '#828ca1' }
      : { bg: '#07080c', blockFill: 'rgba(157,140,255,.06)', blockStroke: 'rgba(157,140,255,.28)', card: '#12151f', stroke: 'rgba(255,255,255,.11)', ink: '#f2f3f7', ink2: '#a4abbe', ink3: '#6f778c', edge: 'rgba(180,192,225,.28)', chosen: '#8ea6ff', done: '#5fd6a8', active: '#a48cff', parked: '#efb75e', failed: '#ff6f7d', rejected: '#525868', blocked: '#ff9f5a', proposed: '#6f778c' };
    const clip = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
    const headings = M.headings(st.model);
    const activeSet = new Set(M.upstream(st.model, headings));
    const out = [`<svg xmlns="http://www.w3.org/2000/svg" width="${vw}" height="${vh}" viewBox="0 0 ${vw} ${vh}" font-family="system-ui,-apple-system,Segoe UI,sans-serif">`,
      `<rect width="${vw}" height="${vh}" fill="${pal.bg}"/>`];
    for (const e of st.layout.edges) {
      const sh = { ...e, x1: e.x1 + ox, y1: e.y1 + oy, x2: e.x2 + ox, y2: e.y2 + oy };
      const from = st.model.nodes.get(e.from), to = st.model.nodes.get(e.to);
      const on = activeSet.has(e.from) && activeSet.has(e.to);
      const failed = (from?.type === 'option' && from.status === 'failed') || (to?.type === 'step' && to.status === 'failed');
      const dead = from?.type === 'option' && from.status === 'rejected';
      if (on) out.push(`<path d="${edgePath(sh)}" fill="none" stroke="${pal.active}" stroke-width="2.2"/>`);
      else if (failed) out.push(`<path d="${edgePath(sh)}" fill="none" stroke="${pal.failed}" stroke-width="1.5" stroke-dasharray="4 5" opacity="0.72"/>`);
      else if (dead) out.push(`<path d="${edgePath(sh)}" fill="none" stroke="${pal.edge}" stroke-width="1.3" stroke-dasharray="3 5" opacity="0.6"/>`);
      else out.push(`<path d="${edgePath(sh)}" fill="none" stroke="${pal.edge}" stroke-width="1.6"/>`);
    }
    for (const id of st.layout.order) {
      const n = st.model.nodes.get(id), p = st.layout.pos.get(id);
      if (!n || !p || n.type !== 'decision') continue;
      const x = p.x + ox, y = p.y + oy, sc = pal[n.status] || pal.active;
      out.push(`<rect x="${x}" y="${y}" width="${p.w}" height="${p.h}" rx="14" fill="${pal.blockFill}" stroke="${pal.blockStroke}" stroke-width="1.2"/>`);
      out.push(`<text x="${x + 16}" y="${y + 28}" font-size="13" font-weight="600" fill="${pal.ink}">${esc(n.id)}  ${esc(clip(n.title, 46))}</text>`);
      if (n.detail) out.push(`<text x="${x + 16}" y="${y + 46}" font-size="11" fill="${pal.ink3}">${esc(clip(n.detail, 76))}</text>`);
      out.push(`<text x="${x + p.w - 16}" y="${y + 28}" text-anchor="end" font-size="11" fill="${sc}">${esc(L(n.status))}</text>`);
    }
    for (const id of st.layout.order) {
      const n = st.model.nodes.get(id), p = st.layout.pos.get(id);
      if (!n || !p || n.type === 'decision') continue;
      const x = p.x + ox, y = p.y + oy, sc = pal[n.status] || pal.proposed;
      out.push(`<rect x="${x}" y="${y}" width="${p.w}" height="${p.h}" rx="12" fill="${pal.card}" stroke="${n.status === 'chosen' ? sc : pal.stroke}" stroke-width="${n.status === 'chosen' ? 1.8 : 1}"/>`);
      out.push(`<circle cx="${x + 16}" cy="${y + 20}" r="4" fill="${sc}"/>`);
      out.push(`<text x="${x + 26}" y="${y + 24}" font-size="11" font-weight="600" fill="${pal.ink3}">${esc(n.id)}</text>`);
      out.push(`<text x="${x + 14}" y="${y + 50}" font-size="13.5" font-weight="600" fill="${pal.ink}">${esc(clip(n.title, 26))}</text>`);
      if (n.detail) out.push(`<text x="${x + 14}" y="${y + 72}" font-size="11.5" fill="${pal.ink2}">${esc(clip(n.detail, 34))}</text>`);
      out.push(`<text x="${x + 14}" y="${y + p.h - 14}" font-size="10.5" fill="${sc}">${esc(L(n.status))}</text>`);
    }
    const name = st.model.meta.name || st.root.split(/[\\/]/).pop();
    out.push(`<text x="${vw - pad}" y="${vh - 16}" text-anchor="end" font-size="11" fill="${pal.ink3}">Forkline · ${esc(name)}</text></svg>`);
    return out.join('\n');
  }
  $('#copyBrief').onclick = async () => {
    menu.hidePopover();
    try {
      if (!await api.exportBrief(st.root)) return failed();
      toast(esc(t('toast.briefCopied')), 'var(--teal)');
    } catch { failed(); }
  };
  $('#exportMd').onclick = async () => {
    menu.hidePopover();
    try {
      const p = await api.exportBrief(st.root, { save: true });
      if (p) toast(esc(t('toast.exported', { path: p })), 'var(--teal)');
    } catch { failed(); }
  };
  $('#copyMermaid').onclick = async () => {
    menu.hidePopover();
    try {
      if (!await api.exportMermaid(st.root)) return failed();
      toast(esc(t('toast.mermaid')), 'var(--teal)');
    } catch { failed(); }
  };
  $('#exportSvg').onclick = async () => {
    menu.hidePopover();
    try {
      const svg = buildExportSvg();
      if (!svg) return failed();
      const p = await api.exportSvg(svg);
      if (p) toast(esc(t('toast.exported', { path: p })), 'var(--teal)');
    } catch { failed(); }
  };
  $('#exportPng').onclick = async () => {
    menu.hidePopover();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    try {
      const p = await api.exportPng();
      if (p) toast(esc(t('toast.exported', { path: p })), 'var(--teal)');
    } catch { failed(); }
  };
}

function bindConnectAgents() {
  const dlg = $('#connectDialog'), listEl = $('#agentList'), applyBtn = $('#applyConnect'), restartEl = $('#connectRestart');
  const LABELS = { claude: 'Claude Code', 'claude-hook': t('connect.hookTitle'), codex: 'Codex', gemini: 'Gemini CLI / Antigravity', antigravity: 'Antigravity', cursor: 'Cursor' };
  let latest = [];
  function paintBadge(items) {
    const btn = $('#btnConnect');
    const connected = items.filter((x) => x.status === 'ok').length;
    const ready = items.filter((x) => x.status === 'added' || x.status === 'updated').length;
    btn.classList.toggle('connected', connected > 0 && ready === 0);
    btn.classList.toggle('ready', ready > 0);
    const total = connected + ready;
    btn.title = total ? `${t('connect.title')} (${connected}/${total})` : t('connect.title');
    btn.setAttribute('aria-label', btn.title);
  }
  function updateApplyBtn() {
    const checked = listEl.querySelectorAll('input[type=checkbox]:checked').length;
    applyBtn.disabled = checked === 0;
  }
  function renderList(items) {
    latest = items;
    paintBadge(items);
    if (!items.length) { listEl.innerHTML = `<div class="cn-empty">${esc(t('connect.none'))}</div>`; applyBtn.disabled = true; return; }
    listEl.innerHTML = items.map((it) => {
      const canSelect = it.status === 'added' || it.status === 'updated';
      const isOk = it.status === 'ok';
      const isConnected = isOk || it.status === 'updated';
      const statusCls = isOk ? 'ok' : canSelect ? 'ready' : it.status === 'manual' ? 'warn' : 'muted';
      const statusText = t('connect.st.' + (['ok', 'added', 'updated', 'missing', 'manual', 'removed', 'error'].includes(it.status) ? it.status : 'error'));
      const check = canSelect ? `<label class="cn-chk"><input type="checkbox" value="${esc(it.name)}" checked><span></span></label>` : '';
      const disconnect = isConnected ? `<button type="button" class="abtn cn-disc" data-disc="${esc(it.name)}">${esc(t('connect.disconnect'))}</button>` : '';
      const manual = it.status === 'manual' && it.note ? `<div class="cn-manual"><code title="${esc(it.note)}">${esc(it.note)}</code><button type="button" class="abtn" data-copy-cmd="${esc(it.note)}">${esc(t('dr.copy'))}</button></div>` : '';
      const errNote = it.status === 'error' && it.note ? `<div class="cn-err">${esc(it.note)}</div>` : '';
      const label = it.name === 'claude-hook' ? t('connect.hookTitle') : (LABELS[it.name] || agentName(it.name));
      const subText = it.status === 'missing' ? t('connect.notFound') : (it.name === 'claude-hook' ? t('connect.hookSub') : it.file);
      return `<div class="agentCard ${statusCls}" style="--c:${agentColor(it.name === 'claude-hook' ? 'claude' : it.name)}">
        <div class="cn-row">
          ${check}
          <i class="cn-dot"></i>
          <div class="cn-info">
            <div class="cn-top"><b>${esc(label)}</b><span class="cn-pill ${statusCls}">${esc(statusText)}</span></div>
            <div class="cn-path" title="${esc(it.file || '')}">${esc(subText)}</div>
          </div>
          ${disconnect}
        </div>
        ${manual}${errNote}
      </div>`;
    }).join('');
    updateApplyBtn();
  }
  async function scan(keepRestart, fast = false) {
    if (!api.setupInspect) return;
    if (!keepRestart) restartEl.hidden = true;
    const res = await api.setupInspect({ fast });
    if (res && Array.isArray(res.items)) renderList(res.items);
  }
  async function openModal() {
    restartEl.hidden = true;
    listEl.innerHTML = `<div class="cn-empty">${esc(t('connect.scanning'))}</div>`;
    applyBtn.disabled = true;
    dlg.showModal();
    await scan(false);
  }
  $('#btnConnect').onclick = openModal;
  $('#btnConnect2').onclick = openModal;
  $('#closeConnect').onclick = () => dlg.close();
  $('#cancelConnect').onclick = () => dlg.close();
  $('#rescanAgents').onclick = () => scan(false);
  dlg.onclick = (e) => {
    const r = dlg.getBoundingClientRect();
    if (e.target === dlg && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) dlg.close();
  };
  listEl.addEventListener('change', updateApplyBtn);
  listEl.addEventListener('click', async (e) => {
    const disc = e.target.closest('[data-disc]');
    if (disc) {
      disc.disabled = true;
      await api.setupApply({ agents: [disc.dataset.disc], remove: true });
      await scan(true);
      restartEl.hidden = false;
      toast(esc(t('connect.disconnected')), 'var(--parked)');
      return;
    }
    const cp = e.target.closest('[data-copy-cmd]');
    if (cp) { await api.copy(cp.dataset.copyCmd); toast(esc(t('toast.copied')), 'var(--teal)'); }
  });
  applyBtn.onclick = async () => {
    const agents = [...listEl.querySelectorAll('input[type=checkbox]:checked')].map((i) => i.value);
    if (!agents.length) return;
    applyBtn.disabled = true;
    try {
      const r = await api.setupApply({ agents, remove: false });
      await scan(true);
      if (r && Array.isArray(r.items) && r.items.some((x) => x.status === 'added' || x.status === 'updated')) {
        restartEl.hidden = false;
        toast(esc(t('connect.done')), 'var(--teal)');
      }
    } finally { updateApplyBtn(); }
  };
  return { scan };
}

function renderMdSafe(raw) {
  const inline = (s) => esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
  const lines = String(raw || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let inList = false;
  const closeList = () => { if (inList) { out.push('</ul>'); inList = false; } };
  for (const line of lines) {
    const tr = line.trim();
    if (!tr) { closeList(); continue; }
    const h = /^(#{1,4})\s+(.+)$/.exec(tr);
    if (h) { closeList(); out.push(`<h4>${inline(h[2])}</h4>`); continue; }
    const li = /^[-*]\s+(.+)$/.exec(tr);
    if (li) {
      if (!inList) { out.push('<ul>'); inList = true; }
      out.push(`<li>${inline(li[1])}</li>`);
      continue;
    }
    closeList();
    out.push(`<p>${inline(tr)}</p>`);
  }
  closeList();
  return out.join('');
}

function bindUpdateDialog() {
  const dlg = $('#updateDialog'), verBtn = $('#btnVersion'), titleEl = $('#updateTitle');
  const verEl = $('#updVer'), dateEl = $('#updDate'), bodyEl = $('#updBody');
  const progEl = $('#updProgress'), progLbl = $('#updProgLbl'), progPct = $('#updProgPct'), progFill = $('#updProgFill');
  const statusEl = $('#updStatus'), actionsEl = $('#updActions'), checkBtn = $('#updCheck');
  if (!dlg || !verBtn) return { open: () => {} };

  let cur = { status: 'idle', currentVersion: st.version || '', version: null, notes: '', date: '', percent: 0, mode: 'manual', error: '' };
  let changelogCache = null;

  function paintBadge() {
    const v = cur.currentVersion || st.version || '';
    if (!v) { verBtn.hidden = true; return; }
    verBtn.hidden = false;
    const hasUpdate = ['available', 'downloading', 'downloaded'].includes(cur.status) && cur.version;
    verBtn.classList.toggle('has-update', hasUpdate);
    verBtn.classList.toggle('ready', cur.status === 'downloaded');
    verBtn.textContent = hasUpdate ? `↑ v${cur.version}` : `v${v}`;
    const tip = cur.status === 'downloaded' ? t('update.ready', { version: 'v' + cur.version })
      : cur.status === 'downloading' ? t('update.downloading', { version: 'v' + cur.version, pct: cur.percent })
      : cur.status === 'available' ? t('update.available', { version: 'v' + cur.version })
      : t('update.changelog');
    verBtn.title = tip;
    verBtn.setAttribute('aria-label', tip);
  }

  function renderDialog() {
    const hasIncoming = ['available', 'downloading', 'downloaded'].includes(cur.status) && cur.version;
    if (hasIncoming) {
      titleEl.textContent = cur.status === 'downloaded'
        ? t('update.ready', { version: 'v' + cur.version })
        : cur.status === 'downloading'
          ? t('update.downloading', { version: 'v' + cur.version, pct: cur.percent })
          : t('update.available', { version: 'v' + cur.version });
      verEl.textContent = `v${cur.currentVersion || st.version} → v${cur.version}`;
      dateEl.textContent = cur.date || '';
      bodyEl.innerHTML = cur.notes ? renderMdSafe(cur.notes) : `<p class="upd-empty">${esc(t('update.noNotes'))}</p>`;
    } else {
      titleEl.textContent = t('update.changelog');
      verEl.textContent = `v${cur.currentVersion || st.version}`;
      dateEl.textContent = '';
      const entries = changelogCache?.entries || [];
      bodyEl.innerHTML = entries.length
        ? entries.slice(0, 12).map((en) =>
            `<section class="upd-entry"><div class="upd-entry-h"><b>v${esc(en.version)}</b>${en.date ? `<span>${esc(en.date)}</span>` : ''}${en.version === (cur.currentVersion || st.version) ? `<i class="upd-cur">current</i>` : ''}</div>${renderMdSafe(en.notes)}</section>`
          ).join('')
        : `<p class="upd-empty">${esc(t('update.noNotes'))}</p>`;
    }

    const isDl = cur.status === 'downloading';
    progEl.hidden = !isDl;
    if (isDl) {
      progLbl.textContent = t('update.downloading', { version: 'v' + cur.version, pct: cur.percent });
      progPct.textContent = cur.percent + '%';
      progFill.style.width = cur.percent + '%';
    }

    checkBtn.disabled = cur.status === 'checking' || isDl;
    statusEl.textContent = cur.status === 'checking' ? t('update.checking')
      : cur.status === 'up-to-date' ? t('update.upToDate')
      : cur.status === 'error' ? t('update.checkFail')
      : cur.status === 'downloaded' ? t('update.detail')
      : '';

    if (cur.status === 'downloaded') {
      actionsEl.innerHTML = `<button type="button" class="pbtn ghost" id="updLater">${esc(t('update.exit'))}</button><button type="button" class="pbtn" id="updRestart">${esc(t('update.restart'))}</button>`;
    } else if (cur.status === 'available') {
      actionsEl.innerHTML = `<button type="button" class="pbtn ghost" id="updLater">${esc(t('update.later'))}</button><button type="button" class="pbtn" id="updDownload">${esc(t('update.openDownloads'))}</button>`;
    } else {
      actionsEl.innerHTML = `<button type="button" class="pbtn" id="updDone">${esc(t('guide.done'))}</button>`;
    }
  }

  async function open() {
    if (!changelogCache && api.getChangelog) {
      try { changelogCache = await api.getChangelog(); } catch (_) { changelogCache = { entries: [] }; }
    }
    renderDialog();
    if (!dlg.open) dlg.showModal();
  }

  api.onUpdate?.((next) => {
    cur = { ...cur, ...next };
    paintBadge();
    if (dlg.open) renderDialog();
    else if (next.autoOpen) open();
  });

  verBtn.onclick = open;
  $('#closeUpdate')?.addEventListener('click', () => dlg.close());
  checkBtn.onclick = () => api.updateCheck?.();
  actionsEl.addEventListener('click', (e) => {
    if (e.target.closest('#updDone') || e.target.closest('#updLater')) dlg.close();
    else if (e.target.closest('#updRestart')) api.updateInstall?.();
    else if (e.target.closest('#updDownload')) { api.updateOpenDownloads?.(); dlg.close(); }
  });
  dlg.onclick = (e) => {
    const r = dlg.getBoundingClientRect();
    if (e.target === dlg && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) dlg.close();
  };

  paintBadge();
  return { open, paintBadge };
}

function bind() {
  bindWelcomeTools();
  bindWorkspace();
  bindAliasDialog();
  const connectCtl = bindConnectAgents();
  const updateCtl = bindUpdateDialog();
  window.bindCanvasUX?.({ openConnect: () => $('#btnConnect').click(), refresh: (s) => refresh(s), openChangelog: () => updateCtl.open() });
  const refresh = settings => {
    if (!st.root || !api.refreshHistory) return;
    if (!settings && tabs.get(st.root)?.busy) return;
    api.refreshHistory(st.root, settings, I.getLang())
      .catch(() => toast(esc(t('refresh.failed')), 'var(--failed)'));
  };
  $('#btnRefresh').onclick = () => refresh(false);
  $('#btnRefresh').oncontextmenu = e => { e.preventDefault(); refresh(true); };
  $('#scanBar')?.addEventListener('click', (e) => {
    if (e.target.closest('#stopRefresh') && st.root) api.cancelRefresh?.(st.root);
  });
  $('#btnFoldParked')?.addEventListener('click', toggleFoldParked);
  $('#dayLines')?.addEventListener('click', (e) => {
    const span = e.target.closest('span[data-date]');
    if (!span || !st.root) return;
    e.stopPropagation();
    const date = span.dataset.date;
    if (st.collapsedDays.has(date)) st.collapsedDays.delete(date);
    else st.collapsedDays.add(date);
    saveFoldState();
    st._layoutKey = '';
    render();
  });
  api.onRefresh?.(showRefresh);
  api.onSystemTheme?.((theme) => applyTheme(theme));
  let drag = null;
  bindMapDrag();
  stage.addEventListener('pointerdown', (e) => {
    if (e.defaultPrevented || ![0,1].includes(e.button) || e.target.closest('#timeline, #drawer, .zoomctl, #empty, #blank, #toasts, #filterChip, #minimapWrap, #multiBar')) return;
    e.preventDefault();
    window.getSelection()?.removeAllRanges();
    drag = { x: e.clientX, y: e.clientY, cx: cam.tx, cy: cam.ty, moved: false, vx: 0, vy: 0, lx: e.clientX, ly: e.clientY, t: performance.now(), target: e.target, viaSpace: st.spacePan };
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) > 4) { drag.moved = true; stage.classList.add('panning'); if (drag.viaSpace) st.spaceDragged = true; }
    if (drag.moved) {
      const now = performance.now(), dt = Math.max(1, now - drag.t);
      drag.vx = (e.clientX - drag.lx) / dt; drag.vy = (e.clientY - drag.ly) / dt;
      drag.lx = e.clientX; drag.ly = e.clientY; drag.t = now;
      camTo(drag.cx + dx, drag.cy + dy, cam.tk, 'frame');
      st.lastInteract = Date.now();
    }
  });
  const endDrag = (e) => {
    if (!drag) return;
    stage.classList.remove('panning');
    if (drag.moved) {
      if (performance.now() - drag.t < 80) camTo(cam.tx + drag.vx * 180, cam.ty + drag.vy * 180, cam.tk);
    } else if (e.button === 0 && !e.altKey) {
      const hit = drag.target.closest('[data-id]');
      const chain = drag.target.closest('.edge[data-to]');
      if (hit) select(hit.dataset.id);
      else if (chain) select(chain.dataset.to);
      else if (st.sel) closeDrawer();
    }
    drag = null;
  };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', () => { drag = null; stage.classList.remove('panning'); });
  stage.addEventListener('dblclick', (e) => {
    if (!st.root) return;
    const under = document.elementsFromPoint(e.clientX, e.clientY);
    if (under.some(el => el.closest('#timeline,#drawer,.zoomctl,#empty,#blank,#toasts,#filterChip,#minimapWrap,#multiBar,.port-add'))) return;
    const hit = under.map(el => el.closest('[data-id]')).find(Boolean);
    if (hit && st.live && st.model?.nodes.has(hit.dataset.id)) {
      select(hit.dataset.id);
      st.editing = hit.dataset.id;
      renderDrawer();
    } else if (!hit) {
      fit();
    }
  });
  stage.addEventListener('wheel', (e) => {
    if (e.target.closest('#drawer')) return;
    e.preventDefault();
    if (stage.classList.contains('group-drag')) return;
    const r = stage.getBoundingClientRect();
    if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX - r.left, e.clientY - r.top);
    else camTo(cam.tx - e.deltaX, cam.ty, cam.tk);
    st.lastInteract = Date.now();
  }, { passive: false });

  let hoveredNode = null;
  const setHoverEdges = (id) => {
    if (hoveredNode === id) return;
    hoveredNode = id;
    for (const g of edges.values()) {
      const rel = id && (g.dataset.from === id || g.dataset.to === id);
      g.classList.toggle('hover-rel', !!rel);
    }
  };
  const onHoverIn = (e) => { const n = e.target.closest('[data-id]'); if (n) setHoverEdges(n.dataset.id); };
  const onHoverOut = (e) => { if (!e.relatedTarget || !e.relatedTarget.closest('[data-id]')) setHoverEdges(null); };
  cardsEl.addEventListener('pointerover', onHoverIn);
  cardsEl.addEventListener('pointerout', onHoverOut);
  blocksEl.addEventListener('pointerover', onHoverIn);
  blocksEl.addEventListener('pointerout', onHoverOut);

  document.addEventListener('click', (e) => {
    const statBtn = e.target.closest('[data-stat]');
    if (statBtn && st.model) {
      const kind = statBtn.dataset.stat;
      const matches = [...st.model.nodes.values()].filter((n) =>
        kind === 'step' ? n.type === 'step' : kind === 'decision' ? n.type === 'decision' : n.status === kind
      ).map((n) => n.id);
      if (matches.length) {
        const idx = (st.statCycle[kind] || 0) % matches.length;
        st.statCycle[kind] = idx + 1;
        select(matches[idx], { focus: true });
        ripple(matches[idx], 'var(--teal)');
      }
      return;
    }
    if (e.target.closest('[data-unfold-parked]')) { e.stopPropagation(); return toggleFoldParked(); }
    const go = e.target.closest('[data-go]');
    if (go) return select(go.dataset.go, { focus: true });
    const a = e.target.closest('[data-act]');
    if (a) return act(a.dataset.act, a.dataset.parent);
    const seq = e.target.closest('[data-seq]');
    if (seq) { const i = st.events.findIndex((x) => x.seq === +seq.dataset.seq); if (i >= 0) setCursor(i + 1); return; }
    const ag = e.target.closest('[data-agent]');
    if (ag) { st.agent = st.agent === ag.dataset.agent ? null : ag.dataset.agent; return render(); }
    const lg = e.target.closest('#sidebar .legend [data-status]');
    if (lg && st.root) { st.statusFilter = st.statusFilter === lg.dataset.status ? null : lg.dataset.status; return render(); }
    const rec = e.target.closest('[data-dir]');
    if (rec) return openDir(rec.dataset.dir);
  });

  $('#btnOpen').onclick = pick; $('#btnOpen2').onclick = pick;
  $('#btnTheme').onclick = () => {
    const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    applyTheme(theme);
    api.setPref('theme', theme);
  };
  const languages = $('#languageMenu');
  for (const [lang, name] of Object.entries(I.names)) {
    const b = document.createElement('button');
    b.lang = lang;
    b.textContent = name;
    b.setAttribute('aria-pressed', String(lang === I.getLang()));
    b.onclick = () => { languages.hidePopover(); setLang(lang); };
    languages.appendChild(b);
  }
  languages.addEventListener('beforetoggle', () => {
    languages.style.right = (innerWidth - $('#btnLang').getBoundingClientRect().right) + 'px';
  });
  $('#btnInit').onclick = async () => {
    const root = await api.initProject(st.pendingDir, I.getLang());
    if (!root) return;
    await openDir(root);
    toast(`<span>${t('toast.inited')}</span>`, 'var(--teal)');
  };
  const toggleSidebar = () => { appEl.classList.toggle('sb-hidden'); api.setPref('sidebar', !appEl.classList.contains('sb-hidden')); };
  const toggleMinimap = () => {
    st.minimap = !st.minimap;
    $('#btnMinimap')?.setAttribute('aria-pressed', String(st.minimap));
    api.setPref('minimap', st.minimap);
    window.drawMinimap?.();
  };
  $('#btnSidebar').onclick = toggleSidebar;
  $('#btnMinimap')?.addEventListener('click', toggleMinimap);
  $('#projPath').onclick = () => st.root && api.reveal();
  const resetZoom = () => { const v = view(); zoomAt(1 / cam.tk, v.w / 2, v.h / 2); };
  $('#zIn').onclick = () => { const v = view(); zoomAt(1.25, v.w / 2, v.h / 2); };
  $('#zOut').onclick = () => { const v = view(); zoomAt(0.8, v.w / 2, v.h / 2); };
  $('#zLabel').onclick = resetZoom;
  $('#zFit').onclick = () => fit();
  $('#zHead').onclick = returnToCurrent;
  const toolSelectBtn = $('#toolSelect');
  const setSelectTool = (on) => {
    st.selectTool = !!on;
    stage.classList.toggle('select-tool', st.selectTool);
    toolSelectBtn?.setAttribute('aria-pressed', String(st.selectTool));
  };
  if (toolSelectBtn) toolSelectBtn.onclick = () => setSelectTool(!st.selectTool);
  $('#blankNew')?.addEventListener('click', () => window.openCreateDialog?.('step', null));
  $('#blankConnect')?.addEventListener('click', () => $('#btnConnect').click());
  $('#tlPrev')?.addEventListener('click', () => { if (st.playing) play(); setCursor(st.cursor - 1); });
  $('#tlNext')?.addEventListener('click', () => { if (st.playing) play(); setCursor(st.cursor + 1); });
  const speeds = [{ ms: 900, lbl: '1×' }, { ms: 450, lbl: '2×' }, { ms: 1600, lbl: '0.5×' }];
  let speedIdx = 0;
  $('#tlSpeed')?.addEventListener('click', (e) => {
    speedIdx = (speedIdx + 1) % speeds.length;
    st.playSpeed = speeds[speedIdx].ms;
    e.currentTarget.textContent = speeds[speedIdx].lbl;
    if (st.playing) startPlayTimer();
  });
  $('#tlPlay').onclick = play;
  $('#tlLive').onclick = () => setCursor(st.events.length, { live: true });

  const track = $('#tlTrack'), tip = $('#tlTip');
  let scrub = false;
  const scrubTo = (x) => { const { idx } = trackIndex(x); if (st.playing) play(); if (idx + 1 !== st.cursor) setCursor(idx + 1); };
  track.addEventListener('pointerdown', (e) => { if (!st.events.length) return; scrub = true; track.classList.add('drag'); track.setPointerCapture(e.pointerId); scrubTo(e.clientX); });
  track.addEventListener('pointermove', (e) => {
    const { idx, x } = trackIndex(e.clientX);
    const ev = st.events[idx];
    if (ev) { tip.innerHTML = `${chip(ev.agent)} <span class="mono" style="color:var(--ink-3)">#${ev.seq}</span> ${esc(describe(ev))}`; tip.style.left = x * 100 + '%'; tip.classList.add('show'); }
    if (scrub) scrubTo(e.clientX);
  });
  track.addEventListener('pointerleave', () => tip.classList.remove('show'));
  track.addEventListener('pointerup', () => { scrub = false; track.classList.remove('drag'); });

  const search = $('#search');
  search.addEventListener('input', () => { st.query = search.value; st.hitIdx = -1; if (st.root) render(); });
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && st.hits.length) { st.hitIdx = (st.hitIdx + 1) % st.hits.length; focusNode(st.hits[st.hitIdx]); }
    if (e.key === 'Escape') { search.value = ''; st.query = ''; if (st.root) render(); search.blur(); }
  });

  window.addEventListener('keydown', (e) => {
    if (st.editing && e.target.closest('#drawer')) {
      if (e.key === 'Escape') { e.preventDefault(); st.editing = null; renderDrawer(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); act('edit-save'); return; }
      return;
    }
    if (st.addingOpt && e.target.closest('#drawer')) {
      if (e.key === 'Escape') { e.preventDefault(); st.addingOpt = null; renderDrawer(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); act('opt-save'); return; }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); search.focus(); search.select(); return; }
    if (e.target.matches('input, textarea') || !st.root || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    if (k === 'F5') { e.preventDefault(); refresh(false); return; }
    if (k === 'Escape') {
      if (st.selectTool) setSelectTool(false);
      else if (st.sel) closeDrawer();
      else if (st.query || st.agent || st.statusFilter) clearFilter();
    }
    else if (k === 'v' || k === 'V') setSelectTool(!st.selectTool);
    else if (k === 'a' || k === 'A') $('#tidyMap').click();
    else if (k === 'f' || k === 'F') fit();
    else if (k === 'h' || k === 'H') returnToCurrent();
    else if (k === 'b' || k === 'B') toggleSidebar();
    else if (k === 'm' || k === 'M') toggleMinimap();
    else if (k === 'l' || k === 'L') setCursor(st.events.length, { live: true });
    else if (k === ' ') {
      if (e.target.closest('button')) return;
      e.preventDefault();
      if (!e.repeat) { st.spacePan = true; st.spaceDragged = false; stage.classList.add('space-pan'); }
    }
    else if (k === 'ArrowLeft') setCursor(st.cursor - 1);
    else if (k === 'ArrowRight') setCursor(st.cursor + 1);
    else if (k === '=' || k === '+') $('#zIn').click();
    else if (k === '-') $('#zOut').click();
    else if (k === '0') resetZoom();
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === ' ' && st.spacePan) {
      const dragged = st.spaceDragged;
      st.spacePan = false;
      st.spaceDragged = false;
      stage.classList.remove('space-pan');
      if (!dragged) play();
    }
  });
  window.addEventListener('blur', () => {
    st.spacePan = false;
    st.spaceDragged = false;
    stage.classList.remove('space-pan');
  });

  if (typeof ResizeObserver === 'function') {
    new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r) { stageW = r.width; stageH = r.height; }
    }).observe(stage);
  }
  let rz = null;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => st.root && fit(), 120); });
  api.onLog(tabLog);
  api.onOpenDir(openDir);
  if (!api._preview) setTimeout(() => connectCtl.scan(false, true).catch(() => {}), 300);
}

function chooseLanguage() {
  const dialog = $('#firstLanguage');
  return new Promise(resolve => {
    dialog.oncancel = e => e.preventDefault();
    for (const [lang, name] of Object.entries(I.names)) {
      const b = document.createElement('button');
      b.lang = lang;
      b.textContent = name;
      b.autofocus = lang === I.getLang();
      b.onclick = () => {
        I.setLang(lang);
        api.setPref('lang', lang);
        dialog.close();
        resolve();
      };
      dialog.querySelector('div').append(b);
    }
    dialog.showModal();
  });
}

(async function boot() {
  applyCam();
  if (!api) return;
  const ini = await api.initial();
  if (ini.platform) document.documentElement.dataset.platform = ini.platform;
  if (ini.version) st.version = ini.version;
  I.setLang(ini.lang || (ini.prefs && ini.prefs.lang) || I.detect());
  const prefTheme = ini.prefs?.theme;
  const sysTheme = ini.resolvedTheme || (window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  applyTheme(prefTheme === 'light' || prefTheme === 'dark' ? prefTheme : sysTheme);
  const firstRun = window.forkline && !ini.lang && !I.supports(ini.prefs?.lang);
  if (firstRun) {
    $('#languageTitle').textContent = t('ui.chooseLanguage');
    await chooseLanguage();
  }
  if (ini.prefs && ini.prefs.sidebar === false) appEl.classList.add('sb-hidden');
  if (ini.prefs && ini.prefs.minimap === false) st.minimap = false;
  $('#btnMinimap')?.setAttribute('aria-pressed', String(st.minimap));
  if (!ini.offscreen) {
    const syncPause = () => appEl.classList.toggle('paused', document.hidden || !document.hasFocus());
    document.addEventListener('visibilitychange', syncPause);
    window.addEventListener('blur', syncPause);
    window.addEventListener('focus', syncPause);
    syncPause();
  }
  applyStatic();
  bind();
  renderRecent(ini.recent || []);
  if (!ini.offscreen && api.discoverWorkspaces) setTimeout(() => api.discoverWorkspaces().then(renderDiscovered).catch(() => {}), 180);
  if (firstRun) $('#btnHelp').click();
  if (ini.dir) await openDir(ini.dir);
  if (ini.select) setTimeout(() => select(ini.select), 1400);
  if (ini.focus) setTimeout(() => focusNode(ini.focus, 1), 1500);
})();
