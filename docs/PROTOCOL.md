# Forkline event log — format v1

Everything Forkline knows lives in `<project>/.forkline/events.jsonl`: UTF-8, one JSON object per line, **append-only**.
The state at any moment is the result of replaying the first *N* lines in order. Tools that want to integrate
can read the file directly, or call `forkline show --json`.

## Common fields

| field | type | meaning |
|---|---|---|
| `v` | number | format version (`1`) |
| `seq` | number | position in the log. Readers renumber on load (duplicates after a git union-merge are repaired by file order). |
| `ts` | string | ISO-8601 timestamp |
| `agent` | string | who wrote it: `claude`, `codex`, `antigravity`, `human`, … |
| `op` | string | one of the operations below |
| `refs` | string[] | optional code anchors (file paths, commit hashes, URLs) — accepted on `decide`, `step`, `choose`, `status`, `note` |
| `at` | string | optional: when it *happened*, if earlier than `ts` (imported history). Readers replay events ordered by `at ?? ts`, never before the nodes they reference. |
| `source` | string | optional: where an imported event came from, e.g. `claude:2b34ba44#57` (agent, session, message index) |

## Operations

| op | fields | effect |
|---|---|---|
| `init` | `name` | names the project |
| `decide` | `id` (`D<n>`), `title`, `context`, `after`, `options[] {key, title, detail, status?}` | creates a decision block; options get ids `D<n>.<key>` |
| `option` | `id` (decision), `key`, `title`, `detail` | adds an option to an existing decision |
| `choose` | `target` (option id), `why` | option → `chosen`; undecided/previously chosen siblings → `parked`; HEAD moves here |
| `status` | `target`, `status`, `why`, `revisit?` | options: `parked · rejected · failed · chosen`; steps: `active · done · blocked · failed`. Multiple distinct `why` values for the same status are preserved side by side; optional `revisit` records when to reconsider a parked/failed option. |
| `relink` | `links[] {target, from, after}` | atomically updates parent links (joins, inserts, disconnects) without forming cycles |
| `step` | `id` (`S<n>`), `title`, `detail`, `after`, `status` | creates a step in the chain; HEAD moves here |
| `note` | `target`, `text` | attaches a note |
| `edit` | `target`, `title?`, `detail?` | corrects text |
| `focus` | `target` | moves HEAD without changing anything else |

`after` is the id the node follows (a step, an option, or a decision). Omitted → the node becomes a root.
Unknown ops and invalid targets are ignored by readers, so the format can grow without breaking old versions.

## Example

```json
{"v":1,"seq":1,"ts":"2026-12-01T09:12:00Z","agent":"human","op":"init","name":"Canvasly"}
{"v":1,"seq":2,"ts":"2026-12-01T11:20:00Z","agent":"claude","op":"decide","id":"D1","title":"Real-time sync","context":"offline + auto merge","after":null,"options":[{"key":"A","title":"CRDT (Yjs)","detail":"…"},{"key":"B","title":"OT service","detail":"…"}]}
{"v":1,"seq":3,"ts":"2026-12-01T12:02:00Z","agent":"human","op":"choose","target":"D1.A","why":"validate fast"}
{"v":1,"seq":4,"ts":"2026-12-03T15:40:00Z","agent":"claude","op":"status","target":"D1.A","status":"failed","why":"3.2GB RAM on 50MB docs","refs":["bench/large-doc.md"]}
{"v":1,"seq":5,"ts":"2026-12-03T16:10:00Z","agent":"human","op":"choose","target":"D1.B","why":"server-authoritative"}
```

## Concurrency and git

- Writers take `.forkline/.lock` (exclusive create, stale after 10 s), re-read the log, allocate ids, append one line, release.
- `forkline init` writes `.forkline/.gitattributes` with `events.jsonl merge=union`, so appends on two branches merge without conflicts.
- Two branches that each create a new decision may allocate the same id (e.g. both `D4`). Readers keep the first and ignore the second creation; rename one with `edit` or re-record it after merging.
