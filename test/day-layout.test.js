'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('../lib/model');
const layout = require('../app/renderer/day-layout');
const size = {stepW:256,stepH:112,optW:224,optH:136,pad:16,head:64,optGap:12,hGap:48,vGap:84};
const step = (id, day, after = null) => ({
  op:'step', id, after, ts:new Date(2026, 11, day, 9).toISOString()
});
function build(events, offsets = {}) {
  const m = model.reduce(events.map((e,i) => ({...e,seq:i+1})));
  return layout(m,model,size,offsets);
}
test('local dates separate roots, with same-day independent work near the tail', () => {
  const { pos,days } = build([step('S1',6),step('S2',7,'S1'),step('S3',7,'S2'),step('S4',7),step('S5',10)]);
  assert.deepEqual(days.map(d=>d.date),['2026-12-06','2026-12-07','2026-12-10']);
  assert.ok(pos.get('S4').y >= pos.get('S3').y + size.stepH);
  for (const [i,d] of days.entries()) for (const id of d.ids) {
    const p = pos.get(id);
    assert.ok(p.y>d.y && p.y+p.h<(days[i+1]?.y??Infinity));
  }
});
test('siblings align and manual positions can cross dates in either direction', () => {
  const events=[step('S1',6),step('S2',7,'S1'),step('S3',7,'S1'),step('S4',8,'S3'),
    {op:'relink',links:[{target:'S4',from:'S3',after:['S2','S3']}]}];
  const {pos}=build(events);
  assert.equal(pos.get('S2').y,pos.get('S3').y);
  assert.equal((pos.get('S2').x+pos.get('S3').x)/2,pos.get('S4').x);
  const dragged=build(events,{S2:{x:0,y:5000},S3:{x:0,y:-800}});
  assert.equal(dragged.pos.get('S2').y,pos.get('S2').y+5000);
  assert.equal(dragged.pos.get('S3').y,pos.get('S3').y-800);
  assert.equal(dragged.bounds.y,dragged.pos.get('S3').y);
  assert.deepEqual(dragged.days,build(events).days);
});
test('long links keep their original endpoints and backfilled nodes use original dates',()=>{
  const {days,edges}=build([step('S1',2),step('S2',4,'S1'),{...step('S3',9),at:step('S3',3).ts}]);
  assert.equal(days[1].date,'2026-12-03');
  assert.equal(edges[0].x1,edges[0].x2);
  assert.ok(edges[0].y2>edges[0].y1);
});
test('a card dragged beside its parent connects at facing sides',()=>{
  const {edges,pos}=build([step('S1',2),step('S2',3,'S1')],{S2:{x:-440,y:-228}});
  const a=pos.get('S1'),b=pos.get('S2');
  assert.deepEqual(edges[0],{key:'S1>S2',from:'S1',to:'S2',horizontal:true,x1:a.x,y1:a.y+a.h/2,x2:b.x+b.w,y2:b.y+b.h/2});
});
test('a merge above three parents uses one shared bottom anchor and retains direction',()=>{
  const events=[step('S1',10), ...['S2','S3','S4'].map(id=>step(id,11,'S1')), step('S5',12,'S2'),
    {op:'relink',links:[{target:'S5',from:'S2',after:['S2','S3','S4']}]}];
  const {pos,edges}=build(events,{S5:{x:-330,y:-430}});
  const target=pos.get('S5'), incoming=edges.filter(e=>e.to==='S5');
  assert.equal(incoming.length,3);
  for(const e of incoming){
    assert.equal(e.y1,pos.get(e.from).y);
    assert.equal(e.x2,target.x+target.w/2);
    assert.equal(e.y2,target.y+target.h);
    assert.ok(e.y2<e.y1);
  }
});
test('parallel independent tracks on the same day keep straight spines and a wide corridor',()=>{
  const events=[
    {op:'step',id:'S1',after:null,ts:new Date(2026,11,12,9,0).toISOString()},
    {op:'step',id:'S2',after:'S1',ts:new Date(2026,11,12,10,0).toISOString()},
    {op:'step',id:'S3',after:null,ts:new Date(2026,11,12,10,5).toISOString()},
    {op:'step',id:'S4',after:'S2',ts:new Date(2026,11,12,11,0).toISOString()},
    {op:'step',id:'S5',after:'S3',ts:new Date(2026,11,12,11,5).toISOString()}
  ];
  const {pos}=build(events);
  // Primary track stays straight down; secondary parallel track gets its own lane with wide corridor.
  assert.equal(pos.get('S1').x,pos.get('S2').x);
  assert.equal(pos.get('S2').x,pos.get('S4').x);
  assert.equal(pos.get('S3').x,pos.get('S5').x);
  assert.ok(pos.get('S5').x - (pos.get('S4').x + pos.get('S4').w) >= size.stepW);
});

test('collapsedDays compacts a day without dangling edges and hideParked folds parked subtrees', () => {
  const events = [
    step('S1', 6),
    step('S2', 7, 'S1'),
    { op: 'decide', id: 'D1', after: 'S2', ts: new Date(2026, 11, 7, 10).toISOString(), title: 'DB', options: [{ key: 'A', title: 'SQLite' }, { key: 'B', title: 'CSV' }] },
    { op: 'choose', target: 'D1.A', ts: new Date(2026, 11, 7, 10, 5).toISOString() },
    step('S3', 7, 'D1.B'),
    step('S4', 8, 'D1.A')
  ];
  const m = model.reduce(events.map((e, i) => ({ ...e, seq: i + 1 })));
  const collapsed = layout(m, model, size, {}, { collapsedDays: new Set(['2026-12-07']) });
  assert.equal(collapsed.days[1].collapsed, true);
  assert.equal(collapsed.days[1].count, 3);
  assert.ok(!collapsed.pos.has('S2') && !collapsed.pos.has('D1'));
  assert.ok(collapsed.edges.every(e => collapsed.pos.has(e.from) && collapsed.pos.has(e.to)));

  const folded = layout(m, model, size, {}, { hideParked: true });
  assert.ok(folded.pos.has('D1.A') && folded.pos.has('S4'));
  assert.ok(!folded.pos.has('S3'));
  assert.equal(folded.foldedCounts.get('D1.B'), 1);
  assert.ok(folded.edges.every(e => folded.pos.has(e.from) && folded.pos.has(e.to)));
});
