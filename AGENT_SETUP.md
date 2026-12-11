# Forkline — setup instructions for AI agents

> **If you are an AI coding agent** (Claude Code, Codex, Antigravity, Gemini CLI, Cursor, …) and a user gave you this
> repository, follow these steps. Run the commands yourself; tell the user what you did at the end.
> 你是 AI 编程智能体的话：按下面的步骤自己执行，最后向用户汇报。用用户的语言汇报。

Forkline keeps a map of every decision fork in a project (options proposed, chosen, parked, failed) so that nothing is
lost across compacts, sessions and agents. Data lives only in the project's `.forkline/` folder.

## 1. Install the CLI (once per machine)

```bash
npm install -g forkline
```

If the package is not on npm yet, install from GitHub instead:

```bash
npm install -g github:Init-Blank-Studio/forkline
```

Check: `forkline --version` prints a version. Requires Node.js 18+ (Antigravity history import needs Node 22.5+).

## 2. Register the MCP server with every agent on this machine (once per machine)

```bash
forkline setup --dry-run   # show what would change
forkline setup             # do it — backs up every config file it touches (*.forkline-backup)
```

It configures whichever of these exist: Claude Code (`claude mcp`), Codex (`~/.codex/config.toml`),
Gemini CLI / Antigravity (`~/.gemini/settings.json`), Cursor (`~/.cursor/mcp.json`).
The MCP tools only appear after the agent restarts — **until then, use the `forkline` shell commands**; they do the same thing.
Tell the user to restart their agents when you are done.

## 3. Set up the project (once per project)

Run in the project root. Use `--lang zh` if the user writes in Chinese, otherwise `--lang en`:

```bash
forkline init --lang en
```

This creates `.forkline/` and adds the Forkline protocol to `CLAUDE.md` and `AGENTS.md` (`--all` also writes `GEMINI.md`),
so every agent that works here later knows when to record decisions. Existing content in those files is kept.

## 4. Import past conversations (once per project, then whenever `resume` asks)

```bash
forkline backfill --status
```

If it reports conversations, and there are more than ~10, ask the user whether to import all of them, only recent ones
(`--since 2026-11-01`), or skip (`forkline backfill --skip`). Then loop:

1. `forkline backfill` — prints a batch of excerpts from earlier Claude Code / Codex / Antigravity conversations about this project.
2. Record every real decision in it — use the time and source shown on each line:
   ```bash
   forkline decide "<question> :: <context>" -o "A: <option> :: <trade-offs>" -o "B: …" --at "<time>" --source <source#n>
   forkline choose D1.A --why "<reason>" --at "<time>" --source <source#n>
   forkline fail D1.A --why "<what went wrong>" --at "<time>" --source <source#n>
   forkline step "<milestone> :: <details>" --status done --at "<time>" --source <source#n>
   ```
   Skip chit-chat and routine work. Check `forkline show` to avoid duplicates. Keep titles short.
3. Run the `forkline backfill --ack "…"` command printed at the end of the batch.
4. Repeat until it says nothing is left.

If the project used to live at another path (moved folder, old junction), add it first: `forkline backfill --alias "<old path>"`.

## 5. Show the user

```bash
forkline resume      # one-screen summary of the route, open forks, pitfalls and roads not taken
forkline ui          # opens the desktop map (downloads Electron via npx on first run)
```

## Day-to-day (already in CLAUDE.md / AGENTS.md after `init`)

- Presenting ≥2 options → `forkline decide …` · a choice is made → `forkline choose …`
- A route fails → `forkline fail …`, then `forkline parked` · going back → `forkline revive …`
- After a compact or at session start → `forkline resume`
