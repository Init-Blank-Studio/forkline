<div align="center">

<img src="docs/logo.svg" width="96" alt="Forkline logo">

# Forkline

[![npm](https://img.shields.io/npm/v/forkline.svg)](https://www.npmjs.com/package/forkline)

**Git 记录 AI 写了什么代码，Forkline 记录 AI 没走的那些路。**

`/compact`、新开会话、在 Claude 和 Codex 之间切换——B 计划再也不会丢。

[English](README.md) · **简体中文** · [Deutsch](README.de.md) · [日本語](README.ja.md) · [Español](README.es.md) · [Français](README.fr.md) · [한국어](README.ko.md) · [Русский](README.ru.md)

<img src="docs/demo.gif" width="820" alt="Forkline 回放项目历史：分叉、失败的路线、被重新启用的备选方案">

</div>

## 痛点

智能体给了三个方案，你选了一个。四十轮对话、两次 compact 之后发现走不通——另外两个方案连同当时的分析都已经找不到了。往回翻聊天记录（如果还在的话）不是办法。

Forkline 为项目维护一份**决策谱系**：每一个分叉、每一个方案、选了哪个、搁置了哪个、哪个失败了、为什么。智能体在工作中自动写入，你在桌面应用里实时看着它生长，任何智能体都能随时接手任何一条路。

## 开始使用

### 1. 直接交给你的 AI（最快）

在项目目录打开 Claude Code、Codex、Antigravity 或 Cursor，粘贴这一行。

> 请按 https://github.com/Init-Blank-Studio/forkline/blob/main/AGENT_SETUP.md 为当前项目配置 Forkline 并打开谱系图。

配置完成后重启智能体以加载 MCP 工具。导入历史时可以自行选择范围。

### 2. 下载桌面应用

[下载 Forkline](https://github.com/Init-Blank-Studio/forkline/releases/latest)，选择 Windows（.exe）、macOS（.dmg，Apple Silicon / Intel）或 Linux（.AppImage）。打开后点 **体验示例项目**，按 **空格** 回放。点一个失败方案就能看到放弃它的原因。每次从欢迎页进入都会重置示例。

首次启动时选择英语、简体中文、德语、日语、西班牙语、法语、韩语或俄语。之后在顶栏切换语言，示例也会同步切换。点右上角的 **书本图标** 重看六段操作动图，按 **?** 查看快捷键。点击 **导出 → 复制 Mermaid**，即可将项目图粘贴到 PR 或文档里。

### 3. 自己安装

安装 Node.js 18+ 和 npm 后，在项目目录执行四条命令。

```bash
npm install -g forkline
forkline setup
forkline init --lang zh
forkline ui
```

`forkline setup` 注册 MCP 前会备份配置，可加 `--dry-run` 预览。需要导入历史时，让智能体运行 `forkline backfill`。

<details>
<summary>把源码 ZIP 交给 Codex</summary>

在 [最新版本](https://github.com/Init-Blank-Studio/forkline/releases/latest) 下载 **Source code (zip)**，在项目中打开 Codex，把 ZIP 或本地路径交给它，再发送下面这句话。

> 按包里的 AGENT_SETUP.md 给当前项目装好 Forkline，导入历史并打开图。

</details>

之后协议会告诉智能体**什么时候**记录（提出 ≥2 个方案、做出选择、完成步骤、走进死胡同时），以及 compact 后先调用 `forkline resume`。

## 功能

- **链与块**——步骤连成链；每个决策是一个块，所有方案并排展示。选中、搁置、否决、失败的方案都留在图上。
- **没走的路**——侧栏列出所有搁置和失败的方案。点开就能看到细节、取舍，以及一段可直接粘贴给任意智能体的接手指令。
- **自动导入历史**——`forkline backfill` 会找出以往与本项目相关的 Claude Code、Codex、Antigravity 对话（包括在其他文件夹里进行的），把像决策的片段交给智能体，由它按原始时间补录，并附上回到原对话的链接。打开谱系图，过去的来龙去脉已经在上面了。
- **`forkline resume`**——compact 后一次调用，几百 token 拿回当前路线、待决分叉、最近踩的坑和全部备选。
- **时间旅行**——只追加的事件日志。拖动时间轴到任意时刻，或按 <kbd>空格</kbd> 回放整个项目。
- **实时、多智能体**——Claude、Codex、Antigravity 和你可以同时写入（加锁，不会损坏），新事件以作者的颜色动画出现。
- **代码锚点**——用 `--ref` 把文件或 commit 绑定到决策上，回到老路线时直接定位代码现场。
- **分享**——在桌面应用里复制 Mermaid，或运行 `forkline export --md`，把流程图贴进 PR、Issue 或 README。支持导出当前视图 PNG 和跟随深/浅色主题的矢量 SVG（保留主线高亮与失败/否决虚线）。
- **零终端连接智能体**——在桌面端点击「连接智能体」，无需命令行即可为 Claude Code、Codex、Gemini CLI、Antigravity 和 Cursor 一键注册或断开 MCP（修改前自动生成 `*.forkline-backup` 备份）。
- **原生支持 Git**——`.forkline/events.jsonl` 是可提交的纯文本。`init` 会配置 git 的 `merge=union`，两个分支各自追加事件也不会冲突。
- **八种语言**——英语、简体中文、德语、日语、西班牙语、法语、韩语、俄语。顶栏可切换界面语言，每种语言都有对应的示例项目。命令行可用 `forkline show --lang de` 指定语言，项目笔记保留原文。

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

**[下载最新版本](https://github.com/Init-Blank-Studio/forkline/releases/latest)**，选择 Windows x64（`.exe`）或 Linux x86_64（`.AppImage`）。macOS 用户可按[手动安装步骤](#3-自己安装)安装命令行工具，再运行 `forkline ui`。首次启动时，若本机没有 Electron，CLI 会通过 `npx` 下载。

> 安装包暂未签名。Linux 用户请运行 `chmod +x Forkline-*.AppImage` 添加执行权限。

打开项目文件夹，或在项目里运行 `forkline ui`；智能体工作时谱系图会实时更新。

| 按键 | 作用 | | 按键 | 作用 |
|---|---|---|---|---|
| 滚轮 / 空格+拖动 / Alt 或中键拖动 | 缩放 / 平移 | | <kbd>空格</kbd> | 回放历史 |
| 空白处左键拖动 | 框选后整组移动或一键对齐 | | <kbd>A</kbd> | 一键整理全图 |
| <kbd>F</kbd> / <kbd>0</kbd> | 适应窗口 / 重置缩放到 100% | | <kbd>←</kbd> <kbd>→</kbd> | 逐个事件前进后退 |
| <kbd>H</kbd> | 轮流定位各个 HEADING | | <kbd>L</kbd> | 回到实时 |
| <kbd>Ctrl/Cmd</kbd> <kbd>K</kbd> | 命令面板与搜索 | | <kbd>B</kbd> / <kbd>M</kbd> | 显示/隐藏侧栏 / 小地图 |
| <kbd>Ctrl/Cmd</kbd> <kbd>Z</kbd> | 撤销图编辑 | | <kbd>Ctrl/Cmd</kbd> <kbd>Shift</kbd> <kbd>Z</kbd> | 重做图编辑 |
| 右键节点 / 画布 | 快捷菜单 | | 双击卡片 / 空白 | 原地编辑 / 适应窗口 |

悬停任意步骤或方案卡片会在底部出现 `+` 连接端口（单击新建后续步骤，`Shift+单击` 新建决策，拖拽可直接连线到其他节点）。搁置或标记失败时支持 `--revisit "<重访条件>"`，超过 14 天未动的搁置方案会自动提示核实前提。

移动和整理只修改本机布局，按 Ctrl/Cmd+Z 撤销。按 Esc 取消框选。

**桌面更新** 从 0.1.5 起，安装版启动后会检查 GitHub Releases，不上传项目内容。Windows 和 Linux AppImage 自动下载新版，可立即重启或退出时安装。设置环境变量 `FORKLINE_NO_UPDATE=1` 可关闭检查。CLI 和源码启动的版本需单独更新。

维护者发布新版时，先用 `npm version patch --no-git-tag-version` 递增版本号，提交并推送到 main。CI 通过后在本机运行 `npm run release`，GitHub 会构建安装包和更新清单并一起发布。同版本替换不会触发自动更新。

### 自动刷新项目历史

打开项目，点右上角刷新按钮或按 F5。首次选择每 3 分钟、每 5 分钟或仅刷新一次。右键刷新按钮可以修改间隔或关闭。设置保存在本机，切换标签时后台项目继续监视和按各自的设置刷新，关闭标签或退出时停止。

点工具栏的太阳或月亮切换日夜模式，重启后保留选择。卡片可以跨日拖动，每条并行分支独立显示 HEADING 和流光。

点标签旁的加号打开另一个项目，点标签或按 Ctrl+Tab 切换。后台有更新时标签亮绿点。点「新建块」创建独立步骤，点「连线」后依次点击起点和终点。已有输入会保留。Esc 取消连线，Ctrl/Cmd+Z 撤销连线。

Forkline 按来源分别调用本机已登录的 Claude Code、Codex、Antigravity CLI。每轮每家最多处理一批，仅发送工作目录匹配项目或其别名的待审阅摘录和同来源近期节点标题，可能消耗对应账号额度。请先确认项目允许发送这些内容。生成的摘要会写入可共享的 `.forkline/events.jsonl`。没有新摘录时不调用模型，登录失败时保留该来源的待处理记录。需要支持结构化输出的新版 CLI。Antigravity 索引需要带 SQLite 的 Node.js 22.13+，部分 CLI 索引只提供摘要。仅提到项目路径的其他会话仍可通过手动 backfill 审阅。

## 常见问题

**这不就是 ADR 吗？** ADR 是人在事后为重大决策写的。Forkline 由智能体在工作中实时写入，粒度和智能体分叉的粒度一致，而且落选的方案始终保留、可以随时复活。

**会取代智能体的笔记/记忆文件吗？** 不会。它只记录方向上的分叉。进度日志照常写，Forkline 是它们之间的选择地图。

**数据存在哪？** 只在你的仓库里：`.forkline/events.jsonl`。没有服务器，没有遥测。

**backfill 会读什么？** 只读本机的对话记录：`~/.claude/projects`、`~/.codex/sessions`，以及 Antigravity 的本地搜索索引（实验性，需要 Node 22.5+）。摘录只保留像决策的片段，常见格式的密钥会被遮掉，且只交给你正在使用的智能体。导入进度按机器保存在 `.forkline/history.json`（已加入 gitignore）。

## 许可证

[MIT](LICENSE)
