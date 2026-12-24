'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../lib/model');
const demo = require('../lib/demo');

const ev = (seq, op, extra) => Object.assign({ v: 1, seq, ts: `2026-01-01T00:00:${String(seq).padStart(2, '0')}Z`, agent: 'claude', op }, extra);

test('parseLog skips bad lines and repairs seq', () => {
  const { events, bad } = M.parseLog('{"op":"init","seq":1}\nnot json\n\n{"op":"step","id":"S1","seq":1}\n{"nope":1}\n');
  assert.equal(bad, 2);
  assert.deepEqual(events.map((e) => e.seq), [1, 2]);
});

test('detaching a merge successor preserves all six upstream edges and both headings', () => {
  const s = M.reduce([null,'S1','S1','S1','S2','S5'].map((after,i) =>
    ev(i+1, 'step', {id:'S'+(i+1), after, status:i===5?'active':'done'})));
  const relink = (seq,target,from,after) => M.apply(s,ev(seq,'relink',{links:[{target,from,after}]}));
  relink(7,'S5','S2',['S2','S3','S4']);
  assert.deepEqual([...M.headings(s)],['S6']);
  relink(8,'S6','S5',null);
  assert.deepEqual([...M.headings(s)],['S5','S6']);
  const lit = M.upstream(s,M.headings(s));
  assert.equal(lit.length,6);
  assert.equal(lit.flatMap(id=>M.predecessors(s.nodes.get(id))).length,6);
  relink(9,'S6',null,'S5');
  assert.deepEqual([...M.headings(s)],['S6']);
  relink(10,'S5',['S2','S3','S4'],['S2','S3']);
  assert.deepEqual([...M.headings(s)],['S4','S6']);
});

test('choose parks undecided siblings and moves HEAD', () => {
  const s = M.reduce([
    ev(1, 'decide', { id: 'D1', title: 'q', options: [{ key: 'A', title: 'a' }, { key: 'B', title: 'b' }, { key: 'C', title: 'c' }] }),
    ev(2, 'status', { target: 'D1.C', status: 'rejected' }),
    ev(3, 'choose', { target: 'D1.A', why: 'fast' })
  ]);
  assert.equal(s.nodes.get('D1.A').status, 'chosen');
  assert.equal(s.nodes.get('D1.B').status, 'parked');
  assert.equal(s.nodes.get('D1.C').status, 'rejected');
  assert.equal(s.nodes.get('D1').status, 'resolved');
  assert.equal(s.head, 'D1.A');
  assert.deepEqual([...M.headings(s)], ['D1.A']);
});

test('reviving an alternative parks the previous choice and clears its stale rationale', () => {
  const s = M.reduce([
    ev(1, 'decide', { id: 'D1', title: 'q', options: [{ key: 'A', title: 'a' }, { key: 'B', title: 'b' }] }),
    ev(2, 'choose', { target: 'D1.A', why: 'first try' }),
    ev(3, 'status', { target: 'D1.B', status: 'chosen', why: 'switch' })
  ]);
  assert.equal(s.nodes.get('D1.B').status, 'chosen');
  assert.equal(s.nodes.get('D1.A').status, 'parked');
  assert.equal(s.nodes.get('D1.A').why, '');
});

test('failed option keeps its status when another is chosen', () => {
  const s = M.reduce([
    ev(1, 'decide', { id: 'D1', title: 'q', options: [{ key: 'A', title: 'a' }, { key: 'B', title: 'b' }] }),
    ev(2, 'choose', { target: 'D1.A' }),
    ev(3, 'status', { target: 'D1.A', status: 'failed', why: 'oom' }),
    ev(4, 'choose', { target: 'D1.B' })
  ]);
  assert.equal(s.nodes.get('D1.A').status, 'failed');
  assert.equal(s.nodes.get('D1.A').why, 'oom');
});

test('invalid statuses and unknown targets are ignored', () => {
  const s = M.reduce([
    ev(1, 'step', { id: 'S1', title: 's' }),
    ev(2, 'status', { target: 'S1', status: 'parked' }),
    ev(3, 'status', { target: 'NOPE', status: 'done' }),
    ev(4, 'note', { target: 'NOPE', text: 'x' })
  ]);
  assert.equal(s.nodes.get('S1').status, 'active');
  assert.equal(s.nodes.size, 1);
});

test('lineage and defaultAnchor follow the chosen route', () => {
  const s = M.reduce(demo.events('en'));
  assert.deepEqual(M.lineage(s, 'S7'), ['S1', 'D1', 'D1.A', 'S3', 'D2', 'D2.B', 'S6', 'D3', 'D3.B', 'S7']);
  assert.equal(M.defaultAnchor(s), 'S7');
  assert.equal(M.nextId(s, 'D'), 'D4');
  assert.equal(M.nextId(s, 'S'), 'S8');
});

test('replaying a prefix reproduces history', () => {
  const events = demo.events('en');
  const before = M.reduce(events, 9);
  assert.equal(before.nodes.get('D2.A').status, 'chosen');
  const after = M.reduce(events);
  assert.equal(after.nodes.get('D2.A').status, 'failed');
  assert.equal(after.nodes.get('D2.B').status, 'chosen');
});
test('relink joins, inserts and undoes routes atomically while preserving step metadata', () => {
  const model = require('../lib/model');
  const steps = [null, null, 'S2', 'S1', 'S4', null].map((after, i) => ({
    op: 'step', id: 'S' + (i + 1), after, ts: '2026-01-01', agent: 'codex', seq: i + 1
  }));
  const state = model.reduce(steps);
  const join = [{ target: 'S1', from: null, after: 'S3' }];
  const edit = links => model.apply(state, { op: 'relink', seq: 10, links });
  edit(join);
  assert.deepEqual(model.lineage(state, 'S5'), ['S2', 'S3', 'S1', 'S4', 'S5']);
  assert.equal(state.nodes.get('S1').updatedBy, 'codex');
  assert.equal(model.canRelink(state, join), false);
  const insert = [{ target: 'S6', from: null, after: 'S1' }, { target: 'S4', from: 'S1', after: 'S6' }];
  edit(insert);
  assert.deepEqual(model.lineage(state, 'S5'), ['S2', 'S3', 'S1', 'S6', 'S4', 'S5']);
  edit(insert.map(l => ({ target: l.target, from: l.after, after: l.from })));
  assert.equal(model.canRelink(state, [{ target: 'S2', from: null, after: 'S5' }]), false);
  edit([{ target: 'S1', from: 'S3', after: null }]);
  assert.deepEqual(state.roots, ['S1', 'S2', 'S6']);
});

test('concurrent same-status reasons are preserved side by side and cleared on status change', () => {
  const s = M.reduce([
    ev(1, 'decide', { id: 'D1', title: 'Queue?', options: [{ key: 'A', title: 'Redis' }, { key: 'B', title: 'NATS' }] }),
    ev(2, 'status', { target: 'D1.B', status: 'parked', why: 'missing streaming API', agent: 'claude', revisit: 'when NATS 3.0 ships' }),
    ev(3, 'status', { target: 'D1.B', status: 'parked', why: 'no ops experience yet', agent: 'codex' }),
    ev(4, 'status', { target: 'D1.B', status: 'parked', why: 'missing streaming API', agent: 'claude' }) // duplicate ignored
  ]);
  const b = s.nodes.get('D1.B');
  assert.equal(b.reasons.length, 2);
  assert.deepEqual(b.reasons.map(r => r.why), ['missing streaming API', 'no ops experience yet']);
  assert.equal(b.revisit, 'when NATS 3.0 ships');
  // reviving clears revisit and resets reasons to the new chosen rationale
  M.apply(s, ev(5, 'choose', { target: 'D1.B', why: 'NATS 3.0 shipped', agent: 'human' }));
  assert.equal(b.revisit, '');
  assert.deepEqual(b.reasons.map(r => r.why), ['NATS 3.0 shipped']);
});

test('staleDays flags parked options aged 14+ days and ignores fresh or non-parked nodes', () => {
  const now = Date.parse('2026-12-20T00:00:00Z');
  const s = M.reduce([
    { v: 1, seq: 1, ts: '2026-11-25T00:00:00Z', agent: 'a', op: 'decide', id: 'D1', title: 'T', options: [{ key: 'A', title: 'A' }, { key: 'B', title: 'B' }] },
    { v: 1, seq: 2, ts: '2026-11-26T00:00:00Z', agent: 'a', op: 'status', target: 'D1.B', status: 'parked', why: 'old reason' },
    { v: 1, seq: 3, ts: '2026-12-15T00:00:00Z', agent: 'a', op: 'choose', target: 'D1.A', why: 'chosen' }
  ]);
  assert.equal(M.staleDays(s.nodes.get('D1.B'), now), 24);
  assert.equal(M.staleDays(s.nodes.get('D1.A'), now), 0);
  assert.equal(M.staleDays({ type: 'option', status: 'parked', updatedAt: '2026-12-15T00:00:00Z' }, now), 0);
});

test('per-agent defaultAnchor stays on each agent parallel branch and activeBranches lists all tips', () => {
  const s = M.reduce([
    { seq: 1, ts: '2026-12-20T09:00:00Z', agent: 'human', op: 'step', id: 'S1', title: 'root', after: null },
    { seq: 2, ts: '2026-12-20T10:00:00Z', agent: 'claude', op: 'step', id: 'S2', title: 'track A', after: 'S1' },
    { seq: 3, ts: '2026-12-20T11:00:00Z', agent: 'codex', op: 'step', id: 'S3', title: 'track B', after: 'S1' }
  ]);
  assert.equal(M.defaultAnchor(s, 'claude'), 'S2');
  assert.equal(M.defaultAnchor(s, 'codex'), 'S3');
  assert.equal(M.defaultAnchor(s, 'gemini'), 'S3'); // unknown agent falls back to global HEAD
  assert.equal(M.defaultAnchor(s), 'S3');
  const branches = M.activeBranches(s);
  assert.equal(branches.length, 2);
  assert.deepEqual(branches.map((b) => b.id), ['S3', 'S2']);
});
