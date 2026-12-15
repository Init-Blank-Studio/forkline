'use strict';

// Each tab owns view state, not a second copy of the authoritative log.
const tabs = new Map();
let linking = false, linkSource = null;
let navigation = Promise.resolve();

function rememberTab() {
  const tab = tabs.get(st.root);
  if (!tab) return;
  tab.view = {
    x: cam.tx, y: cam.ty, k: cam.tk, undo: mapUndo, live: st.live, cursor: st.cursor,
    query: st.query, agent: st.agent, sel: st.sel, note: $('#noteIn')?.value || ''
  };
}

function drawTabs() {
  const strip = $('#projectTabs');
  strip.replaceChildren();
  appEl.classList.toggle('has-tabs', !!tabs.size);
  for (const [root, tab] of tabs) {
    const item = document.createElement('div');
    const active = root === st.root && !appEl.classList.contains('no-project');
    item.className = 'projectTab' + (active ? ' current' : '') + (tab.changed ? ' changed' : '');
    item.title = root;
    item.innerHTML = '<button class="tabName"><span></span></button><button class="tabClose">×</button>';
    const other = [...tabs.values()].some(x => x !== tab && x.name === tab.name);
    item.querySelector('span').textContent = other ? root.split(/[\\/]/).slice(-2).join('/') : tab.name;
    const name = item.querySelector('.tabName'), close = item.querySelector('.tabClose');
    name.setAttribute('aria-current', String(active));
    name.onclick = () => { if (!active) openDir(root); };
    close.title = t('ui.closeProject');
    close.setAttribute('aria-label', close.title + ' ' + tab.name);
    close.onclick = () => navigate(() => closeTab(root));
    strip.appendChild(item);
    tab.el = item;
  }
  strip.querySelector('.current')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function navigate(action) {
  navigation = navigation.then(action).catch(() => toast(esc(t('ui.unavailable')), 'var(--failed)'));
  return navigation;
}

function leaveTab() {
  clearInterval(st.playing);
  st.playing = null;
  setLinkMode(false);
  if ($('#blockDialog').open) $('#blockDialog').close();
  $('#toasts').replaceChildren();
  $('#drawerBody').replaceChildren();
  $('#drawerBody')._k = $('#drawerBody')._id = $('#alts')._k = $('#tlTicks')._n = null;
}

function activateTab(r) {
  rememberTab();
  leaveTab();
  const tab = tabs.get(r.root) || { name: r.root.split(/[\\/]/).pop() };
  tabs.set(r.root, tab);
  tab.samples = r.samples;
  tab.changed = false;
  st.root = r.root;
  appEl.classList.remove('no-project');
  drawTabs();
  load(r.root, r.text, tab.view);
  showRefresh({ root: r.root, minutes: r.minutes, busy: tab.busy });
}

async function closeTab(root) {
  if (!tabs.has(root)) return;
  const keys = [...tabs.keys()], i = keys.indexOf(root);
  const recent = await api.closeProject(root);
  tabs.delete(root);
  renderRecent(recent);
  if (root !== st.root) return drawTabs();
  leaveTab();
  st.root = st.sel = st.model = st.layout = null;
  st.events = []; st.cursor = 0; st.live = true; st.agent = null;
  st.query = $('#search').value = $('#projName').textContent = '';
  mapUndo = []; mapSelection.clear();
  clearCanvas();
  $('#btnRefresh').disabled = true;
  appEl.classList.remove('drawer-open', 'blank');
  appEl.classList.add('no-project');
  drawTabs();
  if (tabs.size) await openProject(keys[i + 1] || keys[i - 1]);
}

function tabLog(root, text) {
  const tab = tabs.get(root);
  if (!tab) return;
  if (root === st.root && typeof text === 'string') return onLog(text);
  tab.changed = true;
  tab.el.classList.add('changed');
}

function setLinkMode(on, id = null) {
  if (linkSource) els.get(linkSource)?.classList.remove('linkSource');
  linking = on;
  linkSource = id;
  if (id) els.get(id)?.classList.add('linkSource');
  stage.classList.toggle('linking', on);
  $('#connectBlocks').setAttribute('aria-pressed', String(on));
  $('#connectHint').hidden = !on;
  $('#connectHint').textContent = (id ? id + ' → ' + t('ui.targetBlock') : t('ui.sourceBlock')) + '   ·   Esc';
}

function connectClick(id) {
  if (!linkSource) return setLinkMode(true, id);
  const n = st.model.nodes.get(id);
  const links = [{ target: id, from: n.parents || n.after, after: [...M.predecessors(n), linkSource] }];
  if (!M.canRelink(st.model, links)) return toast(esc(t('ui.invalidMap')), 'var(--failed)');
  setLinkMode(false);
  const before = mapOffsets[id] || null;
  return applyMapEdit({ root: st.root, id, links, before, offset: before });
}

function bindWorkspace() {
  $('#addTab').onclick = pick;
  $('#projectTabs').onwheel = e => {
    if (e.deltaY) { e.preventDefault(); e.currentTarget.scrollLeft += e.deltaY; }
  };
  $('#connectBlocks').onclick = () => {
    pickBlocks([]);
    if (st.sel) closeDrawer();
    setLinkMode(!linking);
  };
  stage.addEventListener('pointerdown', e => {
    if (!linking || e.button !== 0 || e.altKey || e.target.closest('.zoomctl,#drawer,#timeline,#filterChip')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const hit = e.target.closest('[data-id]');
    if (hit && st.live && !mapBusy) connectClick(hit.dataset.id);
    else setLinkMode(false);
  }, true);
  const dialog = $('#blockDialog'), form = $('#blockForm'), title = $('#blockTitle');
  $('#newBlock').onclick = () => {
    setLinkMode(false);
    form.reset();
    dialog.showModal();
    title.focus();
  };
  $('#cancelBlock').onclick = () => dialog.close();
  form.onsubmit = async e => {
    e.preventDefault();
    const root = st.root, submit = form.querySelector('[type=submit]');
    if (submit.disabled || !root || !st.live || !title.value.trim()) return title.focus();
    submit.disabled = true;
    try {
      const result = await api.append({ root, op: 'step', title: title.value, detail: $('#blockDetail').value });
      if (root !== st.root) return;
      if (result.error) { dialog.close(); return toast(esc(result.error), 'var(--failed)'); }
      dialog.close();
      pickBlocks([]);
      clearFilter();
      if (st.sel) closeDrawer();
      onLog(result.text);
      fit();
      if (cam.tk < .75) focusNode(result.ev.id, .95);
      ripple(result.ev.id, 'var(--teal)');
    } finally { submit.disabled = false; }
  };
  window.addEventListener('keydown', e => {
    if (dialog.open) { e.stopImmediatePropagation(); return; }
    if (linking && e.key === 'Escape') { e.stopImmediatePropagation(); setLinkMode(false); return; }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Tab' && tabs.size > 1) {
      e.preventDefault();
      const keys = [...tabs.keys()];
      openDir(keys[(keys.indexOf(st.root) + (e.shiftKey ? -1 : 1) + keys.length) % keys.length]);
    }
  }, true);
}
