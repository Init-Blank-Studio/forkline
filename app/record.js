'use strict';
/*
 * Dev-only: records the timeline replay to an animated GIF for docs/marketing.
 *   electron . demo-project --record-gif=docs/demo.gif
 * Env: FORKLINE_GIF_WIDTH (default 960), FORKLINE_GIF_FPS (default 10), FORKLINE_GIF_SECONDS (default 19)
 */
const fs = require('fs');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function recordGif(win, out) {
  const { GIFEncoder, quantize, applyPalette } = require('gifenc'); // devDependency
  const width = +(process.env.FORKLINE_GIF_WIDTH || 960);
  const fps = +(process.env.FORKLINE_GIF_FPS || 10);
  const seconds = +(process.env.FORKLINE_GIF_SECONDS || 19);

  await new Promise((r) => win.webContents.once('did-finish-load', r));
  await sleep(2600);
  await win.webContents.executeJavaScript(process.env.FORKLINE_GIF_SCRIPT ||
    "window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }))");
  await sleep(+(process.env.FORKLINE_GIF_LEAD || 900)); // let UI transitions settle before the first frame

  const gif = GIFEncoder();
  const frameMs = 1000 / fps;
  const total = Math.round(seconds * fps);
  let last = null;
  for (let i = 0; i < total; i++) {
    const t0 = Date.now();
    const img = (await win.webContents.capturePage()).resize({ width, quality: 'good' });
    const { width: w, height: h } = img.getSize();
    const bgra = img.toBitmap();
    const rgba = new Uint8Array(bgra.length);
    for (let p = 0; p < bgra.length; p += 4) { rgba[p] = bgra[p + 2]; rgba[p + 1] = bgra[p + 1]; rgba[p + 2] = bgra[p]; rgba[p + 3] = 255; }
    if (process.env.FORKLINE_GIF_PEEK && i === +process.env.FORKLINE_GIF_PEEK) fs.writeFileSync(out + '.peek.png', img.toPNG());
    const palette = quantize(rgba, +(process.env.FORKLINE_GIF_COLORS || 128), { format: 'rgb565' });
    const index = applyPalette(rgba, palette, 'rgb565');
    const hold = i === total - 1 ? 2500 : frameMs;
    gif.writeFrame(index, w, h, { palette, delay: hold, repeat: 0 });
    last = { w, h };
    await sleep(Math.max(0, frameMs - (Date.now() - t0)));
  }
  gif.finish();
  fs.writeFileSync(out, Buffer.from(gif.bytes()));
  return last;
}

module.exports = { recordGif };
