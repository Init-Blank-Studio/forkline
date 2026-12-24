'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { refresh, scan } = require('../lib/refresh');
const Store = require('../lib/store');
const H = require('../lib/history');

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'forkline-sync-'));
  const root = path.join(home, 'work');
  const prev = process.env.FORKLINE_HOME;
  process.env.FORKLINE_HOME = home;
  t.after(() => {
    if (prev === undefined) delete process.env.FORKLINE_HOME;
    else process.env.FORKLINE_HOME = prev;
    fs.rmSync(home, { recursive: true, force: true });
  });
  Store.init(root, 'test', 'test');
  const dir = path.join(home, '.codex', 'sessions');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'rollout-test.jsonl');
  const append = obj => fs.appendFileSync(file, JSON.stringify(obj) + '\n');
  append({ type: 'session_meta', payload: { id: 'example', cwd: root } });
  const say = text => append({ type: 'response_item', timestamp: '2026-01-01T10:00:00Z',
    payload: { role: 'user', type: 'message', content: [{ text }] } });
  say('SQLite or CSV? SQLite. token=abcdefghijk');
  return { home, root, say, signal: new AbortController().signal };
}
const decision = { index: 0, parent: -1, title: 'Storage', detail: 'transactions', status: 'done', options: ['SQLite', 'CSV'], choice: 0 };
test('Antigravity desktop and CLI indexes include only the open workspace and label preview-only records', async t => {
  let sqlite;
  try { sqlite = require('node:sqlite'); } catch (_) { return t.skip('No built-in SQLite'); }
  const { root, home, signal } = fixture(t);
  for (const folder of ['antigravity', 'antigravity-cli']) {
    const dir = path.join(home, '.gemini', folder);
    fs.mkdirSync(dir, { recursive: true });
    const db = new sqlite.DatabaseSync(path.join(dir, 'conversation_summaries.db'));
    db.exec('CREATE TABLE conversation_summaries(conversation_id,title,workspace_uris,last_modified_time,preview)');
    const add = db.prepare('INSERT INTO conversation_summaries VALUES (?,?,?,?,?)');
    add.run(folder, 'Title', JSON.stringify([require('node:url').pathToFileURL(root).href]), '2026-01-02 12:00:00', 'Choose SQLite');
    add.run('outside', 'Other', JSON.stringify([home]), '2026-01-02 12:00:00', 'unrelated');
    if (folder === 'antigravity') {
      db.exec('CREATE TABLE conversations_fts(conversation_id,chunk_index,last_step_created_at,user_body,agent_body)');
      db.prepare('INSERT INTO conversations_fts VALUES (?,?,?,?,?)').run(folder, 0, 1767355200, 'Choose CSV', '');
    }
    db.close();
  }
  const batch = await scan(root, 'antigravity', signal);
  assert.deepEqual(batch.items.map(x => x.text), ['Choose CSV', '[Summary only] Choose SQLite']);
});
test('new project excerpts become linked nodes, preserving timestamps, redaction and incremental progress', async t => {
  const { root, say, signal } = fixture(t);
  const generate = async (agent, items) => {
    assert.equal(agent, 'codex');
    assert.match(items[0].text, /redacted/);
    say('Next milestone');
    return { reviewed: 1, nodes: [decision] };
  };
  assert.equal((await refresh(root, 'codex', signal, scan, generate)).added, 1);
  const next = async (_, items) => {
    assert.equal(items[0].text, 'Next milestone');
    return { reviewed: 1, nodes: [{ ...decision, title: 'Migration', choice: -1, options: [] }] };
  };
  await refresh(root, 'codex', signal, scan, next);
  const { state } = Store.load(root);
  assert.equal(state.nodes.get('D1.A').status, 'chosen');
  assert.equal(state.nodes.get('S1').after, 'D1.A');
  assert.equal(state.nodes.get('S1').createdAt, '2026-01-01T10:00:00.000Z');
  assert.equal((await refresh(root, 'codex', signal, scan, () => assert.fail('idle call'))).added, 0);
});

test('refresh emits scan -> summarize -> done progress phases', async t => {
  const { root, signal } = fixture(t);
  const phases = [];
  await refresh(root, 'codex', signal, scan, async () => ({ reviewed: 1, nodes: [decision] }), (p) => phases.push(p.phase));
  assert.deepEqual(phases, ['scan', 'summarize', 'done']);
});
test('failed, incomplete, cancelled or malformed reviews never ack', async t => {
  const { root, signal } = fixture(t);
  for (const data of [{ reviewed: 0, nodes: [] }, { reviewed: 1, nodes: [decision, { ...decision, index: 5 }] }]) {
    await assert.rejects(refresh(root, 'codex', signal, scan, async () => data));
  }
  const controller = new AbortController();
  await assert.rejects(refresh(root, 'codex', controller.signal, scan, async () => {
    controller.abort();
    return { reviewed: 1, nodes: [decision] };
  }));
  assert.equal(Store.load(root).state.nodes.size, 0);
  assert.equal(H.pending(root).sessions.length, 1);
});
test('concurrent manual import wins and project mentions outside the workspace stay local', async t => {
  const { home, root, signal } = fixture(t);
  const dir = path.join(home, '.claude', 'projects', 'other');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'other.jsonl'), JSON.stringify({ type: 'user', cwd: home, message: { content: root.repeat(20) } }));
  assert.equal((await scan(root, 'claude', signal)).items.length, 0);
  const result = await refresh(root, 'codex', signal, scan, async (_, items) => {
    Store.append(root, 'codex', () => ({ op: 'step', title: 'Already there', id: 'S1', source: items[0].source }));
    return { reviewed: 1, nodes: [decision] };
  });
  assert.equal(result.added, 0);
  assert.equal(Store.load(root).state.nodes.size, 1);
});
