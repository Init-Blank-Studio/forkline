'use strict';
// Renders the 1280×640 GitHub social preview to launch/social-preview.png. Run: npx electron scripts/make-social.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const shotUrl = require('url').pathToFileURL(path.join(root, 'docs', 'screenshot-drawer.png')).href;
const logo = fs.readFileSync(path.join(root, 'docs', 'logo.svg'), 'utf8');

const html = `<!doctype html><html><head><style>
html,body{margin:0;width:1280px;height:640px;overflow:hidden;background:#07080c;font-family:"Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;color:#eceef5}
.bg{position:absolute;inset:0;background:radial-gradient(700px 500px at 12% 0%,rgba(107,84,255,.35),transparent 70%),radial-gradient(600px 500px at 100% 100%,rgba(31,184,160,.22),transparent 70%)}
.left{position:absolute;left:72px;top:86px;width:560px}
.logo{width:76px;height:76px}.logo svg{width:76px;height:76px}
h1{margin:26px 0 0;font-size:64px;font-weight:700;letter-spacing:-.01em}
p{margin:18px 0 0;font-size:26px;line-height:1.35;color:#c9ccd8}
p b{color:#fff}
.tags{margin-top:36px;display:flex;gap:10px;flex-wrap:wrap}
.tags span{font-size:17px;padding:7px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.04);color:#a4a9b9}
.shot{position:absolute;right:-120px;top:70px;width:760px;border-radius:18px;overflow:hidden;border:1px solid rgba(255,255,255,.12);box-shadow:0 40px 90px -20px #000, 0 0 0 1px rgba(0,0,0,.4);transform:perspective(1600px) rotateY(-9deg)}
.shot img{display:block;width:100%}
</style></head><body><div class="bg"></div>
<div class="left"><div class="logo">${logo}</div><h1>Forkline</h1>
<p>Git tracks what your AI coded.<br><b>Forkline tracks the roads it didn't take.</b></p>
<div class="tags"><span>Claude Code</span><span>Codex</span><span>Antigravity</span><span>MCP</span></div></div>
<div class="shot"><img src="${shotUrl}"></div></body></html>`;

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1280, height: 640, useContentSize: true, show: false, frame: false, webPreferences: { offscreen: true } });
  const tmp = path.join(app.getPath('temp'), 'forkline-social.html');
  fs.writeFileSync(tmp, html);
  await win.loadFile(tmp);
  await new Promise((r) => setTimeout(r, 600));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: 1280, height: 640 });
  const out = path.join(root, 'launch', 'social-preview.png');
  fs.writeFileSync(out, img.resize({ width: 1280, height: 640 }).toPNG());
  console.log('wrote', out);
  app.quit();
});
