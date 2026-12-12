'use strict';
// Render the vector master at its native resolution: npx electron scripts/make-icon.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.whenReady().then(async () => {
  const svg = fs.readFileSync(path.join(__dirname, '../docs/logo.svg'), 'utf8');
  const win = new BrowserWindow({ width: 1024, height: 1024, useContentSize: true,
    show: false, frame: false, transparent: true, webPreferences: { offscreen: true } });
  const html = '<style>*{margin:0}svg{display:block;width:1024px;height:1024px}</style>' + svg;
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  await new Promise(resolve => setTimeout(resolve, 400));
  const image = await win.webContents.capturePage();
  fs.writeFileSync(path.join(__dirname, '../build/icon.png'), image.toPNG());
  app.quit();
}).catch(error => { console.error(error); app.exit(1); });
