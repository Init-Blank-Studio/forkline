<div align="center">

<img src="docs/logo.svg" width="96" alt="Forkline logo">

# Forkline

[![npm](https://img.shields.io/npm/v/forkline.svg)](https://www.npmjs.com/package/forkline)

**Git tracks what your AI coded. Forkline tracks the roads it didn't take.**

`/compact`, a new session, or switching Claude ↔ Codex never loses Plan B again.

[![CI](https://github.com/Init-Blank-Studio/forkline/actions/workflows/ci.yml/badge.svg)](https://github.com/Init-Blank-Studio/forkline/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-8ea6ff.svg)](LICENSE)
![MCP](https://img.shields.io/badge/MCP-server-5fe0c8.svg)

**English** · [简体中文](README.zh-CN.md) · [Deutsch](README.de.md) · [日本語](README.ja.md) · [Español](README.es.md) · [Français](README.fr.md) · [한국어](README.ko.md) · [Русский](README.ru.md)

<img src="docs/demo.gif" width="820" alt="Forkline replaying a project's history: forks, a failed route, and the revived alternative">

</div>

## The problem

Your agent proposes three approaches. You pick one. Forty turns and two compacts later it doesn't work — and the other two options, with all the reasoning behind them, are gone. Scrolling back through a transcript (if it still exists) is not a plan.

Forkline keeps a **decision lineage** for the project: every fork, every option, what was chosen, what was parked, what failed and why. Agents write to it as they work. You watch it grow live in a desktop app, and any agent can pick up any road later.

## Get started

### 1. Ask your agent (fastest)

Open your project in Claude Code, Codex, Antigravity or Cursor and paste this line.

> Set up Forkline for this project following https://github.com/Init-Blank-Studio/forkline/blob/main/AGENT_SETUP.md and open the map.

Restart your agent after setup to load the MCP tools. You can choose how much project history to import.

### 2. Try the desktop app

[Download Forkline](https://github.com/Init-Blank-Studio/forkline/releases/latest) for Windows (.exe), macOS (.dmg, Apple Silicon or Intel) or Linux (.AppImage). Choose **Try Demo** and press **Space** to replay the project. Open a failed option to see why it was dropped. Each demo launch resets the sample.

Choose English, 简体中文, Deutsch, 日本語, Español, Français, 한국어 or Русский on first launch. The demo follows your toolbar language. Open the **book icon** for six animated lessons or press **?** for shortcuts. Use **Export → Copy Mermaid** to paste the project diagram into a pull request.

### 3. Install manually

Run these four commands from your project folder with Node.js 18+ and npm installed.

```bash
npm install -g forkline
forkline setup
forkline init
forkline ui
```

`forkline setup` backs up agent configs before registering MCP. Use `--dry-run` to preview. Ask an agent to run `forkline backfill` to review past conversations.

<details>
<summary>Give a source ZIP to Codex</summary>

Download **Source code (zip)** from the [latest release](https://github.com/Init-Blank-Studio/forkline/releases/latest). Open Codex in your project and give it the ZIP or its local path.

> Follow the enclosed AGENT_SETUP.md to install Forkline for this project, import its history and open the map.

</details>

<details>
<summary>Manual MCP configuration</summary>

- Claude Code — `claude mcp add -s user forkline -- forkline mcp --agent claude`
- Codex — add `[mcp_servers.forkline]` with `command = "forkline"` and `args = ["mcp", "--agent", "codex"]`.
- JSON clients — `{ "mcpServers": { "forkline": { "command": "forkline", "args": ["mcp"] } } }`

</details>

The project protocol tells agents when to record a decision and to call `forkline resume` after a compact.

## What you get

- **Chains and blocks** — steps flow as a chain; every decision is a block holding all its options side by side. Chosen, parked, rejected and failed options all stay on the map.
- **Roads not taken** — a sidebar of every parked and failed option. One click shows its details, the trade-offs, and a ready-to-paste instruction that hands that route to any agent.
- **Your history, imported** — `forkline backfill` finds earlier Claude Code, Codex and Antigravity conversations about the project (even ones run from another folder), hands the agent the decision-like excerpts, and the agent records them with their original time and a link back to the conversation. Open the map and the past is already there.
- **`forkline resume`** — one call after a compact returns the current route, open decisions, recent pitfalls and every parked alternative, in a few hundred tokens.
- **Time travel** — an append-only event log. Scrub the timeline to any moment, or press <kbd>Space</kbd> to replay the whole project.
- **Live, multi-agent** — Claude, Codex, Antigravity and you write to the same log at the same time (locked, never corrupts); new events animate in with the author's colour.
- **Code anchors** — attach files or commits to any decision with `--ref`, so reviving an old route starts at the right code.
- **Share it** — copy a Mermaid diagram from the app or run `forkline export --md` for a PR, issue or README. Export a PNG or a theme-aware vector SVG map (with active mainline highlights and dashed failed/rejected edges).
- **Zero-terminal agent setup** — click **Connect Agents** in the desktop app to register or disconnect Forkline MCP for Claude Code, Codex, Gemini CLI, Antigravity and Cursor with automatic `*.forkline-backup` config backups.
- **Git-native** — `.forkline/events.jsonl` is plain text you commit. `init` configures git's `merge=union`, so two branches appending events never conflict.
- **Eight languages** — English, 简体中文, Deutsch, 日本語, Español, Français, 한국어 and Русский. Choose a language in the toolbar or run `forkline show --lang de` in the CLI. The interface and demos are localized. Project notes stay in their original language.

<p align="center"><img src="docs/screenshot-drawer.png" width="900" alt="Detail drawer: rationale, sibling options, hand-off instruction, lineage and full event trace"></p>

## How it works

```
 agent ──(MCP / CLI)──▶  .forkline/events.jsonl  ◀──── you (desktop app)
                          append-only, one JSON event per line
                                    │
                          replay ⟶  state at any moment
                                    │
                    ┌───────────────┼────────────────┐
               forkline resume   desktop app    export --md
             (agent memory)    (live map +     (Mermaid for
                                 timeline)       PRs / docs)
```

Five node states for options — `proposed · chosen · parked · rejected · failed` — and four for steps — `active · done · blocked · failed`. Choosing an option parks its undecided siblings automatically; reviving a parked option parks the previous choice. Full schema: [docs/PROTOCOL.md](docs/PROTOCOL.md).

## CLI

```bash
forkline decide "Real-time sync?" -o "A: CRDT (Yjs) :: offline merge; memory on big docs unverified" -o "B: OT service :: server-authoritative"
forkline choose D2.A --why "validate fast with a proven lib"
forkline step "Integrate Yjs :: awareness cursors, undo aligned" --status done --ref apps/web/sync.ts
forkline fail D2.A --why "3.2GB RAM on 50MB docs"
forkline parked                    # every road not taken
forkline revive D2.B --why "server-authoritative, bounded memory"
forkline resume                    # after a compact: one call, full picture
forkline context D2.B              # one node: lineage, siblings, notes, refs
forkline export --md               # Mermaid
```

`forkline --help` lists everything. Run any command from a subdirectory — like git, Forkline finds the nearest `.forkline/` upwards.

## Desktop app

**[Download the latest release](https://github.com/Init-Blank-Studio/forkline/releases/latest)** for Windows x64 (`.exe`) or Linux x86_64 (`.AppImage`). On macOS, follow the [manual installation steps](#3-install-manually) and launch with `forkline ui`. The CLI uses local Electron or downloads it on the first run via `npx`.

> These builds are unsigned. On Linux, run `chmod +x Forkline-*.AppImage` to make the file executable.

Open a project folder, or launch it from a project with `forkline ui`. The map updates live while agents work.

| Key | Action | | Key | Action |
|---|---|---|---|---|
| Wheel / Space+drag / Alt-drag / middle drag | zoom / pan | | <kbd>Space</kbd> | replay history |
| Drag blank space | select blocks & align / move group | | <kbd>A</kbd> | tidy the entire map |
| <kbd>F</kbd> / <kbd>0</kbd> | fit to window / reset zoom to 100% | | <kbd>←</kbd> <kbd>→</kbd> | step through events |
| <kbd>H</kbd> | cycle through HEADING nodes | | <kbd>L</kbd> | back to live |
| <kbd>Ctrl/Cmd</kbd> <kbd>K</kbd> | command palette & search | | <kbd>B</kbd> / <kbd>M</kbd> | toggle sidebar / minimap |
| <kbd>Ctrl/Cmd</kbd> <kbd>Z</kbd> | undo map edit | | <kbd>Ctrl/Cmd</kbd> <kbd>Shift</kbd> <kbd>Z</kbd> | redo map edit |
| Right-click node / canvas | context menu | | Double-click card / canvas | edit inline / fit view |

Hover any step or option card to reveal the bottom `+` port (click to add a step, Shift+click for a decision, drag to wire to another node). Park or fail an option with `--revisit "<condition>"` to track when assumptions should be re-checked; options parked for 14+ days are flagged automatically.

### Refresh project history

Use the sun or moon button to switch between day and night. Forkline remembers your choice. Drag cards across date markers freely. Each parallel branch keeps its own HEADING and highlighted path.

Use + to open another project. Background tabs continue monitoring their own logs and refresh schedules until closed. Switch with Ctrl+Tab. Use New block for an independent step, then Connect and click the source and destination. Existing inputs stay connected. Escape cancels and Ctrl/Cmd+Z undoes a link.

Use the refresh button or F5 to run once or every 3 or 5 minutes while this project is open. Right-click the button to change or disable the schedule. Each source sends one batch of unreviewed workspace excerpts and recent same-source titles to its own signed-in CLI (Claude Code, Codex or Antigravity). This uses account quota. Summaries enter the shared project log. Nothing is sent on idle checks. Failed batches stay pending. Use current CLIs with structured output support. Antigravity requires Node 22.13+ with SQLite and may only expose summaries.

## Try it

```bash
git clone https://github.com/Init-Blank-Studio/forkline && cd forkline
npm install
npm run demo
```

## FAQ

**Isn't this just ADRs?** Architecture Decision Records are written by humans, after the fact, for big decisions. Forkline is written by agents as they work, at the granularity agents fork — and it keeps the losing options alive and revivable.

**Does it replace my agent's notes / memory files?** No. It records only the forks in direction. Keep your progress logs; Forkline is the map of choices between them.

**Will agents spam it?** The protocol says not to log trivial actions — only nodes that change direction. `resume` stays compact regardless.

**Where is data stored?** Project events stay in `.forkline/events.jsonl`. Layout edits stay on this device. Undo a move or tidy with Ctrl/Cmd+Z.

**Desktop updates** Starting with 0.1.5, installed builds check GitHub Releases at startup without uploading project content. Windows and Linux AppImage download newer versions and install on exit or restart. Set `FORKLINE_NO_UPDATE=1` to skip checks. CLI and source installs are separate.

**What does backfill read?** Only local transcripts: `~/.claude/projects`, `~/.codex/sessions`, and Antigravity's local search index (experimental, Node 22.5+). Excerpts are filtered to decision-like passages, common secret formats are redacted, and they go only to the agent you are already using. Progress is kept per machine in `.forkline/history.json` (git-ignored).

## Roadmap

- VS Code / Cursor panel
- Link nodes to PRs and issues automatically
- Branch-aware views (show which git branch each route lives on)
- Team sync without git

## Contributing

Issues and PRs welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). `npm test` runs the suite (model, CLI, concurrency, MCP).

## License

[MIT](LICENSE)
