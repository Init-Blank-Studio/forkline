'use strict';
/*
 * Forkline Canvas UX — Right-click context menu, Minimap, Command Palette, Multi-Select action bar.
 * Zero idle rAF loops and zero extra GPU layers: everything renders strictly on interaction or state change.
 */
(function () {
  const ICO = {
    step: '<svg viewBox="0 0 16 16"><rect x="2.5" y="3.5" width="11" height="9" rx="2"/><path d="M8 6v4M6 8h4"/></svg>',
    decide: '<svg viewBox="0 0 16 16"><path d="M8 2.2 13.8 8 8 13.8 2.2 8Z"/></svg>',
    opt: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="M8 5.5v5M5.5 8h5"/></svg>',
    check: '<svg viewBox="0 0 16 16"><path d="m3.5 8.2 3 3 6-6.5"/></svg>',
    park: '<svg viewBox="0 0 16 16"><path d="M6 4v8M10 4v8"/></svg>',
    fail: '<svg viewBox="0 0 16 16"><path d="m4.5 4.5 7 7m0-7-7 7"/></svg>',
    reject: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="m4.2 11.8 7.6-7.6"/></svg>',
    edit: '<svg viewBox="0 0 16 16"><path d="M11 2.8a1.5 1.5 0 0 1 2.2 2.2L5.8 12.4 2.8 13.2l.8-3 7.4-7.4Z"/></svg>',
    link: '<svg viewBox="0 0 16 16"><path d="M6.5 4.8 8 3.3a3.2 3.2 0 0 1 4.5 4.5L11 9.3M9.5 11.2 8 12.7a3.2 3.2 0 0 1-4.5-4.5L5 6.7M5.8 10.2l4.4-4.4"/></svg>',
    detach: '<svg viewBox="0 0 16 16"><path d="m5.5 9-1.5 1.5a2.6 2.6 0 0 0 3.7 3.7L9.2 12.7m1.3-5.7 1.5-1.5a2.6 2.6 0 0 0-3.7-3.7L6.8 3.3M3 6l2 .6M6 2.5l.6 2m4 8.5.6 2m1.8-5.5 2 .6"/></svg>',
    copy: '<svg viewBox="0 0 16 16"><rect x="5.5" y="5.5" width="8" height="8" rx="1.6"/><path d="M3.5 10.5v-6A1.5 1.5 0 0 1 5 3h6"/></svg>',
    focus: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="2.2"/><circle cx="8" cy="8" r="5.5" opacity=".55"/></svg>',
    tidy: '<svg viewBox="0 0 16 16"><rect x="5.5" y="2" width="5" height="3.2" rx=".8"/><path d="M8 5.2v3M3.5 11.2V8.2h9v3"/><rect x="1.5" y="11.2" width="4" height="3.2" rx=".8"/><rect x="10.5" y="11.2" width="4" height="3.2" rx=".8"/></svg>',
    fit: '<svg viewBox="0 0 16 16"><path d="M3 6.2V3h3.2M13 6.2V3H9.8M3 9.8V13h3.2M13 9.8V13H9.8"/></svg>',
    plug: '<svg viewBox="0 0 16 16"><path d="M6 2.2v3.2M10 2.2v3.2M4.2 5.4h7.6v2.1a3.8 3.8 0 0 1-7.6 0V5.4ZM8 11.3v2.5"/></svg>',
    theme: '<svg viewBox="0 0 16 16"><path d="M13.5 9.8A6 6 0 0 1 6.2 2.5a6 6 0 1 0 7.3 7.3Z"/></svg>',
    mermaid: '<svg viewBox="0 0 16 16"><path d="M3 3h4v3H3zM9 10h4v3H9zM5 6v5.5h4"/></svg>',
    png: '<svg viewBox="0 0 16 16"><rect x="2.2" y="3" width="11.6" height="10" rx="1.8"/><circle cx="6" cy="6.6" r="1.1"/><path d="m3.5 11.5 3.1-3 2.2 2 1.8-1.6 2 2.6"/></svg>',
    refresh: '<svg viewBox="0 0 16 16"><path d="M13.2 6.5a5.4 5.4 0 1 0-.4 4M13.2 2.8v3.7H9.5"/></svg>',
    keys: '<svg viewBox="0 0 16 16"><rect x="1.8" y="3.8" width="12.4" height="8.4" rx="1.6"/><path d="M4.5 6.8h1M7.5 6.8h1M10.5 6.8h1M4.8 9.6h6.4"/></svg>',
    row: '<svg viewBox="0 0 16 16"><path d="M2 8h12" opacity=".45"/><rect x="3" y="4.5" width="3.5" height="7" rx=".8"/><rect x="9.5" y="5.5" width="3.5" height="5" rx=".8"/></svg>',
    col: '<svg viewBox="0 0 16 16"><path d="M8 2v12" opacity=".45"/><rect x="4.5" y="3" width="7" height="3.5" rx=".8"/><rect x="5.5" y="9.5" width="5" height="3.5" rx=".8"/></svg>',
    reset: '<svg viewBox="0 0 16 16"><path d="M3.2 8a4.8 4.8 0 1 0 1.3-3.3L2.8 6.4M2.8 3v3.4h3.4"/></svg>',
    note: '<svg viewBox="0 0 16 16"><path d="M3 3h10v7.5L10.5 13H3Z"/><path d="M5.5 6.2h5M5.5 8.8h3.2"/></svg>',
    brief: '<svg viewBox="0 0 16 16"><path d="M4 2.5h5.5L12.5 5.5v8h-8.5Z"/><path d="M9.5 2.5v3h3M6 8.2h4M6 10.7h2.8"/></svg>',
    fold: '<svg viewBox="0 0 16 16"><path d="M2 8s2.4-4 6-4 6 4 6 4-2.4 4-6 4-6-4-6-4Z"/><circle cx="8" cy="8" r="1.8"/></svg>',
    folder: '<svg viewBox="0 0 16 16"><path d="M2.2 4.5A1.3 1.3 0 0 1 3.5 3.2h2.4l1.2 1.3h5.4A1.3 1.3 0 0 1 13.8 5.8v5.7a1.3 1.3 0 0 1-1.3 1.3h-9a1.3 1.3 0 0 1-1.3-1.3Z"/></svg>',
    sparkles: '<svg viewBox="0 0 16 16"><path d="M8 2.2 9.4 6.6 13.8 8 9.4 9.4 8 13.8 6.6 9.4 2.2 8 6.6 6.6Z"/></svg>'
  };

  let menuActions = [];
  let ctxIdx = -1;

  function hideCtxMenu() {
    const menu = $('#ctxMenu');
    if (menu) { menu.hidden = true; menu.replaceChildren(); }
    menuActions = [];
    ctxIdx = -1;
  }
  window.hideCtxMenu = hideCtxMenu;

  function openCtxMenu(x, y, items, header) {
    const menu = $('#ctxMenu');
    if (!menu || !items.length) return hideCtxMenu();
    menuActions = [];
    ctxIdx = -1;
    const headHtml = header ? `<div class="ctxHead">${header}</div>` : '';
    const html = headHtml + items.map((it) => {
      if (it === '---') return '<div class="ctxSep"></div>';
      const idx = menuActions.push(it.run) - 1;
      return `<button type="button" role="menuitem" class="ctxItem${it.danger ? ' danger' : ''}" data-ctx="${idx}"${it.disabled ? ' disabled' : ''}>
        <span class="ctxIco">${it.ico || ''}</span><span class="ctxLbl">${esc(it.label)}</span>${it.kbd ? `<kbd>${esc(it.kbd)}</kbd>` : ''}
      </button>`;
    }).join('');
    menu.innerHTML = html;
    menu.hidden = false;
    menu.style.left = '0px';
    menu.style.top = '0px';
    const r = menu.getBoundingClientRect();
    const lx = Math.max(8, Math.min(innerWidth - r.width - 10, x));
    const ly = Math.max(8, Math.min(innerHeight - r.height - 10, y));
    menu.style.left = lx + 'px';
    menu.style.top = ly + 'px';
  }

  function mutateStatus(id, op, status) {
    if (!st.root || !st.live) return;
    const body = op === 'choose' ? { op: 'choose', target: id, why: '', root: st.root } : { op: 'status', target: id, status, why: '', root: st.root };
    api.append(body).then((r) => {
      if (r && r.error) toast(esc(r.error), 'var(--failed)');
    });
  }

  function copyBrief(focus = null) {
    if (!st.root || !api.exportBrief) return;
    api.exportBrief(st.root, focus ? { focus } : undefined)
      .then((ok) => toast(esc(t(ok ? 'toast.briefCopied' : 'toast.exportFail')), ok ? 'var(--teal)' : 'var(--failed)'))
      .catch(() => toast(esc(t('toast.exportFail')), 'var(--failed)'));
  }

  function buildMultiMenu() {
    return [
      { ico: ICO.row, label: t('mb.alignRow'), run: () => alignSelected('row') },
      { ico: ICO.col, label: t('mb.alignCol'), run: () => alignSelected('col') },
      { ico: ICO.reset, label: t('mb.resetPos'), run: () => alignSelected('reset') },
      '---',
      { ico: ICO.brief, label: t('ui.brief'), run: () => copyBrief() },
      { ico: ICO.fail, label: t('ui.clearFilter'), run: () => pickBlocks([]) }
    ];
  }

  function buildNodeMenu(n) {
    const items = [];
    const live = st.live;
    const addNoteItem = () => ({ ico: ICO.note, label: t('ctx.addNote'), run: () => { select(n.id); renderDrawer(); setTimeout(() => $('#noteIn')?.focus(), 40); } });
    if (n.type === 'option') {
      if (live) {
        if (n.status !== 'chosen') items.push({ ico: ICO.check, label: t(n.status === 'proposed' ? 'act.choose' : 'act.revive'), run: () => mutateStatus(n.id, 'choose') });
        if (n.status !== 'parked') items.push({ ico: ICO.park, label: t('act.parked'), run: () => mutateStatus(n.id, 'status', 'parked') });
        if (n.status !== 'failed') items.push({ ico: ICO.fail, label: t('act.failed'), danger: true, run: () => mutateStatus(n.id, 'status', 'failed') });
        if (n.status !== 'rejected') items.push({ ico: ICO.reject, label: t('act.rejected'), run: () => mutateStatus(n.id, 'status', 'rejected') });
        items.push('---');
        items.push({ ico: ICO.step, label: t('ctx.addStepAfter'), run: () => window.openCreateDialog?.('step', n.id) });
        items.push({ ico: ICO.decide, label: t('ctx.addDecisionAfter'), run: () => window.openCreateDialog?.('decide', n.id) });
        items.push({ ico: ICO.link, label: t('ctx.connectFrom'), run: () => setLinkMode(true, n.id) });
        items.push(addNoteItem());
        items.push({ ico: ICO.edit, label: t('dr.edit'), run: () => { select(n.id); st.editing = n.id; renderDrawer(); } });
        items.push('---');
      }
      items.push({ ico: ICO.brief, label: t('ctx.copyBranchBrief'), run: () => copyBrief(n.id) });
      items.push({ ico: ICO.copy, label: t('ctx.copyPrompt'), run: async () => { await api.copy(agentPrompt(n)); toast(`<span>${t('toast.copied')}</span>`, 'var(--teal)'); } });
      items.push({ ico: ICO.focus, label: t('ctx.center'), run: () => select(n.id, { focus: true }) });
      return items;
    }
    if (n.type === 'step') {
      if (live) {
        for (const s of ['done', 'active', 'blocked', 'failed']) {
          if (s === n.status) continue;
          const ico = s === 'done' ? ICO.check : s === 'failed' ? ICO.fail : s === 'blocked' ? ICO.park : ICO.focus;
          items.push({ ico, label: t('ctx.markStatus', { status: L(s) }), danger: s === 'failed', run: () => mutateStatus(n.id, 'status', s) });
        }
        items.push('---');
        items.push({ ico: ICO.step, label: t('ctx.addStepAfter'), run: () => window.openCreateDialog?.('step', n.id) });
        items.push({ ico: ICO.decide, label: t('ctx.addDecisionAfter'), run: () => window.openCreateDialog?.('decide', n.id) });
        items.push({ ico: ICO.link, label: t('ctx.connectFrom'), run: () => setLinkMode(true, n.id) });
        if (M.predecessors(n).length) items.push({ ico: ICO.detach, label: t('act.detach'), danger: true, run: () => detachBlock(n.id) });
        items.push(addNoteItem());
        items.push({ ico: ICO.edit, label: t('dr.edit'), run: () => { select(n.id); st.editing = n.id; renderDrawer(); } });
        items.push('---');
      }
      items.push({ ico: ICO.brief, label: t('ctx.copyBranchBrief'), run: () => copyBrief(n.id) });
      items.push({ ico: ICO.copy, label: t('ctx.copyPrompt'), run: async () => { await api.copy(agentPrompt(n)); toast(`<span>${t('toast.copied')}</span>`, 'var(--teal)'); } });
      items.push({ ico: ICO.focus, label: t('ctx.center'), run: () => select(n.id, { focus: true }) });
      return items;
    }
    // Decision block
    if (live) {
      if (n.options.length < 8) items.push({ ico: ICO.opt, label: t('ui.addOption'), run: () => { select(n.id); st.addingOpt = n.id; renderDrawer(); } });
      items.push({ ico: ICO.step, label: t('ctx.addStepAfter'), run: () => window.openCreateDialog?.('step', n.id) });
      items.push({ ico: ICO.decide, label: t('ctx.addDecisionAfter'), run: () => window.openCreateDialog?.('decide', n.id) });
      items.push({ ico: ICO.link, label: t('ctx.connectFrom'), run: () => setLinkMode(true, n.id) });
      if (M.predecessors(n).length) items.push({ ico: ICO.detach, label: t('act.detach'), danger: true, run: () => detachBlock(n.id) });
      items.push(addNoteItem());
      items.push({ ico: ICO.edit, label: t('dr.edit'), run: () => { select(n.id); st.editing = n.id; renderDrawer(); } });
      items.push('---');
    }
    items.push({ ico: ICO.brief, label: t('ctx.copyBranchBrief'), run: () => copyBrief(n.id) });
    items.push({ ico: ICO.copy, label: t('ctx.copyPrompt'), run: async () => { await api.copy(agentPrompt(n)); toast(`<span>${t('toast.copied')}</span>`, 'var(--teal)'); } });
    items.push({ ico: ICO.focus, label: t('ctx.center'), run: () => select(n.id, { focus: true }) });
    return items;
  }

  function buildCanvasMenu() {
    const items = [];
    if (st.live) {
      items.push({ ico: ICO.step, label: t('ctx.newStep'), run: () => window.openCreateDialog?.('step', null) });
      items.push({ ico: ICO.decide, label: t('ctx.newDecision'), run: () => window.openCreateDialog?.('decide', null) });
      items.push('---');
    }
    items.push({ ico: ICO.tidy, label: t('ui.tidyMap'), kbd: 'A', run: () => $('#tidyMap').click() });
    items.push({ ico: ICO.fit, label: t('cmd.fit'), kbd: 'F', run: () => fit() });
    items.push({ ico: ICO.focus, label: t('cmd.heading'), kbd: 'H', run: () => returnToCurrent() });
    items.push('---');
    items.push({ ico: ICO.brief, label: t('ui.brief'), run: () => copyBrief(), disabled: !st.model?.nodes.size });
    items.push({ ico: ICO.fold, label: t(st.hideParked ? 'ui.showParked' : 'ui.foldParked'), run: () => window.toggleFoldParked?.() });
    if (st.collapsedDays?.size) items.push({ ico: ICO.reset, label: t('ui.expandDays'), run: () => window.expandAllDays?.() });
    if (api.projectAliases) items.push({ ico: ICO.folder, label: t('ui.linkFolders'), run: () => $('#openAliasBtn')?.click() });
    if (api.refreshHistory) items.push({ ico: ICO.refresh, label: t('ui.refresh'), kbd: 'F5', run: () => $('#btnRefresh')?.click() });
    return items;
  }

  /* ───────── minimap (architectural miniature SVG — zero 2D canvas GPU atlas overhead) ───────── */
  let mmGeo = null, mmKey = '';
  function drawMinimap() {
    const wrap = $('#minimapWrap'), svg = $('#minimap'), graph = $('#mmGraph'), mask = $('#mmMask'), vp = $('#mmVp');
    if (!wrap || !svg || !graph || !vp) return;
    const show = !!(st.minimap && st.root && st.layout && st.model && st.model.nodes.size >= 5);
    wrap.hidden = !show;
    if (!show) { mmKey = ''; return; }
    const W = 188, H = 116, pad = 10;
    const b = st.layout.bounds;
    const bw = Math.max(1, b.w), bh = Math.max(1, b.h);
    const scale = Math.min((W - pad * 2) / bw, (H - pad * 2) / bh);
    const ox = (W - bw * scale) / 2 - b.x * scale;
    const oy = (H - bh * scale) / 2 - b.y * scale;
    mmGeo = { ox, oy, scale, W, H };

    const light = document.documentElement.dataset.theme === 'light';
    const nextKey = `${light ? 'L' : 'D'}|${st.root}|${st.cursor}|${st.sel || ''}|${st.layout.order.length}|${b.x},${b.y},${b.w},${b.h}`;
    if (mmKey !== nextKey) {
      mmKey = nextKey;
      const headings = M.headings(st.model);
      const activeSet = new Set(M.upstream(st.model, headings));
      const P = light
        ? {
            edge: 'rgba(40,56,92,.18)', edgeOn: 'rgba(98,67,198,.72)',
            blockFill: 'rgba(98,67,198,.035)', blockStroke: 'rgba(98,67,198,.26)',
            card: '#ffffff', cardStroke: 'rgba(30,45,80,.18)',
            cardOn: '#f3f0ff', cardOnStroke: 'rgba(98,67,198,.52)',
            selStroke: '#0d7a64', skel: 'rgba(30,45,80,.16)', skelOn: 'rgba(98,67,198,.32)',
            dot: { chosen: '#355ec7', done: '#087758', active: '#6740cc', parked: '#b57b12', failed: '#be354a', blocked: '#c25e1e', rejected: '#8c94a6', proposed: '#828ca1' }
          }
        : {
            edge: 'rgba(255,255,255,.13)', edgeOn: 'rgba(164,140,255,.78)',
            blockFill: 'rgba(157,140,255,.04)', blockStroke: 'rgba(157,140,255,.22)',
            card: '#181b28', cardStroke: 'rgba(255,255,255,.16)',
            cardOn: '#232842', cardOnStroke: 'rgba(164,140,255,.55)',
            selStroke: '#5fe0c8', skel: 'rgba(255,255,255,.2)', skelOn: 'rgba(235,230,255,.34)',
            dot: { chosen: '#8ea6ff', done: '#5fd6a8', active: '#a48cff', parked: '#efb75e', failed: '#ff6f7d', blocked: '#ff9f5a', rejected: '#6a6f80', proposed: '#7b8296' }
          };

      const mmCurve = (e) => {
        const x1 = ox + e.x1 * scale, y1 = oy + e.y1 * scale;
        const x2 = ox + e.x2 * scale, y2 = oy + e.y2 * scale;
        if (e.horizontal) {
          const dx = (x2 - x1) * 0.55;
          return `M${x1.toFixed(1)},${y1.toFixed(1)}C${(x1 + dx).toFixed(1)},${y1.toFixed(1)} ${(x2 - dx).toFixed(1)},${y2.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
        }
        const dy = (y2 - y1) * 0.55;
        return `M${x1.toFixed(1)},${y1.toFixed(1)}C${x1.toFixed(1)},${(y1 + dy).toFixed(1)} ${x2.toFixed(1)},${(y2 - dy).toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
      };

      const parts = [];
      const dimPaths = [], onPaths = [];
      for (const e of st.layout.edges) {
        if (activeSet.has(e.from) && activeSet.has(e.to)) onPaths.push(mmCurve(e));
        else dimPaths.push(mmCurve(e));
      }
      if (dimPaths.length) parts.push(`<path d="${dimPaths.join('')}" fill="none" stroke="${P.edge}" stroke-width="0.9"/>`);
      if (onPaths.length) parts.push(`<path d="${onPaths.join('')}" fill="none" stroke="${P.edgeOn}" stroke-width="1.35" stroke-linecap="round"/>`);

      for (const id of st.layout.order) {
        const n = st.model.nodes.get(id), p = st.layout.pos.get(id);
        if (!n || !p || n.type !== 'decision') continue;
        const rx = ox + p.x * scale, ry = oy + p.y * scale;
        const rw = Math.max(4, p.w * scale), rh = Math.max(4, p.h * scale);
        const hi = st.sel === id;
        parts.push(`<rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${rw.toFixed(1)}" height="${rh.toFixed(1)}" rx="2.5" fill="${P.blockFill}" stroke="${hi ? P.selStroke : P.blockStroke}" stroke-width="${hi ? '1.15' : '0.75'}" stroke-dasharray="2 2"/>`);
      }

      for (const id of st.layout.order) {
        const n = st.model.nodes.get(id), p = st.layout.pos.get(id);
        if (!n || !p || n.type === 'decision') continue;
        const rx = ox + p.x * scale, ry = oy + p.y * scale;
        const rw = Math.max(3.5, p.w * scale), rh = Math.max(2.5, p.h * scale);
        const on = activeSet.has(id);
        const hi = st.sel === id || headings.has(id);
        const fill = on ? P.cardOn : P.card;
        const stroke = hi ? P.selStroke : on ? P.cardOnStroke : P.cardStroke;
        const sw = hi ? '1.25' : '0.7';
        const op = n.status === 'rejected' && !hi ? ' opacity="0.35"' : '';
        parts.push(`<g${op}><rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${rw.toFixed(1)}" height="${rh.toFixed(1)}" rx="1.6" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`);
        if (rw >= 10 && rh >= 6) {
          const dc = P.dot[n.status] || P.dot.proposed;
          const sk = on ? P.skelOn : P.skel;
          const dx = rx + 3, dy = ry + 3;
          parts.push(`<circle cx="${dx.toFixed(1)}" cy="${dy.toFixed(1)}" r="1.25" fill="${dc}"/>`);
          const lx = rx + 5.8, lw = Math.max(2, rw - 8.6);
          parts.push(`<line x1="${lx.toFixed(1)}" y1="${dy.toFixed(1)}" x2="${(lx + lw * 0.78).toFixed(1)}" y2="${dy.toFixed(1)}" stroke="${sk}" stroke-width="1" stroke-linecap="round"/>`);
          if (rh >= 9.5) {
            parts.push(`<line x1="${(rx + 2.8).toFixed(1)}" y1="${(ry + 6.4).toFixed(1)}" x2="${(rx + 2.8 + (rw - 5.6) * 0.56).toFixed(1)}" y2="${(ry + 6.4).toFixed(1)}" stroke="${sk}" stroke-width="0.8" stroke-linecap="round" opacity="0.7"/>`);
          }
        }
        parts.push('</g>');
      }
      graph.innerHTML = parts.join('');
    }

    const v = view();
    const rawX = ox + (-cam.x / cam.k) * scale;
    const rawY = oy + (-cam.y / cam.k) * scale;
    const rawW = (v.w / cam.k) * scale;
    const rawH = (v.h / cam.k) * scale;
    const vx = Math.max(0.5, Math.min(W - 4.5, rawX));
    const vy = Math.max(0.5, Math.min(H - 4.5, rawY));
    const vr = Math.max(vx + 4, Math.min(W - 0.5, rawX + rawW));
    const vb = Math.max(vy + 4, Math.min(H - 0.5, rawY + rawH));
    const vw = vr - vx, vh = vb - vy;
    vp.setAttribute('x', vx.toFixed(1));
    vp.setAttribute('y', vy.toFixed(1));
    vp.setAttribute('width', vw.toFixed(1));
    vp.setAttribute('height', vh.toFixed(1));
    if (mask) {
      mask.setAttribute('d', `M0,0H${W}V${H}H0ZM${vx.toFixed(1)},${vy.toFixed(1)}h${vw.toFixed(1)}v${vh.toFixed(1)}h-${vw.toFixed(1)}Z`);
    }
  }
  window.drawMinimap = drawMinimap;

  function panFromMinimap(clientX, clientY) {
    if (!mmGeo || !st.layout) return;
    const cvs = $('#minimap');
    const r = cvs.getBoundingClientRect();
    const wx = (clientX - r.left - mmGeo.ox) / mmGeo.scale;
    const wy = (clientY - r.top - mmGeo.oy) / mmGeo.scale;
    const v = view();
    camTo(v.w / 2 - wx * cam.tk, v.h / 2 - wy * cam.tk, cam.tk, true);
  }

  /* ───────── multi-select floating bar ───────── */
  function alignSelected(mode) {
    if (!st.live || mapSelection.size < 2 || mapBusy) return;
    const ids = [...mapSelection].filter((id) => st.layout?.pos.has(id));
    if (ids.length < 2) return;
    const next = { ...mapOffsets };
    if (mode === 'row') {
      const targetY = Math.min(...ids.map((id) => st.layout.pos.get(id).y));
      for (const id of ids) {
        const cur = mapOffsets[id] || { x: 0, y: 0 };
        const dy = targetY - st.layout.pos.get(id).y;
        next[id] = { x: cur.x, y: cur.y + dy };
      }
    } else if (mode === 'col') {
      const centers = ids.map((id) => { const p = st.layout.pos.get(id); return p.x + p.w / 2; });
      const targetCx = centers.reduce((a, b) => a + b, 0) / centers.length;
      for (const id of ids) {
        const p = st.layout.pos.get(id);
        const cur = mapOffsets[id] || { x: 0, y: 0 };
        const dx = targetCx - (p.x + p.w / 2);
        next[id] = { x: cur.x + dx, y: cur.y };
      }
    } else if (mode === 'reset') {
      for (const id of ids) delete next[id];
    }
    applyMapEdit({ root: st.root, batch: true, before: mapOffsets, offset: next });
  }

  function updateMultiBar() {
    const bar = $('#multiBar');
    if (!bar) return;
    const count = mapSelection.size;
    if (!st.live || count < 2) { bar.hidden = true; return; }
    bar.hidden = false;
    bar.innerHTML = `
      <span class="mb-cnt">${esc(t('mb.selected', { n: count }))}</span>
      <span class="mb-sep"></span>
      <button type="button" data-mb="row" title="${esc(t('mb.alignRow'))}">${ICO.row}<span>${esc(t('mb.alignRow'))}</span></button>
      <button type="button" data-mb="col" title="${esc(t('mb.alignCol'))}">${ICO.col}<span>${esc(t('mb.alignCol'))}</span></button>
      <button type="button" data-mb="reset" title="${esc(t('mb.resetPos'))}">${ICO.reset}<span>${esc(t('mb.resetPos'))}</span></button>
      <button type="button" class="mb-x" data-mb="clear" title="${esc(t('ui.clearFilter'))}" aria-label="${esc(t('ui.clearFilter'))}"><svg class="ico-x" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3 3 9"/></svg></button>
    `;
  }
  window.updateMultiBar = updateMultiBar;

  /* ───────── command palette ───────── */
  function bindCommandPalette(hooks) {
    const input = $('#search'), pal = $('#cmdPalette');
    if (!input || !pal) return;
    let items = [], activeIdx = 0;

    function buildActions(q) {
      const list = [];
      const add = (id, label, ico, kbd, run, when = true) => {
        if (!when) return;
        const hay = (label + ' ' + id).toLowerCase();
        if (!q || hay.includes(q)) list.push({ type: 'action', label, ico, kbd, run });
      };
      add('new-step', t('ctx.newStep'), ICO.step, '', () => window.openCreateDialog?.('step', null), st.root && st.live);
      add('new-decision', t('ctx.newDecision'), ICO.decide, '', () => window.openCreateDialog?.('decide', null), st.root && st.live);
      add('connect-agents', t('connect.title'), ICO.plug, '', () => hooks.openConnect?.(), true);
      add('tidy', t('ui.tidyMap'), ICO.tidy, 'A', () => $('#tidyMap').click(), st.root && st.live);
      add('fit', t('cmd.fit'), ICO.fit, 'F', () => fit(), !!st.root);
      add('heading', t('cmd.heading'), ICO.focus, 'H', () => returnToCurrent(), !!st.root);
      add('theme', document.documentElement.dataset.theme === 'light' ? t('ui.dark') : t('ui.light'), ICO.theme, '', () => $('#btnTheme').click(), true);
      add('brief', t('ui.brief'), ICO.brief, '', () => $('#copyBrief')?.click(), !!(st.root && st.model?.nodes.size));
      add('export-md', t('ui.exportMd'), ICO.brief, '', () => $('#exportMd')?.click(), !!(st.root && st.model?.nodes.size));
      add('mermaid', t('ui.mermaid'), ICO.mermaid, '', () => $('#copyMermaid').click(), !!(st.root && st.model?.nodes.size));
      add('svg', t('cmd.exportSvg'), ICO.png, '', () => $('#exportSvg').click(), !!(st.root && st.model?.nodes.size));
      add('png', t('ui.png'), ICO.png, '', () => $('#exportPng').click(), !!(st.root && st.model?.nodes.size));
      add('fold-parked', t(st.hideParked ? 'ui.showParked' : 'ui.foldParked'), ICO.fold, '', () => window.toggleFoldParked?.(), !!st.root);
      add('expand-days', t('ui.expandDays'), ICO.reset, '', () => window.expandAllDays?.(), !!(st.root && st.collapsedDays?.size));
      add('minimap', t('ui.minimap'), ICO.fit, 'M', () => $('#btnMinimap')?.click(), !!st.root);
      add('select-tool', t('cmd.selectTool'), ICO.fit, 'V', () => $('#toolSelect')?.click(), !!st.root);
      add('refresh', t('ui.refresh'), ICO.refresh, 'F5', () => hooks.refresh?.(false), !!(st.root && api.refreshHistory));
      add('changelog', t('cmd.changelog'), ICO.sparkles, '', () => hooks.openChangelog?.(), true);
      add('shortcuts', t('ui.shortcuts'), ICO.keys, '?', () => $('#btnHelp').click(), true);
      return list;
    }

    function scoreNode(n, q) {
      if (!q) return n.type === 'decision' ? 2 : n.type === 'step' ? 1 : 0;
      const id = n.id.toLowerCase(), title = (n.title || '').toLowerCase();
      if (id === q) return 100;
      if (id.startsWith(q)) return 80;
      if (title.startsWith(q)) return 70;
      if (title.includes(q)) return 50;
      if (id.includes(q)) return 40;
      if (matches(n, q)) return 20;
      return -1;
    }

    function renderPalette() {
      if (document.activeElement !== input) { pal.hidden = true; return; }
      const q = input.value.trim().toLowerCase();
      const nodeItems = [];
      if (st.root && st.model) {
        const ranked = [];
        for (const n of st.model.nodes.values()) {
          const sc = scoreNode(n, q);
          if (sc >= 0) ranked.push({ n, sc });
        }
        ranked.sort((a, b) => b.sc - a.sc || a.n.id.localeCompare(b.n.id));
        for (const { n } of ranked.slice(0, q ? 8 : 5)) {
          nodeItems.push({ type: 'node', n, run: () => select(n.id, { focus: true }) });
        }
      }
      const actItems = buildActions(q).slice(0, q ? 8 : 6);
      items = [...nodeItems, ...actItems];
      if (activeIdx >= items.length) activeIdx = 0;
      if (!items.length) {
        pal.innerHTML = `<div class="cp-empty">${esc(t('cmd.empty'))}</div>`;
        pal.hidden = false;
        return;
      }
      let idx = 0;
      const parts = [];
      if (nodeItems.length) {
        parts.push(`<div class="cp-grp">${esc(t('cmd.nodes'))}</div>`);
        for (const it of nodeItems) {
          const n = it.n, s = nodeStatus(n);
          parts.push(`<button type="button" role="option" class="cp-item${idx === activeIdx ? ' on' : ''}" data-cp="${idx}">
            <i class="cp-dot" style="background:${STATUS_COLOR[s] || 'var(--ink-3)'}"></i>
            <span class="sid">${esc(n.id)}</span>
            <span class="cp-ttl">${esc(n.title)}</span>
            <span class="cp-meta">${esc(L(s))}</span>
          </button>`);
          idx++;
        }
      }
      if (actItems.length) {
        parts.push(`<div class="cp-grp">${esc(t('cmd.actions'))}</div>`);
        for (const it of actItems) {
          parts.push(`<button type="button" role="option" class="cp-item${idx === activeIdx ? ' on' : ''}" data-cp="${idx}">
            <span class="cp-ico">${it.ico}</span>
            <span class="cp-ttl">${esc(it.label)}</span>
            ${it.kbd ? `<kbd>${esc(it.kbd)}</kbd>` : ''}
          </button>`);
          idx++;
        }
      }
      pal.innerHTML = parts.join('');
      pal.hidden = false;
      pal.querySelector('.cp-item.on')?.scrollIntoView({ block: 'nearest' });
    }

    function execute(i) {
      const it = items[i];
      if (!it) return;
      pal.hidden = true;
      input.blur();
      it.run();
    }

    input.addEventListener('focus', () => { activeIdx = 0; renderPalette(); });
    input.addEventListener('input', () => { activeIdx = 0; renderPalette(); });
    input.addEventListener('blur', () => { pal.hidden = true; });
    input.addEventListener('keydown', (e) => {
      if (pal.hidden) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); activeIdx = (activeIdx + 1) % Math.max(1, items.length); renderPalette(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); activeIdx = (activeIdx - 1 + Math.max(1, items.length)) % Math.max(1, items.length); renderPalette(); }
      else if (e.key === 'Enter' && items.length) { e.preventDefault(); e.stopImmediatePropagation(); execute(activeIdx); }
      else if (e.key === 'Escape') { pal.hidden = true; }
    }, true);
    pal.addEventListener('mousedown', (e) => {
      const btn = e.target.closest('[data-cp]');
      if (!btn) return;
      e.preventDefault();
      execute(+btn.dataset.cp);
    });
  }

  window.bindCanvasUX = function (hooks = {}) {
    // Context menu triggers
    stage.addEventListener('contextmenu', (e) => {
      if (e.defaultPrevented || window.suppressContextMenu) { window.suppressContextMenu = false; return; }
      if (!st.root || e.target.closest('#drawer,#timeline,.zoomctl,#empty,#blank,#minimapWrap,#multiBar,#toasts,#filterChip')) return;
      e.preventDefault();
      const hit = e.target.closest('[data-id]');
      if (hit && st.model?.nodes.has(hit.dataset.id)) {
        const id = hit.dataset.id;
        if (st.live && mapSelection.size >= 2 && mapSelection.has(id)) {
          openCtxMenu(e.clientX, e.clientY, buildMultiMenu(), `<span class="ctxHeadTtl">${esc(t('mb.selected', { n: mapSelection.size }))}</span>`);
        } else {
          const n = st.model.nodes.get(id);
          openCtxMenu(e.clientX, e.clientY, buildNodeMenu(n), `<span class="sid">${esc(n.id)}</span><span class="ctxHeadTtl">${esc(n.title)}</span>`);
        }
      } else {
        openCtxMenu(e.clientX, e.clientY, buildCanvasMenu());
      }
    });
    const ctx = $('#ctxMenu');
    ctx?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ctx]');
      if (!btn || btn.disabled) return;
      const fn = menuActions[+btn.dataset.ctx];
      hideCtxMenu();
      fn?.();
    });
    window.addEventListener('keydown', (e) => {
      if (!ctx || ctx.hidden) return;
      const btns = [...ctx.querySelectorAll('.ctxItem:not(:disabled)')];
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); hideCtxMenu(); return; }
      if (!btns.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); e.stopImmediatePropagation();
        const dir = e.key === 'ArrowDown' ? 1 : -1;
        ctxIdx = ctxIdx < 0 ? (dir > 0 ? 0 : btns.length - 1) : (ctxIdx + dir + btns.length) % btns.length;
        btns.forEach((b, i) => b.classList.toggle('on', i === ctxIdx));
        btns[ctxIdx]?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter' && ctxIdx >= 0 && btns[ctxIdx]) {
        e.preventDefault(); e.stopImmediatePropagation();
        btns[ctxIdx].click();
      }
    }, true);
    document.addEventListener('pointerdown', (e) => {
      if (ctx && !ctx.hidden && !e.target.closest('#ctxMenu')) hideCtxMenu();
    }, true);
    stage.addEventListener('wheel', hideCtxMenu, { passive: true });
    window.addEventListener('blur', hideCtxMenu);
    window.addEventListener('resize', hideCtxMenu);

    // Minimap pointer scrubbing
    const cvs = $('#minimap');
    let mmDrag = false;
    cvs?.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      mmDrag = true;
      cvs.classList.add('dragging');
      cvs.setPointerCapture(e.pointerId);
      panFromMinimap(e.clientX, e.clientY);
    });
    cvs?.addEventListener('pointermove', (e) => {
      if (mmDrag) panFromMinimap(e.clientX, e.clientY);
    });
    cvs?.addEventListener('pointerup', () => { mmDrag = false; cvs.classList.remove('dragging'); });
    cvs?.addEventListener('pointercancel', () => { mmDrag = false; cvs.classList.remove('dragging'); });

    // Multi-select bar actions
    $('#multiBar')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mb]');
      if (!btn) return;
      const action = btn.dataset.mb;
      if (action === 'clear') pickBlocks([]);
      else alignSelected(action);
    });

    bindCommandPalette(hooks);
    drawMinimap();
  };
})();
