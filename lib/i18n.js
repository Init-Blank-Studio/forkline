/*
 * Forkline i18n — shared by CLI (Node) and renderer (browser). English + Simplified Chinese.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ForklineI18n = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const D = {
    en: {
      // statuses
      'st.proposed': 'Proposed', 'st.chosen': 'Chosen', 'st.parked': 'Parked', 'st.rejected': 'Rejected', 'st.failed': 'Failed',
      'st.active': 'Active', 'st.done': 'Done', 'st.blocked': 'Blocked', 'st.open': 'Open', 'st.resolved': 'Resolved',
      'type.step': 'Step', 'type.option': 'Option', 'type.decision': 'Decision',
      'agent.human': 'You', 'agent.unknown': 'Unknown',
      'parked.default': 'Not chosen — kept as an alternative',

      // events
      'ev.init': 'Initialized project “{name}”',
      'ev.decide': 'Proposed decision {id} · {title}',
      'ev.option': 'Added option {id}.{key} · {title}',
      'ev.choose': 'Chose {target}',
      'ev.status': '{target} → {status}',
      'ev.step': 'Added step {id} · {title}',
      'ev.note': 'Note on {target}: {text}',
      'ev.edit': 'Edited {target}',
      'ev.focus': 'HEAD → {target}',

      // ui
      'ui.search': 'Search nodes, options, notes…',
      'ui.sidebar': 'Sidebar (B)', 'ui.open': 'Open project', 'ui.export': 'Export image', 'ui.lang': 'Language',
      'ui.noProject': 'No project',
      'ui.steps': 'Steps', 'ui.decisions': 'Decisions', 'ui.parked': 'Parked', 'ui.failed': 'Failed',
      'ui.alts': 'Roads not taken', 'ui.altsHint': 'Parked and failed options — you can always go back.', 'ui.altsNone': 'Nothing parked yet.',
      'ui.agents': 'Agents',
      'ui.filterAgent': 'Highlighting nodes touched by {agent}', 'ui.filterSearch': '“{q}” · {n} matches', 'ui.clearFilter': 'Clear filter (Esc)',
      'ui.welcomeTitle': 'Every fork. Every road not taken.',
      'ui.welcomeBody': 'Forkline reads <code>.forkline/events.jsonl</code> in your project and turns the decisions logged by Claude, Codex, Antigravity and other agents into a live lineage map.',
      'ui.openFolder': 'Open project folder', 'ui.recent': 'Recent',
      'ui.initMissing': '<code>{dir}</code> has no <code>.forkline/</code> yet.',
      'ui.initBtn': 'Initialize here and write the agent protocol',
      'ui.blankTitle': 'No decisions yet',
      'ui.blankBody': 'Waiting for an agent to propose the first fork — or run <code>forkline decide "question" -o "A: …" -o "B: …"</code>',
      'ui.zoomIn': 'Zoom in', 'ui.zoomOut': 'Zoom out', 'ui.fit': 'Fit to window (F)', 'ui.head': 'Jump to HEAD (H)',
      'ui.play': 'Replay (Space)', 'ui.live': 'Back to live (L)',
      'ui.legend.chosen': 'Chosen', 'ui.legend.parked': 'Parked', 'ui.legend.failed': 'Failed', 'ui.legend.rejected': 'Rejected', 'ui.legend.done': 'Done', 'ui.legend.active': 'Active',
      'ui.blockBy': 'proposed by {agent} · {time}',
      'dr.close': 'Close (Esc)',
      'dr.created': 'created {time}', 'dr.updated': '· {agent} updated {time}',
      'dr.context': 'Context', 'dr.detail': 'Details', 'dr.why': 'Rationale',
      'dr.options': 'Options ({n})', 'dr.siblings': 'Other options in this decision',
      'dr.handoff': 'Hand off to an agent', 'dr.copy': 'Copy instruction',
      'dr.actions': 'Actions', 'dr.lineage': 'Lineage', 'dr.next': 'Next', 'dr.notes': 'Notes ({n})', 'dr.trace': 'Trace · {n} events',
      'dr.readonly': 'Viewing history at #{n} — return to LIVE to make changes.',
      'dr.notePh': 'Rationale or note (optional) — used as the reason for the buttons above, or added as a note',
      'dr.whyPrefix': 'Rationale: ',
      'act.choose': 'Choose this option', 'act.revive': 'Go back to this road', 'act.parked': 'Park', 'act.rejected': 'Reject', 'act.failed': 'Mark failed', 'act.note': 'Add note',
      'toast.copied': 'Copied — paste it to any agent',
      'toast.newEvents': '{n} new events · press L to go live',
      'toast.exported': 'Exported {path}',
      'toast.inited': 'Initialized — protocol written to CLAUDE.md and AGENTS.md',
      'prompt.chosen': 'We are on Forkline route {id} “{title}”. Run `forkline context {id}` to recall the context, then keep going.',
      'prompt.revive': 'Go back to Forkline route {id} “{title}”. Run `forkline context {id}` to see the history and trade-offs, then `forkline revive {id} --why "<reason>"`, and continue on this route.',
      'prompt.decision': 'About Forkline decision {id} “{title}”: run `forkline context {id}` to review every option and note before recommending one.',
      'prompt.step': 'Continue from Forkline node {id} “{title}”. Run `forkline context {id}` first.',

      // cli
      'cli.noRoot': 'no .forkline/ in this directory or any parent — run `forkline init` first',
      'cli.notFound': 'node {id} not found (run `forkline show` to list IDs)',
      'cli.wrongType': '{id} is a {type}; expected {types}',
      'cli.needQuestion': 'a question is required: forkline decide "<question>" -o "A: …" -o "B: …"',
      'cli.needOption': 'at least one option is required: -o "A: title :: details"',
      'cli.decided': '{id} recorded ({n} options). Once chosen: forkline choose {id}.A --why "..."',
      'cli.optionAdded': 'Added {id}', 'cli.optionExists': '{id} already exists',
      'cli.chosen': '{id} → chosen (HEAD)',
      'cli.statusSet': '{id} → {status}',
      'cli.needStepTitle': 'a title is required: forkline step "<what happened>"',
      'cli.stepAdded': '{id} recorded', 'cli.stepAfter': ' (after {after})',
      'cli.invalidStatus': 'status of {id} must be one of: {list}',
      'cli.noteUsage': 'usage: forkline note <ID> "<text>"', 'cli.noteAdded': 'Note added to {id}',
      'cli.editNothing': 'nothing to edit — pass --title and/or --detail', 'cli.edited': 'Updated {id}',
      'cli.focus': 'HEAD → {id}',
      'cli.showHeader': '{name} — {nodes} nodes, {events} events, HEAD = {head}',
      'cli.empty': '(empty — nothing recorded yet)',
      'cli.noParked': 'No parked or failed options.',
      'cli.decision': 'decision', 'cli.reviveHint': 'Go back to one: forkline revive <ID> --why "..."',
      'cli.ctx.meta': 'type: {type}   status: {status}   created: {agent} @ {time}',
      'cli.ctx.why': 'Rationale: {why}', 'cli.ctx.lineage': '## Lineage', 'cli.ctx.siblings': '## Other options in {id} {title}',
      'cli.ctx.context': 'Context: {text}', 'cli.ctx.options': '## Options', 'cli.ctx.next': '## Next', 'cli.ctx.notes': '## Notes',
      'cli.initDone': 'Initialized {dir}', 'cli.initExists': 'Already initialized: {dir}', 'cli.protocolWritten': 'Protocol written to {file}',
      'cli.uiOpened': 'Forkline opened: {dir}',
      'cli.unknown': 'unknown command: {cmd}',
      'cli.locked': 'the log is locked by another writer — try again',
      'cli.demo': 'Demo project created: {dir}',
      'cli.longTitle': 'tip: the title is {n} characters with no details — keep titles short and put the rest after " :: " (or --detail / --context).',
      'cli.ctx.refs': '## Code refs',
      'cli.resume.head': '# Forkline resume — {name} · HEAD {head} · {events} events',
      'cli.resume.route': '## Current route',
      'cli.resume.open': '## Open decisions (waiting for a choice)',
      'cli.resume.pitfalls': '## Recent pitfalls (failures and notes)',
      'cli.resume.alts': '## Roads not taken (parked — can be revived)',
      'cli.resume.next': 'Details: forkline context <ID> · go back: forkline revive <ID> --why "..."',
      'dr.refs': 'Code refs'
    },

    zh: {
      'st.proposed': '待定', 'st.chosen': '选中', 'st.parked': '搁置', 'st.rejected': '否决', 'st.failed': '失败',
      'st.active': '进行中', 'st.done': '完成', 'st.blocked': '受阻', 'st.open': '待决', 'st.resolved': '已决',
      'type.step': '步骤', 'type.option': '方案', 'type.decision': '决策',
      'agent.human': '你', 'agent.unknown': '未知',
      'parked.default': '未被选中，保留为备选',

      'ev.init': '初始化项目「{name}」',
      'ev.decide': '提出决策 {id} · {title}',
      'ev.option': '为 {id} 追加方案 {key} · {title}',
      'ev.choose': '选定 {target}',
      'ev.status': '{target} → {status}',
      'ev.step': '新增步骤 {id} · {title}',
      'ev.note': '备注 {target}：{text}',
      'ev.edit': '编辑 {target}',
      'ev.focus': 'HEAD → {target}',

      'ui.search': '搜索节点、方案、备注…',
      'ui.sidebar': '侧栏 (B)', 'ui.open': '打开项目', 'ui.export': '导出图片', 'ui.lang': '语言',
      'ui.noProject': '未打开项目',
      'ui.steps': '步骤', 'ui.decisions': '决策', 'ui.parked': '搁置', 'ui.failed': '失败',
      'ui.alts': '没走的路', 'ui.altsHint': '搁置与失败的方案——随时可以回去。', 'ui.altsNone': '目前没有被搁置的路线。',
      'ui.agents': '智能体',
      'ui.filterAgent': '只高亮 {agent} 参与过的节点', 'ui.filterSearch': '「{q}」· {n} 个匹配', 'ui.clearFilter': '清除筛选 (Esc)',
      'ui.welcomeTitle': '每一个分叉，每一条没走的路。',
      'ui.welcomeBody': 'Forkline 读取项目里的 <code>.forkline/events.jsonl</code>，把 Claude、Codex、Antigravity 等智能体记录的决策实时画成谱系图。',
      'ui.openFolder': '打开项目文件夹', 'ui.recent': '最近打开',
      'ui.initMissing': '<code>{dir}</code> 还没有 <code>.forkline/</code>。',
      'ui.initBtn': '在此初始化，并写入智能体协议',
      'ui.blankTitle': '还没有任何决策',
      'ui.blankBody': '等智能体提出第一个分叉，或者在终端运行 <code>forkline decide "问题" -o "A: …" -o "B: …"</code>',
      'ui.zoomIn': '放大', 'ui.zoomOut': '缩小', 'ui.fit': '适应窗口 (F)', 'ui.head': '跳到 HEAD (H)',
      'ui.play': '回放 (空格)', 'ui.live': '回到实时 (L)',
      'ui.legend.chosen': '选中', 'ui.legend.parked': '搁置', 'ui.legend.failed': '失败', 'ui.legend.rejected': '否决', 'ui.legend.done': '完成', 'ui.legend.active': '进行中',
      'ui.blockBy': '由 {agent} 提出 · {time}',
      'dr.close': '关闭 (Esc)',
      'dr.created': '创建于 {time}', 'dr.updated': '· {agent} 更新于 {time}',
      'dr.context': '背景', 'dr.detail': '说明', 'dr.why': '理由',
      'dr.options': '方案（{n}）', 'dr.siblings': '同一决策的其他方案',
      'dr.handoff': '交给智能体', 'dr.copy': '复制指令',
      'dr.actions': '操作', 'dr.lineage': '来路', 'dr.next': '后续', 'dr.notes': '备注（{n}）', 'dr.trace': '追溯 · {n} 个事件',
      'dr.readonly': '正在查看历史第 #{n} 步 —— 回到 LIVE 后才能修改。',
      'dr.notePh': '理由或备注（可选）——点上面的按钮时作为理由，或直接添加为备注',
      'dr.whyPrefix': '理由：',
      'act.choose': '选定此方案', 'act.revive': '回到这条路', 'act.parked': '搁置', 'act.rejected': '否决', 'act.failed': '标记失败', 'act.note': '添加备注',
      'toast.copied': '已复制，粘贴给任意智能体即可',
      'toast.newEvents': '有 {n} 个新事件 · 按 L 回到实时',
      'toast.exported': '已导出 {path}',
      'toast.inited': '已初始化，并把协议写入 CLAUDE.md / AGENTS.md',
      'prompt.chosen': '我们正在走 Forkline 决策 {id}「{title}」这条路线。先运行 `forkline context {id}` 回顾上下文，然后继续推进。',
      'prompt.revive': '请回到 Forkline 决策 {id}「{title}」这条路线。先运行 `forkline context {id}` 了解来龙去脉和当时的取舍，再执行 `forkline revive {id} --why "<理由>"`，然后在这条路线上继续推进。',
      'prompt.decision': '关于 Forkline 决策 {id}「{title}」：先运行 `forkline context {id}` 查看所有方案和备注，再给出建议。',
      'prompt.step': '请从 Forkline 节点 {id}「{title}」继续。先运行 `forkline context {id}` 了解上下文。',

      'cli.noRoot': '当前目录（及上级）没有 .forkline/ —— 先运行 forkline init',
      'cli.notFound': '找不到节点 {id}（用 forkline show 查看所有 ID）',
      'cli.wrongType': '{id} 是 {type}，这里需要 {types}',
      'cli.needQuestion': '需要问题标题: forkline decide "<问题>" -o "A: ..." -o "B: ..."',
      'cli.needOption': '至少给一个方案 -o "A: 方案 :: 细节"',
      'cli.decided': '{id} 已记录（{n} 个方案）。选定后运行: forkline choose {id}.A --why "..."',
      'cli.optionAdded': '已添加 {id}', 'cli.optionExists': '{id} 已存在',
      'cli.chosen': '{id} → 选中（HEAD）',
      'cli.statusSet': '{id} → {status}',
      'cli.needStepTitle': '需要标题: forkline step "<做了什么>"',
      'cli.stepAdded': '{id} 已记录', 'cli.stepAfter': '（接在 {after} 之后）',
      'cli.invalidStatus': '{id} 的状态只能是: {list}',
      'cli.noteUsage': '用法: forkline note <ID> "<备注>"', 'cli.noteAdded': '已为 {id} 添加备注',
      'cli.editNothing': '没有要修改的内容 —— 传入 --title 或 --detail', 'cli.edited': '已更新 {id}',
      'cli.focus': 'HEAD → {id}',
      'cli.showHeader': '{name} — {nodes} 个节点, {events} 个事件, HEAD = {head}',
      'cli.empty': '(空 — 还没有任何记录)',
      'cli.noParked': '没有搁置或失败的方案。',
      'cli.decision': '决策', 'cli.reviveHint': '回到其中一条: forkline revive <ID> --why "..."',
      'cli.ctx.meta': '类型: {type}   状态: {status}   创建: {agent} @ {time}',
      'cli.ctx.why': '理由: {why}', 'cli.ctx.lineage': '## 来路', 'cli.ctx.siblings': '## 同一决策下的其他方案（{id} {title}）',
      'cli.ctx.context': '背景: {text}', 'cli.ctx.options': '## 方案', 'cli.ctx.next': '## 后续', 'cli.ctx.notes': '## 备注',
      'cli.initDone': '已初始化 {dir}', 'cli.initExists': '已存在 {dir}', 'cli.protocolWritten': '协议已写入 {file}',
      'cli.uiOpened': 'Forkline 已打开: {dir}',
      'cli.unknown': '未知命令 {cmd}',
      'cli.locked': '日志正被其他写入者锁定，请重试',
      'cli.demo': '示例项目已生成: {dir}',
      'cli.longTitle': '提示：标题有 {n} 个字符且没有细节 —— 标题尽量简短，其余内容放到 " :: " 后面（或用 --detail / --context）。',
      'cli.ctx.refs': '## 代码锚点',
      'cli.resume.head': '# Forkline 恢复 — {name} · HEAD {head} · {events} 个事件',
      'cli.resume.route': '## 当前路线',
      'cli.resume.open': '## 待决的决策（等待选择）',
      'cli.resume.pitfalls': '## 最近踩过的坑（失败与备注）',
      'cli.resume.alts': '## 没走的路（已搁置，可随时回去）',
      'cli.resume.next': '细节: forkline context <ID> · 回到备选: forkline revive <ID> --why "..."',
      'dr.refs': '代码锚点'
    }
  };

  function detect() {
    const env = typeof process !== 'undefined' && process.env ? (process.env.FORKLINE_LANG || process.env.LC_ALL || process.env.LANG || '') : '';
    let loc = env;
    if (!loc) { try { loc = Intl.DateTimeFormat().resolvedOptions().locale || ''; } catch (_) {} }
    if (typeof navigator !== 'undefined' && !env) loc = navigator.language || loc;
    return /^zh/i.test(loc) ? 'zh' : 'en';
  }

  let lang = detect();

  function setLang(l) { lang = D[l] ? l : 'en'; return lang; }
  function getLang() { return lang; }
  function t(key, vars) {
    let s = (D[lang] && D[lang][key]) || D.en[key] || key;
    if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? '' : String(vars[k])));
    return s;
  }
  const status = (s) => (s ? t('st.' + s) : '');

  return { t, status, setLang, getLang, detect, languages: Object.keys(D) };
});
