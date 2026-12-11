'use strict';
// Renders the Forkline mark to build/icon.png (1024²). Run: npx electron scripts/make-icon.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#171a26"/><stop offset="1" stop-color="#07080c"/></linearGradient>
    <radialGradient id="glow" cx=".5" cy=".38" r=".6"><stop offset="0" stop-color="#6b54ff" stop-opacity=".45"/><stop offset="1" stop-color="#6b54ff" stop-opacity="0"/></radialGradient>
    <linearGradient id="mk" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b4a8ff"/><stop offset="1" stop-color="#5fe0c8"/></linearGradient>
  </defs>
  <rect x="64" y="64" width="896" height="896" rx="208" fill="url(#bg)"/>
  <rect x="64" y="64" width="896" height="896" rx="208" fill="url(#glow)"/>
  <rect x="65" y="65" width="894" height="894" rx="207" fill="none" stroke="#ffffff" stroke-opacity=".08" stroke-width="2"/>
  <g transform="translate(192 176) scale(20)">
    <path d="M16 28V17M16 17C16 11 8 11 8 5M16 17C16 11 24 11 24 5M16 17V5" fill="none" stroke="url(#mk)" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="16" cy="28" r="2.5" fill="#5fe0c8"/><circle cx="8" cy="5" r="2.1" fill="#b4a8ff"/>
    <circle cx="24" cy="5" r="2.1" fill="#b4a8ff" opacity=".45"/><circle cx="16" cy="5" r="2.1" fill="#b4a8ff" opacity=".45"/>
  </g>
</svg>`;

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 800, height: 800, useContentSize: true, show: false, frame: false, transparent: true, backgroundColor: '#00000000', webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<html><head><style>html,body{margin:0;width:800px;height:800px;overflow:hidden;background:transparent}svg{display:block;width:800px;height:800px}</style></head><body>${svg}</body></html>`));
  await new Promise((r) => setTimeout(r, 400));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: 800, height: 800 });
  const out = path.join(__dirname, '..', 'build', 'icon.png');
  fs.writeFileSync(out, img.resize({ width: 1024, height: 1024 }).toPNG());
  fs.writeFileSync(path.join(__dirname, '..', 'docs', 'logo.svg'), svg);
  console.log('wrote', out);
  app.quit();
});
