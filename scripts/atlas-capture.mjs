// One foreground, self-closing Chrome per run. Its DevTools transport consists of
// two anonymous inherited pipes. It cannot attach to an existing browser target.
import {spawn} from 'node:child_process';
import {mkdtemp,mkdir,rm,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';

const base='http://127.0.0.1:8769/';
const batch=process.env.CAPE_CAPTURE_SET||'browser';
if(!/^[a-z0-9-]{1,40}$/.test(batch))throw Error('Invalid capture folder name');
const round=process.env.CAPE_ROUND||'29';
if(!/^[1-9]\d{0,2}$/.test(round))throw Error('Invalid Cook round number');
const out='cook/captures/r'+round+'/'+batch;
const phone=process.env.CAPE_PHONE==='1';
const light=process.env.CAPE_LIGHT||'day';
if(!['day','dawn','sunset','night'].includes(light))throw Error('Unknown light state');
const entries=(process.argv.slice(2).length?process.argv.slice(2):['bikini','harbour','gator-endurance','gator-gulf']);
const allowed=new Set(['bikini','harbour','gator-endurance','gator-gulf','weir-run','dock','atlas']);
for(const entry of entries){
  const [key,take,seconds]=entry.split('@');
  if(!allowed.has(key) || take && (!/^(main|cut|miss|wide4|retry)$/.test(take) || !(Number(seconds)>=0)))throw Error('Unknown project capture');
}
const root=await mkdtemp(join(tmpdir(),'cape-atlas-'));
await mkdir(out,{recursive:true});
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',[
  '--headless=new','--remote-debugging-pipe','--user-data-dir='+root,'--no-first-run',
  '--no-default-browser-check','--disable-background-networking','--disable-component-update',
  '--disable-sync','--disable-extensions','--mute-audio','--window-size=1280,800',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','about:blank'
],{stdio:['ignore','ignore','ignore','pipe','pipe']});
let serial=0,bytes='',session;const replies=new Map(),errors=[];
const exited=new Promise(resolve=>chrome.once('exit',resolve));
const deadline=setTimeout(()=>chrome.kill(),Math.max(90000,entries.length*95000));
chrome.stdio[4].setEncoding('utf8');
chrome.stdio[4].on('data',chunk=>{
  bytes+=chunk;
  for(let at;(at=bytes.indexOf('\0'))!==-1;){
    const msg=JSON.parse(bytes.slice(0,at));bytes=bytes.slice(at+1);
    if(msg.id && replies.has(msg.id)){
      const [ok,no,timer]=replies.get(msg.id);replies.delete(msg.id);clearTimeout(timer);
      if(msg.error)no(Error(msg.error.message));else ok(msg.result);
    }else if(msg.method==='Log.entryAdded' && msg.params.entry.level==='error'){
      errors.push([msg.params.entry.url,msg.params.entry.text].filter(Boolean).join(' '));
    }else if(msg.method==='Runtime.exceptionThrown'){
      errors.push(msg.params.exceptionDetails.exception?.description||msg.params.exceptionDetails.text);
    }else if(msg.method==='Runtime.consoleAPICalled' && msg.params.type==='error'){
      errors.push(msg.params.args.map(a=>a.value??a.description).join(' '));
    }
  }
});
function call(method,params={},sid=session){
  const id=++serial;
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{replies.delete(id);reject(Error('Timed out: '+method));},18000);
    replies.set(id,[resolve,reject,timer]);
    chrome.stdio[3].write(JSON.stringify({id,method,params,...(sid?{sessionId:sid}:{})})+'\0');
  });
}
async function js(expression){
  const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
  return r.result.value;
}
async function until(fn,seconds){
  const end=Date.now()+seconds*1000;
  do{
    try{const value=await fn();if(value)return value;}
    catch(error){if(!/context was destroyed|target navigated|Cannot find context/i.test(error.message))throw error;}
    if(errors.some(e=>e.includes("Recording diverged") || e.includes("Ride recording unavailable")))throw Error(errors.join("\n"));
    await sleep(150);
  }while(Date.now()<end);
  throw Error('Page readiness timeout: '+await js('document.getElementById("render-status")?.textContent || document.title')+' '+errors.slice(-2));
}
async function photo(name){
  const {data}=await call('Page.captureScreenshot',{format:'jpeg',quality:88,fromSurface:true});
  await writeFile(join(out,name+'.jpg'),Buffer.from(data,'base64'));
}
try{
  const version=await call('Browser.getVersion',{},null);
  const {targetId}=await call('Target.createTarget',{url:'about:blank'},null);
  ({sessionId:session}=await call('Target.attachToTarget',{targetId,flatten:true},null));
  await call('Page.enable');await call('Runtime.enable');await call('Log.enable');
  await call('Emulation.setDeviceMetricsOverride',{width:phone?390:1280,height:phone?844:800,deviceScaleFactor:1,mobile:phone});
  if(phone)await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`
    if (location.origin === 'http://127.0.0.1:8769') {
      const Live=window.AudioContext;
      window.AudioContext=class extends Live{
        constructor(options){
          if(!('sinkId' in Live.prototype))throw Error('Silent sink unavailable');
          super({...options,sinkId:{type:'none'}});
          if(this.sinkId?.type!=='none'){this.close();throw Error('Silent sink inactive');}
        }
      };
    }`});
  for(const entry of entries){
    const [key,take,seconds]=entry.split('@');
    const slug=entry.replaceAll('@','-');
    errors.length=0;
    const path=key==='dock'?'index.html':key==='atlas'?'cook/course-atlas.html':'ride.html?course='+key+'&rider=cafecito&state='+light+'&mix=quiet&shader-check=1'+(take?'&atlas-review='+take+'&at='+seconds:'');
    await call('Page.navigate',{url:base+path});
    await until(()=>js('location.href==='+JSON.stringify(base+path)+' && document.readyState==="complete"'),20);
    if(key==='atlas')await until(()=>js('document.querySelector("#route")?.options.length>5'),16);
    else await until(()=>js('document.documentElement.dataset.ready'),take?150:35);
    const checkTerrain=['bikini','harbour','weir-run','gator-endurance'].includes(key) && (!take || Number(seconds)<160);
    if(checkTerrain)await until(()=>js("performance.getEntriesByName('atlas-ground-applied').length>0"),25);
    await sleep(900);
    await photo(take?slug:slug+'-entry');
    let state;
    if(key==='dock'){
      const dockChoice=round==='30'?'weir-run':'harbour';
      const selection=await js(`(()=>{
        const select=document.getElementById('dock-course');
        const options=[...select.options].map(o=>o.value);
        if(options.length!==9)throw Error('Expected all nine races on dock');
        select.value=${JSON.stringify(dockChoice)};select.dispatchEvent(new Event('change'));
        const play=document.querySelector('a.play');
        if(new URL(play.href).searchParams.get('course')!==${JSON.stringify(dockChoice)})throw Error('Course selection missing');
        const map=document.querySelector('.course-map');
        if(!map || new URL(map.href).searchParams.get('course')!==select.value)throw Error('Selected course missing from dock chart link');
        return {options,link:play.href,chart:map.href};
      })()`);
      await js("setTimeout(()=>document.querySelector('a.play').click(),20);true");
      await until(()=>js("location.pathname.endsWith('ride.html') && document.documentElement.dataset.ready==='ride'"),36);
      const first=await js('rideTelemetry().course');
      await js("document.getElementById('pause').click()");
      await until(()=>js("document.getElementById('pit').open"),12);
      await js("document.getElementById('course-picker').value='gator-endurance'");
      await photo('dock-pit-selection');
      await js("setTimeout(()=>document.getElementById('enter-course').click(),20);true");
      await until(()=>js("location.search.includes('course=gator-endurance') && document.documentElement.dataset.ready==='ride'"),36);
      state={...selection,first,fromPit:await js('rideTelemetry().course')};
      if(first!==dockChoice||state.fromPit!=='gator-endurance')throw Error('Grid shortcut mismatch');
      if(round==='30'){
        await call('Page.navigate',{url:selection.chart});
        await until(()=>js("document.querySelector('#route')?.value==='weir-run'"),16);
        if(new URL(await js("document.querySelector('#ride').href")).searchParams.get('course')!==first)throw Error('Dock chart opened another course');
        state.chartCourse=await js("document.querySelector('#route').value");
        await photo('dock-selected-chart');
      }
    }else if(key==='atlas'){
      const gulf=JSON.parse(await readFile('data/rides/gator-gulf.json','utf8'));
      const expectedLength=Math.round(gulf.atlas.distanceM).toLocaleString('en-US');
      state=await js(`(()=>{
        const select=document.getElementById('route');
        select.value='gator-gulf';select.dispatchEvent(new Event('change'));
        document.getElementById('plus').click();document.getElementById('fit').click();
        const stats=document.getElementById('stats').textContent;
        if(!stats.includes(${JSON.stringify(expectedLength)}))throw Error('Full Gulf length missing');
        return {options:select.options.length,stats};
      })()`);
      await photo('atlas-gulf');
      if(round==='30'){
        state.weir=await js(`(()=>{
          const select=document.getElementById('route');
          select.value='weir-run';select.dispatchEvent(new Event('change'));
          const stats=document.getElementById('stats').textContent;
          const link=document.getElementById('ride');
          if(link.hidden||!stats.includes('3:04.82')||!stats.includes('fresh / tidal')||new URL(link.href).searchParams.get('course')!=='weir-run')throw Error('Mixed route or measured clock missing from chart');
          return {stats,link:link.href};
        })()`);
        await photo('atlas-weir');
      }
    }else if(take)state=await js('({race:rideTelemetry("atlas"),review:document.documentElement.dataset.review,routePanel:document.getElementById("lap-readout").innerText,draws:rideTelemetry().draws,results:document.getElementById("pit").open?document.getElementById("result").innerText:null})');
    else if(key!=='atlas' && key!=='dock'){
      // Only input into our newly created target in the isolated browser.
      await js('document.getElementById("start-race").click()');
      if(phone){
        const point=await js("(()=>{const b=document.querySelector('#touch .gas').getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2};})()");
        await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
      }else await call('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'w',code:'KeyW',windowsVirtualKeyCode:87});
      await until(()=>js('window.rideTelemetry("atlas")?.time>3.0'),24);
      await photo(key+'-chase');
      state=await js('({race:rideTelemetry("atlas"),draws:rideTelemetry().draws,controls:rideTelemetry("controls").scheme})');
      if(phone){
        await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        if(state.controls!=='TOUCH')throw Error('Touch input failed to activate');
      }else await call('Input.dispatchKeyEvent',{type:'keyUp',key:'w',code:'KeyW',windowsVirtualKeyCode:87});
    }
    if(checkTerrain){
      state.terrain=await js("performance.getEntriesByName('atlas-ground-program').map(e=>e.detail)");
      if(!state.terrain.some(p=>p.registered) || state.terrain.some(p=>!p.linked))throw Error('Invalid dry-land shader program');
    }
    await writeFile(join(out,slug+'.json'),JSON.stringify({browser:version.product,transport:'private pipe',path,state,errors},null,2)+'\n');
    if(errors.length)throw Error(key+': '+errors);
    console.log(key,state?.race?.time??'ready');
  }
}catch(error){
  await writeFile(join(out,'failure.json'),JSON.stringify({message:error.message,errors},null,2)+'\n');
  throw error;
}finally{
  clearTimeout(deadline);
  if(chrome.exitCode===null){try{await call('Browser.close',{},null);}catch{}}
  await Promise.race([exited,sleep(2000)]);
  if(chrome.exitCode===null && !chrome.signalCode)chrome.kill();
  await exited;
  await rm(root,{recursive:true,force:true});
}
