"""Compare an on-time W launch, late W, and a late keyboard run on El Cafecito's ordinary grid.

python3 scripts/round_capture.py r13 drag-reride
Optional trailing run names are normal, one-button, and skilled. Requires
exclusive access to the project capture target. Read-only telemetry records the
run. The human-facing Ride again button arms the ordinary countdown.
"""
import base64
import json
import math
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROUTE = 'ride.html?state=day&rider=cafecito'
# Runs inside the page so a Python round trip does not delay a key transition.
# Own only QA records, the capture stream and held DOM keys.
DRIVER = r"""
(() => {
  const skilled=SKILLED, delay=LAUNCH_DELAY, objects=OBJECTS, held=new Set(), seen=new Set();
  const board=document, node=id=>board.getElementById(id);
  const log={route:location.href,skilled,markTimes:{},grid:null,keys:[],prompts:[],events:[],samples:[],
    pass:null,maxDeficit:0,result:null,error:null,clip:null};
  let marks=[],done=false, encoded=null, rec=null, stream=null, clipTimer,gasTimer;
  let last, cueBefore='',lastSample=-1,releaseEnd=0,releaseSide=-1,chargeConsumed=false;
  const track=[];
  let rivalModel,steerTimer,pulseUntil=0,passSide=0;
  let vx=0,launchArmed=false,lastGap=null,everSlung=false,hasFallenBack=false;
  const frames=new Map();
  function mark(name) {
    if(marks.includes(name)) return;
    marks.push(name);log.markTimes[name]=performance.now();
    if(!skilled) return;
    const canvas=node('water'), copy=board.createElement('canvas');
    copy.width=canvas.width;copy.height=canvas.height;
    copy.getContext('2d').drawImage(canvas,0,0);
    frames.set(name,copy);
    const s=rideTelemetry();
    (log.markStates??={})[name]={time:s.time,station:s.s,gap:s.rivalS-s.s,
      charge:rideTelemetry('slipstream'),width:copy.width,height:copy.height};
  }
  const q=window.dragReride={log,marks,get done(){return done},get video(){return encoded},
    png(name){return frames.get(name).toDataURL('image/png').split(',')[1]}};

  function key(letter,down) {
    if(down===held.has(letter)) return;
    const code='Key'+letter, state=rideTelemetry();
    window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',
      {key:letter.toLowerCase(),code,bubbles:true,cancelable:true}));
    if(down) held.add(letter);else held.delete(letter);
    const next=rideTelemetry();
    log.keys.push({code,down,t:next.time,s:next.s,phase:next.phase,wall:performance.now(),
      before:state.time,throttle:next.throttle});
  }
  function stopKeys(){ for(const k of [...held])key(k,false); }
  function video() {
    if(rec) return;
    stream=node('race-canvas')?.captureStream(24) || board.querySelector('canvas').captureStream(24);
    const mime=['video/webm;codecs=vp8','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
    rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:2500000});
    const chunks=[];
    rec.ondataavailable=e=>{if(e.data.size) chunks.push(e.data)};
    rec.onstop=()=>{
      log.clip.stoppedWall=performance.now();
      const reader=new FileReader();
      reader.onload=()=>{ encoded=reader.result.split(',')[1] };
      reader.readAsDataURL(new Blob(chunks,{type:mime}));
      stream.getTracks().forEach(t=>t.stop());
    };
    log.clip={startedWall:performance.now(),time:rideTelemetry().time};
    rec.start(250);
  }
  function startGas() {
    if(done || held.has('W')) return;
    const state=rideTelemetry();
    if(state.phase==='countdown') {gasTimer=setTimeout(startGas,Math.max(1,state.countdown*1000));return}
    if(state.phase==='racing')key('W',true);
  }
  function steer(s,cue,gap) {
    if(!held.has('W') || !skilled) return;
    rivalModel??=window.dragScene?.getObjectByName('Rival');
    if(!rivalModel)throw Error('Missing rendered rival on the ordinary route');
    const lastPoint=track.at(-1);
    if(!lastPoint || s.rivalS-lastPoint.s>.20)track.push({s:s.rivalS,x:rivalModel.position.x});
    while(track.length>2 && track[1].s<s.s)track.shift();
    const a=track[0],b=track[1]??a;
    const u=Math.min(1,Math.max(0,(s.s-a.s)/(b.s-a.s||1)));
    const trailX=a.x+u*(b.x-a.x);
    // Use the lit item on the ordinary binding. Keep the trailing bomb for a pass.
    key('E',!!s.held && (s.held!=='stink'||gap<2) && !held.has('E'));
    key('F',s.charge>=1 && !held.has('F'));
    key('X',s.actionReady.kick && !held.has('X'));
    let target=0;
    {
      // Follow the inner face of the visible wake. The player is steering a
      // spring-return handlebar, so release before the ski reaches its line.
      const width=1.45+.095*Math.min(74,Math.max(0,gap));
      const side=1;
      target=gap>0 && gap<74 ? trailX+side*(width+.10) : side*7;
      if(cue.includes('Slingshot ready') && !chargeConsumed) {
        releaseSide=/←|left|Steer A\b/i.test(cue)?-1:1;
        releaseEnd=s.time+.95;chargeConsumed=true;
      }
      if(!cue.includes('Slingshot ready'))chargeConsumed=false;
      if(s.time<releaseEnd) target=trailX+releaseSide*(width+3.8);
      // Commit to the open-water exit. Repeatedly cutting back across the
      // foamy centre cancels the pass. Rejoin the shoulder for another charge if the leader pulls away.
      if(everSlung && gap<9 && cue==='Slingshot')target=side*7;
      // Ride the visible pickups when outside the reach of the leader's wake.
      if(!s.held && (gap>10 || gap< -8) && !cue.includes('ready') && cue!=='Slingshot'){
        const prize=rideTelemetry('ride3').objects.filter(o=>o.active && ['cafecito','doubloon','glide'].includes(o.kind)
          && o.s>=s.s && o.s-s.s<34 && Math.abs(o.x-s.x)<(gap>65 || gap<0 ? 8 : 4))
          .sort((a,b)=>a.s-b.s)[0];
        if(prize)target=prize.x;
      }

      // A rider can see the required gate, optional decks and the approaching
      // gator. Hold a safe line alongside the optional ramps in this pass.
      for(const o of objects){
        const remaining=o.s-s.s;
        if(o.kind==='ramp' && o.required && remaining<42 && remaining>-o.length-4)target=o.x;
        else if(o.kind==='gator' && remaining<48 && remaining>-8) target=7.4;
        else if((o.kind==='ramp'||o.kind==='obstacle') && remaining<26 && remaining>-o.length-4 &&
                Math.abs(target-o.x)<o.width/2+1.9)target=o.x+(Math.sign(s.x-o.x)||side)*(o.width/2+2.9);
      }
    }
    // Clear the actual moving beam on both sides of the timing tie. Rejoining
    // the racing line while abreast gives the rival an easy return strike.
    if(gap<10 && gap> -9 && s.s>30 && !objects.some(o=>o.required && s.s>=o.s-22 && s.s<=o.s+o.length+5)){
      passSide ||= Math.sign(s.x-rivalModel.position.x)||1;
      const room=6+Math.max(0,4-Math.abs(gap))*.35;
      const outside=rivalModel.position.x+passSide*room;
      target=passSide>0?Math.max(target,outside):Math.min(target,outside);
    }else passSide=0;
    if(s.rivalS>=COURSE_END-.001 && gap<16){
      const side=Math.sign(s.x-rivalModel.position.x)||-1;
      target=rivalModel.position.x+side*5;
    }
    const error=target-s.x-vx*.32;
    const want=error<-.38?'A':error>.38?'D':null;
    const now=performance.now();
    if(!want || held.has(want==='A'?'D':'A')){
      clearTimeout(steerTimer);key('A',false);key('D',false);pulseUntil=0;
    }
    if(want && !held.has(want) && now>=pulseUntil){
      // A short tap lets the bow and water track settle independently,
      // including when a render takes longer than the desired steering pulse.
      const duration=Math.min(145,18+14*Math.abs(error));
      key(want,true);pulseUntil=now+duration+35;
      steerTimer=setTimeout(()=>key(want,false),duration);
    }
  }
  function frame(stamp) {
    try {
      if(typeof window.rideTelemetry!=='function' || !board.documentElement?.dataset.ready) {
        requestAnimationFrame(frame);return;
      }
      const s=rideTelemetry(),gap=s.rivalS-s.s,now=performance.now();
      if(!log.grid) {
        log.grid={phase:s.phase,s:s.s,time:s.time,course:s.course,rider:s.modelId,query:location.search};
        if(s.phase!=='countdown'||s.s!==0||s.modelId!=='cafecito') throw Error('Missed ordinary grid');
      }
      if(!launchArmed) {
        launchArmed=true;
        if(skilled)video();
        // Wall time counts through render stalls. The DOM handler advances the
        // real clock before applying W. Record its actual race time afterward.
        gasTimer=setTimeout(startGas,Math.max(0,stamp-now+1000*(s.countdown+delay)));
      }
      const cue=node('wake-cue').hidden?'':node('wake-cue').textContent;
      const gapText=node('race-gap').textContent;
      const drops=node('lens-spray').childElementCount;
      if(drops && !log.firstLensSpray)log.firstLensSpray={t:s.time,s:s.s,gap,mph:s.speed,cue,drops};
      const hint=node('reach-prompt').hidden?'':node('reach-prompt').textContent;
      const beat=node('countdown').textContent, signature=[s.phase,beat,cue,hint].join('|');
      if(signature!==cueBefore) {
        log.prompts.push({t:s.time,s:s.s,phase:s.phase,beat,cue,hint,gap:gapText});
        cueBefore=signature;
      }
      if(s.time>=delay && !held.has('W') && s.phase==='racing') startGas();
      const launch=log.keys[0];
      if(launch && Math.abs(launch.t-delay)>.10) throw Error('Late input delivery at '+launch.t+' s');
      for(const e of s.events){
        const id=[e.time,e.kind,e.actor,e.objectId].join('/');
        if(!seen.has(id)){seen.add(id);log.events.push(e);
          if(e.kind==='slingshot' && e.actor==='player'){everSlung=true;mark('slingshot')}}
      }
      if(s.phase==='racing') {
        hasFallenBack ||= gap>25;
        log.maxDeficit=Math.max(log.maxDeficit,gap);
        if(last && s.time>last.time) vx=(s.x-last.x)/(s.time-last.time);
        if(!last || s.time>last.time)last={time:s.time,x:s.x};
        steer(s,cue,gap);
        if(skilled && hasFallenBack && cue.includes('shoulder')) mark('shoulder');

        if(hasFallenBack && everSlung && gap<-.15 && !log.pass){
          log.pass={t:s.time,wall:now,s:s.s,x:s.x,rivalS:s.rivalS,gap,previousGap:lastGap};
          clipTimer=setTimeout(()=>{if(rec?.state==='recording')rec.stop()},5300);
        }
        if(log.pass && node('race-gap').dataset.place==='ahead' && -gap>.3) mark('pass');
      }
      lastGap=gap;
      if(s.time-lastSample>=.095 || s.finished || !log.samples.length) {
        log.samples.push({wall:now,t:s.time,s:s.s,x:s.x,mph:s.speed,rivalS:s.rivalS,gap,
          held:[...held].join(''),hudGap:gapText,cue,drops});lastSample=s.time;
      }
      if(s.finished){
        stopKeys();log.result={t:s.time,s:s.s,score:s.score,ledger:node('result').innerText,
          title:node('pit-title').textContent,summary:node('pit-summary').textContent,open:node('pit').open};
        done=true; return;
      }
      if(s.time>88)throw Error('Race still running at '+s.s.toFixed(1)+' m');
      requestAnimationFrame(frame);
    }catch(e){log.error=String(e);stopKeys();done=true;}
  }
  addEventListener('pagehide',()=>{clearTimeout(gasTimer);clearTimeout(clipTimer);stopKeys();
    if(rec?.state==='recording')rec.stop();stream?.getTracks().forEach(t=>t.stop())},{once:true});
  requestAnimationFrame(frame);
})();
"""


def write_report(path, data):
    path.with_suffix('.tmp').write_text(json.dumps(data,separators=(',',':'))+'\n')
    path.with_suffix('.tmp').replace(path)


def save_video(b,root,log):
    encoded=b.js("""new Promise((ok,no)=>{const end=performance.now()+8000;function poll(){
      if(dragReride.video)ok(dragReride.video);else if(performance.now()>end)no(Error('Missing wake clip'));else setTimeout(poll,50)}poll()})""")
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        raw=Path(tmp)/'capture.webm';raw.write_bytes(base64.b64decode(encoded,validate=True))
        clip=root/'drag-overtake.webm'
        packets=json.loads(subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0',
            '-show_entries','packet=pts_time','-of','json',str(raw)],text=True))['packets']
        pts=[float(p['pts_time']) for p in packets if p.get('pts_time') not in (None,'N/A')]
        span=max(pts)-min(pts)
        assert span>=4.5,('Too few seconds of captured water',span)
        direct='markStates' in log and b.js("typeof dragReride.png==='function'")
        log['clip']['stillSource']='displayed canvas at event' if direct else 'estimated video frame from recorder wall time'
        for tag,wall in log['markTimes'].items():
            still=root/('drag-'+tag+'.png')
            if direct:
                payload=b.js('dragReride.png('+json.dumps(tag)+')')
                still.write_bytes(base64.b64decode(payload,validate=True))
            else:
                # A retained browser recording from an older run has no still buffer.
                moment=max(0,min(span-.08,(wall-log['clip']['startedWall'])/1000))
                subprocess.run(['ffmpeg','-v','error','-y','-ss',str(moment),'-i',str(raw),
                                '-frames:v','1','-an',str(still)],check=True)
        offset=max(0,min(span-5.1,(log['pass']['wall']-log['clip']['startedWall'])/1000-2.6))
        subprocess.run(['ffmpeg','-v','error','-y','-i',str(raw),'-ss',str(offset),'-t','5.1',
            '-vf','fps=24','-map','0:v:0','-c:v','libvpx','-deadline','realtime','-cpu-used','8',
            '-b:v','2100k',str(clip)],check=True)
        probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames','-select_streams','v:0',
            '-show_entries','format=duration:stream=width,height,nb_read_frames','-of','json',str(clip)]))
        duration=float(probe['format']['duration'])
        assert math.isfinite(duration) and 4<=duration<=6 and int(probe['streams'][0]['nb_read_frames'])>=12,probe
        log['clip'].update(decoded=probe,sourceFrames=len(pts),sourceSeconds=span,
                           trimStartSeconds=offset)
        write_report(root/'drag-skilled.json',log)


def take(b, root, name, objects, length):
    skilled=name=='skilled'
    delay=0 if name=='normal' else 1.25
    source=DRIVER.replace('SKILLED',json.dumps(skilled)).replace('OBJECTS',json.dumps(objects)).replace('LAUNCH_DELAY',str(delay)).replace('COURSE_END',str(length))
    for attempt in range(3):
        # Ride again resets both craft and starts the ordinary three-second tree.
        # Retain the loaded renderer so a cold shader build cannot eat the launch.
        b.js("if(!document.querySelector('#pit').open)document.querySelector('#pause').click();document.querySelector('#restart').click();"+source)
        proof=b.js("({url:location.href,ready:document.documentElement.dataset.ready,canvas:!!document.querySelector('canvas').getContext('webgl2')})")
        assert proof['ready']=='ride' and proof['canvas'] and proof['url'].endswith(ROUTE),proof
        seen=set(); limit=time.monotonic()+120
        while time.monotonic()<limit:
            row=b.js("({done:dragReride.done,marks:dragReride.marks,cue:document.querySelector('#wake-cue').textContent,t:rideTelemetry().time,gap:document.querySelector('#race-gap').textContent})")
            for tag in row['marks']:
                if tag in seen:continue
                seen.add(tag)
                if tag in ('shoulder','slingshot','pass'):
                    print(tag,row['t'],row['gap'],row['cue'],flush=True)
            if row['done']:break
            time.sleep(.06)
        log=b.js('dragReride.log')
        log['browser']=proof
        log['gridEntry']='Ride again'
        if log['error'] and log['error'].startswith('Error: Late input delivery') and attempt<2:
            print('Repeating grid after missed input deadline',log['error'],flush=True)
            continue
        write_report(root/('drag-'+name+'.json'),log)
        if log['error'] or not log['result']:raise RuntimeError(log['error'] or 'Live race timed out')
        b.capture(root/('drag-'+name+'-results.png'))
        first=next(e for e in log['keys'] if e['code']=='KeyW' and e['down'])
        assert abs(first['t']-delay)<=.10 and first['throttle'],first
        assert log['result']['open'] and 'complete' in log['result']['title'].lower(),log['result']
        if skilled:
            assert log['maxDeficit']>25 and log['pass'] and all(tag in seen for tag in ['shoulder','slingshot','pass']), (seen,log['maxDeficit'],log['pass'])
            assert any(e['down'] and e['code'] in ('KeyA','KeyD') for e in log['keys'])
            assert any('Slingshot ready' in p['cue'] for p in log['prompts'])
            save_video(b,root,log)
            assert '1 / 2' in log['result']['ledger'],log['result']
        else:assert {k['code'] for k in log['keys']}=={'KeyW'}
        print(name,'first W',first['t'],'max deficit',log['maxDeficit'],'results',log['result'],flush=True)
        return log


def drag_reride(b,root):
    print('ATTACHED 9476',b.js('location.origin'),flush=True)
    root.mkdir(parents=True,exist_ok=True)
    course=json.loads(Path('data/eureka.json').read_text())
    objects=[o for o in course['raceDressing']['objects'] if o['kind'] in ('ramp','gator','obstacle')]
    names=['normal','one-button','skilled']
    chosen=sys.argv[3:] or names
    if chosen==['finish-clip']:
        # Recover the original recorder payload after a local encoding failure.
        # Check the exact finished run before reusing anything from the target.
        log=json.loads((root/'drag-skilled.json').read_text())
        same=b.js("({url:location.href,end:window.dragReride?.log?.result,pass:window.dragReride?.log?.pass})")
        assert same==dict(url=log['browser']['url'],end=log['result'],**{'pass':log['pass']})
        save_video(b,root,log)
        runs={'skilled':log}
    else:
        if any(name not in names for name in chosen): raise ValueError('Expected normal, one-button or skilled')
        # Read the visible rival transform from Three's scene observation hook.
        # Only keyboard events control the riders. The sampled trail follows
        # the same ski the rider can see drawing the wake ribbon.
        hook=b.call('Page.addScriptToEvaluateOnNewDocument',source="""
          if(location.pathname.endsWith('/ride.html')){
            window.__THREE_DEVTOOLS__??=new EventTarget();
            __THREE_DEVTOOLS__.addEventListener('observe',e=>{if(e.detail.isScene)window.dragScene=e.detail;});
          }""")
        try:
            b.open(ROUTE,960,540)
        finally:
            b.call('Page.removeScriptToEvaluateOnNewDocument',identifier=hook['identifier'])
        b.js("new Promise(ok=>{function f(){if(rideTelemetry().time>=3.5)ok();else requestAnimationFrame(f)}f()})")
        runs={name:take(b,root,name,objects,course['length']) for name in chosen}
    assert not b.errors,b.errors
    for name in names:
        if name not in runs:
            saved=root/('drag-'+name+'.json')
            if not saved.exists():return
            runs[name]=json.loads(saved.read_text())
    a,r=runs['one-button'],runs['skilled']
    assert '2 / 2' in a['result']['ledger'] and '1 / 2' in r['result']['ledger'],(a['result'],r['result'])
    assert r['result']['t']<a['result']['t']
    write_report(root/'drag-reride.json',{name:{'grid':log['grid'],'launch':log['keys'][0],
      'maxDeficitM':log['maxDeficit'],'pass':log['pass'],'result':log['result'],
      'slingshots':[e for e in log['events'] if e['kind']=='slingshot' and e['actor']=='player']} for name,log in runs.items()})
