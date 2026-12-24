'use strict';
const { dialog } = require('electron');
const { sources, refresh } = require('../lib/refresh');
const key = root => require('crypto').createHash('sha256').update(root).digest('hex');

function attach(win, root, readJSON, writeJSON) {
  const file = 'refresh-' + key(root) + '.json';
  let minutes = readJSON(file, {}).minutes;
  if (![3, 5].includes(minutes)) minutes = 0;
  let timer, job, closed = false, choosing = false, wasCanceled = false;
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
    const controller = new AbortController();
    job = controller;
    wasCanceled = false;
    const results = {};
    const progress = Object.fromEntries(sources.map(s => [s, { phase: 'scan' }]));
    send({ busy: true, sources: { ...progress } });
    try {
      await Promise.all(sources.map(async (source) => {
        if (closed || controller.signal.aborted) return;
        try {
          results[source] = await refresh(root, source, controller.signal, undefined, undefined, (p) => {
            if (closed || controller.signal.aborted) return;
            progress[source] = { ...progress[source], ...p };
            send({ busy: true, sources: { ...progress } });
          });
        } catch (e) {
          if (controller.signal.aborted) return;
          const error = ['login', 'missing', 'sqlite'].includes(e.message) ? e.message : 'failed';
          results[source] = { error };
          progress[source] = { phase: 'error', error };
          send({ busy: true, sources: { ...progress } });
        }
      }));
      if (!wasCanceled) send({ busy: false, manual, results, sources: { ...progress } });
    } finally {
      if (job === controller) job = null;
      schedule();
    }
  }
  function cancel() {
    if (!job || wasCanceled) return;
    wasCanceled = true;
    job.abort();
    send({ busy: false, canceled: true });
  }
  async function request(settings, lang) {
    const t = (key, vars) => require('../lib/i18n').translate(lang, key, vars);
    if (closed || choosing) return;
    if (minutes && !settings) return run(true);
    choosing = true;
    clearTimeout(timer);
    try {
      const { response } = await dialog.showMessageBox(win, {
        type: 'question',
        message: t('refresh.title'),
        detail: root + '\n\n' + t('refresh.consent'),
        buttons: [t('refresh.interval', { n: 5 }), t('refresh.interval', { n: 3 }),
          t(minutes ? 'refresh.stop' : 'refresh.once'), t('ui.cancelBlock')],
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
  return { request, cancel, get minutes() { return minutes; }, close() { closed = true; clearTimeout(timer); job?.abort(); } };
}
module.exports = { attach };
