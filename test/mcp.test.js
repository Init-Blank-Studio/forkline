'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const BIN = path.join(__dirname, '..', 'bin', 'forkline.js');
const ENV = Object.assign({}, process.env, { FORKLINE_LANG: 'en', CLAUDECODE: '' });

function session(cwd, args = []) {
  const p = spawn(process.execPath, [BIN, 'mcp', ...args], { cwd, env: ENV });
  let buf = '';
  const waiting = new Map();
  p.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const msg = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
      if (waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); }
    }
  });
  let id = 0;
  return {
    call(method, params) {
      const mid = ++id;
      p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: mid, method, params }) + '\n');
      return new Promise((res) => waiting.set(mid, res));
    },
    notify(method) { p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method }) + '\n'); },
    close() { p.stdin.end(); p.kill(); }
  };
}

test('MCP handshake, tool listing and a full decision cycle', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forkline-mcp-'));
  execFileSync(process.execPath, [BIN, 'init'], { cwd: dir, env: ENV });
  const s = session(dir);
  try {
    const init = await s.call('initialize', { protocolVersion: '2025-03-26', clientInfo: { name: 'claude-code', version: '1' }, capabilities: {} });
    assert.equal(init.result.protocolVersion, '2025-03-26');
    assert.equal(init.result.serverInfo.name, 'forkline');
    s.notify('notifications/initialized');

    const list = await s.call('tools/list', {});
    const names = list.result.tools.map((x) => x.name);
    assert.ok(['forkline_decide', 'forkline_option', 'forkline_relink', 'forkline_resume', 'forkline_parked', 'forkline_export_mermaid'].every((n) => names.includes(n)));
    assert.equal(names.length, 13);
    list.result.tools.forEach((x) => assert.equal(x.inputSchema.type, 'object'));

    const call = (name, args) => s.call('tools/call', { name, arguments: args });
    let r = await call('forkline_decide', { question: 'DB?', options: [{ title: 'Postgres', detail: 'relational' }, { title: 'SQLite' }] });
    assert.match(r.result.content[0].text, /D1 recorded/);
    r = await call('forkline_option', { id: 'D1', title: 'DuckDB', detail: 'analytical' });
    assert.ok(!r.result.isError);
    assert.match(r.result.content[0].text, /D1\.C/);
    r = await call('forkline_choose', { id: 'D1.B', why: 'single node' });
    assert.ok(!r.result.isError);
    r = await call('forkline_step', { title: 'Wire DB', after: 'D1.B' });
    assert.ok(!r.result.isError);
    r = await call('forkline_relink', { target: 'S1', after: 'root' });
    assert.ok(!r.result.isError);
    assert.match(r.result.content[0].text, /Relinked S1 → after root/);
    r = await call('forkline_set_status', { id: 'D1.B', status: 'failed', why: 'needs replicas' });
    r = await call('forkline_parked', {});
    assert.match(r.result.content[0].text, /D1\.A Postgres/);
    r = await call('forkline_context', { id: 'nope' });
    assert.equal(r.result.isError, true);

    const unknown = await s.call('tools/call', { name: 'nope', arguments: {} });
    assert.equal(unknown.error.code, -32602);
    const missing = await s.call('resources/list', {});
    assert.equal(missing.error.code, -32601);

    const events = fs.readFileSync(path.join(dir, '.forkline', 'events.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(events[1].agent, 'claude'); // derived from clientInfo.name
  } finally { s.close(); }
});

test('MCP reports a missing project instead of crashing', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forkline-mcp-'));
  const s = session(dir, ['--agent', 'codex']);
  try {
    await s.call('initialize', { protocolVersion: '2099-01-01', clientInfo: { name: 'x' } });
    const r = await s.call('tools/call', { name: 'forkline_show', arguments: {} });
    assert.equal(r.result.isError, true);
    assert.match(r.result.content[0].text, /forkline init/);
  } finally { s.close(); }
});
