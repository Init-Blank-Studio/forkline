'use strict';
/*
 * Minimal MCP server (JSON-RPC 2.0 over newline-delimited stdio). No dependencies.
 * Exposes the same commands as the CLI so any MCP-capable agent can record and read decisions.
 */
const path = require('path');
const readline = require('readline');
const Store = require('./store');
const { commands } = require('./commands');
const pkg = require('../package.json');

const SUPPORTED = ['2025-06-18', '2025-03-26', '2024-11-05'];

const dirProp = { dir: { type: 'string', description: 'Project directory (defaults to the server working directory; parents are searched for .forkline/).' } };
const why = { why: { type: 'string', description: 'Why — the reasoning future readers need.' } };
const hist = {
  at: { type: 'string', description: 'Only when recording something that happened earlier (backfill): the original time, ISO 8601.' },
  source: { type: 'string', description: 'Only for backfill: where it came from, e.g. "claude:2b34ba44#57".' }
};
const refs = { refs: { type: 'array', items: { type: 'string' }, description: 'Optional code anchors: file paths, commit hashes or URLs.' } };

const TOOLS = [
  {
    name: 'forkline_decide',
    description: 'Record a decision fork the moment you present two or more options — never defer to the end of a long task. Each option needs enough detail that another agent could later pick that route up from this record alone.',
    inputSchema: {
      type: 'object', required: ['question', 'options'],
      properties: Object.assign({
        question: { type: 'string', description: 'The question being decided.' },
        options: {
          type: 'array', minItems: 1, description: 'The candidate options.',
          items: { type: 'object', required: ['title'], properties: {
            key: { type: 'string', description: 'Optional letter (A, B, …).' },
            title: { type: 'string' },
            detail: { type: 'string', description: 'Key points and trade-offs.' }
          } }
        },
        context: { type: 'string', description: 'Background / constraints.' },
        after: { type: 'string', description: 'Parent ID this decision follows. Always pass this explicitly when multiple parallel branches exist or when switching between routes in the same session (defaults to this agent’s active branch tip or focused node).' }
      }, refs, hist, dirProp)
    },
    run: (root, agent, a) => commands.decide(root, agent, a)
  },
  {
    name: 'forkline_option',
    description: 'Add a new option to an existing decision (e.g. "D1").',
    inputSchema: {
      type: 'object', required: ['id', 'title'],
      properties: Object.assign({
        id: { type: 'string', description: 'Decision ID (e.g. "D1").' },
        title: { type: 'string', description: 'Short option title.' },
        detail: { type: 'string', description: 'Key points and trade-offs.' },
        key: { type: 'string', description: 'Optional letter (C, D, …).' }
      }, dirProp)
    },
    run: (root, agent, a) => commands.option(root, agent, { id: a.id, option: { key: a.key, title: a.title, detail: a.detail } })
  },
  {
    name: 'forkline_choose',
    description: 'Choose an option (e.g. "D3.B"). Other undecided options become parked. Also use this to go back to a parked or failed route.',
    inputSchema: { type: 'object', required: ['id'], properties: Object.assign({ id: { type: 'string' } }, why, refs, hist, dirProp) },
    run: (root, agent, a) => commands.choose(root, agent, a)
  },
  {
    name: 'forkline_set_status',
    description: 'Set the status of an option (parked | rejected | failed | chosen) or a step (active | done | failed | blocked). Use "failed" when a route was tried and does not work. Optional "revisit" records when a parked/failed option should be reconsidered.',
    inputSchema: {
      type: 'object', required: ['id', 'status'],
      properties: Object.assign({
        id: { type: 'string' },
        status: { type: 'string', enum: ['parked', 'rejected', 'failed', 'chosen', 'active', 'done', 'blocked'] },
        revisit: { type: 'string', description: 'Optional condition for revisiting a parked or failed option (e.g. "when lib X ships streaming").' }
      }, why, refs, hist, dirProp)
    },
    run: (root, agent, a) => commands.status(root, agent, a)
  },
  {
    name: 'forkline_step',
    description: 'Record a meaningful step inline as it completes (not trivial actions, and never wait until the end of a long task). Always pass "after" when multiple parallel branches exist or when switching between routes.',
    inputSchema: {
      type: 'object', required: ['title'],
      properties: Object.assign({
        title: { type: 'string' }, detail: { type: 'string', description: 'Key files / findings.' },
        status: { type: 'string', enum: ['active', 'done', 'failed', 'blocked'] },
        after: { type: 'string', description: 'Parent node ID on the target branch (or "root"). Always pass when working across parallel branches.' }
      }, refs, hist, dirProp)
    },
    run: (root, agent, a) => commands.step(root, agent, a)
  },
  {
    name: 'forkline_relink',
    description: 'Re-attach a step or decision to a different parent branch (or "root" to detach). Use if a node landed on the wrong branch or when merging branches.',
    inputSchema: {
      type: 'object', required: ['target', 'after'],
      properties: Object.assign({
        target: { type: 'string', description: 'Step or decision ID to move (e.g. "S12").' },
        after: { description: 'Parent node ID (string), comma-separated IDs, array of IDs to merge, or "root" to detach.' }
      }, dirProp)
    },
    run: (root, agent, a) => commands.relink(root, agent, a)
  },
  {
    name: 'forkline_note',
    description: 'Attach a finding or gotcha to any node.',
    inputSchema: { type: 'object', required: ['id', 'text'], properties: Object.assign({ id: { type: 'string' }, text: { type: 'string' } }, refs, hist, dirProp) },
    run: (root, agent, a) => commands.note(root, agent, a)
  },
  {
    name: 'forkline_resume',
    description: 'Call this FIRST after a compact or at session start: one compact screen with the current route, open decisions, recent pitfalls and every parked alternative.',
    inputSchema: { type: 'object', properties: Object.assign({}, dirProp) },
    run: (root) => commands.resume(root)
  },
  {
    name: 'forkline_show',
    description: 'The whole decision lineage as a text tree. Call at session start, after a compact, or when the user mentions a Forkline ID.',
    inputSchema: { type: 'object', properties: Object.assign({}, dirProp) },
    run: (root, agent) => commands.show(root, agent, {})
  },
  {
    name: 'forkline_context',
    description: 'Full context for one node: lineage, details, rationale, sibling options and notes. Defaults to the focused node.',
    inputSchema: { type: 'object', properties: Object.assign({ id: { type: 'string' } }, dirProp) },
    run: (root, agent, a) => commands.context(root, agent, a)
  },
  {
    name: 'forkline_parked',
    description: 'Every road not taken: parked and failed options you can go back to.',
    inputSchema: { type: 'object', properties: Object.assign({}, dirProp) },
    run: (root) => commands.parked(root)
  },
  {
    name: 'forkline_backfill',
    description: 'Import decisions from earlier Claude Code / Codex / Antigravity conversations about this project. Call with no arguments to get the next batch of excerpts, record the decisions you find (with "at" and "source"), then call again with "ack" set to the token from the batch. Repeat until nothing is left.',
    inputSchema: {
      type: 'object',
      properties: Object.assign({
        ack: { type: 'string', description: 'Token from the previous batch, after its decisions were recorded.' },
        status: { type: 'boolean', description: 'Only report how much history is left.' },
        budget: { type: 'number', description: 'Approximate characters per batch (default 12000).' },
        sources: { type: 'string', description: 'Comma-separated subset: claude,codex,antigravity.' },
        recent: { type: 'boolean', description: 'Scan newest conversations first for fast catch-up.' },
        since: { type: 'string', description: 'Only include messages after ISO date or relative duration like "24h", "7d", "30d".' },
        alias: { type: 'string', description: 'Link an extra folder path (e.g. a scattered folder or default agent directory) so its conversations are included in this project.' }
      }, dirProp)
    },
    run: (root, agent, a) => commands.backfill(root, agent, a)
  },
  {
    name: 'forkline_export_mermaid',
    description: 'The decision lineage as a Mermaid flowchart (for PR descriptions, issues and docs).',
    inputSchema: { type: 'object', properties: Object.assign({ markdown: { type: 'boolean', description: 'Wrap in a ```mermaid fence.' } }, dirProp) },
    run: (root, agent, a) => commands.export(root, agent, a)
  }
];

// MCP tool annotations let clients auto-approve safe calls: reads never change anything,
// writes only ever append to the project's own log (never destructive, never touch the outside world).
const READ_ONLY = new Set(['forkline_resume', 'forkline_show', 'forkline_context', 'forkline_parked', 'forkline_export_mermaid']);
function annotate(name) {
  const title = name.replace(/^forkline_/, 'Forkline: ').replace(/_/g, ' ');
  if (READ_ONLY.has(name)) return { title, readOnlyHint: true, openWorldHint: false };
  return { title, readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
}

function normalizeAgent(name) {
  const n = String(name || '').toLowerCase();
  if (!n) return 'unknown';
  for (const k of ['claude', 'codex', 'antigravity', 'gemini', 'cursor', 'copilot', 'windsurf']) if (n.includes(k)) return k;
  return n.replace(/[^a-z0-9._-]+/g, '-').slice(0, 32) || 'unknown';
}

function serve({ agent, dir, input = process.stdin, output = process.stdout } = {}) {
  let clientAgent = agent ? normalizeAgent(agent) : null;
  const send = (msg) => output.write(JSON.stringify(msg) + '\n');
  const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
  const error = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });

  const handle = (msg) => {
    const { id, method, params = {} } = msg;
    const isRequest = id !== undefined && id !== null;
    switch (method) {
      case 'initialize': {
        if (!clientAgent) clientAgent = normalizeAgent(params.clientInfo && params.clientInfo.name);
        const v = SUPPORTED.includes(params.protocolVersion) ? params.protocolVersion : SUPPORTED[0];
        return reply(id, {
          protocolVersion: v,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'forkline', title: 'Forkline', version: pkg.version },
          instructions: 'Forkline keeps every decision fork in this project. Record inline as work happens — NEVER wait until the end of a long task. Call forkline_decide immediately when presenting 2+ options, forkline_choose/forkline_set_status immediately whenever you or the user pick or pivot a route, and forkline_step at meaningful milestones. When multiple parallel branches exist or you switch between routes A and B in one session, ALWAYS check active branch tips in forkline_resume and pass "after" explicitly (use forkline_relink if misplaced). After any compact, call forkline_resume first (and forkline_backfill with recent=true if recent pre-compact work was missed).'
        });
      }
      case 'ping': return isRequest && reply(id, {});
      case 'tools/list':
        return reply(id, { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema, annotations: annotate(name) })) });
      case 'tools/call': {
        const tool = TOOLS.find((x) => x.name === params.name);
        if (!tool) return error(id, -32602, `Unknown tool: ${params.name}`);
        const args = params.arguments || {};
        const root = Store.findRoot(path.resolve(args.dir || dir || process.cwd()));
        if (!root) return reply(id, { isError: true, content: [{ type: 'text', text: 'No .forkline/ found in this directory or its parents. Run `forkline init` in the project first, or pass "dir".' }] });
        try {
          return reply(id, { content: [{ type: 'text', text: tool.run(root, clientAgent || 'unknown', args) }] });
        } catch (e) {
          return reply(id, { isError: true, content: [{ type: 'text', text: e.message }] });
        }
      }
      default:
        if (method && method.startsWith('notifications/')) return; // initialized, cancelled, …
        if (isRequest) error(id, -32601, `Method not found: ${method}`);
    }
  };

  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch (_) { return error(null, -32700, 'Parse error'); }
    for (const m of Array.isArray(msg) ? msg : [msg]) {
      try { handle(m); } catch (e) { if (m && m.id != null) error(m.id, -32603, e.message); }
    }
  });
  return rl;
}

module.exports = { serve, TOOLS, normalizeAgent };
