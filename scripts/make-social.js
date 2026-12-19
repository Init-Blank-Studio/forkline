'use strict';
// Renders the 1280×640 GitHub social preview to launch/social-preview.png. Run: npx electron scripts/make-social.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

app.commandLine.appendSwitch('force-device-scale-factor', '2');
const root = path.join(__dirname, '..');
const shotUrl = require('url').pathToFileURL(path.join(root, 'docs', 'screenshot-drawer.png')).href;
const logo = fs.readFileSync(path.join(root, 'docs', 'logo.svg'), 'utf8');

const GRAD = 'background:linear-gradient(100deg,#f4f1ff 0%,#c3b8ff 45%,#7fe8d4 100%);-webkit-background-clip:text;background-clip:text;color:transparent;';
const VARIANTS = {
  a: `font-family:Bahnschrift,"DIN Alternate",sans-serif;font-size:78px;font-weight:600;font-stretch:condensed;letter-spacing:.01em;line-height:1;${GRAD}`,
  b: `font-family:"Cascadia Code","JetBrains Mono",Consolas,monospace;font-size:66px;font-weight:600;letter-spacing:-.04em;line-height:1.05;${GRAD}`,
  c: `font-family:Georgia,"Times New Roman",serif;font-size:76px;font-weight:400;font-style:italic;letter-spacing:-.02em;line-height:1;${GRAD}`
};
const V = process.env.FORKLINE_TITLE || 'c';
const TITLE_CSS = VARIANTS[V] || VARIANTS.a;
const wordmark = `<svg class="wordmark" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 256" role="img" aria-label="Forkline v1.1.0">
  <defs>
    <linearGradient id="wm-grad" gradientUnits="userSpaceOnUse" x1="38" y1="90" x2="722" y2="170">
      <stop offset="0%" stop-color="#f4f1ff"/>
      <stop offset="45%" stop-color="#c3b8ff"/>
      <stop offset="100%" stop-color="#7fe8d4"/>
    </linearGradient>
    <linearGradient id="wm-ver-grad" gradientUnits="userSpaceOnUse" x1="744" y1="146" x2="926" y2="182">
      <stop offset="0%" stop-color="#f4f1ff"/>
      <stop offset="45%" stop-color="#c3b8ff"/>
      <stop offset="100%" stop-color="#7fe8d4"/>
    </linearGradient>
    <mask id="wm-cut-up" maskUnits="userSpaceOnUse" x="0" y="0" width="256" height="256">
      <rect width="256" height="256" fill="white"/>
      <rect x="106" y="89" width="56" height="38" fill="black"/>
    </mask>
    <mask id="wm-cut-lo" maskUnits="userSpaceOnUse" x="0" y="0" width="256" height="256">
      <rect width="256" height="256" fill="white"/>
      <path d="M 111,174 L 145,82" fill="none" stroke="black" stroke-width="38" stroke-linecap="butt"/>
    </mask>
  </defs>
  <g transform="translate(8, 0)">
    <path d="M 88,148 C 64,148 48,158 42,176 C 36,196 46,214 68,214 C 86,214 102,198 111,174 L 145,82 C 154,58 170,42 188,42 C 210,42 220,60 214,80 C 208,98 190,108 164,108"
          fill="none" stroke="url(#wm-grad)" stroke-width="22" stroke-linecap="butt" stroke-linejoin="round" mask="url(#wm-cut-up)"/>
    <path d="M 84,108 H 168" fill="none" stroke="url(#wm-grad)" stroke-width="22" stroke-linecap="butt"/>
    <path d="M 84,148 H 172" fill="none" stroke="url(#wm-grad)" stroke-width="22" stroke-linecap="butt" mask="url(#wm-cut-lo)"/>
  </g>
  <text x="216" y="186" fill="url(#wm-grad)" font-family="Avenir Next, Helvetica Neue, Segoe UI Variable Display, Inter, system-ui, sans-serif" font-size="162" font-weight="600">o<tspan dx="-1">r</tspan><tspan dx="-5">k</tspan><tspan dx="1.5">l</tspan><tspan dx="3">i</tspan><tspan dx="2">n</tspan><tspan dx="-1">e</tspan></text>
  <text x="744" y="186" fill="url(#wm-ver-grad)" font-family="Avenir Next, Helvetica Neue, Segoe UI Variable Display, Inter, system-ui, sans-serif" font-size="64" font-weight="500" letter-spacing="1">v1.1.0</text>
</svg>`;
const inlineF = `<svg class="inline-f" xmlns="http://www.w3.org/2000/svg" viewBox="28 30 200 196" aria-hidden="true">
  <defs>
    <mask id="if-cut-up" maskUnits="userSpaceOnUse" x="0" y="0" width="256" height="256">
      <rect width="256" height="256" fill="white"/>
      <rect x="106" y="89" width="56" height="38" fill="black"/>
    </mask>
    <mask id="if-cut-lo" maskUnits="userSpaceOnUse" x="0" y="0" width="256" height="256">
      <rect width="256" height="256" fill="white"/>
      <path d="M 111,174 L 145,82" fill="none" stroke="black" stroke-width="38" stroke-linecap="butt"/>
    </mask>
  </defs>
  <path d="M 88,148 C 64,148 48,158 42,176 C 36,196 46,214 68,214 C 86,214 102,198 111,174 L 145,82 C 154,58 170,42 188,42 C 210,42 220,60 214,80 C 208,98 190,108 164,108"
        fill="none" stroke="#ffffff" stroke-width="24" stroke-linecap="butt" stroke-linejoin="round" mask="url(#if-cut-up)"/>
  <path d="M 84,108 H 168" fill="none" stroke="#ffffff" stroke-width="24" stroke-linecap="butt"/>
  <path d="M 84,148 H 172" fill="none" stroke="#ffffff" stroke-width="24" stroke-linecap="butt" mask="url(#if-cut-lo)"/>
</svg>`;
const html = `<!doctype html><html><head><style>
html,body{margin:0;width:1280px;height:640px;overflow:hidden;background:#07080c;font-family:"Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;color:#eceef5}
.bg{position:absolute;inset:0;background:radial-gradient(700px 500px at 12% 0%,rgba(123,97,255,.34),transparent 70%),radial-gradient(600px 500px at 100% 100%,rgba(52,211,182,.22),transparent 70%)}
.left{position:absolute;left:72px;top:92px;width:540px}
.head{display:flex;align-items:center;gap:14px}
.logo{width:64px;height:64px;padding:10px;box-sizing:border-box;border-radius:17px;background:linear-gradient(155deg,rgba(24,26,40,.96),rgba(10,12,20,.96));border:1px solid rgba(195,184,255,.28);box-shadow:0 18px 42px -12px rgba(0,0,0,.85),0 0 28px -8px rgba(127,232,212,.28),inset 0 1px 0 rgba(255,255,255,.12)}
.logo svg{display:block;width:100%;height:100%}
.wordmark{display:block;height:112px;width:auto;margin:20px 0 0 -10px}
p{margin:20px 0 0;font-size:26px;line-height:1.38;color:#c9ccd8}
p b{color:#fff}
.inline-f{position:relative;left:1px;display:inline-block;height:1.04em;width:auto;vertical-align:-0.18em;margin-left:-0.02em;margin-right:-0.12em}
.tags{margin-top:34px;display:flex;gap:10px;flex-wrap:wrap}
.tags span{font-size:16px;padding:7px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.04);color:#b2b8c9}
.shot{position:absolute;right:-118px;top:68px;width:760px;border-radius:18px;overflow:hidden;border:1px solid rgba(255,255,255,.12);box-shadow:0 40px 90px -20px #000, 0 0 0 1px rgba(0,0,0,.4);transform:perspective(1600px) rotateY(-9deg)}
.shot img{display:block;width:100%}
</style></head><body><div class="bg"></div>
<div class="left"><div class="head"><div class="logo">${logo}</div></div>${wordmark}
<p>Git tracks what your AI coded.<br><b>${inlineF}orkline tracks the roads it didn't take.</b></p>
<div class="tags"><span>Claude Code</span><span>Codex</span><span>Antigravity</span><span>Cursor</span><span>MCP</span></div></div>
<div class="shot"><img src="${shotUrl}"></div></body></html>`;

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1280, height: 640, useContentSize: true, show: false, frame: false, webPreferences: { offscreen: true } });
  const tmp = path.join(app.getPath('temp'), 'forkline-social.html');
  fs.writeFileSync(tmp, html);
  await win.loadFile(tmp);
  await new Promise((r) => setTimeout(r, 700));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: 1280, height: 640 });
  const out = path.join(root, 'launch', process.env.FORKLINE_TITLE ? `social-preview-${V}.png` : 'social-preview.png');
  const out2x = path.join(root, 'launch', 'social-preview-v1.1.0-2x.png');
  fs.writeFileSync(out2x, img.toPNG());
  fs.writeFileSync(out, img.resize({ width: 1280, height: 640 }).toPNG());
  console.log('wrote', out, 'and', out2x);
  app.quit();
});
