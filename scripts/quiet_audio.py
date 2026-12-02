"""Measure and record both mix levels with the shipped motor on a sample clock."""
import base64
import json
import wave


def quiet_audio(browser,root):
    root.mkdir(parents=True,exist_ok=True)
    browser.open('ride.html?state=day&rider=cafecito&mix=quiet',960,540)
    # Check the actual button on the real route and the monitor used by this
    # QA session. The comparison itself is deterministic and offline.
    sink=browser.js("""(async()=>{
      const context=new AudioContext(),sink=context.sinkId;
      await context.close();
      if(sink?.type!=='none')throw Error('Capture browser did not select the silent sink');
      const button=document.querySelector('#audio');button.click();const label=button.textContent;
      button.click();return {sink:sink.type,label,muted:button.getAttribute('aria-pressed')==='false'};
    })()""")
    assert sink=={'sink':'none','label':'Sound low','muted':True},sink
    samples=browser.js("""(async()=>{
      const frame=document.createElement('iframe');frame.hidden=true;document.body.append(frame);
      const win=frame.contentWindow;
      try{
        return await win.eval(`(async()=>{
          const {motor}=await import(new URL('/app/sound.js',document.baseURI).href);
          const rate=32000,duration=7.2;
          async function render(quiet,cues){
            const ctx=new OfflineAudioContext(1,Math.ceil(duration*rate),rate);
            const resumeRender=ctx.resume.bind(ctx);
            window.AudioContext=class {constructor(){return ctx}};
            Object.defineProperty(ctx,'resume',{value:()=>Promise.resolve()});
            const sound=motor({quiet}),state={speed:0,events:[],drag:{rev:0},cafeHeat:0};
            sound.toggle();
            const masks=new Map([[2,3],[12,2],[22,1],[32,0]]);
            function update(i){
              const racing=i>=32;
              state.drag.rev=racing?0:Math.min(.72,i*.035);
              state.speed=racing?Math.min(78,(i-32)*4):0;
              state.cafeHeat=i>=98?Math.max(0,1-(i-98)/36):0;
              if(!cues)state.cafeHeat=0;
              if(state.cafeHeat)state.speed+=17*state.cafeHeat;
              sound.update(state,false,!racing);
              if(cues){
                if(masks.has(i))sound.countdown(masks.get(i));
                if(i===58)sound.impact('bash',false);
                if(i===76)sound.impact('kick',false);
              }
            }
            update(0);
            let next=ctx.suspend(.05);
            const rendered=ctx.startRendering();
            for(let i=1;i<144;i++){
              await next;update(i);
              if(i+1<144)next=ctx.suspend((i+1)*.05);
              await resumeRender();
            }
            return (await rendered).getChannelData(0);
          }
          const original=await render(false,true),quiet=await render(true,true),bed=await render(true,false);
          const windows={countdown:[.10,.25],go:[1.60,1.85],engine:[2.20,2.60],
            strike:[2.90,3.06],kick:[3.80,4.02],surge:[4.90,5.16],whole:[0,duration]};
          const metrics={};
          for(const [name,[from,to]] of Object.entries(windows)){
            let aa=0,bb=0,diff=0,peak=0,n=0;
            for(let i=Math.round(from*rate);i<Math.round(to*rate);i++){
              aa+=original[i]**2;bb+=quiet[i]**2;diff+=(quiet[i]-bed[i])**2;peak=Math.max(peak,Math.abs(quiet[i]));n++;
            }
            const db=x=>10*Math.log10(Math.max(x,1e-20));
            metrics[name]={changeDB:db(bb/aa),normalRmsDBFS:db(aa/n),quietRmsDBFS:db(bb/n),
              quietPeakDBFS:20*Math.log10(peak),cueContributionDBFS:db(diff/n)};
          }
          const pcm=new Uint8Array(quiet.length*2),view=new DataView(pcm.buffer);
          for(let i=0;i<quiet.length;i++)view.setInt16(i*2,Math.round(Math.max(-1,Math.min(1,quiet[i]))*32767),true);
          let bytes='';for(let i=0;i<pcm.length;i+=8192)bytes+=String.fromCharCode(...pcm.subarray(i,i+8192));
          return {metrics,rate,duration,pcm:btoa(bytes)};
        })()`);
      }finally{frame.remove();}
    })()""")
    pcm=base64.b64decode(samples.pop('pcm'),validate=True)
    with wave.open(str(root/'quiet-sound-check.wav'),'wb') as output:
        output.setparams((1,2,samples['rate'],0,'NONE','not compressed'))
        output.writeframes(pcm)
    report=dict(monitor=sink,**samples)
    (root/'quiet-sound-check.json').write_text(json.dumps(report,indent=2))
    for row in samples['metrics'].values():
        assert abs(row['changeDB']+6)<.015,row
    for name in ('countdown','go','strike','kick','surge'):
        assert samples['metrics'][name]['cueContributionDBFS']>-65,name
    assert not browser.errors,browser.errors
    print(report,flush=True)
