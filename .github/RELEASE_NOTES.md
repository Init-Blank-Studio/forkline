## Forkline 1.1.1

Restores native **macOS** dual-architecture `.dmg` installers (**Apple Silicon `arm64`** and **Intel `x64`**) and macOS CI coverage alongside all features from `1.1.0` — including the native macOS Dock icon and menu bar app name.

Highlights carried forward from 1.1.0:
- Zero-terminal **Connect Agents** MCP setup for Claude Code, Codex, Gemini CLI, Antigravity and Cursor with automatic `*.forkline-backup` backups.
- Direct-manipulation canvas UX: hover `+` ports (click to add step, Shift+click for decision, drag to wire), toggleable top-right architectural minimap (**M**), **Ctrl/Cmd+K** command palette, right-click menus, multi-select alignment, redo (**Ctrl/Cmd+Shift+Z**), hand pan tool, **0** zoom reset, double-click edit/fit, timeline step/speed controls, clickable legend filters, manual decision creation, inline drawer editing, and theme-aware **SVG** export.
- Concurrent reasons preserved across branches, `--revisit` conditions with 14-day stale cues, `forkline_option` MCP tool, optically kerned F-Link wordmark, and major GPU/VRAM/memory reductions.

### Downloads

- Windows x64 — **Forkline-1.1.1-win-x64.exe**
- macOS Apple Silicon (arm64) — **Forkline-1.1.1-mac-arm64.dmg**
- macOS Intel (x64) — **Forkline-1.1.1-mac-x64.dmg**
- Linux x86_64 — **Forkline-1.1.1-linux-x86_64.AppImage** (mark executable before running)

These builds are unsigned. On macOS, if Gatekeeper blocks opening the app, run `xattr -cr /Applications/Forkline.app`. For CLI installation, run **npm install -g forkline** and **forkline ui**. See [agent setup](https://github.com/Init-Blank-Studio/forkline/blob/v1.1.1/AGENT_SETUP.md).

### 中文

恢复 GitHub Actions 的 **macOS** CI 与双架构 `.dmg` 原生安装包（**Apple Silicon `arm64`** 与 **Intel `x64`**），原生安装包同时生效新版 F-Link Dock 图标与菜单栏应用名，并包含 `1.1.0` 全部新功能（零终端「连接智能体」、直接操控画布升级、建筑蓝图小地图、`--revisit` 重访条件、`forkline_option` MCP 工具以及显存/内存优化）。

安装包均未签名：macOS 如提示无法打开，可先执行 `xattr -cr /Applications/Forkline.app`。也可通过 npm 安装 CLI 后运行 **forkline ui**。
