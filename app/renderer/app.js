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
    append: async () => ({ error: 'read-only preview' }), copy: async () => true, reveal: async () => true, exportPng: async () => null,
    onLog: () => {}, onOpenDir: () => {}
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
const whyOf = (n) => n.why || (n.type === 'option' && n.status === 'parked' ? t('parked.default') : '');

const st = {
  root: null, events: [], cursor: 0, live: true, model: null, layout: null,
  sel: null, query: '', hits: [], hitIdx: -1, agent: null, playing: null, lastInteract: 0
};
const els = new Map();   // node id -> element
const edges = new Map(); // edge key -> <g>

/* ───────────────────────── i18n ───────────────────────── */
function applyTheme(theme) {
  const button = $('#btnTheme');
  document.documentElement.dataset.theme = theme;
  button.dataset.i18nTitle = theme === 'light' ? 'ui.dark' : 'ui.light';
  button.title = t(button.dataset.i18nTitle);
  button.setAttribute('aria-label', button.title);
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
}
function setLang(l) {
  const draft = $('#noteIn')?.value;
  I.setLang(l);
  if (tabs.get(st.root)?.samples) st.events = localizedEvents(st.events);
  applyStatic();
  drawTabs();
  api.setPref('lang', l);
  for (const el of els.values()) el.firstElementChild._html = null; // force re-render of card text
  $('#alts')._k = null; $('#tlTicks')._n = null; $('#drawerBody')._k = null;
  if (st.root) render();
  if (tabs.get(st.root)?.samples) $('#projName').textContent = st.events[0].name;
  if (draft && $('#noteIn')) $('#noteIn').value = draft;
}

/* ───────────────────────── layout ───────────────────────── */
function layout(m) { return dayLayout(m, M, S, mapOffsets); }

// Keep dates legible and anchored to the viewport while panning horizontally.
function renderDays() {
  const layer = $('#dayLines');
  const days = st.layout?.days || [];
  const height = stage.clientHeight;
  const visible = days.filter(d => {
    const y = cam.y + d.y * cam.k;
    return y >= -14 && y <= height + 14;
  });
  while (layer.childElementCount > visible.length) layer.lastChild.remove();
  visible.forEach((day, i) => {
    let line = layer.children[i];
    if (!line) {
      line = document.createElement('div');
      line.appendChild(document.createElement('span'));
      layer.appendChild(line);
    }
    if (line.firstChild.textContent !== day.date) line.firstChild.textContent = day.date;
    line.style.transform = 'translateY(' + Math.round(cam.y + day.y * cam.k) + 'px)';
  });
}

/* ───────────────────────── rendering ───────────────────────── */
const nodeStatus = (n) => (n.type === 'decision' ? n.status : n.status || 'active');

function matches(n, q) {
  return [n.id, n.title, n.detail, n.why, ...(n.notes || []).map((x) => x.text)].join('\n').toLowerCase().includes(q);
}

function cardHTML(heading, n) {
  const s = nodeStatus(n);
  const head = heading ? '<div class="pulse"></div><span class="headtag">HEADING</span>' : '';
  const notes = (n.notes.length ? `<span>✎ ${n.notes.length}</span>` : '') + (n.sources && n.sources.length ? `<span class="imp" title="${esc(t('dr.source'))}">↺</span>` : '');
  if (n.type === 'step') {
    return `${head}<div class="c-top"><i class="dot"></i><span class="sid">${esc(n.id)}</span>${chip(n.updatedBy || n.createdBy)}</div>
      <div class="c-title">${esc(n.title)}</div>${n.detail ? `<div class="c-detail">${esc(n.detail)}</div>` : ''}
      <div class="c-foot"><span class="st">${L(s)}</span>${notes}<span class="tm">${fmt(n.updatedAt)}</span></div>`;
  }
  return `${s === 'chosen' ? '<div class="ring"></div>' : ''}${head}
    <div class="c-top"><span class="key">${esc(n.key)}</span><span class="sid">${esc(n.id)}</span>${s !== 'proposed' ? chip(n.updatedBy) : ''}</div>
    <div class="c-title">${esc(n.title)}</div>${n.detail ? `<div class="c-detail">${esc(n.detail)}</div>` : ''}
    <div class="c-foot"><span class="st">${L(s)}</span>${notes}<span class="tm">${s === 'proposed' ? '' : fmt(n.updatedAt)}</span></div>`;
}

function blockHTML(heading, n) {
  const head = heading ? '<span class="headtag">HEADING</span>' : '';
  return `${head}<div class="bh"><span class="diamond"><i></i></span>
    <div class="ttl"><b><span class="sid">${esc(n.id)}</span> ${esc(n.title)}</b><span>${esc(n.detail || t('ui.blockBy', { agent: agentName(n.createdBy), time: fmt(n.createdAt) }))}</span></div>
    <span class="bst">${L(n.status)}</span></div>`;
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
  const m = st.model = M.reduce(st.events, st.cursor);
  if (!st.live && linking) setLinkMode(false);
  $('#mapHint').hidden = !st.live;
  $('#newBlock').disabled = !st.live || mapBusy;
  $('#connectBlocks').disabled = !st.live || mapBusy || m.nodes.size < 2;
  $('#undoMap').disabled = !st.live || !mapUndo.length || mapBusy;
  $('#tidyMap').disabled = !st.live || !m.nodes.size || mapBusy;
  if (!st.live) mapSelection.clear();
  const Lo = st.layout = layout(m);
  renderDays();
  appEl.classList.toggle('blank', m.nodes.size === 0);
  $('#copySetup').hidden = !st.live;
  const headings = M.headings(m);
  const active = new Set(M.upstream(m, headings));
  const trace = new Set(st.sel && m.nodes.has(st.sel) ? M.lineage(m, st.sel) : []);
  const q = st.query.trim().toLowerCase();
  const hitSet = new Set(q ? [...m.nodes.values()].filter((n) => matches(n, q)).map((n) => n.id) : []);
  st.hits = Lo.order.filter((id) => hitSet.has(id));
  const isDim = (n) => (q ? !hitSet.has(n.id) : st.agent ? n.createdBy !== st.agent && n.updatedBy !== st.agent : false);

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
      el.innerHTML = n.type === 'decision' ? '<div class="bx"></div>' : '<div class="card"></div>';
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
    el.style.setProperty('--sc', STATUS_COLOR[s] || 'var(--ink-3)');
    el.style.transform = `translate3d(${p.x}px,${p.y}px,0)`;
    el.style.width = p.w + 'px';
    el.style.height = p.h + 'px';
    const inner = el.firstElementChild;
    if (n.type !== 'option') inner.title = st.live ? [t('ui.dragMap'), n.after && t('ui.detachHint')].filter(Boolean).join('\n') : '';
    const html = n.type === 'decision' ? blockHTML(headings.has(id), n) : cardHTML(headings.has(id), n);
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
    } else {
      for (const p of g.children) setD(p, d);
    }
    g._d = d;
    g.setAttribute('class', cls);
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
}

function renderFilterChip(q) {
  const el = $('#filterChip');
  const label = q ? t('ui.filterSearch', { q: esc(st.query.trim()), n: st.hits.length })
    : st.agent ? t('ui.filterAgent', { agent: `<span class="chip" style="--c:${agentColor(st.agent)}"><i></i>${esc(agentName(st.agent))}</span>` }) : '';
  el.hidden = !label;
  if (label) el.innerHTML = `<span>${label}</span><button class="ibtn" data-act="clear-filter" title="${t('ui.clearFilter')}" aria-label="${t('ui.clearFilter')}">×</button>`;
}
function clearFilter() {
  st.agent = null; st.query = ''; $('#search').value = '';
  render();
}

/* ───────────────────────── sidebar ───────────────────────── */
function renderSidebar(m) {
  const nodes = [...m.nodes.values()];
  const count = (f) => nodes.filter(f).length;
  const alts = nodes.filter((n) => n.type === 'option' && (n.status === 'parked' || n.status === 'failed'))
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  $('#stats').innerHTML = [
    ['ui.steps', count((n) => n.type === 'step')], ['ui.decisions', count((n) => n.type === 'decision')],
    ['ui.parked', count((n) => n.status === 'parked')], ['ui.failed', count((n) => n.status === 'failed')]
  ].map(([k, v]) => `<div class="stat"><b>${v}</b><span>${t(k)}</span></div>`).join('');
  $('#altCount').textContent = alts.length;
  const altKey = I.getLang() + alts.map((n) => n.id + n.status + n.why).join('|');
  const altBox = $('#alts');
  if (altBox._k !== altKey) {
    altBox._k = altKey;
    altBox.innerHTML = alts.length ? alts.map((n, i) => {
      const d = m.nodes.get(n.decision);
      return `<button class="alt ${n.status}" data-go="${esc(n.id)}" style="animation-delay:${i * 40}ms"><span class="ic">${n.status === 'failed' ? '✗' : esc(n.key)}</span>
        <span class="t">${esc(n.title)}</span><span class="s">${esc(n.id)} · ${esc(d.title)}${whyOf(n) ? ' · ' + esc(whyOf(n)) : ''}</span></button>`;
    }).join('') : `<div class="none">${t('ui.altsNone')}</div>`;
  }
  const agents = [...m.agents.entries()].sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...agents.map((a) => a[1]));
  $('#agents').innerHTML = agents.map(([a, n]) => `<button class="agent-row ${st.agent && st.agent !== a ? 'off' : ''}" data-agent="${esc(a)}" style="--c:${agentColor(a)}">
    <i></i><span>${esc(agentName(a))}</span><span class="bar"><i style="width:${(n / max) * 100}%;background:${agentColor(a)}"></i></span><span class="n">${n}</span></button>`).join('');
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

function play() {
  if (st.playing) { clearInterval(st.playing); st.playing = null; renderTimeline(); return; }
  if (st.cursor >= st.events.length) st.cursor = 1;
  st.live = false;
  render();
  fit();
  st.playing = setInterval(() => {
    if (st.cursor >= st.events.length) { clearInterval(st.playing); st.playing = null; st.live = true; renderTimeline(); return; }
    setCursor(st.cursor + 1, { live: false });
    const id = evTarget(st.events[st.cursor - 1]);
    if (id) ensureVisible(id);
  }, 900);
  renderTimeline();
}

/* ───────────────────────── drawer ───────────────────────── */
function select(id, { focus } = {}) {
  st.sel = id;
  appEl.classList.add('drawer-open');
  $('#drawer').setAttribute('aria-hidden', 'false');
  render();
  renderDrawer(true);
  if (focus) focusNode(id); else setTimeout(() => ensureVisible(id), 60);
}
function closeDrawer() {
  st.sel = null;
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
  const hist = n.history.map((seq) => st.events.find((e) => e.seq === seq)).filter(Boolean);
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
  if (writer) for (const parent of M.predecessors(n)) actions += `<button class="detach-link" data-act="detach" data-parent="${esc(parent)}" title="${esc(t('ui.detachHint'))}">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="m8 13-2 2a3.5 3.5 0 0 0 5 5l2-2m3-7 2-2a3.5 3.5 0 0 0-5-5l-2 2M4 8l3 1M9 3l1 3m5 12 1 3m2-7 3 1"/></svg>
    <span>${esc(t('act.detach'))}</span><code>${esc(parent)} → ${esc(n.id)}</code></button>`;

  const html = `
    <div class="dr-head" style="--sc:${STATUS_COLOR[s]}"><span class="pill">${t('type.' + n.type)} · ${L(s)}</span><span class="sid">${esc(n.id)}</span>
      <button class="ibtn close" data-act="close" title="${t('dr.close')}" aria-label="${t('dr.close')}"><svg viewBox="0 0 20 20"><path d="M5 5l10 10M15 5 5 15"/></svg></button></div>
    <div class="dr-title">${esc(n.title)}</div>
    <div class="dr-meta">${chip(n.createdBy)}<span>${t('dr.created', { time: fmt(n.createdAt, true) })}</span>${n.updatedAt !== n.createdAt ? `<span>${t('dr.updated', { agent: esc(agentName(n.updatedBy)), time: fmt(n.updatedAt) })}</span>` : ''}</div>
    ${n.sources && n.sources.length ? `<div class="dr-src">↺ ${t('dr.source')} · ${n.sources.map((x) => `<code>${esc(x)}</code>`).join(' ')}</div>` : ''}
    ${n.detail ? `<div class="dr-sec"><h4>${t(n.type === 'decision' ? 'dr.context' : 'dr.detail')}</h4><div class="prose">${esc(n.detail)}</div></div>` : ''}
    ${whyOf(n) ? `<div class="dr-sec"><h4>${t('dr.why')}</h4><div class="why">${esc(whyOf(n))}</div></div>` : ''}
    ${n.refs && n.refs.length ? `<div class="dr-sec"><h4>${t('dr.refs')}</h4><div class="refs">${n.refs.map((r) => `<code>${esc(r)}</code>`).join('')}</div></div>` : ''}
    ${n.type === 'decision' ? `<div class="dr-sec"><h4>${t('dr.options', { n: n.options.length })}</h4><div class="sibs">${n.options.map(sib).join('')}</div></div>` : ''}
    ${dec && dec.options.length > 1 ? `<div class="dr-sec"><h4>${t('dr.siblings')}</h4><div class="sibs">${dec.options.filter((o) => o !== n.id).map(sib).join('')}</div></div>` : ''}
    <div class="dr-sec"><h4>${t('dr.handoff')}</h4><div class="copybox"><p>${esc(agentPrompt(n))}</p><button class="abtn primary" data-act="copy">${t('dr.copy')}</button></div></div>
    <div class="dr-sec"><h4>${t('dr.actions')}</h4>${actions}
      ${writer ? `<textarea class="notein" id="noteIn" placeholder="${esc(t('dr.notePh'))}"></textarea>
      <div class="btns" style="margin-top:8px"><button class="abtn" data-act="note">${t('act.note')}</button></div>` : ''}</div>
    <div class="dr-sec"><h4>${t('dr.lineage')}</h4><div class="crumbs">${M.lineage(m, n.id).map((id) => crumb(id, id === n.id)).join('')}</div></div>
    ${kids.length ? `<div class="dr-sec"><h4>${t('dr.next')}</h4><div class="crumbs">${kids.map((id) => crumb(id)).join('')}</div></div>` : ''}
    ${n.notes.length ? `<div class="dr-sec"><h4>${t('dr.notes', { n: n.notes.length })}</h4><div class="notes">${n.notes.map((x) => `<div class="note">${chip(x.agent)}<div>${esc(x.text)}</div></div>`).join('')}</div></div>` : ''}
    <div class="dr-sec"><h4>${t('dr.trace', { n: hist.length })}</h4><div class="hist">${hist.map((e) => `<button class="hev" data-seq="${e.seq}" style="--c:${agentColor(e.agent)}"><span class="tm">#${e.seq} · ${fmt(when(e), true)} · ${esc(agentName(e.agent))}${e.source ? ' · ↺ ' + esc(e.source) : ''}</span>${esc(describe(e))}</button>`).join('')}</div></div>`;

  const key = I.getLang() + html;
  if (body._k === key) return;
  const keepNote = $('#noteIn') ? $('#noteIn').value : '';
  const sameNode = body._id === n.id;
  body._k = key; body._id = n.id;
  body.innerHTML = html;
  if (sameNode && $('#noteIn')) $('#noteIn').value = keepNote;
  if (sameNode && !animate) [...body.children].forEach((c) => (c.style.animation = 'none'));
  else body.scrollTop = 0;
}

async function act(name, parent) {
  if (name === 'clear-filter') return clearFilter();
  const n = st.model && st.model.nodes.get(st.sel);
  if (!n) return;
  if (name === 'close') return closeDrawer();
  if (name === 'detach') return detachBlock(n.id, parent);
  if (name === 'copy') { await api.copy(agentPrompt(n)); return toast(`<span>${t('toast.copied')}</span>`, 'var(--teal)'); }
  const text = ($('#noteIn') && $('#noteIn').value.trim()) || '';
  let body;
  if (name === 'note') { if (!text) return $('#noteIn').focus(); body = { op: 'note', target: n.id, text }; }
  else if (name === 'choose') body = { op: 'choose', target: n.id, why: text };
  else body = { op: 'status', target: n.id, status: name, why: text };
  const root = st.root;
  const r = await api.append({ ...body, root });
  if (root !== st.root) return;
  if (r.error) return toast(esc(r.error), 'var(--failed)');
  if ($('#noteIn')) $('#noteIn').value = '';
}

/* ───────────────────────── camera ───────────────────────── */
const cam = { x: 0, y: 0, k: 1, tx: 0, ty: 0, tk: 1, raf: 0 };
function applyCam() {
  renderDays();
  world.style.transform = `translate3d(${cam.x}px,${cam.y}px,0) scale(${cam.k})`;
  const g = 26 * cam.k;
  grid.style.backgroundSize = `${g}px ${g}px`;
  grid.style.backgroundPosition = `${cam.x}px ${cam.y}px`;
  $('#zLabel').textContent = Math.round(cam.k * 100) + '%';
  world.classList.toggle('far', cam.k < 0.56);
}
function animateCam() {
  if (cam.raf) return;
  const step = () => {
    const f = 0.13;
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
  if (instant) { cam.x = x; cam.y = y; cam.k = k; applyCam(); } else animateCam();
}
function view() {
  const r = stage.getBoundingClientRect();
  return { w: r.width - (appEl.classList.contains('drawer-open') ? 412 : 0), h: r.height - 90 };
}
function fit(instant) {
  if (!st.layout) return;
  const b = st.layout.bounds, v = view();
  const k = Math.max(0.18, Math.min(1.05, Math.min((v.w - 140) / b.w, (v.h - 120) / b.h)));
  camTo((v.w - b.w * k) / 2 - b.x * k, Math.max(40, (v.h - b.h * k) / 2) - b.y * k + 10, k, instant);
}
function focusNode(id, k) {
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

function load(root, text, viewState) {
  headingCycle = null;
  st.root = root;
  loadMapEdits(root);
  st.events = localizedEvents(M.parseLog(text).events);
  st.live = viewState?.live ?? true;
  st.cursor = st.live ? st.events.length : Math.min(st.events.length, viewState.cursor);
  st.sel = viewState?.sel || null; st.agent = viewState?.agent || null;
  st.query = $('#search').value = viewState?.query || '';
  st.hitIdx = -1;
  if (viewState) mapUndo = viewState.undo;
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
  if ($('#noteIn') && viewState?.note) $('#noteIn').value = viewState.note;
}

function onLog(text) {
  if (!st.root) return;
  const root = st.root;
  const prev = st.events.length;
  const next = localizedEvents(M.parseLog(text).events);
  if (next.length < prev) { st.events = next; st.cursor = next.length; st.live = true; render(); return; }
  if (next.length === prev) return;
  st.events = next;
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

function showRefresh({ root, minutes, busy, manual, results }) {
  const tab = tabs.get(root);
  if (tab) tab.busy = busy;
  if (root !== st.root) return;
  const btn = $('#btnRefresh');
  btn.disabled = !api.refreshHistory;
  btn.classList.toggle('busy', !!busy);
  btn.classList.toggle('auto', !!minutes);
  const lines = Object.entries(results || {}).map(([source, r]) => {
    const status = r.error ? t('refresh.' + r.error) : '+' + r.added + (r.remaining ? ' …' : '');
    return agentName(source) + ' ' + status;
  });
  btn.title = [t('ui.refresh'), minutes && t('refresh.interval', { n: minutes }), ...lines].filter(Boolean).join('\n');
  btn.setAttribute('aria-label', btn.title);
  if (results && (manual || Object.values(results).some(r => r.error || r.added))) {
    toast(esc(lines.join(' · ')), Object.values(results).some(r => r.error) ? 'var(--failed)' : 'var(--teal)');
  }
}

async function pick() { const d = await api.pickFolder(); if (d) openDir(d); }

function renderRecent(list) {
  $('#recent').innerHTML = list.length ? `<h5>${t('ui.recent')}</h5>` + list.slice(0, 6).map((d) => `<button class="rec" data-dir="${esc(d)}"><b>${esc(d.split(/[\\/]/).pop())}</b><span>${esc(d)}</span></button>`).join('') : '';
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
    $('#copyMermaid').disabled = !st.root || !st.model?.nodes.size;
  };
  const failed = () => toast(esc(t('toast.exportFail')), 'var(--failed)');
  $('#copyMermaid').onclick = async () => {
    menu.hidePopover();
    try {
      if (!await api.exportMermaid(st.root)) return failed();
      toast(esc(t('toast.mermaid')), 'var(--teal)');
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

function bind() {
  bindWelcomeTools();
  bindWorkspace();
  const refresh = settings => {
    if (st.root && api.refreshHistory) api.refreshHistory(st.root, settings, I.getLang())
      .catch(() => toast(esc(t('refresh.failed')), 'var(--failed)'));
  };
  $('#btnRefresh').onclick = () => refresh(false);
  $('#btnRefresh').oncontextmenu = e => { e.preventDefault(); refresh(true); };
  api.onRefresh?.(showRefresh);
  let drag = null;
  bindMapDrag();
  stage.addEventListener('pointerdown', (e) => {
    if (e.defaultPrevented || ![0,1].includes(e.button) || e.target.closest('#timeline, #drawer, .zoomctl, #empty, #blank, #toasts, #filterChip')) return;
    e.preventDefault();
    window.getSelection()?.removeAllRanges();
    drag = { x: e.clientX, y: e.clientY, cx: cam.tx, cy: cam.ty, moved: false, vx: 0, vy: 0, lx: e.clientX, ly: e.clientY, t: performance.now(), target: e.target };
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) > 4) { drag.moved = true; stage.classList.add('panning'); }
    if (drag.moved) {
      const now = performance.now(), dt = Math.max(1, now - drag.t);
      drag.vx = (e.clientX - drag.lx) / dt; drag.vy = (e.clientY - drag.ly) / dt;
      drag.lx = e.clientX; drag.ly = e.clientY; drag.t = now;
      camTo(drag.cx + dx, drag.cy + dy, cam.tk, true);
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
  stage.addEventListener('wheel', (e) => {
    if (e.target.closest('#drawer')) return;
    e.preventDefault();
    if (stage.classList.contains('group-drag')) return;
    const r = stage.getBoundingClientRect();
    if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX - r.left, e.clientY - r.top);
    else camTo(cam.tx - e.deltaX, cam.ty, cam.tk);
    st.lastInteract = Date.now();
  }, { passive: false });

  cardsEl.addEventListener('pointermove', (e) => {
    const c = e.target.closest('.card');
    if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty('--mx', ((e.clientX - r.left) / r.width) * 100 + '%');
    c.style.setProperty('--my', ((e.clientY - r.top) / r.height) * 100 + '%');
  });

  document.addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]');
    if (go) return select(go.dataset.go, { focus: true });
    const a = e.target.closest('[data-act]');
    if (a) return act(a.dataset.act, a.dataset.parent);
    const seq = e.target.closest('[data-seq]');
    if (seq) { const i = st.events.findIndex((x) => x.seq === +seq.dataset.seq); if (i >= 0) setCursor(i + 1); return; }
    const ag = e.target.closest('[data-agent]');
    if (ag) { st.agent = st.agent === ag.dataset.agent ? null : ag.dataset.agent; return render(); }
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
  $('#btnSidebar').onclick = toggleSidebar;
  $('#projPath').onclick = () => st.root && api.reveal();
  $('#zIn').onclick = () => { const v = view(); zoomAt(1.25, v.w / 2, v.h / 2); };
  $('#zOut').onclick = () => { const v = view(); zoomAt(0.8, v.w / 2, v.h / 2); };
  $('#zFit').onclick = () => fit();
  $('#zHead').onclick = returnToCurrent;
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
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); search.focus(); search.select(); return; }
    if (e.target.matches('input, textarea') || !st.root || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    if (k === 'F5') { e.preventDefault(); refresh(false); return; }
    if (k === 'Escape') { if (st.sel) closeDrawer(); else if (st.query || st.agent) clearFilter(); }
    else if (k === 'a' || k === 'A') $('#tidyMap').click();
    else if (k === 'f' || k === 'F') fit();
    else if (k === 'h' || k === 'H') returnToCurrent();
    else if (k === 'b' || k === 'B') toggleSidebar();
    else if (k === 'l' || k === 'L') setCursor(st.events.length, { live: true });
    else if (k === ' ') { if (e.target.closest('button')) return; e.preventDefault(); play(); }
    else if (k === 'ArrowLeft') setCursor(st.cursor - 1);
    else if (k === 'ArrowRight') setCursor(st.cursor + 1);
    else if (k === '=' || k === '+') $('#zIn').click();
    else if (k === '-') $('#zOut').click();
  });

  let rz = null;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => st.root && fit(), 120); });
  api.onLog(tabLog);
  api.onOpenDir(openDir);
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
  I.setLang(ini.lang || (ini.prefs && ini.prefs.lang) || I.detect());
  applyTheme(ini.prefs?.theme === 'light' ? 'light' : 'dark');
  const firstRun = window.forkline && !ini.lang && !I.supports(ini.prefs?.lang);
  if (firstRun) {
    $('#languageTitle').textContent = t('ui.chooseLanguage');
    await chooseLanguage();
  }
  if (ini.prefs && ini.prefs.sidebar === false) appEl.classList.add('sb-hidden');
  applyStatic();
  bind();
  renderRecent(ini.recent || []);
  if (firstRun) $('#btnHelp').click();
  if (ini.dir) await openDir(ini.dir);
  if (ini.select) setTimeout(() => select(ini.select), 1400);
  if (ini.focus) setTimeout(() => focusNode(ini.focus, 1), 1500);
})();
