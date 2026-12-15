'use strict';
const { app, BrowserWindow, clipboard, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const out = path.resolve('launch/v100-verify');
fs.mkdirSync(out, { recursive: true });
const home = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'forkline-intro-'));
app.setPath('userData', home);
process.env.FORKLINE_HOME = home;
delete process.env.FORKLINE_LANG;
process.env.FORKLINE_SHOT_DELAY = '90000';
process.argv.splice(2, Infinity, '--screenshot=' + path.join(home, 'timeout.png'));
let copied = '';
clipboard.writeText = text => { copied = text; };
dialog.showSaveDialog = async () => ({ filePath: path.join(home, 'export.png') });
require('../app/main');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
app.whenReady().then(async () => {
  const wc = BrowserWindow.getAllWindows()[0].webContents;
  const js = code => wc.executeJavaScript(code);
  const shot = async name => {
    await wait(350);
    fs.writeFileSync(path.join(out, name + '.png'), (await wc.capturePage()).resize({ width: 1080 }).toPNG());
  };
  const click = async selector => {
    const point = selector ? await js('(()=>{const r=document.querySelector('+JSON.stringify(selector)+').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()') : { x: 45, y: 120 };
    for (const type of ['mousePressed', 'mouseReleased']) await wc.debugger.sendCommand('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
    await wait(180);
  };
  const key = async key => {
    for (const type of ['keyDown','keyUp']) await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type, key, windowsVirtualKeyCode: key==='Escape'?27:key===' '?32:191 });
    await wait(150);
  };
  try {
    await wait(1250);
    wc.debugger.attach();
    assert.ok(await js("$('#firstLanguage').open && $('#firstLanguage div').children.length===8"));
    await shot('first');
    await click('#firstLanguage [lang=en]');
    for (let i=0;i<6;i++) {
      assert.ok(await js("$('#shortcuts').open && $('#tour img').naturalWidth===480"));
      await shot('guide-'+i);
      await click('#nextStep');
    }
    assert.equal(await js("$('#shortcuts').open"),false);
    wc.reload();
    await wait(1250);
    assert.ok(await js("!$('#firstLanguage').open && !$('#shortcuts').open && I.getLang()==='en'"));
    assert.equal(await js("api.openDemo('../other')"), null);
    await shot('welcome-night');
    for (const lang of ['de','ja','es','fr','ko','ru','en']) {
      await click('#btnLang');
      if (lang === 'de') await shot('languages');
      await click('#languageMenu [lang=' + lang + ']');
      assert.equal(await js('I.getLang()'), lang);
      assert.equal(JSON.parse(fs.readFileSync(path.join(home,'prefs.json'))).lang, lang);
      assert.ok(await js("$('#btnDemo').textContent===t('ui.demo') && $('#btnDemo').scrollWidth <= $('#btnDemo').clientWidth"));
      if (lang !== 'en') await shot('welcome-' + lang);
    }
    await click('#btnHelp');
    await shot('keys-night');
    await key('Escape');
    assert.equal(await js("$('#shortcuts').open"), false);
    await click('#btnLang');
    await click('#languageMenu [lang=zh]');
    await click('#btnTheme');
    await shot('welcome-day');
    await key('?');
    assert.equal(await js("$('#shortcuts').open"), true);
    await shot('keys-day');
    await click(null);
    assert.equal(await js("$('#shortcuts').open"), false);
    await click('#btnDemo');
    await wait(2100);
    assert.ok(await js("st.root.endsWith('demo-zh') && st.model.nodes.size>10"));
    assert.equal(fs.existsSync(path.join(home,'recent.json')), false);
    await shot('demo');
    for (const lang of ['de','ja','es','fr','ko','ru','zh']) {
      await click('#btnLang');
      await click('#languageMenu [lang=' + lang + ']');
      assert.equal(await js("st.model.nodes.get('S1').title"), require('../lib/demo').events(lang)[1].title);
      assert.ok(await js("Array.from(document.querySelectorAll('.stat, .workspaceTools, .actions')).every(e=>e.scrollWidth<=e.clientWidth+1)"), lang);
      if (lang === 'de') await shot('map-de');
    }
    await click('[data-id="S3"]');
    assert.equal(await js('st.sel'), 'S3');
    await wait(750);
    await click('[data-act="copy"]');
    assert.match(copied, /S3/);
    await key('Escape');
    await js('document.activeElement.blur()');
    await key(' ');
    assert.ok(await js('!!st.playing'));
    await key(' ');
    await js('returnToCurrent()');
    await wait(1050);
    await click('#btnExport');
    assert.ok(await js("$('#exportMenu').matches(':popover-open')"));
    await shot('export');
    await click('#copyMermaid');
    assert.ok(copied.startsWith('```mermaid\nflowchart TD') && copied.endsWith('```'));
    assert.equal(await js("api.exportMermaid('wrong')"), false);
    await click('#btnExport');
    await click('#exportPng');
    await wait(650);
    assert.ok(fs.statSync(path.join(home,'export.png')).size>1000);
    const empty = path.join(home,'blank');
    require('../lib/store').init(empty, 'Test', 'human');
    await js('openDir('+JSON.stringify(empty)+')');
    await wait(900);
    await shot('blank');
    await click('#copySetup');
    assert.match(copied,/请按 .*AGENT_SETUP.md/);
    await click('#btnLang');
    await click('#languageMenu [lang=en]');
    await click('#copySetup');
    assert.match(copied,/Set up .*AGENT_SETUP.md/);
    await click('#search');
    await key('?');
    assert.equal(await js("$('#shortcuts').open"),false);
    console.log('PASS welcome, demo, replay, shortcuts, export, setup prompts');
    app.exit(0);
  } catch (e) { console.error(e); await shot('failure'); app.exit(1); }
});
