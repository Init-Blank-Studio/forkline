#!/usr/bin/env node
'use strict';
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const I18n = require('../lib/i18n');
const Store = require('../lib/store');
const { commands } = require('../lib/commands');
const pkg = require('../package.json');

const HELP = {
  en: `forkline ${pkg.version} — decision lineage for multi-agent development

Usage: forkline <command> [args] [--agent name] [--dir project] [--lang en|zh]

Record
  init [--name N] [--all] [--lang en|zh]  set up .forkline/ and write the agent protocol
                                          into CLAUDE.md + AGENTS.md (--all adds GEMINI.md)
  decide "<question>" -o "A: option :: details" -o "B: ..." [--after ID] [--context text]
  option <D#> "C: option :: details"      add an option to an existing decision
  choose <D#.X> [--why text]              choose an option (others become parked)
  revive <D#.X> [--why text]              go back to an alternative route (= choose)
  park | reject | fail <D#.X> [--why] [--revisit cond]  park / reject / mark as tried-and-failed
  step "<what happened>" [--after ID] [--detail text] [--status active|done|failed|blocked]
  done <S#> | status <ID> <status> [--why]
  note <ID> "<text>"    edit <ID> [--title] [--detail]    focus <ID>
  relink <ID> --after <parentID|root>     re-attach a step or decision to the right branch
  --ref <path|commit>    (repeatable) anchor any write to files or commits
  --at <time> --source <src>   record something that happened earlier (used by backfill)
  A title can carry details inline: "Short title :: everything else"

Read (how agents recover context after a compact)
  resume                 ONE call after a compact: current route, open forks, pitfalls, parked routes
  show [--json]          the whole lineage as a text tree
  context [ID]           one node: lineage, sibling options, notes
  parked                 every road not taken (parked / failed options)
  log [-n 20]            raw event stream
  export [--md]          Mermaid flowchart (--md wraps it in a code fence for PRs / READMEs)
  brief [ID]             Markdown decision brief for PRs, docs or handoffs (optional node scope)

History (bring past Claude Code / Codex / Antigravity conversations onto the map)
  backfill               next batch of excerpts from earlier conversations about this project
  backfill --recent      scan newest conversations first (fast catch-up)
  backfill --since 7d    limit scan to recent window (e.g. 24h, 7d, 30d, or ISO date)
  backfill --ack <token> mark a batch as recorded      backfill --status   how much is left
  backfill --skip        mark all history as reviewed without importing
  backfill --alias <old path>   another path the project used to live at

Setup
  setup [--dry-run] [--agents claude,codex,gemini,cursor] [--remove]
                         register the MCP server with every agent on this machine

Other
  ui [dir]               open the desktop app
  mcp [--agent name]     run as an MCP server over stdio
  protocol [agent]       print the agent protocol
  demo [--dir D]         create a sample project

Agent identity: --agent claude|codex|antigravity|... or FORKLINE_AGENT`,
  zh: `forkline ${pkg.version} — 多智能体开发的决策谱系（每一个分叉、每一条没走的路）

用法: forkline <命令> [参数] [--agent 名字] [--dir 项目目录] [--lang en|zh]

记录
  init [--name 名称] [--all] [--lang en|zh]  初始化 .forkline/，并把协议写入 CLAUDE.md + AGENTS.md（--all 同时写 GEMINI.md）
  decide "<问题>" -o "A: 方案 :: 细节" -o "B: ..." [--after ID] [--context 背景]
  option <D#> "C: 方案 :: 细节"         给已有决策追加方案
  choose <D#.X> [--why 理由]           选定方案（其余待定方案自动变为"搁置"）
  revive <D#.X> [--why 理由]           回到某条备选路线（= choose）
  park | reject | fail <D#.X> [--why] [--revisit 条件]  搁置 / 否决 / 标记已试过但失败
  step "<做了什么>" [--after ID] [--detail 细节] [--status active|done|failed|blocked]
  done <S#> | status <ID> <状态> [--why]
  note <ID> "<备注>"     edit <ID> [--title] [--detail]     focus <ID>
  relink <ID> --after <父ID|root>         把步骤或决策重新挂到正确的分支上
  --ref <路径|commit>    （可重复）把任意写入锚定到文件或提交
  --at <时间> --source <来源>   记录较早发生的事（backfill 时使用）
  标题可以内联细节: "简短标题 :: 其余内容"

查看（智能体在 compact 之后恢复上下文用）
  resume                 compact 后只需这一条：当前路线、待决分叉、踩过的坑、搁置的路线
  show [--json]          文本树：完整谱系
  context [ID]           某节点的来龙去脉 + 同级备选方案 + 备注
  parked                 所有"没走的路"（搁置/失败的方案）
  log [-n 20]            事件流水
  export [--md]          导出 Mermaid 流程图（--md 包上代码块，可直接贴进 PR / README）
  brief [ID]             导出 Markdown 决策复盘（可贴进 PR / 飞书 / Notion，可指定节点范围）

历史（把以往 Claude Code / Codex / Antigravity 的对话补进谱系图）
  backfill               获取下一批与本项目相关的历史对话摘录
  backfill --recent      优先从最新对话开始扫描（快速补齐近期工作）
  backfill --since 7d    只扫描指定时间窗口内的对话（如 24h、7d、30d 或 ISO 时间）
  backfill --ack <token> 标记这一批已记录          backfill --status   查看剩余多少
  backfill --skip        把全部历史标记为已查看（不导入）
  backfill --alias <旧路径>     项目以前所在的其他路径

安装
  setup [--dry-run] [--agents claude,codex,gemini,cursor] [--remove]
                         为本机所有智能体注册 MCP 服务器

其他
  ui [目录]              打开桌面应用
  mcp [--agent 名字]     作为 MCP 服务器运行（stdio）
  protocol [agent]       打印给智能体的协议说明
  demo [--dir 目录]      生成示例项目

智能体身份: --agent claude|codex|antigravity|... 或环境变量 FORKLINE_AGENT`
};

const BOOL = new Set(['all', 'json', 'help', 'version', 'mermaid', 'md', 'skip', 'dry-run', 'yes', 'remove', 'recent']);

function parseArgs(argv) {
  const pos = [], flags = {}, options = [], refs = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-o' || a === '--option') { if (argv[i + 1] !== undefined) options.push(argv[++i]); continue; }
    if (a === '--ref' || a === '-r') { if (argv[i + 1] !== undefined) refs.push(argv[++i]); continue; }
    if (a === '-n') { flags.n = argv[++i]; continue; }
    if (a === '-h') { flags.help = true; continue; }
    if (a === '-v') { flags.version = true; continue; }
    if (a.startsWith('--') && a.length > 2) {
      const eq = a.indexOf('=');
      if (eq > 0) { flags[a.slice(2, eq)] = a.slice(eq + 1); continue; }
      const k = a.slice(2), nx = argv[i + 1];
      if (BOOL.has(k) || nx === undefined || /^--[a-z]/.test(nx)) flags[k] = true;
      else { flags[k] = nx; i++; }
      continue;
    }
    pos.push(a);
  }
  return { pos, flags, options, refs };
}

function detectAgent(flags) {
  if (typeof flags.agent === 'string' && flags.agent) return flags.agent.toLowerCase();
  const e = process.env;
  if (e.FORKLINE_AGENT) return e.FORKLINE_AGENT.toLowerCase();
  if (e.CLAUDECODE) return 'claude';
  if (e.CODEX_SANDBOX || e.CODEX_SANDBOX_NETWORK_DISABLED) return 'codex';
  if (e.GEMINI_CLI) return 'gemini';
  return 'human';
}

function die(msg, code = 1) { process.stderr.write('forkline: ' + msg + '\n'); process.exit(code); }

function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const { pos, flags, options, refs } = parseArgs(rest);
  if (typeof flags.lang === 'string') I18n.setLang(flags.lang);
  const t = I18n.t;
  const agent = detectAgent(flags);
  const s = (v) => (typeof v === 'string' ? v : undefined);

  const help = (HELP[I18n.getLang()] || `forkline ${pkg.version} — ${t('ui.welcomeTitle')}

${t('cli.noteUsage').split(':')[0]}: forkline <cmd> [--agent ID] [--dir PATH] [--lang en|zh]

${t('dr.actions')}
  setup [--dry-run] [--agents claude,codex,gemini,cursor] [--remove]    MCP
  init [--name N] [--all]    ${t('ui.initBtn')}
  decide "…" -o "A: … :: …" -o "B: …" [--after ID] [--context TEXT]
  option <D#> "C: … :: …"    ${t('type.option')}
  choose <D#.X> [--why TEXT]    ${t('act.choose')}
  revive <D#.X> [--why TEXT]    ${t('act.revive')}
  park | reject | fail <D#.X> [--why TEXT]    ${['parked','rejected','failed'].map(k => t('act.' + k)).join(' / ')}
  step "…" [--after ID] [--detail TEXT] [--status active|done|failed|blocked]
  done <S#> | status <ID> <status> [--why TEXT]
  note <ID> "…"    edit <ID> [--title TEXT] [--detail TEXT]    focus <ID>
  --ref <PATH|COMMIT>    --at <ISO> --source <SRC>

${t('dr.lineage')}
  resume                 ${t('cli.resume.route').slice(3)}
  show [--json]          ${t('dr.lineage')}
  context [ID]           ${t('dr.context')}
  parked                 ${t('ui.alts')}
  log [-n 20]            ${t('ui.importedTag')}
  export [--md]          Mermaid / Markdown
  backfill [--status | --ack <TOKEN> | --skip | --alias <PATH>]
  ui [PATH]              ${t('ui.open')}
  mcp [--agent ID]       MCP / stdio
  protocol [ID]          CLAUDE.md / AGENTS.md
  demo [--dir PATH]      ${t('ui.demo')}`).replaceAll('en|zh', I18n.languages.join('|'));
  if (!cmd || cmd === 'help' || cmd === '-h' || cmd === '--help' || flags.help) return console.log(help);
  if (cmd === '-v' || cmd === '--version' || cmd === 'version') return console.log(pkg.version);

  if (cmd === 'init') {
    const dir = path.resolve(s(flags.dir) || process.cwd());
    const r = Store.init(dir, s(flags.name), agent);
    console.log(t(r.created ? 'cli.initDone' : 'cli.initExists', { dir: path.join(r.root, Store.DIR) }));
    for (const f of require('../lib/protocol').install(r.root, { all: !!flags.all, lang: I18n.getLang() })) console.log(t('cli.protocolWritten', { file: f }));
    return;
  }
  if (cmd === 'protocol') return console.log(require('../lib/protocol').text(pos[0] || 'your-name', '', I18n.getLang()));
  if (cmd === 'demo') {
    const dir = path.resolve(s(flags.dir) || 'forkline-demo');
    require('../lib/demo').create(dir, I18n.getLang());
    return console.log(t('cli.demo', { dir }));
  }
  if (cmd === 'ui') return openUI(path.resolve(pos[0] || s(flags.dir) || process.cwd()));
  if (cmd === 'setup') {
    const Setup = require('../lib/setup');
    const only = typeof flags.agents === 'string' ? flags.agents.split(',').map((x) => x.trim()) : undefined;
    const res = Setup.run({ dry: !!flags['dry-run'], remove: !!flags.remove, only });
    const icon = { added: '✓', updated: '↻', ok: '=', removed: '−', absent: '·', missing: '·', manual: '!', error: '✗' };
    const spec = Setup.serverSpec(null);
    console.log(I18n.t('setup.server', { cmd: [spec.command, ...spec.args].map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ') }) + '\n');
    for (const r of res) {
      console.log(`${icon[r.status] || '?'} ${r.name.padEnd(12)} ${I18n.t((flags['dry-run'] && ['added', 'updated', 'removed'].includes(r.status) ? 'setup.will.' : 'setup.') + r.status).padEnd(16)} ${r.status === 'missing' ? '' : r.file}`);
      if (r.note) console.log(`    ${r.note}`);
    }
    console.log('\n' + (flags['dry-run'] ? I18n.t('setup.dry') : I18n.t('setup.next')));
    return;
  }
  if (cmd === 'mcp') return require('../lib/mcp').serve({ agent: typeof flags.agent === 'string' ? flags.agent : null, dir: s(flags.dir) });
  if (cmd === 'hook') {
    if (pos[0] === 'precompact') {
      try {
        const hRoot = Store.findRoot(s(flags.dir) || process.cwd());
        if (!hRoot) return;
        const Model = require('../lib/model');
        const { state } = Store.load(hRoot);
        const branches = Model.activeBranches(state);
        const tipLine = branches.length
          ? branches.slice(0, 5).map((b) => `${b.id} (${b.agent}: ${String(b.title || '').slice(0, 32)})`).join(', ')
          : (state.head || 'none');
        const multiNote = branches.length > 1 ? ' Multiple parallel branches are active — pass `after: "<tip>"` so each node stays on the right branch.' : '';
        process.stdout.write(
          `[Forkline PreCompact] Project: ${state.meta.name || path.basename(hRoot)} | Active tip(s): ${tipLine}\n` +
          `Before context compacts, record any unlogged decisions, option pivots, failed approaches, or completed milestones via Forkline MCP (forkline_decide / forkline_choose / forkline_fail / forkline_step).${multiNote} After compact, call forkline_resume to restore full lineage.\n`
        );
      } catch (_) {}
    }
    return;
  }

  const root = Store.findRoot(s(flags.dir) || process.cwd());
  if (!root) die(t('cli.noRoot'));

  const argsFor = {
    decide: () => ({ question: pos[0], options, context: s(flags.context), after: s(flags.after), refs, at: s(flags.at), source: s(flags.source) }),
    option: () => ({ id: pos[0], option: pos[1] }),
    choose: () => ({ id: pos[0], why: s(flags.why), refs, at: s(flags.at), source: s(flags.source) }),
    revive: () => ({ id: pos[0], why: s(flags.why), refs, at: s(flags.at), source: s(flags.source) }),
    park: () => ({ id: pos[0], why: s(flags.why), revisit: s(flags.revisit), refs, at: s(flags.at), source: s(flags.source) }),
    reject: () => ({ id: pos[0], why: s(flags.why), refs, at: s(flags.at), source: s(flags.source) }),
    fail: () => ({ id: pos[0], why: s(flags.why), revisit: s(flags.revisit), refs, at: s(flags.at), source: s(flags.source) }),
    done: () => ({ id: pos[0], why: s(flags.why), refs, at: s(flags.at), source: s(flags.source) }),
    status: () => ({ id: pos[0], status: pos[1], why: s(flags.why), revisit: s(flags.revisit), refs, at: s(flags.at), source: s(flags.source) }),
    step: () => ({ title: pos[0], detail: s(flags.detail), status: s(flags.status), after: s(flags.after), refs, at: s(flags.at), source: s(flags.source) }),
    note: () => ({ id: pos[0], text: pos[1], refs, at: s(flags.at), source: s(flags.source) }),
    resume: () => ({}),
    export: () => ({ markdown: !!flags.md }),
    brief: () => ({ id: pos[0] }),
    backfill: () => ({ ack: s(flags.ack), skip: !!flags.skip, status: flags.status === true, sources: s(flags.sources), budget: s(flags.budget), since: s(flags.since), alias: s(flags.alias), recent: !!flags.recent }),
    edit: () => ({ id: pos[0], title: s(flags.title), detail: s(flags.detail) }),
    relink: () => ({ target: pos[0], after: s(flags.after) || pos[1] }),
    focus: () => ({ id: pos[0] }),
    show: () => ({ json: !!flags.json }),
    context: () => ({ id: pos[0] }),
    parked: () => ({}),
    log: () => ({ n: flags.n })
  };
  if (!argsFor[cmd]) die(t('cli.unknown', { cmd }) + '\n\n' + help);
  try {
    console.log(commands[cmd](root, agent, argsFor[cmd]()));
  } catch (e) {
    die(e.message);
  }
}

function openUI(dir) {
  const fs = require('fs');
  const os = require('os');
  const id = require('crypto').randomUUID();
  const base = path.join(os.tmpdir(), 'forkline-ui-' + id);
  const ready = base + '.ready';
  const log = base + '.log';
  const fd = fs.openSync(log, 'wx', 0o600);
  const env = { ...process.env, FORKLINE_LAUNCH_ID: id };
  delete env.ELECTRON_RUN_AS_NODE;
  const appDir = path.join(__dirname, '..');
  let electron = null;
  try { electron = require('electron'); } catch (_) {}
  let child;
  const win = process.platform === 'win32';
  const opts = { detached: !win, stdio: ['ignore', fd, fd], env, windowsHide: true };
  const args = [appDir, dir];
  // A global CLI can launch the installed, self-updating desktop build.
  // Keep development and isolated profiles on their own renderer.
  if (!electron && win && !env.FORKLINE_HOME) {
    const installed = [env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs'), env.ProgramFiles]
      .filter(Boolean).map(base => path.join(base, 'Forkline', 'Forkline.exe')).find(file => {
        const resources = path.join(path.dirname(file), 'resources');
        return fs.existsSync(file) && fs.existsSync(path.join(resources, 'app-update.yml'));
      });
    if (installed) { electron = installed; args.shift(); }
  }
  if (env.FORKLINE_HOME) args.push('--user-data-dir=' + path.resolve(env.FORKLINE_HOME, 'desktop'));
  try {
    const ver = pkg.devDependencies.electron;
    if (typeof electron !== 'string') {
      process.stderr.write(`forkline: locating Electron via npx (first run downloads electron@${ver})…\n`);
      if (win) {
        // Use the shell only to locate npm's package. Launch the GUI binary directly.
        const probe = spawnSync(process.env.ComSpec || 'cmd.exe',
          ['/d', '/c', `npx.cmd --yes --package=electron@${ver} -- where.exe electron.cmd`],
          { env, windowsHide: true, encoding: 'utf8', timeout: 180000, stdio: ['ignore', 'pipe', fd] });
        if (probe.error || probe.status !== 0) throw new Error(probe.error?.message || 'Electron package lookup failed');
        for (const shim of probe.stdout.split(/\r?\n/)) {
          if (path.basename(path.dirname(shim)) !== '.bin') continue;
          const dep = path.resolve(path.dirname(shim), '..', 'electron');
          if (fs.existsSync(path.join(dep, 'package.json')) && require(path.join(dep, 'package.json')).version === ver) {
            electron = require(dep);
            break;
          }
        }
        if (!electron) throw new Error('Electron binary missing after npm package lookup');
      }
    }
    if (typeof electron === 'string') {
      child = spawn(electron, args, { ...opts, detached: true, windowsHide: false });
    } else {
      child = spawn('npx', ['--yes', `electron@${ver}`, ...args], opts);
    }
  } catch (e) {
    die(e.message + ' — ' + log);
  } finally { fs.closeSync(fd); }
  const deadline = Date.now() + (electron ? 30000 : 180000);
  let exitedAt = 0;
  child.on('error', (e) => die(e.message + ' — ' + log));
  child.on('exit', (code, signal) => {
    if (code !== 0) die(`Electron exited (${signal || code}). Log: ${log}`);
    exitedAt = Date.now(); // An existing instance may still be handling the launch request.
  });
  const timer = setInterval(() => {
    if (fs.existsSync(ready)) {
      clearInterval(timer);
      fs.rmSync(ready, { force: true });
      try { fs.unlinkSync(log); } catch (_) {}
      console.log(I18n.t('cli.uiOpened', { dir }));
    } else if (Date.now() >= deadline || (exitedAt && Date.now() - exitedAt > 5000)) {
      die(`Desktop window did not confirm startup. Log: ${log}`);
    }
  }, 100);
  child.unref();
}

main();
