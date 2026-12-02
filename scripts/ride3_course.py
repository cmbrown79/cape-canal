"""Ride the normal grid with DOM controls. Capture the rendered canvas on the marked frame."""
import base64
import json
import time

DRIVE_TEMPLATE = r"""(() => {
 const st=()=>rideTelemetry(), ext=()=>rideTelemetry('ride3');
 const held=new Set(), images={}, marks={}, trace=[], events=new Map();
 const study=window.courseStudy={trace,images,marks,keys:[],done:false}; const jobs=new Set();
 function key(code,down=true){
   if(held.has(code)===down)return;
   if(down)held.add(code);else held.delete(code);
   const k=code.startsWith('Key')?code.slice(3).toLowerCase():code==='ShiftLeft'?'Shift':code;
   document.querySelector('#water').dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,key:k,bubbles:true,cancelable:true}));
   const s=st();study.keys.push({code,down,s:s.s,t:s.time,remaining:s.countdown,superCharge:s.charge});
 }
 function mark(name){
   if(marks[name]) return;
   const s=st(),x=ext();
   marks[name]={t:s.time,s:s.s,x:s.x,mph:s.speed,phase:s.phase,beat:s.beat,official:s.official.job,
     held:s.held,trick:x.trick,plume:x.launchPlume,purse:x.doubloons,charge:x.carveCharge,
     prompt:document.querySelector('#reach-prompt').textContent,gap:document.querySelector('#race-gap').textContent};
   images[name]=document.querySelector('#water').toDataURL('image/jpeg',.91).split(',')[1];
 }
 function schedule(id,ms,fn){if(jobs.has(id))return;jobs.add(id);setTimeout(fn,Math.max(0,ms))}
 const start=performance.now();
 if(st().phase==='countdown')schedule('launch',(st().countdown-1.83)*1000,()=>key('KeyW'));
 let prev=null,vx=0,used=false;
 function frame(){
  try {
   const s=st(),x=ext();
   if(s.phase==='countdown'){
     if(!marks.grid)mark('grid');
   } else if(s.phase==='racing'){
     if(!marks.launch && s.time>.22)mark('launch');
     if(prev && s.time>prev.time)vx=(s.x-prev.x)/(s.time-prev.time);
     const gate=x.objects.find(o=>o.required),panel=x.objects.find(o=>o.kind==='glide' && o.s>gate.lipS);
     const panelEntry=panel.s-panel.length/2;
     let target=s.s<170?3.35:s.s<235?.8:s.s<297?-3.8:s.s<420?0:s.s<475?-2.8:
       s.s<gate.s-18?0:s.s<gate.lipS?(gate.x+panel.x)*.5:panel.x;
     const error=target-s.x-vx*.21;
     const turning = s.s<gate.lipS-8 || (!x.trick && s.s>gate.lipS+15);
     key('KeyA',turning && error<-.64);key('KeyD',turning && error>.64);
     if(!marks['item-approach'] && s.s>=64)mark('item-approach');
     if(!marks['weir-approach'] && s.s>=517.8)mark('weir-approach');
     if(s.s>=gate.s && s.s<gate.lipS && s.speed>15){
       const seconds=(gate.lipS-s.s)/(s.speed*.44704);
       if(seconds<.55)schedule('trick',(seconds-.074)*1000,()=>{
         key(HOP_KEY);key('KeyZ');key('KeyX');
         setTimeout(()=>{key('KeyZ',false);key('KeyX',false);key(HOP_KEY,false)},HOP_MS);
       });
     }
     if(x.trick?.kind && x.trick.progress>.44 && !marks[x.trick.kind])mark(x.trick.kind);
     for(const e of s.events){
       const id=[e.t??e.time,e.kind,e.actor,e.objectId,e.item].join('/');
       if(events.has(id))continue;events.set(id,e);
       if(e.actor==='player' && e.kind==='pickup'){
         if(!marks.collect)mark('collect');
         if(e.item==='doble' && !marks.doble)mark('doble');
       }
       if(e.actor==='player' && (e.kind==='clean-landing'||e.kind==='landing') && s.s>615 && !marks.landing)mark('landing');
     }
     if(s.s>360 && s.s<450 && !used && s.held) {key('KeyE');key('KeyE',false);used=true;}
     if(s.s>panelEntry-32 && s.s<panelEntry && s.speed>20){
       const along=prev&&s.time>prev.time?(s.s-prev.s)/(s.time-prev.time):s.speed*.44704;
       const seconds=(panelEntry-s.s)/Math.max(1,along);
       if(seconds<.72)schedule('lift',(seconds-.22)*1000,()=>key('KeyW',false));
     }
     if(s.s>panelEntry+1 && jobs.has('lift'))key('KeyW');
     if(x.glideTime>0 && !marks.glide)mark('glide');
     if(!trace.length || s.time-trace.at(-1).t>.22)trace.push({t:s.time,s:s.s,x:s.x,mph:s.speed,held:s.held,charge:x.carveCharge});
     if((STOP_AT && marks[STOP_AT]) || s.s>735 || s.finished || s.time>65) {study.done=true;for(const k of [...held])key(k,false);}
     prev=s;
   }
   if(performance.now()-start>105000)throw Error('Ride deadline');
   if(!study.done)requestAnimationFrame(frame);
  } catch(e){study.error=String(e);study.done=true;}
  study.events=Array.from(events.values());
 }
 requestAnimationFrame(frame);
})()"""

DRIVE = DRIVE_TEMPLATE.replace('HOP_KEY',"'ShiftLeft'").replace('HOP_MS','180')

def drive(b,root,night=False,stop_at=None,trick=None,hop_key='ShiftLeft',hop_ms=180):
    root.mkdir(parents=True,exist_ok=True)
    light='night' if night else 'day'
    route='ride.html?state='+light+'&rider=cafecito&mix=quiet'
    b.open(route,960,540 if trick else 600)
    inputs=DRIVE_TEMPLATE.replace('STOP_AT',json.dumps(stop_at)).replace('HOP_KEY',json.dumps(hop_key)).replace('HOP_MS',str(hop_ms))
    if trick in ('one-hander','can-can'):
        skip='KeyX' if trick=='one-hander' else 'KeyZ'
        inputs=inputs.replace(f"key('{skip}');",'').replace(f"key('{skip}',false);",'')
    b.js("document.querySelector('#pause').click();document.querySelector('#restart').click();"+inputs)
    seen=set()
    deadline=time.monotonic()+120
    while time.monotonic()<deadline:
        row=b.js('({done:courseStudy.done,names:Object.keys(courseStudy.marks)})')
        for name in row['names']:
            if name in seen: continue
            seen.add(name)
            image=b.js('courseStudy.images['+json.dumps(name)+']')
            (root/(light+'-'+name+'.jpg')).write_bytes(base64.b64decode(image))
            if name in ('grid','collect','superman','glide'): b.capture(root/(light+'-'+name+'-hud.png'))
        if row['done']: break
        time.sleep(.12)
    result=b.js("({done:courseStudy.done,marks:courseStudy.marks,events:courseStudy.events,keys:courseStudy.keys,trace:courseStudy.trace,error:courseStudy.error??null,viewport:[innerWidth,innerHeight],url:location.href,driver:'DOM buttons and keys on the normal grid'})")
    result['browserErrors']=b.errors
    (root/(light+'-course.json')).write_text(json.dumps(result,indent=2))
    print(light,result['done'],[(k,round(v['s'],1)) for k,v in result['marks'].items()],result['error'],flush=True)
    assert result['done'] and not result['error'] and not b.errors
    if trick:
        assert trick in seen,(trick,seen)
