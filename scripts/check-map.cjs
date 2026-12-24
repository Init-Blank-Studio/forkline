const { app, BrowserWindow } = require('electron');
const Store = require('../lib/store');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'forkline-map-'));
const root = path.join(dir, 'project');
fs.mkdirSync(root);
app.setPath('userData', dir);
process.env.FORKLINE_LANG = 'en';
process.argv.splice(2, process.argv.length, root, '--screenshot=' + path.join(dir, 'map.png'));
Store.init(root,'Join test','test');
if (!Store.load(root).state.nodes.size) {
  for (const i of [14,16,17,18,19,15,20,21,22,23]) {
    const after=i===14?null:i===15?'S19':i>19?'S15':'S14';
    const at = new Date(2026, 11, i===14 ? 10 : 11, 12).toISOString();
    Store.append(root,'test',()=>({op:'step',id:'S'+i,title:'Step '+i,after,at}));
  }
}
process.env.FORKLINE_SHOT_DELAY='60000';
require('../app/main');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
app.whenReady().then(async()=>{
  try{
    const wc=BrowserWindow.getAllWindows()[0].webContents;
    const js=s=>wc.executeJavaScript(s);
    await wait(1800);
    wc.debugger.attach();
    const point=id=>js(`(()=>{const r=els.get('${id}').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    const send=(type,p,buttons)=>wc.debugger.sendCommand('Input.dispatchMouseEvent',{type,...p,modifiers:8,button:'left',buttons,clickCount:1});
    for (const i of [16,17,18]) {
      await js('fit(true)');
      const a=await point('S'+i), b=await point('S15');
      await send('mousePressed',a,1);
      await send('mouseMoved',b,1);
      await wait(100);
      await send('mouseReleased',b,0);
      await wait(1000);
      assert.equal(await js("M.predecessors(st.model.nodes.get('S15')).length"),i-14);
    }
    await js("openDir(st.root)");
    await wait(1300);
    assert.equal(await js("st.layout.edges.filter(e=>e.to==='S15').length"),4);
    assert.equal(await js("st.layout.order.length"),10);
    assert.equal(await js("new Set(st.layout.edges.filter(e=>e.to==='S15').map(e=>[e.x2,e.y2].join(','))).size"),1);
    assert.equal(await js("document.querySelectorAll('.junction').length"),0);
    assert.ok(await js("st.layout.edges.filter(e=>e.to==='S15').every(e=>e.y2===st.layout.pos.get('S15').y)"));
    await js("fit(true)");
    await wait(400);
    assert.equal(await js("st.layout.edges.filter(e=>e.from==='S15').length"),4);
    const mouse=(type,p,buttons,button='left',modifiers=0)=>wc.debugger.sendCommand('Input.dispatchMouseEvent',{type,...p,modifiers,button,buttons,clickCount:1});
    const drag=async(a,b,button='left',modifiers=0)=>{
      await mouse('mousePressed',a,button==='left'?1:4,button,modifiers);
      await mouse('mouseMoved',b,button==='left'?1:4,button,modifiers);
      await wait(100);
      await mouse('mouseReleased',b,0,button,modifiers);
      await wait(1150);
    };
    const bounds=()=>js("['S16','S17','S18','S19'].map(id=>els.get(id).getBoundingClientRect().toJSON())");
    const row=await bounds();
    const before=await js("JSON.stringify(st.events)");
    // Plain left-drag on empty canvas pans by default
    const panBefore=await js("cam.x");
    await drag({x:row[0].left-18,y:row[0].top-24},{x:row[0].left+22,y:row[0].top-24});
    assert.ok(await js("cam.x") > panBefore + 20, 'plain left-drag on empty canvas should pan');
    await js('fit(true)');
    await wait(300);
    const row2=await bounds();
    // Shift+left-drag draws a marquee box
    await drag({x:row2[0].left-6,y:row2[0].top-8},{x:row2[3].right+6,y:row2[3].bottom+5},'left',8);
    assert.equal(await js("mapSelection.size"),4);
    fs.writeFileSync(path.join(dir, 'selected.png'),(await wc.capturePage()).resize({width:980}).toPNG());
    const start=await point('S17');
    await drag(start,{x:start.x+21,y:start.y+32});
    const after=await bounds();
    for(let i=0;i<4;i++) {
      assert.ok(Math.abs(after[i].left-row2[i].left-21)<1);
      assert.ok(Math.abs(after[i].top-row2[i].top-32)<1);
    }
    assert.equal(await js("JSON.stringify(st.events)"),before);
    const saved=await js("JSON.stringify(mapOffsets)");
    await js("openDir(st.root)");
    await wait(1200);
    assert.equal(await js("JSON.stringify(mapOffsets)"),saved);
    await js("document.querySelector('#tidyMap').click()");
    await wait(1150);
    assert.equal(await js("Object.keys(mapOffsets).length"),0);
    assert.equal(await js("new Set(['S16','S17','S18','S19'].map(id=>st.layout.pos.get(id).y)).size"),1);
    await js("document.querySelector('#undoMap').click()");
    assert.equal(await js("JSON.stringify(mapOffsets)"),saved);
    await js("document.querySelector('#tidyMap').click()");
    await wait(1200);
    // Select tool lets plain left-drag marquee select
    await js("document.querySelector('#toolSelect').click()");
    const rowSel=await bounds();
    await drag({x:rowSel[0].left-6,y:rowSel[0].top-8},{x:rowSel[1].right+6,y:rowSel[1].bottom+5});
    assert.equal(await js("mapSelection.size"),2);
    await js("document.querySelector('#toolSelect').click();pickBlocks([])");
    const pan=await js("cam.x");
    await drag({x:rowSel[0].left,y:rowSel[0].top-10},{x:rowSel[0].left+15,y:rowSel[0].top-10},'middle');
    assert.ok(await js("cam.x")>pan);
    console.log("PASS left-drag pan, Shift marquee, select tool, zoomed group move, unchanged log, reopen, tidy, undo, middle pan");
    await js("select('S15')");
    assert.equal(await js("document.querySelectorAll('.detach-link').length"),4);
    await js("document.querySelector('[data-parent=S19]').click()");
    await wait(450);
    assert.equal(await js("st.layout.edges.filter(e=>e.to==='S15').length"),3);
    await js("document.querySelector('#undoMap').click()");
    await wait(500);
    assert.equal(await js("st.layout.edges.filter(e=>e.to==='S15').length"),4);
    console.log('PASS Shift drag x3, reopen 4 in and 4 out, individual disconnect and undo');
    await js('closeDrawer();fit(true)');
    await wait(1200);
    assert.equal(await js("getComputedStyle(document.querySelector('#dayLines div'),'::after').width"),'64px');
    const boundary = await js("cam.y + stage.getBoundingClientRect().top + st.layout.days[1].y * cam.k");
    const one = await point('S19');
    await drag(one,{x:one.x,y:boundary-55});
    assert.ok(await js("st.layout.pos.get('S19').y+112 < st.layout.days[1].y"));
    const pair = await bounds();
    await drag({x:pair[0].left-6,y:pair[0].top-5},{x:pair[1].right+5,y:pair[1].bottom+5},'left',8);
    assert.equal(await js('mapSelection.size'),2);
    const two = await point('S16');
    await drag(two,{x:two.x,y:boundary-55});
    await js('openDir(st.root)');
    await wait(1150);
    assert.ok(await js("['S16','S17','S19'].every(id=>st.layout.pos.get(id).y+112 < st.layout.days[1].y)"));
    assert.ok(await js("st.layout.edges.every(e=>edgePath(e).match(/[a-z]/gi).join('')==='MC')"));
    console.log('PASS single and group cross-day drag, reopen, short dates and curved paths');
    app.exit(0);
  }catch(e){console.error(e);app.exit(1);}
});
