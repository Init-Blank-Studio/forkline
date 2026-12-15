'use strict';
/* Builds a sample project whose history shows the whole idea: forks, a dead end, and a revived alternative. */
const fs = require('fs');
const path = require('path');

const TEXT = {
  ...require('./demo-locales.json'),
  en: {
    name: 'Canvasly — collaborative whiteboard',
    S1: ['Scaffold the monorepo', 'pnpm workspace: apps/web, packages/core, packages/server'],
    D1: ['Rendering engine', 'The board must pan and zoom smoothly with 5k+ shapes.'],
    D1o: [['Custom Canvas 2D core', 'Highest ceiling, fully under our control; we own hit-testing and text layout.'],
      ['Build on tldraw SDK', 'Fastest start, mature interactions; limited deep customization, license to review.'],
      ['SVG + React', 'Great DX and easy to debug; DOM cost explodes with many shapes.']],
    D1why: 'Performance is the core selling point — we need full control',
    S2: ['Design system & components', 'Tokens, dark theme, toolbar and panel components'],
    S3: ['Canvas render core', 'Dirty-rect redraw + quadtree hit-testing, steady 60fps at 5k shapes'],
    D2: ['Real-time sync', 'Many people editing at once; must work offline and merge automatically.'],
    D2o: [['CRDT (Yjs)', 'Offline merge out of the box, mature ecosystem; memory and GC on large docs unverified.'],
      ['In-house OT service', 'Server-authoritative, memory under control; we write transforms and replay ourselves.'],
      ['Object locks + polling', 'Simplest to build; poor UX and no offline support.']],
    D2Cwhy: 'No offline support — UX not acceptable',
    D2Awhy: 'Validate quickly with a proven library first',
    S4: ['Integrate Yjs + y-websocket', 'Awareness cursors; undo stack aligned with Yjs transactions'],
    S5: ['Large-document stress test', '20 users × 50MB doc: 3.2GB RAM, GC pauses over 400ms'],
    note: 'Above 50MB, Yjs tombstones are never reclaimed — GC stutters badly.',
    D2Afail: 'Memory blows up on large documents — misses the target scenario',
    D2Bwhy: 'Back to the parked OT route: server-authoritative, bounded memory',
    S6: ['OT server prototype', 'Rust + tokio; shape-level transforms, replays 10k ops in < 30ms'],
    D3: ['Document persistence', 'Must support replaying version history.'],
    D3o: [['Postgres JSONB', 'Easy to query; heavy write amplification on large docs.'],
      ['Object-storage snapshots + op log', 'Cheap writes, replay for free; needs a snapshot compaction policy.']],
    D3why: 'Fits the OT operation log naturally',
    S7: ['Snapshot compaction & history replay', 'Snapshot every 500 ops; zstd compression']
  },
  zh: {
    name: '协作白板 Canvasly',
    S1: ['搭建 monorepo 骨架', 'pnpm workspace：apps/web、packages/core、packages/server'],
    D1: ['前端渲染方案', '白板需要同时支撑 5k+ 图元的流畅缩放与平移。'],
    D1o: [['Canvas 2D 自研内核', '性能上限高、完全可控；需要自己做命中测试与文本排版。'],
      ['基于 tldraw SDK', '上手最快、交互成熟；深度定制受限，许可证需评估。'],
      ['SVG + React', '开发体验好、易调试；图元多时 DOM 开销大。']],
    D1why: '性能是核心卖点，必须可控',
    S2: ['设计系统与组件库', 'Tokens、暗色主题、工具栏与面板组件'],
    S3: ['Canvas 渲染内核', '脏矩形重绘 + 四叉树命中测试，5k 图元稳定 60fps'],
    D2: ['实时同步方案', '多人同时编辑，要求离线可用、冲突自动合并。'],
    D2o: [['CRDT（Yjs）', '天然离线合并，生态成熟；大文档内存与 GC 需要验证。'],
      ['自研 OT 服务', '服务端权威、内存可控；需要自己写变换函数与回放。'],
      ['对象级锁 + 轮询', '实现最简单；体验差，不支持离线。']],
    D2Cwhy: '无法离线，体验不达标',
    D2Awhy: '先用成熟方案快速验证',
    S4: ['接入 Yjs + y-websocket', 'awareness 光标、撤销栈与 Yjs 事务对齐'],
    S5: ['大文档压力测试', '20 人 × 50MB 文档：内存 3.2GB，GC 停顿 400ms+'],
    note: '文档超过 50MB 后 Yjs tombstone 无法回收，GC 抖动明显。',
    D2Afail: '大文档内存失控，不满足目标场景',
    D2Bwhy: '回到被搁置的 OT 路线：服务端权威，内存可控',
    S6: ['OT 服务端原型', 'Rust + tokio；图元级变换函数，回放 1 万次操作 < 30ms'],
    D3: ['文档持久化', '需要支持历史版本回放。'],
    D3o: [['Postgres JSONB', '查询方便；大文档整行写放大严重。'],
      ['对象存储快照 + 增量日志', '写入便宜、天然支持回放；需要快照压缩策略。']],
    D3why: '与 OT 操作日志天然契合',
    S7: ['快照压缩与历史回放', '每 500 次操作生成快照；zstd 压缩']
  }
};

function script(x) {
  const opts = (list) => list.map(([title, detail], i) => ({ key: String.fromCharCode(65 + i), title, detail }));
  const step = (id, after, [title, detail], status) => ({ op: 'step', id, after, title, detail, status });
  return [
    ['human', { op: 'init', name: x.name }],
    ['claude', step('S1', null, x.S1, 'done')],
    ['claude', { op: 'decide', id: 'D1', after: 'S1', title: x.D1[0], context: x.D1[1], options: opts(x.D1o) }],
    ['human', { op: 'choose', target: 'D1.A', why: x.D1why }],
    ['antigravity', step('S2', 'S1', x.S2, 'done')],
    ['codex', step('S3', 'D1.A', x.S3, 'done')],
    ['claude', { op: 'decide', id: 'D2', after: 'S3', title: x.D2[0], context: x.D2[1], options: opts(x.D2o) }],
    ['claude', { op: 'status', target: 'D2.C', status: 'rejected', why: x.D2Cwhy }],
    ['human', { op: 'choose', target: 'D2.A', why: x.D2Awhy }],
    ['codex', step('S4', 'D2.A', x.S4, 'done')],
    ['antigravity', step('S5', 'S4', x.S5, 'failed')],
    ['antigravity', { op: 'note', target: 'D2.A', text: x.note }],
    ['claude', { op: 'status', target: 'D2.A', status: 'failed', why: x.D2Afail }],
    ['human', { op: 'choose', target: 'D2.B', why: x.D2Bwhy }],
    ['codex', step('S6', 'D2.B', x.S6, 'done')],
    ['antigravity', { op: 'decide', id: 'D3', after: 'S6', title: x.D3[0], context: x.D3[1], options: opts(x.D3o) }],
    ['claude', { op: 'choose', target: 'D3.B', why: x.D3why }],
    ['codex', step('S7', 'D3.B', x.S7, 'active')]
  ];
}

function events(lang) {
  let t = Date.parse('2026-12-01T09:12:00Z');
  return script(TEXT[lang] || TEXT.en).map(([agent, ev], i) => {
    t += (2 + ((i * 7) % 11)) * 3600e3 + ((i * 13) % 50) * 60e3;
    return Object.assign({ v: 1, seq: i + 1, ts: new Date(t).toISOString(), agent }, ev);
  });
}

function create(dir, lang) {
  fs.mkdirSync(path.join(dir, '.forkline'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.forkline', 'events.jsonl'), events(lang).map((e) => JSON.stringify(e)).join('\n') + '\n', 'utf8');
}

module.exports = { create, events };
