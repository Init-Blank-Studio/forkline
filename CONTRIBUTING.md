# Contributing

Thanks for helping! Forkline is small on purpose: a zero-dependency CLI/MCP server and a vanilla-JS Electron app.

## Setup

```bash
npm install
npm test          # model, CLI, concurrency and MCP tests (node:test)
npm run demo      # sample project in the desktop app
```

## Layout

| path | what |
|---|---|
| `lib/model.js` | pure reducer — event log → state (shared by Node and the renderer) |
| `lib/store.js` | file I/O, locking, init |
| `lib/commands.js` | every command, used by both the CLI and MCP |
| `lib/mcp.js` | MCP server (JSON-RPC over stdio, no SDK) |
| `lib/i18n.js` | English + 简体中文 strings |
| `bin/forkline.js` | CLI argument parsing |
| `app/` | Electron main, preload (sandboxed) and renderer |

## Guidelines

- Keep the CLI dependency-free; it runs inside agents' tool calls.
- The log format is append-only and forward-compatible: new fields are fine, changing the meaning of old ones is not (see `docs/PROTOCOL.md`).
- Every user-visible string goes through `lib/i18n.js` in both languages.
- Add a test for behaviour changes.
