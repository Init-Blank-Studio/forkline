'use strict';

let mapOffsets = {}, mapUndo = [], mapBusy = false;
let mapSelection = new Set();
const offsetsKey = root => 'forkline:positions:' + root;

function loadMapEdits(root) {
  mapSelection.clear();
  try { mapOffsets = JSON.parse(localStorage.getItem(offsetsKey(root))) || {}; }
  catch (_) { mapOffsets = {}; }
  mapUndo = [];
}

function pickBlocks(ids) {
  const next = new Set(ids);
  for (const id of mapSelection) if (!next.has(id)) els.get(id)?.classList.remove('picked');
  for (const id of next) els.get(id)?.classList.add('picked');
  mapSelection = next;
}

function movedOffsets(ids, dx, dy) {
  const next = { ...mapOffsets };
  for (const id of ids) {
    const p = mapOffsets[id] || { x: 0, y: 0 };
    next[id] = { x: p.x + dx, y: p.y + dy };
  }
  return next;
}

// Snap the grabbed block to a nearby column center or row, preserving group spacing.
function alignedMove(drag, e) {
  const dx = (e.clientX - drag.x) / cam.k, dy = (e.clientY - drag.y) / cam.k;
  const p = st.layout.pos.get(drag.id);
  let sx = 0, sy = 0;
  const tolerance = 7 / cam.k;
  for (const [id, q] of st.layout.pos) {
    if (id === drag.id || drag.group?.has(id) || st.model.nodes.get(id).type === 'option') continue;
    const x = q.x + q.w / 2 - (p.x + p.w / 2 + dx), y = q.y - (p.y + dy);
    if (Math.abs(x) < tolerance && (!sx || Math.abs(x) < Math.abs(sx))) sx = x;
    if (Math.abs(y) < tolerance && (!sy || Math.abs(y) < Math.abs(sy))) sy = y;
  }
  return { dx: dx + sx, dy: dy + sy };
}

async function applyMapEdit(edit, undo = false) {
  if (mapBusy || !st.live || edit.root !== st.root) return;
  mapBusy = true;
  try {
    if (edit.links) {
      const links = undo ? edit.links.map(l => ({ target: l.target, from: l.after, after: l.from })) : edit.links;
      const result = await api.append({ op: 'relink', root: edit.root, links });
      if (edit.root !== st.root) return;
      if (result.error) throw new Error(result.error);
      onLog(result.text);
    }
    const value = undo ? edit.before : edit.offset;
    const next = edit.batch ? value : { ...mapOffsets };
    if (!edit.batch) {
      if (value) next[edit.id] = value;
      else delete next[edit.id];
    }
    localStorage.setItem(offsetsKey(st.root), JSON.stringify(next));
    mapOffsets = next;
    if (undo) mapUndo.pop();
    else mapUndo.push(edit);
  } catch (e) { toast(esc(e.message), 'var(--failed)'); }
  finally { mapBusy = false; render(); }
}

function mapDrop(id, x, y, merge) {
  const under = document.elementsFromPoint(x, y);
  if (!under.includes(stage) || under.some(el => el.closest('#drawer,#timeline,.zoomctl,#toasts'))) return { invalid: true };
  const node = st.model.nodes.get(id);
  const link = (target, after) => {
    const n = st.model.nodes.get(target);
    return { target, from: n.parents || n.after, after };
  };
  let links;
  const card = under.map(el => el.closest('[data-id]')).find(el => el && el.dataset.id !== id);
  if (merge) {
    if (!card) return { invalid: true };
    const target = st.model.nodes.get(card.dataset.id);
    const links = [link(target.id, [...M.predecessors(target), id])];
    if (!M.canRelink(st.model, links)) return { invalid: true };
    return { links, merge: true, label: t('ui.mergeMap') + '  ' + id + ' → ' + target.id };
  }
  if (card) links = [link(id, card.dataset.id)];
  else {
    // The lower edge remains easy to catch when zoomed out.
    for (const [other, el] of els) {
      if (other === id) continue;
      const r = el.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.bottom && y < r.bottom + 12) {
        links = [link(id, other)];
        break;
      }
    }
  }
  if (!links) {
    const edge = under.find(el => el.classList.contains('chain-hit'))?.parentNode;
    if (edge) {
      if (edge.dataset.to === id || edge.dataset.from === id) return { invalid: true };
      const { from, to } = edge.dataset;
      const next = M.predecessors(st.model.nodes.get(to)).map(p => p === from ? id : p);
      links = [link(id, edge.dataset.from), link(to, next)].filter(l => l.from !== l.after);
    }
  }
  if (!links) return { label: t('ui.moveMap') };
  if (!node || !M.canRelink(st.model, links)) return { invalid: true };
  if (node.parents) return { invalid: true };
  const previous = node.after && node.after !== links[0].after ? node.after + ' → ' + id + '　×　' : '';
  return { links, label: previous + links.map(l => l.after + ' → ' + l.target).join(' · ') };
}

function detachBlock(id, parent) {
  const n = st.model?.nodes.get(id);
  if (!st.live || !n?.after || mapBusy) return;
  if (n.parents && !parent) return select(id);
  const after = M.predecessors(n).filter(p => p !== (parent || n.after));
  const offset = mapOffsets[id] || null;
  return applyMapEdit({ root: st.root, id, before: offset, offset,
    links: [{ target: id, from: n.parents || n.after, after: after.length ? after : null }] });
}

function bindMapDrag() {
  let drag;
  let suppressMenu = false;
  const preview = $('#chainPreview');
  const undo = () => { if (mapUndo.length) applyMapEdit(mapUndo[mapUndo.length - 1], true); };
  $('#undoMap').onclick = undo;
  $('#tidyMap').onclick = async () => {
    if (drag || mapBusy || !st.live) return;
    pickBlocks([]);
    if (Object.keys(mapOffsets).length) {
      await applyMapEdit({ root: st.root, batch: true, before: mapOffsets, offset: {} });
    }
    fit();
  };
  function clear() {
    if (!drag) return;
    drag.box?.remove();
    if (drag.group) {
      for (const el of els.values()) el.style.translate = '';
      render();
      stage.classList.remove('group-drag');
    }
    drag.ghost?.remove();
    drag.hint?.remove();
    preview.replaceChildren();
    stage.classList.remove('dragging-block');
    drag = null;
  }
  function moveSelection(e) {
    const { dx, dy } = alignedMove(drag, e);
    const moves = id => drag.group.has(st.model.nodes.get(id)?.decision || id);
    const previewPos = id => {
      const p = st.layout.pos.get(id);
      return moves(id) ? { ...p, x: p.x + dx, y: p.y + dy } : p;
    };
    for (const [id, el] of els) if (moves(id)) el.style.translate = dx + 'px ' + dy + 'px';
    for (const edge of st.layout.edges) {
      const start = moves(edge.from), end = moves(edge.to);
      if (!start && !end) continue;
      const d = edgePath(linkGeometry(previewPos(edge.from), previewPos(edge.to)));
      for (const path of edges.get(edge.key).children) setD(path, d);
    }
  }
  function marquee(e) {
    const r = stage.getBoundingClientRect();
    const left = Math.min(e.clientX, drag.x), top = Math.min(e.clientY, drag.y);
    const right = Math.max(e.clientX, drag.x), bottom = Math.max(e.clientY, drag.y);
    Object.assign(drag.box.style, { left: left - r.left + 'px', top: top - r.top + 'px',
      width: right - left + 'px', height: bottom - top + 'px' });
    const ids = [];
    for (const [id, el] of els) {
      if (st.model.nodes.get(id)?.type === 'option') continue;
      const b = el.getBoundingClientRect();
      if (b.right > left && b.left < right && b.bottom > top && b.top < bottom) ids.push(id);
    }
    pickBlocks(ids);
  }
  function update(e) {
    const { id } = drag;
    drag.drop = mapDrop(id, e.clientX, e.clientY, drag.merge || e.shiftKey);
    const { links, label, invalid } = drag.drop;
    const { dx, dy } = alignedMove(drag, e);
    drag.ghost.style.left = (links ? e.clientX : drag.x + dx * cam.k) - drag.grabX + 'px';
    drag.ghost.style.top = (links ? e.clientY : drag.y + dy * cam.k) - drag.grabY + 'px';
    drag.hint.style.left = Math.max(4, Math.min(innerWidth - 260, e.clientX + 16)) + 'px';
    drag.hint.style.top = Math.min(innerHeight - 36, e.clientY + 18) + 'px';
    drag.hint.textContent = invalid ? t('ui.invalidMap') : label;
    preview.replaceChildren();
    if (!links) return;
    const p = st.layout.pos.get(id);
    const moved = { ...p, x: p.x + (e.clientX - drag.x) / cam.k, y: p.y + (e.clientY - drag.y) / cam.k };
    const pos = n => n === id ? moved : st.layout.pos.get(n);
    for (const l of links) {
      const a = drag.drop.merge ? p : pos(Array.isArray(l.after) ? id : l.after);
      const b = pos(l.target);
      const line = document.createElementNS(SVGNS, 'path');
      line.setAttribute('d', edgePath(linkGeometry(a, b)));
      preview.appendChild(line);
    }
  }
  stage.addEventListener('pointerdown', e => {
    suppressMenu = false;
    if (e.button !== 0 || e.altKey || !e.isPrimary || !st.live || !st.root || mapBusy ||
        e.target.closest('#timeline,#drawer,.zoomctl,#empty,#blank,#toasts,#filterChip')) return;
    const hit = e.target.closest('[data-id]');
    const id = hit?.dataset.id;
    const owner = st.model.nodes.get(id)?.decision || id;
    const group = mapSelection.size > 1 && mapSelection.has(owner) && !e.shiftKey;
    if (!group) pickBlocks([]);
    if (!hit && !e.target.closest('.edge') && e.pointerType === 'mouse') {
      e.preventDefault();
      const box = document.createElement('div');
      box.className = 'map-marquee';
      stage.appendChild(box);
      drag = { box, root: st.root, pointer: e.pointerId, x: e.clientX, y: e.clientY };
      stage.setPointerCapture(e.pointerId);
      return;
    }
    const el = group ? els.get(owner) : e.target.closest('.step[data-id],.block[data-id]');
    if (!el) return;
    e.preventDefault();
    window.getSelection()?.removeAllRanges();
    const r = el.getBoundingClientRect();
    drag = { id: el.dataset.id, root: st.root, el, merge: e.shiftKey, pointer: e.pointerId, x: e.clientX, y: e.clientY,
      grabX: e.clientX - r.left, grabY: e.clientY - r.top };
    if (group) drag.group = new Set(mapSelection);
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', e => {
    if (!drag || drag.pointer !== e.pointerId) return;
    if (drag.box || drag.group) {
      if (!st.live || st.root !== drag.root) return clear();
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
      drag.moved = true;
      st.lastInteract = Date.now();
      if (drag.box) return marquee(e);
      stage.classList.add('group-drag');
      return moveSelection(e);
    }
    if (!st.live || st.root !== drag.root || !st.model.nodes.has(drag.id)) return clear();
    // A second mouse button changes the existing pointer via pointermove.
    if (e.pointerType === 'mouse' && (e.buttons & 3) === 3) {
      const id = drag.id;
      suppressMenu = true;
      e.preventDefault();
      clear();
      detachBlock(id);
      return;
    }
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
      const r = drag.el.getBoundingClientRect();
      drag.ghost = document.createElement('div');
      drag.ghost.className = 'map-ghost';
      drag.ghost.textContent = drag.id + '　' + st.model.nodes.get(drag.id).title;
      drag.ghost.style.width = r.width + 'px';
      drag.ghost.style.height = r.height + 'px';
      drag.hint = document.createElement('div');
      drag.hint.className = 'map-drag-hint';
      document.body.append(drag.ghost, drag.hint);
      stage.classList.add('dragging-block');
    }
    update(e);
    st.lastInteract = Date.now();
  });
  stage.addEventListener('pointerup', e => {
    if (!drag || drag.pointer !== e.pointerId) return;
    if (drag.box || drag.group) {
      const { group, root, moved, id } = drag;
      const delta = group && alignedMove(drag, e);
      if (st.root !== root || !st.live) return clear();
      if (drag.box && moved) marquee(e);
      clear();
      if (!moved && group) { pickBlocks([]); return select(id); }
      if (!group) { if (st.sel) closeDrawer(); return; }
      const offset = movedOffsets(group, delta.dx, delta.dy);
      return applyMapEdit({ root, batch: true, before: mapOffsets, offset });
    }
    if (!st.live || st.root !== drag.root || !st.model.nodes.has(drag.id)) return clear();
    if (!drag.ghost) { const id = drag.id; clear(); return select(id); }
    update(e);
    const { root, id, drop } = drag;
    const { dx, dy } = alignedMove(drag, e);
    clear();
    if (drop.invalid) return;
    const before = mapOffsets[id] || null;
    const offset = drop.links ? (drop.merge ? before : null) : movedOffsets([id], dx, dy)[id];
    applyMapEdit({ root, id, links: drop.links, before, offset });
  });
  stage.addEventListener('lostpointercapture', clear);
  stage.addEventListener('contextmenu', e => { if (suppressMenu) e.preventDefault(); });
  stage.addEventListener('pointercancel', clear);
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') { clear(); pickBlocks([]); }
    if (drag) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !e.target.closest('input,textarea,[contenteditable=true]')) {
      e.preventDefault();
      undo();
    }
  });
}
