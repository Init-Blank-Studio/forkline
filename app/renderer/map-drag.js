'use strict';

let mapOffsets = {}, mapOffsetsVer = 0, mapUndo = [], mapRedo = [], mapBusy = false;
let mapSelection = new Set();
const offsetsKey = root => 'forkline:positions:' + root;

function loadMapEdits(root) {
  mapSelection.clear();
  try { mapOffsets = JSON.parse(localStorage.getItem(offsetsKey(root))) || {}; }
  catch (_) { mapOffsets = {}; }
  mapOffsetsVer++;
  mapUndo = [];
  mapRedo = [];
}

function pickBlocks(ids) {
  const next = new Set(ids);
  for (const id of mapSelection) if (!next.has(id)) els.get(id)?.classList.remove('picked');
  for (const id of next) els.get(id)?.classList.add('picked');
  mapSelection = next;
  window.updateMultiBar?.();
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
  let sx = 0, sy = 0, guideX = null, guideY = null;
  const tolerance = 7 / cam.k;
  for (const [id, q] of st.layout.pos) {
    if (id === drag.id || drag.group?.has(id) || st.model.nodes.get(id).type === 'option') continue;
    const cx = q.x + q.w / 2;
    const x = cx - (p.x + p.w / 2 + dx), y = q.y - (p.y + dy);
    if (Math.abs(x) < tolerance && (guideX === null || Math.abs(x) < Math.abs(sx))) { sx = x; guideX = cx; }
    if (Math.abs(y) < tolerance && (guideY === null || Math.abs(y) < Math.abs(sy))) { sy = y; guideY = q.y; }
  }
  return { dx: dx + sx, dy: dy + sy, guideX, guideY };
}

function renderSnapGuides(guideX, guideY) {
  const svg = document.getElementById('snapGuides');
  if (!svg) return;
  if (guideX === null && guideY === null) { if (svg.childElementCount) svg.replaceChildren(); return; }
  const out = [];
  if (guideX !== null) {
    const sx = cam.x + guideX * cam.k;
    out.push(`<line x1="${sx}" y1="0" x2="${sx}" y2="100%" />`);
  }
  if (guideY !== null) {
    const sy = cam.y + guideY * cam.k;
    out.push(`<line x1="0" y1="${sy}" x2="100%" y2="${sy}" />`);
  }
  svg.innerHTML = out.join('');
}

async function applyMapEdit(edit, mode = false) {
  if (mapBusy || !st.live || edit.root !== st.root) return;
  const isUndo = mode === true || mode === 'undo';
  const isRedo = mode === 'redo';
  mapBusy = true;
  try {
    if (edit.links) {
      const links = isUndo ? edit.links.map(l => ({ target: l.target, from: l.after, after: l.from })) : edit.links;
      const result = await api.append({ op: 'relink', root: edit.root, links });
      if (edit.root !== st.root) return;
      if (result.error) throw new Error(result.error);
      onLog(result.text);
    }
    const value = isUndo ? edit.before : edit.offset;
    const next = edit.batch ? value : { ...mapOffsets };
    if (!edit.batch) {
      if (value) next[edit.id] = value;
      else delete next[edit.id];
    }
    localStorage.setItem(offsetsKey(st.root), JSON.stringify(next));
    mapOffsets = next;
    mapOffsetsVer++;
    if (isUndo) { mapUndo.pop(); mapRedo.push(edit); }
    else if (isRedo) { mapRedo.pop(); mapUndo.push(edit); }
    else { mapUndo.push(edit); mapRedo = []; }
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
  const undo = () => { if (mapUndo.length) applyMapEdit(mapUndo[mapUndo.length - 1], 'undo'); };
  const redo = () => { if (mapRedo.length) applyMapEdit(mapRedo[mapRedo.length - 1], 'redo'); };
  $('#undoMap').onclick = undo;
  const redoBtn = $('#redoMap');
  if (redoBtn) redoBtn.onclick = redo;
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
    if (drag.dropTarget) { drag.dropTarget.classList.remove('drop-target'); }
    if (drag.group || drag.singleMoved) {
      for (const el of els.values()) el.style.translate = '';
      render();
      stage.classList.remove('group-drag');
    }
    drag.hint?.remove();
    preview.replaceChildren();
    renderSnapGuides(null, null);
    stage.classList.remove('dragging-block', 'port-dragging');
    drag = null;
  }
  function updatePortWire(e) {
    const portId = drag.port;
    const p = st.layout.pos.get(portId);
    if (!p) return;
    const under = document.elementsFromPoint(e.clientX, e.clientY);
    const overUI = under.some(el => el.closest('#drawer,#timeline,.zoomctl,#toasts,#minimapWrap,#multiBar'));
    const card = overUI ? null : under.map(el => el.closest('[data-id]')).find(el => el && el.dataset.id !== portId);
    let drop = null;
    let d;
    let invalid = false;
    if (card && st.model.nodes.has(card.dataset.id)) {
      const targetId = card.dataset.id;
      const target = st.model.nodes.get(targetId);
      const preds = M.predecessors(target);
      const nextAfter = preds.includes(portId) ? preds : [...preds, portId];
      const links = [{ target: targetId, from: target.parents || target.after, after: nextAfter }];
      if (preds.includes(portId) || !M.canRelink(st.model, links)) {
        invalid = true;
        drop = { invalid: true };
      } else {
        drop = { links, targetId, label: portId + ' → ' + targetId };
      }
      d = edgePath(linkGeometry(p, st.layout.pos.get(targetId)));
    } else {
      const sr = stage.getBoundingClientRect();
      const wx = (e.clientX - sr.left - cam.x) / cam.k;
      const wy = (e.clientY - sr.top - cam.y) / cam.k;
      const sx = p.x + p.w / 2, sy = p.y + p.h;
      const dy = Math.max(40, Math.abs(wy - sy) * 0.55);
      d = `M${sx},${sy} C${sx},${sy + dy} ${wx},${wy - dy} ${wx},${wy}`;
    }
    drag.drop = drop;
    preview.replaceChildren();
    const line = document.createElementNS(SVGNS, 'path');
    line.setAttribute('class', invalid ? 'port-wire invalid' : 'port-wire');
    line.setAttribute('d', d);
    preview.appendChild(line);
    drag.hint.style.left = Math.max(4, Math.min(innerWidth - 260, e.clientX + 16)) + 'px';
    drag.hint.style.top = Math.min(innerHeight - 36, e.clientY + 18) + 'px';
    drag.hint.textContent = invalid ? t('ui.invalidMap') : drop ? drop.label : t('ui.portHint');
  }
  function moveSelection(e) {
    const { dx, dy, guideX, guideY } = alignedMove(drag, e);
    renderSnapGuides(guideX, guideY);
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
    const { dx, dy, guideX, guideY } = alignedMove(drag, e);
    renderSnapGuides(links ? null : guideX, links ? null : guideY);
    const moves = oid => oid === id || drag.children?.has(oid);
    const previewPos = oid => {
      const p = st.layout.pos.get(oid);
      return moves(oid) ? { ...p, x: p.x + dx, y: p.y + dy } : p;
    };
    for (const [oid, oel] of els) if (moves(oid)) oel.style.translate = dx + 'px ' + dy + 'px';
    for (const edge of st.layout.edges) {
      const start = moves(edge.from), end = moves(edge.to);
      if (!start && !end) continue;
      const d = edgePath(linkGeometry(previewPos(edge.from), previewPos(edge.to)));
      const g = edges.get(edge.key);
      if (g) for (const path of g.children) setD(path, d);
    }
    if (drag.dropTarget) { drag.dropTarget.classList.remove('drop-target'); drag.dropTarget = null; }
    if (links && !invalid && links[0]) {
      const targetId = drag.drop.merge ? links[0].target : (Array.isArray(links[0].after) ? links[0].after[0] : links[0].after);
      const tEl = targetId && els.get(targetId);
      if (tEl) { tEl.classList.add('drop-target'); drag.dropTarget = tEl; }
    }
    if (drag.hint) {
      drag.hint.style.left = Math.max(4, Math.min(innerWidth - 260, e.clientX + 16)) + 'px';
      drag.hint.style.top = Math.min(innerHeight - 36, e.clientY + 18) + 'px';
      drag.hint.textContent = invalid ? t('ui.invalidMap') : label;
      drag.hint.hidden = !invalid && !links;
    }
    preview.replaceChildren();
    if (!links) return;
    const p = st.layout.pos.get(id);
    const moved = { ...p, x: p.x + dx, y: p.y + dy };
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
    window.suppressContextMenu = false;
    if (st.spacePan || e.button !== 0 || e.altKey || !e.isPrimary || !st.live || !st.root || mapBusy ||
        e.target.closest('#timeline,#drawer,.zoomctl,#empty,#blank,#toasts,#filterChip,#minimapWrap,#multiBar')) return;
    const portBtn = e.target.closest('.port-add');
    if (portBtn && portBtn.dataset.port) {
      e.preventDefault();
      e.stopPropagation();
      window.getSelection()?.removeAllRanges();
      drag = { port: portBtn.dataset.port, root: st.root, pointer: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      stage.setPointerCapture(e.pointerId);
      return;
    }
    const hit = e.target.closest('[data-id]');
    const id = hit?.dataset.id;
    const owner = id ? (st.model.nodes.get(id)?.decision || id) : null;
    const group = mapSelection.size > 1 && mapSelection.has(owner) && !e.shiftKey;
    if (!group) pickBlocks([]);
    // First principles: left-drag empty canvas pans by default; Shift+drag or Select tool draws a marquee box.
    if (!hit && !e.target.closest('.edge') && e.pointerType === 'mouse' && (e.shiftKey || st.selectTool)) {
      e.preventDefault();
      const box = document.createElement('div');
      box.className = 'map-marquee';
      stage.appendChild(box);
      drag = { box, root: st.root, pointer: e.pointerId, x: e.clientX, y: e.clientY };
      stage.setPointerCapture(e.pointerId);
      return;
    }
    if (st.selectTool) return;
    const el = owner ? els.get(owner) : null;
    if (!el) return;
    e.preventDefault();
    window.getSelection()?.removeAllRanges();
    const ownerNode = st.model.nodes.get(owner);
    const children = ownerNode?.type === 'decision' ? new Set(ownerNode.options) : null;
    drag = { id: owner, clickedId: id, children, root: st.root, el, merge: e.shiftKey, pointer: e.pointerId, x: e.clientX, y: e.clientY };
    if (group) drag.group = new Set(mapSelection);
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', e => {
    if (!drag || drag.pointer !== e.pointerId) return;
    if (drag.port) {
      if (!st.live || st.root !== drag.root || !st.model.nodes.has(drag.port)) return clear();
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
      if (!drag.moved) {
        drag.moved = true;
        drag.hint = document.createElement('div');
        drag.hint.className = 'map-drag-hint';
        document.body.append(drag.hint);
        stage.classList.add('port-dragging');
      }
      updatePortWire(e);
      st.lastInteract = Date.now();
      return;
    }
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
      window.suppressContextMenu = true;
      e.preventDefault();
      clear();
      detachBlock(id);
      return;
    }
    if (!drag.singleMoved) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
      drag.singleMoved = true;
      drag.hint = document.createElement('div');
      drag.hint.className = 'map-drag-hint';
      drag.hint.hidden = true;
      document.body.append(drag.hint);
      stage.classList.add('dragging-block');
    }
    update(e);
    st.lastInteract = Date.now();
  });
  stage.addEventListener('pointerup', e => {
    if (!drag || drag.pointer !== e.pointerId) return;
    if (drag.port) {
      if (st.root !== drag.root || !st.live) return clear();
      if (drag.moved) updatePortWire(e);
      const { port, root, moved, drop } = drag;
      clear();
      if (!moved) return window.openCreateDialog?.(e.shiftKey ? 'decide' : 'step', port);
      if (drop && !drop.invalid && drop.links) {
        const tid = drop.links[0].target;
        const off = mapOffsets[tid] || null;
        return applyMapEdit({ root, id: tid, links: drop.links, before: off, offset: off });
      }
      return;
    }
    if (drag.box || drag.group) {
      const { group, root, moved, id, clickedId } = drag;
      const delta = group && alignedMove(drag, e);
      if (st.root !== root || !st.live) return clear();
      if (drag.box && moved) marquee(e);
      clear();
      if (!moved && group) { pickBlocks([]); return select(clickedId || id); }
      if (!group) { if (st.sel) closeDrawer(); return; }
      const offset = movedOffsets(group, delta.dx, delta.dy);
      return applyMapEdit({ root, batch: true, before: mapOffsets, offset });
    }
    if (!st.live || st.root !== drag.root || !st.model.nodes.has(drag.id)) return clear();
    if (!drag.singleMoved) { const target = drag.clickedId || drag.id; clear(); return select(target); }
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
  stage.addEventListener('contextmenu', e => { if (suppressMenu) { e.preventDefault(); suppressMenu = false; } });
  stage.addEventListener('pointercancel', clear);
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') { clear(); pickBlocks([]); }
    if (drag) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.target.closest('input,textarea,[contenteditable=true]')) {
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
    } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'y' && !e.target.closest('input,textarea,[contenteditable=true]')) {
      e.preventDefault();
      redo();
    }
  });
}
