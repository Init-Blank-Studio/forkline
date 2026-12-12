**Git tracks what your AI coded. Forkline tracks the roads it didn't take.**

A live decision map for multi-agent development — every fork, every option, what was chosen, parked or failed — shared by Claude Code, Codex, Antigravity, Cursor and any MCP agent.

### Forkline 0.1.7

- Switch between day and night with the sun or moon in the toolbar. Forkline remembers your choice.
- Open projects in tabs. Each open project keeps its own history refresh schedule.
- Create blocks and connect them by clicking the source and destination. Date markers help you navigate without restricting movement.
- Parallel branches have independent HEADING markers and glowing paths. Press H to cycle through them or A to tidy the map.

### Install

**0.1.6** Press F5 to refresh project history once or every 3 or 5 minutes. Right-click refresh to change or disable. Each source uses its own signed-in CLI and account quota. Generated nodes are saved in the project log.

**0.1.5** Drag blank space to select and move multiple blocks. Press A to tidy the entire map, Ctrl/Cmd+Z to undo. Pan with Alt-drag or the middle button. Install this build once to enable startup updates on Windows and Linux AppImage. macOS offers a download prompt.

In v0.1.4 incoming routes meet directly at the top center of the destination. Click the destination block to inspect its connections.

**New in v0.1.3** — Shift-drag a branch onto a shared destination to add a connection. The destination keeps its existing inputs and downstream routes.

In v0.1.2 you can drag blocks to connect routes and insert steps on existing lines. Hold the left mouse button on a block and click the right button to disconnect it from its parent. Undo with Ctrl+Z or Cmd+Z.

**Download Source code (zip)** below and give it to Codex inside your project. Ask it to follow the enclosed AGENT_SETUP.md, install Forkline, import project history and open the map.

Alternatively, paste this into your agent:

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
| Linux | `Forkline-<version>-linux-x86_64.AppImage` |

The installers are **not code-signed** yet. Windows: SmartScreen → *More info* → *Run anyway*. macOS: right-click the app → *Open* → *Open* (first launch only). Linux: `chmod +x` the AppImage.

### 中文

**0.1.7** 点击工具栏的太阳或月亮切换日夜模式，重启后保留选择。多个项目可分标签同时监视，各自按设置刷新。新建块后点击「连线」，依次选择起点和终点。卡片可以跨日拖动，断线后各条分支独立显示 HEADING 和流光。按 H 轮流定位，按 A 整理全图。

**0.1.6** 点刷新或按 F5，可选仅本次、每 3 分钟或每 5 分钟，右键修改或关闭。Claude Code、Codex、Antigravity 各自归纳本项目的历史摘录，使用各自登录账号的额度，生成的节点写入项目记录。

**0.1.5** 空白处左键框选，拖动选中块即可整组移动。按 A 整理全图，Ctrl/Cmd+Z 撤销。按住 Alt 加左键或用中键平移。旧版请先手动安装一次本版，以后 Windows 和 Linux AppImage 启动时自动下载新版，退出时安装。macOS 提示下载。

v0.1.4 让多条输入线直接汇入卡片顶边中央。点击卡片可查看和断开各条连线。

**v0.1.3 支持多路汇合。** 按住 Shift，把分支拖到同一个目标块上，即可逐条增加连线。右侧面板可以单独断开每条线。

v0.1.2 支持拖动卡片接线、插入已有连线。按住卡片的左键再点右键，或在详情里点「断开连线」，即可让卡片和后续步骤独立成一条路线。Ctrl+Z（Mac 上为 Cmd+Z）可撤销。

在下方下载 **Source code (zip)**。在目标项目里把 ZIP 或其本地路径给 Codex，说「按包里的 AGENT_SETUP.md 给当前项目装好 Forkline，导入历史并打开图」。

把这句话发给你的智能体：`按照 https://github.com/Init-Blank-Studio/forkline/blob/main/AGENT_SETUP.md 为这个项目配置 Forkline`。安装包暂未签名：Windows 点"更多信息 → 仍要运行"；macOS 第一次右键 → "打开"。
