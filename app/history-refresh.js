'use strict';
const { dialog } = require('electron');
const { sources, refresh } = require('../lib/refresh');
const key = root => require('crypto').createHash('sha256').update(root).digest('hex');

function attach(win, root, readJSON, writeJSON) {
  const file = 'refresh-' + key(root) + '.json';
  let minutes = readJSON(file, {}).minutes;
  if (![3, 5].includes(minutes)) minutes = 0;
  let timer, job, closed = false, choosing = false;
  function send(status) {
    if (!closed && !win.isDestroyed()) win.webContents.send('refresh-state', { root, minutes, ...status });
  }
  function schedule(delay = minutes * 60000) {
    clearTimeout(timer);
    if (!closed && minutes) timer = setTimeout(() => run(false), delay);
  }
  async function run(manual) {
    if (closed || job || choosing) return;
    clearTimeout(timer);
    job = new AbortController();
    const results = {};
    send({ busy: true });
    try {
      for (const source of sources) {
        if (closed || job.signal.aborted) break;
        try { results[source] = await refresh(root, source, job.signal); }
        catch (e) { results[source] = { error: ['login', 'missing', 'sqlite'].includes(e.message) ? e.message : 'failed' }; }
      }
      send({ busy: false, manual, results });
    } finally { job = null; schedule(); }
  }
  async function request(settings, zh) {
    if (closed || choosing) return;
    if (minutes && !settings) return run(true);
    choosing = true;
    clearTimeout(timer);
    try {
      const { response } = await dialog.showMessageBox(win, {
        type: 'question',
        message: zh ? '刷新此项目的历史记录' : 'Refresh this project’s history',
        detail: root + '\n\n' + (zh
          ? '将未审阅的项目对话摘录和同来源的近期节点标题分别交给本机 Claude Code、Codex、Antigravity 归纳。会使用对应账号额度，生成的节点写入项目记录。仅打开此项目时自动刷新。'
          : 'Send unreviewed excerpts and recent titles to their respective Claude Code, Codex or Antigravity CLI. Uses account quota and saves generated nodes in the project log. Runs only while this project is open.'),
        buttons: zh ? ['每 5 分钟', '每 3 分钟', minutes ? '关闭自动刷新' : '仅刷新一次', '取消']
          : ['Every 5 min', 'Every 3 min', minutes ? 'Turn off' : 'Refresh once', 'Cancel'],
        cancelId: 3, defaultId: 0, noLink: true
      });
      if (closed || response === 3) return;
      const stop = minutes && response === 2;
      minutes = [5, 3, 0][response];
      writeJSON(file, { minutes });
      if (stop) { job?.abort(); send({ busy: false }); return; }
      choosing = false;
      await run(true);
    } finally { choosing = false; if (!job) schedule(); }
  }
  schedule(3500);
  return { request, get minutes() { return minutes; }, close() { closed = true; clearTimeout(timer); job?.abort(); } };
}
module.exports = { attach };
