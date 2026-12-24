'use strict';

// Keep logical direction (including flow animation) while facing the other card.
function linkGeometry(a, b) {
  const ax = a.x + a.w / 2, ay = a.y + a.h / 2;
  const bx = b.x + b.w / 2, by = b.y + b.h / 2;
  const gapY = Math.abs(by - ay) - (a.h + b.h) / 2;
  const gapX = Math.abs(bx - ax) - (a.w + b.w) / 2;
  if (gapY < 12 && gapX > Math.max(0, gapY)) {
    const side = Math.sign(bx - ax);
    return { horizontal: true, x1: ax + side * a.w / 2, y1: ay, x2: bx - side * b.w / 2, y2: by };
  }
  const side = by >= ay ? 1 : -1;
  return { x1: ax, y1: ay + side * a.h / 2, x2: bx, y2: by - side * b.h / 2 };
}

// Use local calendar days, including on DST boundaries. A status update never
// moves a card into another day, and options stay inside their decision.
function dayLayout(m, model, s, offsets, opts = {}) {
  const pos = new Map(), order = [], days = [], groups = new Map();
  const collapsedDays = opts.collapsedDays instanceof Set ? opts.collapsedDays : new Set(opts.collapsedDays || []);
  const hideParked = !!opts.hideParked;
  const hiddenIds = new Set();
  const foldedCounts = new Map();
  if (hideParked) {
    const primaryActive = new Set(m.head ? model.lineage(m, m.head) : []);
    const seedParked = new Set();
    for (const n of m.nodes.values()) {
      if (n.type === 'option' && (n.status === 'parked' || n.status === 'rejected') && !primaryActive.has(n.id)) {
        seedParked.add(n.id);
      }
    }
    const folded = new Set();
    let changed = true;
    while (changed) {
      changed = false;
      for (const n of m.nodes.values()) {
        if (n.type === 'option' || folded.has(n.id) || primaryActive.has(n.id)) continue;
        const preds = model.predecessors(n);
        if (!preds.length) continue;
        if (preds.every(p => seedParked.has(p) || folded.has(p))) {
          folded.add(n.id);
          if (n.type === 'decision') for (const o of (n.options || [])) folded.add(o);
          changed = true;
        }
      }
    }
    for (const id of folded) hiddenIds.add(id);
    for (const pId of seedParked) {
      const seen = new Set();
      const stack = [...(m.children.get(pId) || [])];
      while (stack.length) {
        const cur = stack.pop();
        if (!folded.has(cur) || seen.has(cur)) continue;
        seen.add(cur);
        const node = m.nodes.get(cur);
        if (!node || node.type === 'option') continue;
        for (const k of (m.children.get(cur) || [])) stack.push(k);
        if (node.type === 'decision') for (const o of (node.options || [])) for (const k of (m.children.get(o) || [])) stack.push(k);
      }
      if (seen.size) foldedCounts.set(pId, seen.size);
    }
  }
  const dayOf = time => {
    const d = new Date(time);
    if (!Number.isFinite(d.getTime())) return '—';
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-');
  };
  const owner = id => m.nodes.get(id)?.decision || id;
  // Group non-option nodes into undirected connected components ("tracks") so
  // independent parallel mainlines stay in separate visual corridors on the same day.
  const uf = new Map();
  const find = id => {
    let r = id;
    while (uf.has(r) && uf.get(r) !== r) r = uf.get(r);
    for (let x = id; x !== r;) { const p = uf.get(x); uf.set(x, r); x = p; }
    return r;
  };
  const union = (a, b) => {
    const ra = find(a), rb = find(b);
    if (ra === rb) return;
    const ta = Date.parse(m.nodes.get(ra)?.createdAt) || 0;
    const tb = Date.parse(m.nodes.get(rb)?.createdAt) || 0;
    if (ta <= tb) uf.set(rb, ra); else uf.set(ra, rb);
  };
  for (const n of m.nodes.values()) if (n.type !== 'option') uf.set(n.id, n.id);
  for (const n of m.nodes.values()) {
    if (n.type === 'option') continue;
    for (const p of model.predecessors(n)) union(owner(p), n.id);
  }
  const trackOf = id => find(owner(id));
  const nodeSize = n => {
    if (n.type !== 'decision') return { w: s.stepW, h: s.stepH };
    const count = Math.max(1, n.options.length);
    return { w: count * s.optW + (count - 1) * s.optGap + 2 * s.pad, h: s.head + s.optH + s.pad };
  };

  for (const n of m.nodes.values()) {
    if (n.type === 'option' || hiddenIds.has(n.id)) continue;
    const day = dayOf(n.createdAt);
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day).push(n);
  }

  const gap = 152;
  const laneGap = Math.max(s.hGap * 5, s.stepW);
  let y = 0, minRawX = Infinity, maxRawX = -Infinity;
  for (const date of [...groups.keys()].sort()) {
    const nodes = groups.get(date).sort((a,b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    if (collapsedDays.has(date)) {
      days.push({ date, y: y - gap / 2, ids: [], collapsed: true, count: nodes.length });
      y += 116;
      continue;
    }
    const local = new Set(nodes.map(n => n.id)), levels = new Map(), rows = [];
    // Respect links even if a block was created before its parents. A new
    // independent route starts near the day's tail, never at project depth 0.
    function rank(n) {
      if (levels.has(n.id)) return levels.get(n.id);
      const parents = model.predecessors(n).map(owner);
      let level = 0;
      for (const id of parents) if (local.has(id)) level = Math.max(level, rank(m.nodes.get(id)) + 1);
      if (!parents.length && rows.length) {
        const last = rows[rows.length - 1];
        level = rows.length - 1;
        if (last.length >= 4 || last.some(p => model.predecessors(p).length)) level++;
      }
      levels.set(n.id, level);
      (rows[level] ||= []).push(n);
      return level;
    }
    nodes.forEach(rank);

    // Detect tracks that share rows on this day; assign each a dedicated straight column
    // so parallel mainlines stay visually distinct without colliding or zig-zagging.
    const parallelTracks = new Set();
    let firstParallelRow = rows.length;
    rows.forEach((row, rIdx) => {
      const ts = new Set(row.map(n => trackOf(n.id)));
      if (ts.size > 1) {
        firstParallelRow = Math.min(firstParallelRow, rIdx);
        ts.forEach(t => parallelTracks.add(t));
      }
    });
    const laneCenter = new Map();
    if (parallelTracks.size > 1) {
      const ordered = [...parallelTracks].sort((a, b) =>
        (Date.parse(m.nodes.get(a)?.createdAt) || 0) - (Date.parse(m.nodes.get(b)?.createdAt) || 0) || a.localeCompare(b));
      const maxW = new Map(ordered.map(t => [t, s.stepW]));
      for (let rIdx = firstParallelRow; rIdx < rows.length; rIdx++) {
        const byT = new Map();
        for (const n of rows[rIdx]) {
          const t = trackOf(n.id);
          if (!parallelTracks.has(t)) continue;
          (byT.get(t) || byT.set(t, []).get(t)).push(n);
        }
        for (const [t, list] of byT) {
          const w = list.reduce((sum, n) => sum + nodeSize(n).w + s.hGap, -s.hGap);
          if (w > maxW.get(t)) maxW.set(t, w);
        }
      }
      // Keep the primary (earliest) track on x = 0 so its upper single-track spine flows straight down.
      laneCenter.set(ordered[0], 0);
      let rightEdge = maxW.get(ordered[0]) / 2;
      for (let i = 1; i < ordered.length; i++) {
        const w = maxW.get(ordered[i]);
        const cx = rightEdge + laneGap + w / 2;
        laneCenter.set(ordered[i], cx);
        rightEdge = cx + w / 2;
      }
    }

    const day = { date, y: y - gap / 2, ids: [] };
    days.push(day);
    for (const row of rows) {
      const byParent = new Map();
      for (const n of row) {
        const inputs = model.predecessors(n).map(id => pos.get(id)).filter(Boolean);
        byParent.set(n.id, inputs.reduce((sum,p) => sum + p.x + p.w / 2, 0) / (inputs.length || 1));
      }
      const hasLanes = laneCenter.size > 1 && row.some(n => laneCenter.has(trackOf(n.id)));
      const placeGroup = (list, centerX) => {
        list.sort((a, b) => byParent.get(a.id) - byParent.get(b.id));
        const size = list.map(nodeSize);
        const width = size.reduce((sum, p) => sum + p.w + s.hGap, -s.hGap);
        let x = centerX - width / 2;
        let maxH = 0;
        list.forEach((n, i) => {
          order.push(n.id);
          day.ids.push(n.id);
          pos.set(n.id, { ...size[i], x, y });
          minRawX = Math.min(minRawX, x);
          maxRawX = Math.max(maxRawX, x + size[i].w);
          maxH = Math.max(maxH, size[i].h);
          for (const [j, id] of (n.options || []).entries()) {
            order.push(id);
            pos.set(id, { x: x + s.pad + j * (s.optW + s.optGap), y: y + s.head, w: s.optW, h: s.optH });
          }
          x += size[i].w + s.hGap;
        });
        return maxH;
      };
      let rowH = 0;
      if (hasLanes) {
        const groupsByLane = new Map();
        for (const n of row) {
          const t = trackOf(n.id);
          const cx = laneCenter.has(t) ? laneCenter.get(t) : 0;
          (groupsByLane.get(cx) || groupsByLane.set(cx, []).get(cx)).push(n);
        }
        for (const cx of [...groupsByLane.keys()].sort((a, b) => a - b)) {
          rowH = Math.max(rowH, placeGroup(groupsByLane.get(cx), cx));
        }
      } else {
        rowH = placeGroup(row, 0);
      }
      y += rowH + s.vGap;
    }
    y += gap - s.vGap;
  }

  // Day markers describe the automatic layout. Manual positions are unrestricted.
  const shiftX = Number.isFinite(minRawX) ? -minRawX : 0;
  let minX = Infinity, maxX = -Infinity, top = days[0]?.y ?? 0, maxY = days.at(-1)?.y ?? 0;
  days.forEach(day => {
    for (const id of day.ids) {
      const p = pos.get(id), n = m.nodes.get(id), offset = offsets[id];
      for (const key of [id, ...(n.options || [])]) {
        const q = pos.get(key);
        q.x += shiftX + (offset?.x || 0);
        q.y += offset?.y || 0;
      }
      minX = Math.min(minX,p.x);
      top = Math.min(top,p.y);
      maxX = Math.max(maxX,p.x + p.w);
      maxY = Math.max(maxY,p.y + p.h);
    }
  });
  const edges = [];
  for (const id of order) {
    for (const from of model.predecessors(m.nodes.get(id))) {
      const a = pos.get(from), b = pos.get(id);
      if (!a || !b) continue;
      const edge = { key: from + '>' + id, from, to: id, ...linkGeometry(a,b) };
      edges.push(edge);
    }
  }
  const bounds = pos.size ? { x: minX, y: top, w: maxX - minX, h: maxY - top } : { x:0, y:0, w:1, h:1 };
  return { pos, order, days, edges, bounds, foldedCounts };
}


if (typeof module !== 'undefined') module.exports = dayLayout;
