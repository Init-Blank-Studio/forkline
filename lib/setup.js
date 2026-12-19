'use strict';
/*
 * `forkline setup` — registers the Forkline MCP server with every agent found on this machine.
 *
 * The server is launched as `<absolute node> <absolute bin/forkline.js> mcp`, which sidesteps PATH and
 * Windows .cmd shims entirely. Every config file is backed up once (<file>.forkline-backup) before the
 * first change, existing entries are replaced in place, and --dry-run shows what would happen.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const HOME = () => process.env.FORKLINE_HOME || os.homedir();
const WIN = process.platform === 'win32';
const BIN = path.resolve(__dirname, '..', 'bin', 'forkline.js').replace(/([\\/])app\.asar([\\/])/, '$1app.asar.unpacked$2');

/** How agents should launch the server. npx caches are temporary, so fall back to npx itself there. */
function serverSpec(agent, opts = {}) {
  const extra = agent ? ['--agent', agent] : [];
  const asElectron = opts.electron != null ? !!opts.electron : Boolean(process.versions.electron);
  if (/[\\/]_npx[\\/]/.test(BIN)) {
    return WIN ? { command: 'cmd', args: ['/c', 'npx', '-y', 'forkline', 'mcp', ...extra] } : { command: 'npx', args: ['-y', 'forkline', 'mcp', ...extra] };
  }
  const spec = { command: process.execPath, args: [BIN, 'mcp', ...extra] };
  if (asElectron) spec.env = { ELECTRON_RUN_AS_NODE: '1' };
  return spec;
}

function backup(file) {
  const b = file + '.forkline-backup';
  if (fs.existsSync(file) && !fs.existsSync(b)) fs.copyFileSync(file, b);
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ───────── JSON configs (Gemini CLI / Antigravity, Cursor) ─────────
function jsonTarget(name, file, agent, opts) {
  return {
    name, file,
    present: () => fs.existsSync(path.dirname(file)),
    apply({ dry, remove }) {
      let cfg = {};
      if (fs.existsSync(file)) {
        try { cfg = JSON.parse(fs.readFileSync(file, 'utf8') || '{}'); }
        catch (_) { return { status: 'manual', note: 'config is not plain JSON — add the entry by hand' }; }
      }
      const servers = cfg.mcpServers || {};
      const want = serverSpec(agent, opts);
      if (remove) {
        if (!servers.forkline) return { status: 'absent' };
        if (!dry) { backup(file); delete servers.forkline; cfg.mcpServers = servers; fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + '\n'); }
        return { status: 'removed' };
      }
      if (servers.forkline && same(servers.forkline, want)) return { status: 'ok' };
      const status = servers.forkline ? 'updated' : 'added';
      if (!dry) {
        backup(file);
        cfg.mcpServers = Object.assign({}, servers, { forkline: want });
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + '\n');
      }
      return { status };
    }
  };
}

// ───────── Codex (TOML) ─────────
const tomlStr = (s) => (s.includes("'") ? JSON.stringify(s) : `'${s}'`);
function codexBlock(opts) {
  const { command, args, env } = serverSpec('codex', opts);
  // Forkline's tools only append to the project's own log, so let Codex run them without a prompt each time
  let out = `[mcp_servers.forkline]\ncommand = ${tomlStr(command)}\nargs = [${args.map(tomlStr).join(', ')}]\ndefault_tools_approval_mode = "approve"\n`;
  if (env && Object.keys(env).length) {
    out += `\n[mcp_servers.forkline.env]\n` + Object.entries(env).map(([k, v]) => `${k} = ${JSON.stringify(String(v))}\n`).join('');
  }
  return out;
}
/** Removes [mcp_servers.forkline] and its sub-tables, keeping everything else byte-for-byte. */
function stripCodexBlock(src) {
  const lines = src.split(/\r?\n/), out = [];
  let skipping = false;
  for (const line of lines) {
    const h = /^\s*\[([^\]]+)\]\s*$/.exec(line);
    if (h) skipping = h[1].trim() === 'mcp_servers.forkline' || h[1].trim().startsWith('mcp_servers.forkline.');
    if (!skipping) out.push(line);
  }
  return out.join('\n').replace(/\n{3,}$/g, '\n\n');
}
const codexTarget = (opts) => {
  const file = path.join(HOME(), '.codex', 'config.toml');
  return {
    name: 'codex', file,
    present: () => fs.existsSync(path.dirname(file)),
    apply({ dry, remove }) {
      const src = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      const has = /^\s*\[mcp_servers\.forkline\]\s*$/m.test(src);
      const stripped = stripCodexBlock(src);
      if (remove) {
        if (!has) return { status: 'absent' };
        if (!dry) { backup(file); fs.writeFileSync(file, stripped); }
        return { status: 'removed' };
      }
      const block = codexBlock(opts);
      if (has && src.includes(block)) return { status: 'ok' };
      if (!dry) {
        backup(file);
        const base = stripped.replace(/\s*$/, '');
        fs.writeFileSync(file, (base ? base + '\n\n' : '') + block);
      }
      return { status: has ? 'updated' : 'added' };
    }
  };
};

// ───────── Claude Code (via its own CLI, which owns ~/.claude.json) ─────────
function runClaude(args) {
  if (process.env.FORKLINE_SETUP_NO_CLI) return { status: null };
  const q = (a) => (WIN && /[\s"&()^]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a);
  // On Windows `claude` is a .cmd shim, which needs a shell; pass one pre-quoted command line.
  if (WIN) return spawnSync(['claude', ...args.map(q)].join(' '), { encoding: 'utf8', shell: true, timeout: 30000 });
  return spawnSync('claude', args, { encoding: 'utf8', timeout: 30000 });
}
const claudeTarget = (opts) => {
  const file = path.join(HOME(), '.claude.json');
  return {
    name: 'claude', file: '~/.claude.json (via `claude mcp`)',
    present: () => fs.existsSync(path.join(HOME(), '.claude')) || fs.existsSync(file),
    apply({ dry, remove }) {
      const { command, args, env } = serverSpec('claude', opts);
      const envFlags = env ? Object.entries(env).flatMap(([k, v]) => ['-e', `${k}=${v}`]) : [];
      const manual = `claude mcp add -s user ${envFlags.length ? envFlags.join(' ') + ' ' : ''}forkline -- "${command}" ${args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ')}`;
      const probe = runClaude(['mcp', 'get', 'forkline']);
      if (probe.status === null || probe.error) return { status: 'manual', note: manual };
      const exists = probe.status === 0;
      if (remove) {
        if (!exists) return { status: 'absent' };
        if (!dry) runClaude(['mcp', 'remove', '-s', 'user', 'forkline']);
        return { status: 'removed' };
      }
      const envOk = !env || Object.keys(env).every((k) => probe.stdout && probe.stdout.includes(k));
      if (exists && probe.stdout && probe.stdout.includes(BIN) && envOk) return { status: 'ok' };
      if (dry) return { status: exists ? 'updated' : 'added' };
      if (exists) runClaude(['mcp', 'remove', '-s', 'user', 'forkline']);
      const r = runClaude(['mcp', 'add', '-s', 'user', ...envFlags, 'forkline', '--', command, ...args]);
      return r.status === 0 ? { status: exists ? 'updated' : 'added' } : { status: 'manual', note: manual };
    }
  };
};

function targets(opts) {
  const h = HOME();
  return [
    claudeTarget(opts),
    codexTarget(opts),
    // Gemini CLI and Antigravity both read ~/.gemini/settings.json; the server learns which one connected from the MCP handshake
    jsonTarget('gemini', path.join(h, '.gemini', 'settings.json'), null, opts),
    jsonTarget('antigravity', path.join(h, '.gemini', 'antigravity', 'mcp_config.json'), 'antigravity', opts),
    jsonTarget('cursor', path.join(h, '.cursor', 'mcp.json'), 'cursor', opts)
  ];
}

function run({ dry = false, remove = false, only, electron, fast = false } = {}) {
  const opts = electron != null ? { electron } : {};
  const prevNoCli = process.env.FORKLINE_SETUP_NO_CLI;
  if (fast && dry) process.env.FORKLINE_SETUP_NO_CLI = '1';
  const results = [];
  try {
    for (const tg of targets(opts)) {
      if (only && !only.includes(tg.name)) continue;
      // Antigravity's own file is optional: only touch it if Antigravity already created it
      if (tg.name === 'antigravity' && !fs.existsSync(tg.file)) continue;
      if (!tg.present()) { results.push({ name: tg.name, file: tg.file, status: 'missing' }); continue; }
      try { results.push(Object.assign({ name: tg.name, file: tg.file }, tg.apply({ dry, remove }))); }
      catch (e) { results.push({ name: tg.name, file: tg.file, status: 'error', note: e.message }); }
    }
  } finally {
    if (fast && dry) {
      if (prevNoCli === undefined) delete process.env.FORKLINE_SETUP_NO_CLI;
      else process.env.FORKLINE_SETUP_NO_CLI = prevNoCli;
    }
  }
  return results;
}

module.exports = { run, serverSpec, stripCodexBlock, codexBlock, BIN };
