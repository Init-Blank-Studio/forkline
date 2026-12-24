'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const BIN = path.join(__dirname, '..', 'bin', 'forkline.js');
const M = require('../lib/model');

function sandbox() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'forkline-home-'));
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'forkline-proj-'));
  const env = Object.assign({}, process.env, { FORKLINE_HOME: home, FORKLINE_LANG: 'en', FORKLINE_AGENT: 'tester', CLAUDECODE: '', FORKLINE_SETUP_NO_CLI: '1' });
  const run = (...args) => execFileSync(process.execPath, [BIN, ...args], { cwd: project, env, encoding: 'utf8' });
  return { home, project, env, run };
}
const jsonl = (rows) => rows.map((r) => JSON.stringify(r)).join('\n') + '\n';

function writeClaude(home, project, id, rows) {
  const dir = path.join(home, '.claude', 'projects', path.resolve(project).replace(/[^A-Za-z0-9]/g, '-'));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, id + '.jsonl'), jsonl(rows));
}
function writeCodex(home, cwd, id, rows) {
  const dir = path.join(home, '.codex', 'sessions', '2026', '11', '20');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `rollout-${id}.jsonl`), jsonl([{ timestamp: '2026-11-20T10:00:00Z', type: 'session_meta', payload: { id, cwd } }, ...rows]));
}
const cu = (ts, text, project) => ({ type: 'user', timestamp: ts, cwd: project, message: { role: 'user', content: text } });
const ca = (ts, text, project) => ({ type: 'assistant', timestamp: ts, cwd: project, message: { role: 'assistant', content: [{ type: 'text', text }] } });
const xm = (ts, role, text) => ({ timestamp: ts, type: 'response_item', payload: { type: 'message', role, content: [{ type: role === 'user' ? 'input_text' : 'output_text', text }] } });

const OPTIONS = 'Two options:\nA. Use SQLite — simple, single file\nB. Use Postgres — scales, needs a server\nI recommend A for now.';

test('finds Claude and Codex sessions for the project and batches only decision-like excerpts', () => {
  const { home, project, run } = sandbox();
  run('init');
  writeClaude(home, project, 'aaaa1111', [
    cu('2026-11-18T09:00:00Z', 'Which database should we use?', project),
    ca('2026-11-18T09:01:00Z', OPTIONS, project),
    cu('2026-11-18T09:02:00Z', 'Go with A. My key is sk-ant-abcdefghijklmnopqrstuvwxyz123', project),
    { type: 'user', timestamp: '2026-11-18T09:03:00Z', cwd: project, message: { role: 'user', content: [{ type: 'tool_result', content: 'noise' }] } },
    ca('2026-11-18T09:04:00Z', 'Ran the formatter.', project)
  ]);
  // Codex session that ran elsewhere but works on the project through absolute paths
  const mention = path.resolve(project);
  writeCodex(home, path.join(os.tmpdir(), 'elsewhere'), 'cccc2222',
    Array.from({ length: 30 }, (_, i) => xm(`2026-11-21T10:${String(i).padStart(2, '0')}:00Z`, 'user', `edit ${mention}/file${i}.js`))
      .concat([xm('2026-11-21T11:00:00Z', 'assistant', 'The SQLite approach failed: database is locked under concurrent writes. Root cause is WAL off.')]));
  // unrelated Codex session
  writeCodex(home, path.join(os.tmpdir(), 'other-project'), 'dddd3333', [xm('2026-11-22T10:00:00Z', 'user', 'unrelated')]);

  const status = run('backfill', '--status');
  assert.match(status, /2 of 2 matching conversations not reviewed yet \(claude 1, codex 1\)/);

  const batch = run('backfill', '--budget', '12000');
  assert.match(batch, /## claude · session aaaa1111 .* match: cwd/);
  assert.match(batch, /A\. Use SQLite/);
  assert.doesNotMatch(batch, /Ran the formatter/);        // routine assistant turn filtered out
  assert.doesNotMatch(batch, /noise/);                     // tool results skipped
  assert.match(batch, /\[redacted\]/);                     // secret redacted
  assert.doesNotMatch(batch, /abcdefghijklmnop/);
  assert.match(batch, /## codex · session cccc2222 .* match: mentions/);
  assert.match(batch, /approach failed/);
  assert.doesNotMatch(batch, /unrelated/);

  // the agent records what it found, with original time and source
  run('decide', 'Database? :: storage for the board', '-o', 'A: SQLite :: simple', '-o', 'B: Postgres :: scales', '--at', '2026-11-18T09:01:00Z', '--source', 'claude:aaaa1111#1');
  run('choose', 'D1.A', '--why', 'simple for now', '--at', '2026-11-18T09:04:00Z', '--source', 'claude:aaaa1111#3');
  run('fail', 'D1.A', '--why', 'locked under concurrent writes', '--at', '2026-11-21T11:00:00Z', '--source', 'codex:cccc2222#30');

  const token = /--ack "([^"]+)"/.exec(batch)[1];
  assert.match(run('backfill', '--ack', token), /Marked 2 conversation/);
  assert.match(run('backfill'), /Nothing to import/);
  assert.doesNotMatch(run('resume'), /Unimported history/);

  // new messages in a reviewed session make it pending again, from the cursor on
  const file = path.join(home, '.claude', 'projects', path.resolve(project).replace(/[^A-Za-z0-9]/g, '-'), 'aaaa1111.jsonl');
  fs.appendFileSync(file, jsonl([cu('2026-11-25T08:00:00Z', 'Actually let us revisit the database choice', project)]));
  const again = run('backfill');
  assert.match(again, /revisit the database/);
  assert.doesNotMatch(again, /Which database should we use/);

  const ctx = run('context', 'D1.A');
  assert.match(ctx, /created: tester @ 2026-11-18T09:01:00/);
});

test('smaller batches can be reread before acknowledgment and resume without gaps', () => {
  const { home, project, run } = sandbox();
  run('init');
  for (const id of ['sessionA', 'sessionB']) {
    writeClaude(home, project, id, Array.from({ length: 8 }, (_, i) =>
      cu('2026-11-18T09:00:00Z', id + '-' + i + ' ' + 'x'.repeat(540), project)));
  }
  const read = () => run('backfill', '--budget', '2000');
  let batch = read();
  assert.equal(batch, read());
  const refs = [];
  for (let i = 0; i < 16; i++) {
    const token = /--ack "([^"]+)"/.exec(batch);
    if (!token) break;
    refs.push(...Array.from(batch.matchAll(/\[(claude:session[AB]#\d+) ·/g), (m) => m[1]));
    run('backfill', '--ack', token[1]);
    batch = read();
  }
  assert.match(batch, /Nothing to import/);
  assert.equal(refs.length, 16);
  assert.equal(new Set(refs).size, 16);
});

test('imported events replay in the order they happened, after their dependencies', () => {
  const ev = (seq, ts, op, extra) => Object.assign({ v: 1, seq, ts, agent: 'a', op }, extra);
  const log = [
    ev(1, '2026-12-10T00:00:00Z', 'step', { id: 'S1', title: 'today' }),
    ev(2, '2026-12-11T00:00:00Z', 'decide', { id: 'D1', title: 'old', at: '2026-11-01T00:00:00Z', options: [{ key: 'A', title: 'a' }, { key: 'B', title: 'b' }] }),
    // stamped a minute *before* its decision — must still replay after it
    ev(3, '2026-12-11T00:00:01Z', 'choose', { target: 'D1.B', at: '2026-10-31T23:59:00Z' })
  ].map((e) => JSON.stringify(e)).join('\n');
  const { events } = M.parseLog(log);
  assert.deepEqual(events.map((e) => e.seq), [2, 3, 1]);
  const s = M.reduce(events);
  assert.equal(s.nodes.get('D1.B').status, 'chosen');
  assert.equal(s.nodes.get('D1').createdAt, '2026-11-01T00:00:00Z');
  assert.equal(s.head, 'S1'); // the newest work stays HEAD
});

test('backfilled nodes attach to what existed at that time, not to HEAD', () => {
  const { run, project } = sandbox();
  run('init');
  run('step', 'Setup :: done long ago', '--status', 'done', '--at', '2026-01-01T00:00:00Z');
  run('step', 'Today work');
  run('step', 'Mid-year milestone', '--at', '2026-06-01T00:00:00Z', '--source', 'claude:x#1');
  const tree = run('show');
  assert.match(tree, /S1 Setup[\s\S]*├─ ▶ S2 Today work|S1 Setup[\s\S]*S3 Mid-year milestone/);
  const lines = JSON.parse(run('show', '--json')).nodes;
  assert.equal(lines.find((n) => n.id === 'S3').after, 'S1');
  assert.deepEqual(lines.find((n) => n.id === 'S3').sources, ['claude:x#1']);
  assert.ok(fs.existsSync(path.join(project, '.forkline', '.gitignore')));
});

test('bad --at is rejected with a clear message', () => {
  const { run } = sandbox();
  run('init');
  assert.throws(() => run('step', 'x', '--at', 'yesterday-ish'), /cannot read the time/);
});

test('setup registers the MCP server for Codex, Gemini/Antigravity and Cursor, idempotently', () => {
  const { home, run } = sandbox();
  fs.mkdirSync(path.join(home, '.codex'), { recursive: true });
  fs.writeFileSync(path.join(home, '.codex', 'config.toml'), 'model = "x"\n\n[mcp_servers.other]\nurl = "http://x"\n');
  fs.mkdirSync(path.join(home, '.gemini'), { recursive: true });
  fs.writeFileSync(path.join(home, '.gemini', 'settings.json'), JSON.stringify({ theme: 'dark', mcpServers: { other: { url: 'x' } } }));
  fs.mkdirSync(path.join(home, '.cursor'), { recursive: true });

  const dry = run('setup', '--dry-run');
  assert.match(dry, /codex\s+will add/);
  assert.equal(fs.readFileSync(path.join(home, '.codex', 'config.toml'), 'utf8').includes('forkline'), false);

  const out = run('setup');
  assert.match(out, /codex\s+added/);
  assert.match(out, /gemini\s+added/);
  assert.match(out, /cursor\s+added/);
  assert.match(out, /claude\s+(not installed|needs a manual step)/);

  const toml = fs.readFileSync(path.join(home, '.codex', 'config.toml'), 'utf8');
  assert.match(toml, /\[mcp_servers\.other\]\nurl = "http:\/\/x"/); // untouched
  assert.match(toml, /\[mcp_servers\.forkline\]\ncommand = .*\nargs = \[.*'mcp', '--agent', 'codex'\]/);
  assert.ok(fs.existsSync(path.join(home, '.codex', 'config.toml.forkline-backup')));

  const gem = JSON.parse(fs.readFileSync(path.join(home, '.gemini', 'settings.json'), 'utf8'));
  assert.equal(gem.theme, 'dark');
  assert.ok(gem.mcpServers.other && gem.mcpServers.forkline.args.includes('mcp'));

  const twice = run('setup');
  assert.match(twice, /codex\s+already set up/);
  assert.equal(fs.readFileSync(path.join(home, '.codex', 'config.toml'), 'utf8').split('[mcp_servers.forkline]').length, 2);

  run('setup', '--remove');
  assert.doesNotMatch(fs.readFileSync(path.join(home, '.codex', 'config.toml'), 'utf8'), /forkline/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(home, '.cursor', 'mcp.json'), 'utf8')).mcpServers.forkline, undefined);
});

test('history is found when the project is reached through a symlink / junction', () => {
  const { home, project, run } = sandbox();
  run('init');
  const link = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'forkline-link-')), 'proj');
  fs.symlinkSync(project, link, process.platform === 'win32' ? 'junction' : 'dir');
  // the agent worked through the link, so its transcript records the link path
  const dir = path.join(home, '.claude', 'projects', link.replace(/[^A-Za-z0-9]/g, '-'));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'linked01.jsonl'), jsonl([cu('2026-11-18T09:00:00Z', 'Pick a queue: A. Redis B. SQS', link)]));
  assert.match(run('backfill', '--status'), /1 of 1 matching conversations/);
});

test('setup with electron mode writes ELECTRON_RUN_AS_NODE=1 and removes cleanly', () => {
  const { home } = sandbox();
  const prevHome = process.env.FORKLINE_HOME;
  const prevNoCli = process.env.FORKLINE_SETUP_NO_CLI;
  process.env.FORKLINE_HOME = home;
  process.env.FORKLINE_SETUP_NO_CLI = '1';
  try {
    fs.mkdirSync(path.join(home, '.codex'), { recursive: true });
    fs.mkdirSync(path.join(home, '.cursor'), { recursive: true });
    fs.writeFileSync(path.join(home, '.codex', 'config.toml'), 'model = "gpt-5"\n');
    const Setup = require('../lib/setup');
    const r1 = Setup.run({ electron: true });
    assert.equal(r1.find(x => x.name === 'codex').status, 'added');
    assert.equal(r1.find(x => x.name === 'cursor').status, 'added');
    const toml = fs.readFileSync(path.join(home, '.codex', 'config.toml'), 'utf8');
    assert.match(toml, /\[mcp_servers\.forkline\.env\]/);
    assert.match(toml, /ELECTRON_RUN_AS_NODE = "1"/);
    const cur = JSON.parse(fs.readFileSync(path.join(home, '.cursor', 'mcp.json'), 'utf8'));
    assert.equal(cur.mcpServers.forkline.env.ELECTRON_RUN_AS_NODE, '1');
    const r2 = Setup.run({ electron: true });
    assert.equal(r2.find(x => x.name === 'codex').status, 'ok');
    assert.equal(r2.find(x => x.name === 'cursor').status, 'ok');
    Setup.run({ electron: true, remove: true });
    assert.doesNotMatch(fs.readFileSync(path.join(home, '.codex', 'config.toml'), 'utf8'), /ELECTRON_RUN_AS_NODE|forkline/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(home, '.cursor', 'mcp.json'), 'utf8')).mcpServers.forkline, undefined);
  } finally {
    if (prevHome === undefined) delete process.env.FORKLINE_HOME; else process.env.FORKLINE_HOME = prevHome;
    if (prevNoCli === undefined) delete process.env.FORKLINE_SETUP_NO_CLI; else process.env.FORKLINE_SETUP_NO_CLI = prevNoCli;
  }
});

test('parseSince, order newest, oversized line skip, alias CRUD, and discoverWorkspaces work cleanly', () => {
  const { home, project, run } = sandbox();
  const prevHome = process.env.FORKLINE_HOME;
  process.env.FORKLINE_HOME = home;
  try {
    const H = require('../lib/history');
    run('init');
    const now = Date.now();
    assert.ok(Math.abs((now - H.parseSince('24h')) - 86400000) < 2000);
    assert.ok(Math.abs((now - H.parseSince('7d')) - 7 * 86400000) < 2000);

    const oldTs = new Date(now - 2 * 86400000).toISOString();
    const newTs = new Date(now - 60000).toISOString();
    const projDir = path.join(home, '.claude', 'projects', 'p1');
    fs.mkdirSync(projDir, { recursive: true });
    const fOld = path.join(projDir, 'old1.jsonl');
    const fNew = path.join(projDir, 'new1.jsonl');
    fs.writeFileSync(fOld, jsonl([cu(oldTs, 'OLD_DECISION', project)]));
    fs.utimesSync(fOld, new Date(now - 2 * 86400000), new Date(now - 2 * 86400000));
    fs.writeFileSync(fNew, jsonl([
      cu(newTs, 'Start work on new branch', project),
      cu(newTs, 'x'.repeat(600000), project), // >512KB line skipped before JSON.parse
      cu(newTs, 'NEW_DECISION', project)
    ]));
    fs.utimesSync(fNew, new Date(now - 60000), new Date(now - 60000));

    // Newest first via --recent
    const recentOut = run('backfill', '--recent', '--budget', '2000');
    assert.ok(recentOut.indexOf('NEW_DECISION') >= 0);
    assert.doesNotMatch(recentOut, /xxxxxx/);

    // Relative --since 1d skips the 2-day-old file
    const sinceOut = run('backfill', '--since', '1d');
    assert.match(sinceOut, /NEW_DECISION/);
    assert.doesNotMatch(sinceOut, /OLD_DECISION/);

    // Alias CRUD & discoverWorkspaces
    const extra = fs.mkdtempSync(path.join(os.tmpdir(), 'forkline-extra-'));
    assert.equal(H.getAliases(project).length, 0);
    H.addAlias(project, extra);
    assert.equal(H.getAliases(project).length, 1);
    H.removeAlias(project, extra);
    assert.equal(H.getAliases(project).length, 0);

    const ws = H.discoverWorkspaces({ limit: 5 });
    const realProject = fs.realpathSync.native(project);
    assert.ok(ws.some((w) => H.normPath(w.dir) === H.normPath(realProject) && w.agents.includes('claude')));
    fs.rmSync(extra, { recursive: true, force: true });
  } finally {
    if (prevHome === undefined) delete process.env.FORKLINE_HOME; else process.env.FORKLINE_HOME = prevHome;
  }
});
