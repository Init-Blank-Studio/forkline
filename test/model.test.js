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
