**Git tracks what your AI coded. Forkline tracks the roads it didn't take.**

A live decision map for multi-agent development — every fork, every option, what was chosen, parked or failed — shared by Claude Code, Codex, Antigravity, Cursor and any MCP agent.

### Install

**Hand it to your agent** — paste this into Claude Code / Codex / Antigravity / Cursor inside your project:

> Set up Forkline for this project by following https://github.com/Init-Blank-Studio/forkline/blob/main/AGENT_SETUP.md

**Or yourself:**

```bash
npm install -g github:Init-Blank-Studio/forkline
forkline setup        # registers the MCP server with your agents (backs up configs, --dry-run to preview)
cd your-project && forkline init && forkline ui
```

### Desktop app (below)

| | |
|---|---|
| Windows | `Forkline-<version>-win-x64.exe` |
| macOS (Apple Silicon) | `Forkline-<version>-mac-arm64.dmg` |
| macOS (Intel) | `Forkline-<version>-mac-x64.dmg` |
| Linux | `Forkline-<version>-linux-x86_64.AppImage` |

The installers are **not code-signed** yet. Windows: SmartScreen → *More info* → *Run anyway*. macOS: right-click the app → *Open* → *Open* (first launch only). Linux: `chmod +x` the AppImage.

### 中文

把这句话发给你的智能体：`按照 https://github.com/Init-Blank-Studio/forkline/blob/main/AGENT_SETUP.md 为这个项目配置 Forkline`。安装包暂未签名：Windows 点"更多信息 → 仍要运行"；macOS 第一次右键 → "打开"。
