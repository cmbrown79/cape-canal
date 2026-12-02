"""Capture the grid, short road jump, sheriff's fee and receipt via ordinary controls."""
import json
from reride_checks import key

def hold_rendered_frames(b):
    # The next render callback waits outside the game until CDP has copied the
    # composited frame. The current render, input, HUD and canvas stay intact.
    b.call('Page.addScriptToEvaluateOnNewDocument',source="""{
      const raf=window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame=function(callback){
        if(callback.name!=='render')return raf(callback);
        return raf(function renderWhenReleased(ms){
          if(window.officialFrameHeld){raf(renderWhenReleased);return;}
          callback(ms);
          const test=window.officialFrameTest;
          if(test && window.rideTelemetry && test(rideTelemetry())){
            window.officialFrameHeld=true;window.officialFrameTest=null;
          }
        });
      };
    }""")

def run(b, root):
    root.mkdir(parents=True,exist_ok=True)
    hold_rendered_frames(b)
    b.open('ride.html?state=day&rider=cafecito&mix=quiet',960,600)
    print('Official capture on',b.js('location.href'),flush=True)
    sink=b.js("""(async()=>{const c=new AudioContext(),sink=c.sinkId;await c.close();return sink?.type})()""")
    assert sink=='none',sink
    b.js("document.querySelector('#pause').click();document.querySelector('#restart').click()")
    def wait(condition):
        return b.js("""new Promise((resolve,reject)=>{const end=performance.now()+36000;
        function check(){const s=rideTelemetry();
          if("""+condition+""")resolve(s);
          else if(performance.now()>end)reject(new Error('Ride condition expired at '+s.s+' m, '+s.time+' s'));
          else requestAnimationFrame(check);
        }check()})""")
    marks={}
    def capture(name):
        marks[name]=b.js("""(()=>{const s=rideTelemetry();return {phase:s.phase,time:s.time,s:s.s,x:s.x,
            mph:s.speed,official:s.official,held:s.held,charge:s.charge,call:document.querySelector('.official-call').textContent,
            signedResult:document.querySelector('#result').textContent,book:document.querySelector('.official-book').textContent}})()""")
        b.capture(root/(name+'.png'))
        print(name,round(marks[name]['s'],2),marks[name]['call'],flush=True)
    def hold_when(condition):
        b.js("window.officialFrameTest=s=>("+condition+");window.officialFrameHeld=false")
    def save_held(name):
        wait('window.officialFrameHeld')
        capture(name)
        assert marks[name]['time']==b.js('rideTelemetry().time')
    wait("s.phase==='countdown' && s.official.job==='grid'")
    capture('grid-after')
    b.js("""window.officialRideEvents=[];window.officialRideTrace=[];window.officialObserve=true;
      {const seen=new Set();function sample(){if(!window.officialObserve)return;
        const s=rideTelemetry(); for(const e of s.events){const id=[e.time,e.kind,e.actor,e.objectId].join('/');
          if(!seen.has(id)){seen.add(id);officialRideEvents.push(e);}}
        if(s.official.job==='tow' || (!officialRideTrace.length || s.time-officialRideTrace.at(-1).time>.25))
          officialRideTrace.push({time:s.time,s:s.s,x:s.x,y:s.y,mph:s.speed,held:s.held,charge:s.charge,official:s.official});
        requestAnimationFrame(sample)}sample()}""")
    key(b,True,'w','KeyW',87)
    try:
        wait('s.s>=565')
        key(b,False,'w','KeyW',87)
        key(b,True,'s','KeyS',83)
        wait('s.speed<22')
        key(b,False,'s','KeyS',83)
        # Coast at the foot of the wedge, then hold gas on the final metres.
        wait('s.s>=602')
        key(b,True,'w','KeyW',87)
        hold_when("s.official.citation && s.official.line && s.official.feeIcon && s.time-s.official.citation.started>=.93")
        save_held('road-citation')
        hold_when("s.official.citation && s.official.line && s.time-s.official.citation.started>=1.56")
        save_held('road-tow')
        b.js("window.officialFrameHeld=false")
        wait("officialRideEvents.some(e=>e.actor==='player' && e.kind==='recovery' && e.site==='road')")
        wait('s.s>650')
        capture('road-retry')
        wait("s.phase==='finished'")
        capture('signed-receipt')
        data=b.js("({events:officialRideEvents.filter(e=>e.actor==='player'),trace:officialRideTrace})")
        citation=next(e for e in data['events'] if e['kind']=='official-citation')
        release=next(e for e in data['events'] if e['kind']=='recovery' and e.get('site')=='road')
        assert citation['item'] and release['elapsed']<=2.5 and release['speed']>0
        assert 'S. Moretti' in marks['signed-receipt']['signedResult']
        assert marks['road-citation']['official']['feeIcon'] and marks['road-tow']['official']['line']
        assert all('Signed S. Moretti' in marks[k]['call'] for k in ('road-tow','road-citation'))
        report=dict(route=b.js('location.href'),viewport=[960,600],sink=sink,gameSound=b.js("document.querySelector('#audio').textContent"),
                    driver='Normal W/S via CDP; full Eureka course, no race-state overrides',citation=citation,release=release,marks=marks,browserErrors=b.errors,**data)
        (root/'browser-tow.json').write_text(json.dumps(report,indent=2))
        print('Road citation',citation,'Released',release,flush=True)
        assert not b.errors,b.errors
    except Exception:
        diagnostic=b.js("({state:rideTelemetry(),events:officialRideEvents.filter(e=>e.actor==='player'),last:officialRideTrace.slice(-60)})")
        (root/'browser-attempt.json').write_text(json.dumps(diagnostic,indent=2))
        raise
    finally:
        key(b,False,'s','KeyS',83);key(b,False,'w','KeyW',87)
        b.js('window.officialObserve=false;window.officialFrameHeld=false')

def grid(b, root):
    hold_rendered_frames(b)
    result=[]
    for course,w,h,name in [('eureka',960,600,'grid-signal'),('eureka',390,844,'grid-phone'),
                             ('eureka-loop',390,844,'grid-flag-phone')]:
        b.open('ride.html?state=day&rider=cafecito&mix=quiet&course='+course,w,h)
        b.js("""document.querySelector('#pause').click();document.querySelector('#restart').click();
            if(!document.querySelector('#start-race').hidden)document.querySelector('#start-race').click();""")
        b.js("window.officialFrameTest=s=>s.phase==='countdown' && s.official.job==='grid' && ['2','1'].includes(s.official.beat)")
        row=b.js("""new Promise(resolve=>{function f(){const s=rideTelemetry();
          if(window.officialFrameHeld)
            resolve({beat:s.official.beat,s:s.official.s,x:s.official.x,viewport:[innerWidth,innerHeight],url:location.href});
          else requestAnimationFrame(f)}f()})""")
        b.capture(root/(name+'.png'));result.append(dict(name=name,**row))
        b.js('window.officialFrameHeld=false')
    (root/'browser-grids.json').write_text(json.dumps(result,indent=2))
    assert not b.errors,b.errors
