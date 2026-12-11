<div align="center">

<img src="docs/logo.svg" width="96" alt="Forkline logo">

# Forkline

**Git 记录 AI 写了什么代码，Forkline 记录 AI 没走的那些路。**

`/compact`、新开会话、在 Claude 和 Codex 之间切换——B 计划再也不会丢。

[English](README.md) · 简体中文

<img src="docs/demo.gif" width="820" alt="Forkline 回放项目历史：分叉、失败的路线、被重新启用的备选方案">

</div>

## 痛点

智能体给了三个方案，你选了一个。四十轮对话、两次 compact 之后发现走不通——另外两个方案连同当时的分析都已经找不到了。往回翻聊天记录（如果还在的话）不是办法。

Forkline 为项目维护一份**决策谱系**：每一个分叉、每一个方案、选了哪个、搁置了哪个、哪个失败了、为什么。智能体在工作中自动写入，你在桌面应用里实时看着它生长，任何智能体都能随时接手任何一条路。

## 接入智能体（一行配置）

安装一次：

```bash
npm install -g forkline
```

然后添加 MCP 服务器——参数走 JSON，不会再有 Windows 下长中文、引号转义翻车的问题。

| 智能体 | 配置 |
|---|---|
| **Claude Code** | `claude mcp add -s user forkline -- forkline mcp --agent claude` |
| **Codex** | 在 `~/.codex/config.toml` 中加入：<br>`[mcp_servers.forkline]`<br>`command = "forkline"`<br>`args = ["mcp", "--agent", "codex"]` |
| **Antigravity · Gemini CLI · Cursor · 任意 MCP 客户端** | `{ "mcpServers": { "forkline": { "command": "forkline", "args": ["mcp", "--agent", "antigravity"] } } }` |

在每个项目里：

```bash
forkline init --lang zh   # 创建 .forkline/，并把协议写入 CLAUDE.md + AGENTS.md（--all 同时写 GEMINI.md）
forkline ui               # 打开实时谱系图
```

协议会告诉智能体**什么时候**记录（提出 ≥2 个方案、做出选择、完成步骤、走进死胡同时），以及 compact 后先调用 `forkline resume`。不支持 MCP 的智能体用同样的命令行即可。

> **Windows：** 如果 MCP 客户端找不到 `forkline`，改用 `"command": "cmd", "args": ["/c", "forkline", "mcp", "--agent", "<名字>"]`。

## 功能

- **链与块**——步骤连成链；每个决策是一个块，所有方案并排展示。选中、搁置、否决、失败的方案都留在图上。
- **没走的路**——侧栏列出所有搁置和失败的方案。点开就能看到细节、取舍，以及一段可直接粘贴给任意智能体的接手指令。
- **`forkline resume`**——compact 后一次调用，几百 token 拿回当前路线、待决分叉、最近踩的坑和全部备选。
- **时间旅行**——只追加的事件日志。拖动时间轴到任意时刻，或按 <kbd>空格</kbd> 回放整个项目。
- **实时、多智能体**——Claude、Codex、Antigravity 和你可以同时写入（加锁，不会损坏），新事件以作者的颜色动画出现。
- **代码锚点**——用 `--ref` 把文件或 commit 绑定到决策上，回到老路线时直接定位代码现场。
- **分享**——`forkline export --md` 输出 Mermaid 流程图，可直接贴进 PR、Issue、README；桌面应用可导出 PNG。
- **原生支持 Git**——`.forkline/events.jsonl` 是可提交的纯文本。`init` 会配置 git 的 `merge=union`，两个分支各自追加事件也不会冲突。
- **中英双语**——界面、命令行和智能体协议。

## 命令行

```bash
forkline decide "实时同步方案？" -o "A: CRDT（Yjs）:: 离线合并；大文档内存待验证" -o "B: OT 服务 :: 服务端权威"
forkline choose D2.A --why "先用成熟方案快速验证"
forkline step "接入 Yjs :: awareness 光标、撤销栈对齐" --status done --ref apps/web/sync.ts
forkline fail D2.A --why "50MB 文档占用 3.2GB 内存"
forkline parked                    # 所有没走的路
forkline revive D2.B --why "服务端权威，内存可控"
forkline resume                    # compact 之后：一次拿到全貌
forkline context D2.B              # 单个节点：来路、同级方案、备注、锚点
forkline export --md               # Mermaid
```

在任何子目录里都能运行——和 git 一样，Forkline 会向上查找最近的 `.forkline/`。

## 桌面应用

从 [Releases](https://github.com/Init-Blank-Studio/forkline/releases) 下载安装包，或者运行 `forkline ui`。

| 按键 | 作用 | | 按键 | 作用 |
|---|---|---|---|---|
| 滚轮 / 拖拽 | 缩放 / 平移 | | <kbd>空格</kbd> | 回放历史 |
| <kbd>F</kbd> | 适应窗口 | | <kbd>←</kbd> <kbd>→</kbd> | 逐个事件前进后退 |
| <kbd>H</kbd> | 跳到 HEAD | | <kbd>L</kbd> | 回到实时 |
| <kbd>Ctrl</kbd> <kbd>K</kbd> | 搜索 | | <kbd>B</kbd> | 显示/隐藏侧栏 |

## 常见问题

**这不就是 ADR 吗？** ADR 是人在事后为重大决策写的。Forkline 由智能体在工作中实时写入，粒度和智能体分叉的粒度一致，而且落选的方案始终保留、可以随时复活。

**会取代智能体的笔记/记忆文件吗？** 不会。它只记录方向上的分叉。进度日志照常写，Forkline 是它们之间的选择地图。

**数据存在哪？** 只在你的仓库里：`.forkline/events.jsonl`。没有服务器，没有遥测。

## 许可证

[MIT](LICENSE)
