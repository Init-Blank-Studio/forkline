## Forkline 1.2.0

A major usability, stability and multi-agent accuracy release driven directly by real-user feedback.

- **First-principles canvas interaction**: Left-drag empty space to pan, grab any step/decision/option card directly to move or relink live, box-select with `Shift+drag` or `V`, and use upgraded right-click context menus (node headers, Add note, Copy branch brief, multi-select alignment, keyboard navigation).
- **HDR flicker, background flashing & Linux title bar fixes**: MCP argv guard prevents background MCP clients from flashing the GUI window, forces sRGB and disables Windows DirectComposition video overlays on Always-on-HDR displays, gates update prompts until focused, and fixes the Linux white title-bar box.
- **Fast large-history scanning with live progress & Stop**: Single-pass header reads, 512 KB line cap, `--recent` / `--since` catch-up, parallel source refresh with a bottom live progress pill & Stop button, auto-discovery of default agent workspaces, and sidebar linked folders (`--alias`).
- **Multi-agent branch accuracy & Claude Code `PreCompact` hook**: Per-agent branch heads (`agentHeads`), `activeBranches` in `resume`, `forkline relink` / `forkline_relink`, and a one-click Claude Code `PreCompact` hook (`forkline hook precompact`) in Connect Agents so unlogged forks are saved before `/compact`.
- **Markdown decision briefs (`forkline brief [ID]`)**: One-click copy or `.md` export of your current route, trade-offs, pitfalls and notes — ready for GitHub PRs, Notion, Feishu or handoffs (full project or branch-scoped).
- **Themed in-app auto-updater & release notes**: Replaces native OS dialogs with dark/light-themed update progress and changelog modals (accessible anytime from the topbar version pill or `Ctrl/Cmd+K`), plus a quiet update badge for unpackaged ZIP/npm users.
- **Canvas folding, lighter rendering & Linux catalog polish**: Clickable day folding, parked sub-branch folding (auto-unfolds on search/jump), removed `backdrop-filter` and idle 60fps loops, system-default light/dark theme detection, AppStream metainfo, and clean `Forkline-1.2.0-x86_64.AppImage` naming.

### Downloads

- Windows x64 — **Forkline-1.2.0-win-x64.exe**
- macOS Apple Silicon (arm64) — **Forkline-1.2.0-mac-arm64.dmg**
- macOS Intel (x64) — **Forkline-1.2.0-mac-x64.dmg**
- Linux x86_64 — **Forkline-1.2.0-x86_64.AppImage** (mark executable before running)

These builds are unsigned. On macOS, if Gatekeeper blocks opening the app, run `xattr -cr /Applications/Forkline.app`. For CLI installation, run **npm install -g forkline** and **forkline ui**. See [agent setup](https://github.com/Init-Blank-Studio/forkline/blob/v1.2.0/AGENT_SETUP.md).

### 中文

基于真实用户反馈的大幅打磨版本：

- **直觉交互重构**：空白处直接左键拖平移，任意卡片 / 决策块直接拖移动与实时改接，`Shift+拖` 或 `V` 框选；右键菜单全面升级（节点标题头、添加备注、复制单分支复盘、多选对齐、键盘导航）。
- **HDR 闪屏、后台弹窗与 Linux 标题栏修复**：新增 MCP 启动隔离防止后台反复顶出窗口，强制 sRGB 并禁用 Windows DirectComposition overlay，后台检查更新不再抢焦点，修复 Linux 顶部白块。
- **大项目扫描提速与实时进度条**：单遍读头、跳过超大单行、支持 `--recent` / `--since`，底部新增实时扫描进度条与一键「停止」；开屏自动发现默认目录里的 Agent 工作区，侧栏支持关联分散目录（`--alias`）。
- **多分支不串线与 Claude `PreCompact` 钩子**：每个 Agent 自动记住各自活跃分支末端，新增 `relink` 改挂；「连接 Agent」支持一键安装 Claude Code `PreCompact` 钩子，压缩前自动提醒记录分叉。
- **Markdown 决策复盘（`forkline brief [ID]`）**：一键复制或导出 `.md`（当前路线、为什么选 B 没选 A、踩过的坑与备注），可直接贴进 GitHub PR、飞书、Notion。
- **应用内主题化自动更新与更新日志**：告别原生弹窗，更新进度与日志全套跟随深/浅色主题，非打包版（源码 ZIP / npm）也会收到顶栏轻量提醒。
- **长画布折叠降噪与轻量化**：点击日期标签折叠当天，侧栏一键折叠搁置分支（跳转时自动展开）；移除 `backdrop-filter` 与空闲 60fps 动画，默认跟随系统深浅色，适配 Linux AppImage 官方目录规范。

安装包均未签名：macOS 如提示无法打开，可先执行 `xattr -cr /Applications/Forkline.app`。也可通过 npm 安装 CLI 后运行 **forkline ui**。
