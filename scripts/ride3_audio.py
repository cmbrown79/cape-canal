"""Compare game cues on the same Web Audio sample clock. No speaker playback."""
import base64
import json
import wave

def measure_cues(browser, root):
    root.mkdir(parents=True, exist_ok=True)
    browser.open('index.html?state=day',960,540)
    result=browser.js("""(async()=>{
      const frame=document.createElement('iframe');frame.hidden=true;document.body.append(frame);
      try{return await frame.contentWindow.eval(`(async()=>{
        const {motor}=await import('/app/sound.js'),rate=24000,duration=.52;
        const captures=[
          ['grid-3','countdown',3],['grid-2','countdown',2],['grid-1','countdown',1],['go','countdown',0],
          ...['cafecito','doble','citrus','stink'].map(item=>[item,'pickup',item]),
          ['approach','pickup-approach'],['respawn','pickup-respawn'],['hop','carve-hop'],
          ...[1,2,3].map(n=>['tier-'+n,'carve-tier',n]),
          ...['snowbird','chains','gasparilla','cafecito'].map(id=>[id+'-strike','impact',id]),
          ['doubloon','doubloon'],['spill','doubloon-spill'],['sputter','drag-launch','bog']];
        async function render(kind,arg,quiet){
          const ctx=new OfflineAudioContext(1,Math.ceil(rate*duration),rate);
          window.AudioContext=class {constructor(){return ctx}};
          const resume=ctx.resume.bind(ctx);
          Object.defineProperty(ctx,'resume',{value:()=>Promise.resolve()});
          const voice=motor({quiet}),st={speed:0,s:0,x:0,events:[],rival:{s:8,x:0}};
          voice.toggle();voice.update(st,false);
          const paused=ctx.suspend(.08), rendered=ctx.startRendering();
          await paused;
          if(kind==='countdown') voice.countdown(arg);
          else if(kind==='impact')voice.impact('bash',false,arg);
          else if(kind){st.events.push({kind,item:arg,tier:arg,result:arg,s:6,x:0,actor:'player'});voice.update(st,false);}
          await resume();return (await rendered).getChannelData(0);
        }
        const bed=await render(null,null,true),samples=[],metrics={};
        for(const [name,kind,arg] of captures){
          const original=await render(kind,arg,false),low=await render(kind,arg,true);
          let rms=0,ref=0,diff=0,peak=0,hash=0;
          for(let i=0;i<low.length;i++){
            rms+=low[i]**2;ref+=original[i]**2;diff+=(low[i]-bed[i])**2;peak=Math.max(peak,Math.abs(low[i]));
            const n=Math.round(low[i]*32767);hash=(Math.imul(hash,31)+n)|0;
            samples.push(n&255,(n>>8)&255);
          }
          metrics[name]={gainDB:10*Math.log10(rms/ref),cueRmsDBFS:10*Math.log10(diff/low.length),peak,hash};
        }
        let chars='';for(let i=0;i<samples.length;i+=8192)chars+=String.fromCharCode(...samples.slice(i,i+8192));
        return {metrics,rate,duration:captures.length*duration,pcm:btoa(chars)};
      })()`);}finally{frame.remove()}
    })()""")
    with wave.open(str(root/'quiet-ride3-cues.wav'),'wb') as wav:
        wav.setparams((1,2,result['rate'],0,'NONE','not compressed'))
        wav.writeframes(base64.b64decode(result.pop('pcm'),validate=True))
    (root/'ride3-audio.json').write_text(json.dumps(result,indent=2))
    for name,data in result['metrics'].items():
        assert abs(data['gainDB']+6)<.02 and data['cueRmsDBFS']>-66, (name,data)
    assert len({d['hash'] for d in result['metrics'].values()})==len(result['metrics'])
    assert not browser.errors,browser.errors
    print(len(result['metrics']),'distinct cues in the game mix, same six-decibel reduction',flush=True)


def ride_respawn(browser,root):
    """Observe the distant rival's returned pickup from the ordinary delayed grid."""
    root.mkdir(parents=True,exist_ok=True)
    browser.open('ride.html?state=day&rider=cafecito&mix=quiet',960,600)
    browser.js("""(async()=>{
      const c=new AudioContext();
      const sink=c.sinkId?.type;
      await c.close();
      if(sink!=='none')throw Error('Silent capture sink required');
      const starts=new WeakSet(),tones=[];
      const P=AudioParam.prototype,start=P.setValueAtTime,ramp=P.exponentialRampToValueAtTime;
      P.setValueAtTime=function(hz,t){if(hz===750)starts.add(this);return start.call(this,hz,t);};
      P.exponentialRampToValueAtTime=function(hz,t){
        if(hz===1060 && starts.has(this))tones.push(rideTelemetry().time);
        return ramp.call(this,hz,t);
      };
      const throttle=down=>document.querySelector('#water').dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',
        {key:'w',code:'KeyW',bubbles:true}));
      let gas=false;
      const stop=()=>{throttle(false);P.setValueAtTime=start;P.exponentialRampToValueAtTime=ramp;};
      window.respawnReceipt={sink,tones};
      function sample(){
        const s=rideTelemetry();
        if(s.time>=4 && !gas){throttle(true);gas=true;respawnReceipt.gasAt=s.time;}
        const event=s.events.findLast(e=>e.kind==='pickup-respawn' && e.actor==='rival' &&
          s.time-e.time<.12 && Math.hypot(s.x-e.x,s.s-e.s)<52 && Math.abs(s.s-s.rivalS)>33);
        if(event && tones.some(t=>Math.abs(event.time-t)<.13)){
          Object.assign(respawnReceipt,{event,sourceM:Math.hypot(s.x-event.x,s.s-event.s),
            rivalDistanceAlongCanalM:Math.abs(s.s-s.rivalS),done:true});stop();
        }else if(s.time>32){respawnReceipt.done=true;stop();}
        else requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    })()""")
    bounds=browser.js("(()=>{const b=document.querySelector('#audio').getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()")
    for kind in ['mousePressed','mouseReleased']:
        browser.call('Input.dispatchMouseEvent',type=kind,x=bounds[0],y=bounds[1],button='left',clickCount=1)
    receipt=browser.js("new Promise(resolve=>{function poll(){if(respawnReceipt.done)resolve(respawnReceipt);else requestAnimationFrame(poll)}poll()})")
    receipt['soundButton']=browser.js("document.querySelector('#audio').textContent")
    receipt['browserErrors']=browser.errors
    (root/'respawn-browser.json').write_text(json.dumps(receipt,indent=2))
    assert receipt.get('event') and receipt['soundButton']=='Sound low' and not browser.errors,receipt
