'use strict';
/* The instruction block every agent reads (CLAUDE.md / AGENTS.md / GEMINI.md). */
const fs = require('fs');
const path = require('path');

const BEGIN = '<!-- forkline:begin -->';
const END = '<!-- forkline:end -->';

const TEXT = {
  en: (a, hint) => `## Forkline decision lineage (all agents must follow)

This project records every decision fork with \`forkline\`, in \`.forkline/events.jsonl\` (append-only — never edit it by hand).
The point: after a compact or a hand-off to another agent, **the options we did not pick are never lost**, and we can go back to any of them.

Always identify yourself: \`--agent ${a}\`.${hint ? '\n' + hint : ''}
If you have the \`forkline\` MCP tools, you may use them instead of the shell commands below.

**When to record (record inline — NEVER defer to the end of a long task)**
- You present ≥2 options to choose from → immediately \`forkline decide "<question>" -o "A: option :: key points / trade-offs" -o "B: ..." --agent ${a}\`
  Write enough detail that someone reading only that line could pick the route up later.
- An option is chosen or direction pivots mid-task (by the user or by you) → immediately \`forkline choose D<n>.<X> --why "<reason>" --agent ${a}\` (the rest become parked automatically). Never wait until the whole task finishes.
- A meaningful step or milestone is finished → \`forkline step "<what was done>" --detail "<key files / findings>" --status done --agent ${a}\`
- A route turns out not to work → \`forkline fail D<n>.<X> --why "<why it failed>" --agent ${a}\`, then \`forkline parked\` to see the alternatives
- Going back to an alternative → \`forkline revive D<n>.<Y> --why "..." --agent ${a}\`
- Important findings / gotchas → \`forkline note <ID> "<text>" --agent ${a}\`

**Parallel branches (critical in multi-agent or multi-track work)**
- When multiple parallel branches exist, or one session switches between route A and route B: ALWAYS pass \`--after <ID>\` (or \`after: "<ID>"\` in MCP) explicitly so work attaches to the right branch.
- Check the \`Active parallel branches\` section printed by \`forkline resume\` to pick the right parent ID.
- If a node landed on the wrong branch, fix it immediately with \`forkline relink <ID> --after <parentID|root>\` (or \`forkline_relink\`).

**When to read (and recover from /compact)**
- At the start of a session or after a compact: run \`forkline resume\` first (one call: route, active parallel branches, open forks, pitfalls, parked routes).
- If a long task compacted before recent decisions were logged: run \`forkline backfill --recent\` (or \`--since 24h\`) to catch up fast, or record the missed pivots directly right away.
- If \`resume\` reports unimported history: run \`forkline backfill\`, record the decisions it shows (with \`--at\` and \`--source\`), run the \`--ack\` command it prints, and repeat until nothing is left. For large old archives, prefer \`--recent\` / \`--since 7d\` or ask the user before importing everything.
- When the user mentions an ID (e.g. "go back to D3.B"): \`forkline context <ID>\`.
- Keep titles short; put everything else after \` :: \`. Anchor to code with \`--ref <file|commit>\`.

Do not record trivial actions (renaming a variable, running tests once) — only nodes that change direction.`,

  zh: (a, hint) => `## Forkline 决策谱系（所有智能体必须遵守）

本项目用 \`forkline\` 记录开发过程中的每一个决策分叉，存放在 \`.forkline/events.jsonl\`（只追加，不要手动编辑）。
它的目的是：compact 或换智能体之后，**没被选中的方案不会丢**，随时可以回到另一条路。

调用时始终带上你的身份：\`--agent ${a}\`。${hint ? '\n' + hint : ''}
如果你有 \`forkline\` 的 MCP 工具，也可以用它们代替下面的命令。

**什么时候记录（随做随记，绝不要等长任务全部结束才补）**
- 你提出 ≥2 个方案供选择时 → 立刻 \`forkline decide "<问题>" -o "A: 方案 :: 要点/取舍" -o "B: ..." --agent ${a}\`
  方案的"细节"要写够：将来别人只看这一行也能接手这条路。
- 用户或你选定方案、或者任务中途切换方向时 → 立刻 \`forkline choose D<n>.<X> --why "<理由>" --agent ${a}\`（其他方案自动变为"搁置"）。长时间任务中每发生一次选择/变向都要当场记录。
- 完成一个有意义的步骤/里程碑 → 立刻 \`forkline step "<做了什么>" --detail "<关键文件/结论>" --status done --agent ${a}\`
- 发现走不通 → \`forkline fail D<n>.<X> --why "<为什么失败>" --agent ${a}\`，然后 \`forkline parked\` 查看可回退的备选
- 回到备选路线 → \`forkline revive D<n>.<Y> --why "..." --agent ${a}\`
- 重要发现/坑 → \`forkline note <ID> "<内容>" --agent ${a}\`

**并行分支与多线路切换（非常重要）**
- 当画板上同时存在多条并行分支，或同一个会话在路线 A / B 之间来回切换时：每次 \`step\` / \`decide\` **必须显式带上 \`--after <ID>\`**（MCP 传 \`after: "<ID>"\`），确保挂到正确的分支上。
- 先看 \`forkline resume\` 列出的「当前并行分支」确定目标父节点 ID。
- 万一挂错了分支，立刻用 \`forkline relink <ID> --after <父ID|root>\`（或 \`forkline_relink\`）修正。

**什么时候读取（以及 compact 后补漏）**
- 会话开始或 compact 之后：先运行 \`forkline resume\`（一次拿到当前路线、并行分支、待决分叉、踩过的坑、搁置路线）。
- 如果长任务中途压缩了上下文导致刚才的决策没来得及记：立刻用 \`forkline backfill --recent\`（或 \`--since 24h\`）快速补齐近期对话，或者当场补记。
- 如果 \`resume\` 提示有尚未导入的历史：运行 \`forkline backfill\`，把它给出的决策记录下来（带上 \`--at\` 和 \`--source\`），执行它打印的 \`--ack\` 命令，重复直到没有剩余。历史很多时，优先用 \`--recent\` / \`--since 7d\` 或先问用户要不要全部导入。
- 用户提到某个 ID（如 "回到 D3.B"）时：\`forkline context <ID>\`。
- 标题保持简短，其余内容放到 \` :: \` 后面；用 \`--ref <文件|commit>\` 锚定到代码。

不要为琐碎操作（改个变量名、跑一次测试）记录 step；只记录会影响方向的节点。`
};

const HINT = {
  en: '(If you are not Codex, replace `codex` with your own name, e.g. antigravity, cursor, gemini.)',
  zh: '（如果你不是 Codex，把 codex 换成你自己的名字，例如 antigravity、cursor、gemini。）'
};

function text(agent, hint, lang) { return (TEXT[lang] || TEXT.en)(agent, hint); }

function upsert(file, block, create) {
  const exists = fs.existsSync(file);
  if (!exists && !create) return false;
  let src = exists ? fs.readFileSync(file, 'utf8') : '';
  const i = src.indexOf(BEGIN), j = src.indexOf(END);
  if (i >= 0 && j > i) src = src.slice(0, i) + block + src.slice(j + END.length).replace(/^\r?\n/, '');
  else src = (src && !src.endsWith('\n') ? src + '\n\n' : src ? src + '\n' : '') + block;
  fs.writeFileSync(file, src, 'utf8');
  return true;
}

/** Writes the protocol into the agent instruction files of a project. Returns the files touched. */
function install(root, { all, lang } = {}) {
  lang = TEXT[lang] ? lang : 'en';
  const targets = [
    ['CLAUDE.md', 'claude', '', true],
    ['AGENTS.md', 'codex', HINT[lang], true],
    ['GEMINI.md', 'antigravity', '', !!all]
  ];
  const touched = [];
  for (const [name, agent, hint, create] of targets) {
    const block = `${BEGIN}\n${text(agent, hint, lang)}\n${END}\n`;
    if (upsert(path.join(root, name), block, create)) touched.push(name);
  }
  return touched;
}

module.exports = { text, install, BEGIN, END };
