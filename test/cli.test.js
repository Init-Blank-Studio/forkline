'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawn } = require('child_process');

const BIN = path.join(__dirname, '..', 'bin', 'forkline.js');
const ENV = Object.assign({}, process.env, { FORKLINE_LANG: 'en', FORKLINE_AGENT: 'tester', CLAUDECODE: '' });

function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'forkline-')); }
function run(cwd, ...args) { return execFileSync(process.execPath, [BIN, ...args], { cwd, env: ENV, encoding: 'utf8' }); }
function runFail(cwd, ...args) {
  try { run(cwd, ...args); } catch (e) { return e.stderr; }
  throw new Error('expected failure');
}

test('init writes the log and the agent protocol idempotently', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'AGENTS.md'), '# Existing rules\n');
  run(dir, 'init', '--name', 'Proj');
  run(dir, 'init'); // second run must not duplicate the block
  const agents = fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8');
  assert.match(agents, /^# Existing rules/);
  assert.equal(agents.split('<!-- forkline:begin -->').length, 2);
  assert.ok(fs.existsSync(path.join(dir, 'CLAUDE.md')));
  assert.ok(!fs.existsSync(path.join(dir, 'GEMINI.md')));
  assert.match(fs.readFileSync(path.join(dir, '.forkline', 'events.jsonl'), 'utf8'), /"op":"init"/);
});

test('decide → choose → fail → revive round trip', () => {
  const dir = tmp();
  run(dir, 'init');
  assert.match(run(dir, 'decide', 'Sync?', '-o', 'A: CRDT :: offline', '-o', 'OT :: server'), /D1 recorded \(2 options\)/);
  run(dir, 'choose', 'D1.A', '--why', 'fast');
  run(dir, 'step', 'wire it', '--status', 'done');
  run(dir, 'fail', 'D1.A', '--why', 'oom');
  assert.match(run(dir, 'parked'), /D1\.B OT/);
  run(dir, 'revive', 'D1.B', '--why', 'back');
  const tree = run(dir, 'show');
  assert.match(tree, /✓ D1\.B OT \[Chosen\] — back/);
  assert.match(tree, /✗ D1\.A CRDT \[Failed\] — oom/);
  assert.match(tree, /S1 wire it \[Done\] \(tester\)/);
  const ctx = run(dir, 'context', 'D1.B');
  assert.match(ctx, /Other options in D1 Sync\?/);
});

test('helpful errors for bad input', () => {
  const dir = tmp();
  assert.match(runFail(dir, 'show'), /run `forkline init`/);
  run(dir, 'init');
  assert.match(runFail(dir, 'choose', 'D9.A'), /node D9\.A not found/);
  assert.match(runFail(dir, 'decide', 'q'), /at least one option/);
  run(dir, 'step', 's');
  assert.match(runFail(dir, 'choose', 'S1'), /S1 is a Step; expected Option/);
  assert.match(runFail(dir, 'status', 'S1', 'parked'), /must be one of/);
});

test('a bare --why flag is not stored as "true"', () => {
  const dir = tmp();
  run(dir, 'init');
  run(dir, 'decide', 'q', '-o', 'a', '-o', 'b');
  run(dir, 'choose', 'D1.A', '--why');
  const last = fs.readFileSync(path.join(dir, '.forkline', 'events.jsonl'), 'utf8').trim().split('\n').pop();
  assert.equal(JSON.parse(last).why, '');
});

test('appending repairs a log that lost its trailing newline', () => {
  const dir = tmp();
  run(dir, 'init');
  const file = path.join(dir, '.forkline', 'events.jsonl');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').trimEnd());
  run(dir, 'step', 'after manual edit');
  const lines = fs.readFileSync(file, 'utf8').trim().split('\n');
  assert.equal(lines.length, 2);
  lines.forEach((l) => JSON.parse(l));
});

test('concurrent writers never lose or duplicate events', async () => {
  const dir = tmp();
  run(dir, 'init');
  const N = 16;
  await Promise.all(Array.from({ length: N }, (_, i) => new Promise((res, rej) => {
    const p = spawn(process.execPath, [BIN, 'step', `parallel ${i}`, '--after', 'root'], { cwd: dir, env: ENV });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.on('exit', (code) => (code === 0 ? res() : rej(new Error(`exit ${code}: ${err}`))));
  })));
  const events = fs.readFileSync(path.join(dir, '.forkline', 'events.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const steps = events.filter((e) => e.op === 'step');
  assert.equal(steps.length, N);
  assert.equal(new Set(steps.map((e) => e.id)).size, N);
  assert.equal(new Set(events.map((e) => e.seq)).size, events.length);
});

test('zh output', () => {
  const dir = tmp();
  run(dir, 'init');
  const out = execFileSync(process.execPath, [BIN, 'step', '做点什么'], { cwd: dir, env: Object.assign({}, ENV, { FORKLINE_LANG: 'zh' }), encoding: 'utf8' });
  assert.match(out, /S1 已记录/);
});

test('resume gives route, pitfalls and parked routes in one call', () => {
  const dir = tmp();
  require('../lib/demo').create(dir, 'en');
  run(dir, 'note', 'D3.B', 'zstd 19 too slow', '--ref', 'server/snapshot.rs');
  const out = run(dir, 'resume');
  assert.match(out, /## Current route[\s\S]*D2\.B In-house OT service/);
  assert.match(out, /## Recent pitfalls[\s\S]*✎ D3\.B zstd 19 too slow/);
  assert.match(out, /## Roads not taken[\s\S]*D1\.B Build on tldraw SDK/);
  assert.match(run(dir, 'context', 'D3.B'), /## Code refs\n- server\/snapshot\.rs/);
});

test('"title :: details" splits, long titles get a hint', () => {
  const dir = tmp();
  run(dir, 'init');
  run(dir, 'step', 'Short :: the long explanation goes here');
  const ev = JSON.parse(fs.readFileSync(path.join(dir, '.forkline', 'events.jsonl'), 'utf8').trim().split('\n').pop());
  assert.equal(ev.title, 'Short');
  assert.equal(ev.detail, 'the long explanation goes here');
  assert.match(run(dir, 'step', 'x'.repeat(60)), /tip: the title is 60 characters/);
});

test('export produces a Mermaid flowchart', () => {
  const dir = tmp();
  require('../lib/demo').create(dir, 'en');
  const out = run(dir, 'export', '--md');
  assert.match(out, /^```mermaid\nflowchart TD/);
  assert.match(out, /subgraph D2\["◆ D2 · Real-time sync"\]/);
  assert.match(out, /D2_A -\.-> S4/); // failed route is dashed
  assert.match(out, /#amp;/);
});

test('init configures git union merge for the log', () => {
  const dir = tmp();
  run(dir, 'init');
  assert.match(fs.readFileSync(path.join(dir, '.forkline', '.gitattributes'), 'utf8'), /events\.jsonl merge=union/);
});

test('commands find .forkline/ from a nested subdirectory', () => {
  const dir = tmp();
  run(dir, 'init');
  const sub = path.join(dir, 'a', 'b');
  fs.mkdirSync(sub, { recursive: true });
  assert.match(run(sub, 'step', 'from deep inside'), /S1 recorded/);
});

test('park --revisit and concurrent reasons show in resume, parked and context', () => {
  const dir = tmp();
  run(dir, 'init');
  run(dir, 'decide', 'Sync?', '-o', 'A: CRDT', '-o', 'B: OT');
  run(dir, 'park', 'D1.B', '--why', 'needs server', '--revisit', 'when team adds backend', '--agent', 'claude');
  run(dir, 'park', 'D1.B', '--why', 'latency concerns', '--agent', 'codex');
  const res = run(dir, 'resume');
  assert.match(res, /revisit: when team adds backend/);
  const pk = run(dir, 'parked');
  assert.match(pk, /needs server/);
  assert.match(pk, /latency concerns/);
  assert.match(pk, /revisit: when team adds backend/);
  const ctx = run(dir, 'context', 'D1.B');
  assert.match(ctx, /\[claude\] needs server/);
  assert.match(ctx, /\[codex\] latency concerns/);
  assert.match(ctx, /Revisit when: when team adds backend/);
});

test('parallel branches show in resume, warn on implicit step, and relink fixes branch placement', () => {
  const dir = tmp();
  run(dir, 'init');
  run(dir, 'step', 'Root', '--after', 'root', '--agent', 'human');
  run(dir, 'step', 'Track A', '--after', 'S1', '--agent', 'claude');
  run(dir, 'step', 'Track B', '--after', 'S1', '--agent', 'codex');
  const res = run(dir, 'resume');
  assert.match(res, /## Active parallel branches/);
  assert.match(res, /S2 Track A \(claude\)/);
  assert.match(res, /S3 Track B \(codex\)/);
  const s4Out = run(dir, 'step', 'Continue A', '--agent', 'claude');
  assert.match(s4Out, /after S2/);
  assert.match(s4Out, /2 parallel branches active/);
  // Relink S4 onto Track B (S3)
  assert.match(run(dir, 'relink', 'S4', '--after', 'S3'), /Relinked S4 → after S3/);
  const nodes = JSON.parse(run(dir, 'show', '--json')).nodes;
  assert.equal(nodes.find((n) => n.id === 'S4').after, 'S3');
  // Cycle rejected
  assert.match(runFail(dir, 'relink', 'S1', '--after', 'S4'), /cannot relink S1/);
});

test('brief exports full and branch-scoped Markdown decision summaries', () => {
  const dir = tmp();
  run(dir, 'init', '--name', 'BriefApp');
  run(dir, 'decide', 'Storage?', '-o', 'A: SQLite :: local zero-dep', '-o', 'B: Postgres :: needs server');
  run(dir, 'choose', 'D1.A', '--why', 'offline first');
  run(dir, 'fail', 'D1.B', '--why', 'too heavy for desktop');
  run(dir, 'step', 'Build schema', '--after', 'D1.A', '--status', 'done');
  run(dir, 'note', 'S1', 'Watch WAL size');

  const md = run(dir, 'brief');
  assert.match(md, /# BriefApp — Decision Brief/);
  assert.match(md, /SQLite/);
  assert.match(md, /offline first/);
  assert.match(md, /too heavy for desktop/);
  assert.match(md, /Watch WAL size/);
  assert.match(md, /Forkline/);

  const scoped = run(dir, 'brief', 'D1.A');
  assert.match(scoped, /Branch scope: D1\.A/);
  assert.match(scoped, /Postgres/); // sibling option preserved in decision trade-off
  assert.ok(!scoped.includes('Watch WAL size'));
});

test('hook precompact prints active tips inside project and stays silent outside', () => {
  const outside = tmp();
  assert.equal(run(outside, 'hook', 'precompact').trim(), '');

  const dir = tmp();
  run(dir, 'init', '--name', 'HookApp');
  run(dir, 'step', 'Core engine', '--after', 'root', '--agent', 'claude');
  const out = run(dir, 'hook', 'precompact');
  assert.match(out, /\[Forkline PreCompact\] Project: HookApp/);
  assert.match(out, /S1/);
  assert.match(out, /forkline_resume/);
});

test('setup claude-hook installs idempotently, preserves existing hooks, backs up and removes cleanly', () => {
  const fakeHome = tmp();
  const claudeDir = path.join(fakeHome, '.claude');
  fs.mkdirSync(claudeDir, { recursive: true });
  const settingsPath = path.join(claudeDir, 'settings.json');
  fs.writeFileSync(settingsPath, JSON.stringify({
    model: 'sonnet',
    hooks: {
      PreCompact: [{ matcher: 'custom', hooks: [{ type: 'command', command: 'echo keep-me' }] }]
    }
  }, null, 2));

  const prev = process.env.FORKLINE_HOME;
  process.env.FORKLINE_HOME = fakeHome;
  try {
    const Setup = require('../lib/setup');
    const added = Setup.run({ only: ['claude-hook'] });
    assert.equal(added[0].status, 'added');
    assert.ok(fs.existsSync(settingsPath + '.forkline-backup'));
    const cfg1 = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    assert.equal(cfg1.model, 'sonnet');
    assert.equal(cfg1.hooks.PreCompact.length, 2);
    assert.equal(cfg1.hooks.PreCompact[0].hooks[0].command, 'echo keep-me');
    assert.match(cfg1.hooks.PreCompact[1].hooks[0].command, /hook precompact/);

    const ok = Setup.run({ only: ['claude-hook'] });
    assert.equal(ok[0].status, 'ok');

    const removed = Setup.run({ only: ['claude-hook'], remove: true });
    assert.equal(removed[0].status, 'removed');
    const cfg2 = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    assert.equal(cfg2.hooks.PreCompact.length, 1);
    assert.equal(cfg2.hooks.PreCompact[0].hooks[0].command, 'echo keep-me');
  } finally {
    if (prev === undefined) delete process.env.FORKLINE_HOME;
    else process.env.FORKLINE_HOME = prev;
  }
});
