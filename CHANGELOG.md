# Changelog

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
