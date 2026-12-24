'use strict';
// Run separately from Electron so reading large transcripts never blocks the window.
const H = require('./history');
const [root, source] = process.argv.slice(2);
if (source === 'antigravity') {
  const fs = require('fs'), path = require('path');
  for (const folder of ['antigravity', 'antigravity-cli']) {
    const file = path.join(process.env.FORKLINE_HOME || require('os').homedir(), '.gemini', folder, 'conversation_summaries.db');
    if (fs.existsSync(file)) {
      const db = H.sources.antigravity.db(folder);
      if (!db) throw Error('SQLite unavailable');
      db.close();
    }
  }
}
const fastPending = H.pending(root, { only: [source], scan: false });
const order = fastPending.sessions.length > 3 ? 'newest' : 'oldest';
const { sections, token, remaining } = H.nextBatch(root, { only: [source], projectOnly: true, budget: 12000, order });
const items = sections.flatMap(({ session, items }) => items.map(item => ({
  ...item, summary: !!session.summary, source: source + ':' + H.shortId(session.id) + '#' + item.index
    + (session.summary ? '-' + session.stat.mtime : '')
})));
process.stdout.write(JSON.stringify({ items, token, remaining, totalPending: fastPending.sessions.length }));
