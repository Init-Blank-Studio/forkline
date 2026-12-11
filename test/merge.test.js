const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../lib/model');
const { renderTree } = require('../lib/commands');

test('four branches share a join, reject cycles, and detach independently', () => {
  const steps = [null, 'S1', 'S1', 'S1', 'S1', 'S5', 'S6', 'S6'].map((after, i) =>
    ({ op: 'step', id: 'S' + (i + 1), after, title: 'step' + (i + 1) }));
  const parents = ['S5', 'S2', 'S3', 'S4'];
  const change = (from, after) => ({ op: 'relink', links: [{ target: 'S6', from, after }] });
  const events = [change('S5', parents), ...steps];
  const state = M.reduce(M.parseLog(events.map(e => JSON.stringify(e)).join('\n')).events);
  assert.deepEqual(state.nodes.get('S6').parents, parents);
  assert.equal(M.lineage(state, 'S7').length, 7);
  assert.deepEqual(state.children.get('S6'), ['S7', 'S8']);
  assert.equal(renderTree(state).split('step7').length, 2);
  assert.equal(M.canRelink(state, change(parents, [...parents,'S7']).links), false);
  assert.equal(M.canRelink(state, change('S5', 'S1').links), false);
  assert.equal(M.canRelink(state, change(parents, [...parents,'S2']).links), false);
  M.apply(state, change(parents, parents.slice(1)));
  assert.deepEqual(M.predecessors(state.nodes.get('S6')), parents.slice(1));
  assert.equal(state.children.has('S5'), false);
  M.apply(state, change(parents.slice(1), parents));
  assert.deepEqual(state.nodes.get('S6').parents, parents);
});
