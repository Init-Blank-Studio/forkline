// npx electron scripts/record-guide.cjs — capture real gestures in an isolated project.
const {app,BrowserWindow} = require('electron');
const {GIFEncoder,quantize,applyPalette} = require('gifenc');
const fs=require('node:fs'), path=require('node:path'), Store=require('../lib/store');
const home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'forkline-guide-'));
const root=path.join(home,'guide'), out=path.resolve(__dirname,'../app/renderer/guide');
fs.mkdirSync(out,{recursive:true});
app.setPath('userData',home);
process.env.FORKLINE_HOME=home;
process.env.FORKLINE_LANG='en';
process.env.FORKLINE_SHOT_DELAY='120000';
process.argv.splice(2,Infinity,root,'--screenshot='+path.join(home,'timeout.png'));
Store.init(root,'Canvasly','human');
['Design','Canvas','Sync','Test'].forEach((title,i)=>Store.append(root,'codex',()=>({
  op:'step',id:'S'+(i+1),title,after:[null,'S1','S1','S2'][i],status:i===3?'active':'done'
})));
require('../app/main');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
app.whenReady().then(async()=>{
  await wait(1800);
  const wc=BrowserWindow.getAllWindows()[0].webContents, js=s=>wc.executeJavaScript(s);
  wc.debugger.attach();
  const box={x:550,y:250,width:640,height:320};
  await js(`(()=>{
    const r=stage.getBoundingClientRect(), b=st.layout.bounds;
    const k=Math.min(410/b.w,282/b.h);
    camTo(870-r.x-(b.x+b.w/2)*k,410-r.y-(b.y+b.h/2)*k,k,true);
    const cursor=document.createElement('div');
    cursor.id='pointer';
    cursor.style.cssText='position:fixed;pointer-events:none;z-index:99999;width:16px;height:16px;border:2px solid white;border-radius:50%;transform:translate(-50%,-50%);box-shadow:0 0 0 4px #5fe0c850';
    document.body.append(cursor);
  })()`);
  const pos=id=>js("(()=>{const r=els.get('"+id+"').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height}})()");
  let gif,total=0;
  async function frame(p,down=false,delay=90) {
    await js("Object.assign($('#pointer').style,"+JSON.stringify({left:p.x+'px',top:p.y+'px',background:down?'#5fe0c8':'#17172a',opacity:p.x?1:0})+")");
    await wait(42);
    const img=(await wc.capturePage(box)).resize({width:480,height:240});
    const data=new Uint8Array(img.toBitmap());
    for(let i=0;i<data.length;i+=4){const b=data[i];data[i]=data[i+2];data[i+2]=b;}
    const palette=quantize(data,48,{format:'rgb444'});
    gif.writeFrame(applyPalette(data,palette,'rgb444'),480,240,{palette,delay,repeat:0});
  }
  async function clip(name,fn){
    gif=GIFEncoder();
    await fn();
    gif.finish();
    total+=gif.bytes().length;
    if(gif.bytes().length>350000 || total>1500000) throw Error('GIF size budget: '+name+' '+gif.bytes().length+' / '+total);
    fs.writeFileSync(path.join(out,name+'.gif'),gif.bytes());
    console.log(name,gif.bytes().length);
  }
  const mouse=(type,p,buttons,button='left')=>wc.debugger.sendCommand('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,button,buttons,clickCount:1});
  async function drag(a,b,button='left'){
    const mask=button==='left'?1:4;
    await frame(a,false,450);
    await mouse('mousePressed',a,mask,button);
    for(let i=0;i<=9;i++){
      const p={x:a.x+(b.x-a.x)*i/9,y:a.y+(b.y-a.y)*i/9};
      await mouse('mouseMoved',p,mask,button);
      await frame(p,true);
    }
    await wait(100);
    await mouse('mouseReleased',b,0,button);
    await wait(450);
    await frame(b,false,950);
  }
  const camera=await js('[cam.x,cam.y,cam.k]');
  const reset=async()=>{
    await js("pickBlocks([]);$('#tidyMap').click()");
    await wait(1200);
    await js("camTo("+camera.join(',')+",true)");
    await wait(350);
  };
  const a=await pos('S2'),b=await pos('S3');
  await clip('move',()=>drag(a,{x:a.x-105,y:a.y+32}));
  await reset();
  await clip('select',async()=>{
    await drag({x:a.x-a.w/2-14,y:a.y-a.h/2-9},{x:b.x+b.w/2+14,y:b.y+b.h/2+9});
    if(await js('mapSelection.size')!==2) throw Error('selection');
    await drag(a,{x:a.x+87,y:a.y-22});
  });
  await reset();
  await clip('pan',async()=>{
    await drag({x:650,y:440},{x:772,y:412},'middle');
  });
  await js("camTo(cam.x-122,cam.y+28,cam.k,true)");
  await clip('connect',async()=>{
    const s=await pos('S3'),d=await pos('S4');
    if(d.y+d.h/2>box.y+box.height) throw Error('Destination outside recording');
    await js("$('#connectBlocks').click()");
    for(const p of [s,d]){
      await frame(p,false,440);
      await mouse('mousePressed',p,1);
      await frame(p,true,400);
      await mouse('mouseReleased',p,0);
      await wait(400);
      await frame(p,false,650);
    }
    if(await js("M.predecessors(st.model.nodes.get('S4')).length")!==2) throw Error('merge');
  });
  await clip('detach',async()=>{
    const d=await pos('S3');
    await frame(d,false,650);
    await mouse('mousePressed',d,1);
    await frame(d,true,520);
    await mouse('mousePressed',d,3,'right');
    await frame(d,true,430);
    await mouse('mouseReleased',d,1,'right');
    await mouse('mouseReleased',d,0);
    await wait(620);
    await frame(d,false,980);
    if(await js("M.predecessors(st.model.nodes.get('S3')).length")) throw Error('detach');
  });
  await clip('replay',async()=>{
    for(let i=2;i<=7;i++){
      await js('setCursor('+i+')');
      await wait(480);
      await frame({x:0,y:0},false,690);
    }
  });
  app.exit(0);
}).catch(e=>{console.error(e);app.exit(1)});
