# Changelog

## 1.0.1 — 2026-12-15

- Choose a language on first launch. Reopen the six animated lessons with the book icon and press `?` for keyboard shortcuts.
- Switch the demo language without resetting playback or handwritten notes. Mermaid exports follow the selected language.
- Added translated getting-started guides and direct npm installation instructions.

## 1.0.0 — 2026-12-15

- Choose English, Simplified Chinese, German, Japanese, Spanish, French, Korean or Russian. The desktop app remembers the selection and includes a demo in each language.
- Localized shortcut help, agent handoffs, history consent, update notices and command output. Existing project content stays in its original language.
- New transparent Forkline mark across the app, installers and documentation.
- Official desktop releases now target Windows x64 and Linux x86_64.

## 0.1.8 — 2026-12-15

- Open a resettable demo in English or Chinese from the welcome screen. Replay a failed approach, a revived alternative and a branch merge.
- Copy an agent setup prompt from an empty project and press `?` for keyboard shortcuts.
- Export a PNG or copy the project's Mermaid diagram as a Markdown code block.

## 0.1.7 — 2026-12-12

- Monitor multiple projects in tabs with independent refresh schedules. Switch between day and night themes.
- Create and connect blocks, drag across date markers and cycle through parallel HEADINGs with H. Detached routes keep their highlighting.

## 0.1.6 — 2026-12-12

- Refresh project history with F5 or opt in to a per-project 3 or 5 minute schedule. Review each source with its own CLI and retain failed batches for retry.
- Read Antigravity CLI summaries alongside desktop search indexes.

## 0.1.5 — 2026-12-12

- Select and move groups without changing routes. Tidy the whole map with A and undo layout edits with Ctrl/Cmd+Z.
- Windows and Linux AppImage check for updates on launch and install on exit. macOS offers a download link.

## 0.1.4 — 2026-12-11

- Incoming routes meet directly at the top center of each shared block. Click the destination block to inspect or disconnect individual routes.

## 0.1.3 — 2026-12-11

- Hold Shift and drag each branch onto a shared destination to join parallel routes. Remove individual incoming links in the drawer or undo with Ctrl/Cmd+Z.
- Replay and export merged routes with their shared descendants.

## 0.1.2 — 2026-12-11

- Drag a block onto another block to connect their routes, or onto a line to insert it. Drag onto empty canvas to adjust its local position.
- Disconnect a block from its parent in the detail panel or by holding the left mouse button and clicking the right. Its descendants stay attached.
- Undo map edits with Ctrl+Z or Cmd+Z. Connection changes are recorded in the project history and replayed on reopen.

## 0.1.1 — 2026-12-11

- macOS Intel (x64) installer alongside Apple Silicon
- MCP tool annotations (read-only vs. append-only) so clients can auto-approve safe calls
- `forkline setup` lets Codex run Forkline's tools without a prompt each time (`default_tools_approval_mode = "approve"`, Forkline server only)
- History matching works through symlinks, junctions and macOS `/private` paths
- `forkline resume` says history is unchecked instead of reporting 0 conversations
- Install from GitHub; release notes with download and unsigned-app instructions
- Verified end-to-end with Codex CLI over MCP

## 0.1.0 — 2026-12-11

First public release.

- Append-only decision log with steps, decision blocks, options and five option states
- CLI: `decide`, `choose`, `revive`, `park`/`reject`/`fail`, `step`, `note`, `edit`, `focus`, `show`, `context`, `parked`, `resume`, `export`, `log`
- MCP server (`forkline mcp`) for Claude Code, Codex, Antigravity, Gemini CLI, Cursor and any MCP client
- `forkline init` writes the agent protocol into CLAUDE.md / AGENTS.md / GEMINI.md and configures git union merge
- Desktop app: live map, roads-not-taken sidebar, timeline replay, search, agent filter, detail drawer with hand-off instructions, PNG export
- Code anchors (`--ref`), inline `title :: details`, long-title hints
- `forkline backfill`: imports decisions from past Claude Code, Codex and Antigravity (experimental) conversations — including sessions run outside the project folder — with original timestamps and source links; per-machine cursors, secret redaction
- `forkline setup`: registers the MCP server with Claude Code, Codex, Gemini CLI / Antigravity and Cursor (backups, `--dry-run`, `--remove`)
- `--at` / `--source` on every write; events replay in the order they happened
- `AGENT_SETUP.md`: instructions an agent can follow end-to-end
- English and Simplified Chinese
