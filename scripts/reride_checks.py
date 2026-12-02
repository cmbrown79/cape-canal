"""Exercise the owner's re-ride through the shipped DOM and keyboard controls."""
import base64
import json
import time
from pathlib import Path
from urllib.parse import urlencode


def next_paint(browser):
    browser.js('new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))')


def key(browser, down, name, code, number):
    browser.call('Input.dispatchKeyEvent',type='keyDown' if down else 'keyUp',key=name,code=code,windowsVirtualKeyCode=number)


def pickup_distance(browser, root):
    """Read each off-line item at speed, using the rider's actual chase camera."""
    root.mkdir(parents=True, exist_ok=True)
    objects = json.loads(Path('data/eureka.json').read_text())['raceDressing']['objects']
    targets = [next(o for o in objects if o['kind'] == kind) for kind in ('cafecito', 'citrus', 'stink')]
    frames = []
    for light in ('day', 'night'):
        browser.open('ride.html?state='+light+'&rider=cafecito',1280,720)
        # A reload can hitch on the first draw. Warm the normal chase view and
        # arm all distance marks on the same grid before the accelerator goes down.
        browser.js("new Promise(ok=>{function warm(){if(rideTelemetry().frames>=30)ok();else requestAnimationFrame(warm)}warm()})")
        browser.js("""(()=>{
          document.querySelector('#pause').click();
          document.querySelector('#restart').click();
          const targets=""" + json.dumps(targets) + """, frames=[];
          window.pickupFrames=frames;
          const key=(type)=>window.dispatchEvent(new KeyboardEvent(type,{key:'w',code:'KeyW',bubbles:true}));
          key('keydown');
          function mark(){
            const st=rideTelemetry(),obj=targets[frames.length];
            if(st.s>=obj.s-83){
              frames.push({s:st.s,mph:st.speed,t:st.time,
                image:document.querySelector('#water').toDataURL('image/png').split(',').at(-1)});
            }
            if(frames.length<targets.length)requestAnimationFrame(mark);else key('keyup');
          }
          requestAnimationFrame(mark);
        })()""")
        try:
            for i,obj in enumerate(targets):
                frame=browser.js("""new Promise((ok,fail)=>{const until=performance.now()+37000;
                    function ready(){if(window.pickupFrames?.length>""" + str(i) + """)ok(pickupFrames[""" + str(i) + """]);
                      else if(performance.now()>until)fail('Pickup approach timed out');else requestAnimationFrame(ready)}
                    ready()})""")
                station=obj['s']
                name='pickup-'+light+'-'+obj['kind']
                assert 65 <= station-frame['s'] <= 85, (name,station,frame['s'])
                (root/(name+'.png')).write_bytes(base64.b64decode(frame['image'],validate=True))
                frames.append(dict(frame=name,target=obj['id'],targetStation=station,mph=frame['mph'],
                                   distanceM=station-frame['s'],raceTime=frame['t']))
        finally:
            key(browser,False,'w','KeyW',87)
    assert not browser.errors, browser.errors
    (root/'pickup-distance.json').write_text(json.dumps(frames,indent=2))
    print(frames,flush=True)


def lesson(b, root):
    root.mkdir(parents=True,exist_ok=True)
    b.open('ride.html?rider=cafecito&state=day',1440,810)
    b.js("document.querySelector('#pause').click();document.querySelector('#restart').click()")
    b.js("""window.lessonFrames=[];window.lessonRecord=t=>{const s=rideTelemetry();
      const f={ms:t,s:s.s,phase:s.phase,beat:s.beat,raceTime:s.time,speed:s.speed,
        prompt:document.querySelector('#reach-prompt').textContent,visible:!document.querySelector('#reach-prompt').hidden,
        bindings:[...document.querySelectorAll('[data-action]')].map(b=>[b.dataset.action,b.dataset.ready])};
      if(!lessonFrames.length || s.beat!==lessonFrames.at(-1).beat || s.phase!==lessonFrames.at(-1).phase || f.visible!==lessonFrames.at(-1).visible)lessonFrames.push(f);
      if(s.time<2.5)requestAnimationFrame(lessonRecord)};requestAnimationFrame(lessonRecord)""")
    key(b,True,'ArrowUp','ArrowUp',38)
    b.capture(root/'countdown.png')
    b.js("new Promise(ok=>{function tick(){if(rideTelemetry().phase==='racing')ok();else requestAnimationFrame(tick)}tick()})")
    b.capture(root/'go.png')
    key(b,True,'z','KeyZ',90);key(b,False,'z','KeyZ',90)
    b.js("new Promise(ok=>{function tick(){if(rideTelemetry().time>2.52)ok();else requestAnimationFrame(tick)}tick()})")
    key(b,False,'ArrowUp','ArrowUp',38)
    log=b.js('lessonFrames')
    (root/'lesson.json').write_text(json.dumps(log,indent=2))
    beats=[f['beat'] for f in log]
    assert all(n in beats for n in ['3','2','1','GO']),beats
    assert all(f['raceTime']==0 and f['s']==0 for f in log if f['phase']=='countdown')
    assert any(f['visible'] for f in log),log
    b.js("document.querySelector('#pause').click(); document.querySelector('#pit-riders').click()")
    assert b.js("document.querySelector('#rider-select').open")
    b.capture(root/'game-select.png')
    b.js("""document.querySelector('#rider-slots [data-rider=euro]').click();
      document.querySelector('#variants [data-variant=greta]').click();document.querySelector('#confirm-rider').click()""")
    next_paint(b)
    assert b.js("rideTelemetry().modelId==='euro-greta' && rideTelemetry().phase==='countdown'")
    print('Verified countdown, stationary grid, first reach prompt and pit selection',flush=True)


def lineup(b,root):
    root.mkdir(parents=True,exist_ok=True)
    b.open('index.html?state=day&t=1',1440,810)
    tabs=b.js("document.querySelectorAll('#slips button').length")
    results={}
    for i in range(tabs):
        b.js("document.querySelectorAll('#slips button')["+str(i)+"].click()")
        next_paint(b)
        b.capture(root/('slip-'+str(i+1)+'.png'))
        visible=b.js("[...document.querySelectorAll('.roster-button')].filter(el=>!el.hidden).map(el=>el.dataset.rider)")
        for id in visible:
            if id in results:continue
            b.js(f"document.querySelector('.roster-button[data-rider={id}]').click()")
            row=b.js("""(()=>{const d=document.querySelector('#card'),r=d.querySelector('.ride-as');
                return {id:d.dataset.rider,name:d.querySelector('h2').textContent,play:r.hidden?null:r.href,film:d.querySelector('.film').textContent}})()""")
            if id=='euro':
                b.js("document.querySelector('#variants input[value=greta]').click()");next_paint(b)
                row['greta']=b.js("document.querySelector('.ride-as').href")
                b.capture(root/'greta-card.png')
                assert 'variant=greta' in row['greta']
            if id=='moretti':assert row['play'] is None
            else:assert 'rider='+id in row['play']
            assert row['film']
            results[id]=row
            b.js("document.querySelector('#card .close').click()")
    assert len(results)==14 and sum(bool(e['play']) for e in results.values())==13
    b.open('ride.html?start=crossing&state=day',390,844)
    b.js("document.querySelector('#change-rider').click()")
    b.capture(root/'phone-select.png')
    choices=b.js("[...document.querySelectorAll('#rider-slots [data-rider]')].map(el=>el.dataset.rider)")
    assert set(choices)==set(results)-{'moretti'}
    for id in choices:
        b.js(f"document.querySelector('#rider-slots [data-rider={id}]').click()")
        assert b.js("document.querySelector('#pick-name').textContent")==results[id]['name']
    (root/'card-routes.json').write_text(json.dumps(results,indent=2));print('14 dock entries and 13 game slots verified',flush=True)


def signatures(b,root):
    from pathlib import Path
    root.mkdir(parents=True,exist_ok=True)
    log=[]
    people=json.loads(Path('data/roster.json').read_text())
    for person in people:
        if person['role']!='racer':continue
        for variant in person.get('variants',[None]):
            model=variant['modelId'] if variant else person['id']
            q={'rider':person['id'],'state':'day','action':'strike'}
            if variant:q['variant']=variant['id']
            b.open('ride.html?'+urlencode(q),1280,720);next_paint(b)
            st=b.js('rideTelemetry()')
            assert st['modelId']==model and st['shotEvent']['hit'],(model,st)
            b.capture(root/('strike-'+model+'.png'))
            log.append({'model':model,'event':st['shotEvent']})
    for age in [.08,.85,1.75,2.74]:
        b.open('ride.html?state=day&rider=cafecito&action=cafecito&age='+str(age),1280,720);next_paint(b)
        st=b.js('rideTelemetry()')
        log.append({k:st.get(k) for k in ['modelId','cafeHeat','fov','cameraDistance','speed','shotEvent']})
        b.capture(root/('cafecito-'+str(age)+'.png'))
    assert log[-4]['cafeHeat']>log[-1]['cafeHeat']
    b.open('ride.html?state=day&rider=cafecito&action=kick',1280,720);next_paint(b)
    b.capture(root/'chancleta.png')
    (root/'signature-events.json').write_text(json.dumps(log,indent=2))
    print('Captured each connected signature, chancleta and four phases of the surge',flush=True)


def surge_run(b, root, quiet=False):
    """Record the actual first pickup, its discharge, and the full heat tail."""
    import base64
    root.mkdir(parents=True, exist_ok=True)
    hook = b.call('Page.addScriptToEvaluateOnNewDocument', source="""
      const originalConnect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function(...args) {
        if (args[0] === this.context.destination && !window.audioTap) {
          const stream = this.context.createMediaStreamDestination();
          const meter = this.context.createAnalyser();
          originalConnect.call(this,stream); originalConnect.call(this,meter);
          window.audioTap={stream,meter};
        }
        return originalConnect.apply(this,args);
      };""")['identifier']
    try:
        route='ride.html?state=day&rider=cafecito'+('&mix=quiet' if quiet else '')
        b.open(route,960,540)
        # A trusted click both unlocks Web Audio and exercises the actual toggle.
        x,y=b.js("(()=>{const r=document.querySelector('#audio').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()")
        for kind in ['mousePressed','mouseReleased']:
            b.call('Input.dispatchMouseEvent',type=kind,x=x,y=y,button='left',clickCount=1)
        b.js("new Promise(ok=>{function warm(){if(rideTelemetry().frames>=45)ok();else requestAnimationFrame(warm)}warm()})")
        b.js("""new Promise((ok,fail)=>{
          document.querySelector('#pause').click();document.querySelector('#restart').click();
          window.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',code:'ArrowUp',bubbles:true}));
          const until=performance.now()+24000;
          let previous=rideTelemetry(),direction=0;
          function steer(next){
            if(direction===next)return;
            const send=(d,kind)=>window.dispatchEvent(new KeyboardEvent(kind,{
              code:d>0?'KeyD':'KeyA',key:d>0?'d':'a',bubbles:true}));
            if(direction)send(direction,'keyup');
            direction=next;
            if(direction)send(direction,'keydown');
          }
          function tick(){
            const s=rideTelemetry();
            if(s.held==='cafecito' && document.querySelector('[data-action=item]').dataset.ready==='true'){
              steer(0);ok();return;
            }
            if(s.s>148 || performance.now()>until){steer(0);fail('Missed off-line cup at '+s.x);return;}
            const vx=(s.x-previous.x)/Math.max(1/120,s.time-previous.time);
            const error=3.35-s.x-.46*vx;
            steer(s.phase==='racing' && s.s>9 && Math.abs(error)>.42?Math.sign(error):0);
            previous=s;requestAnimationFrame(tick);
          }tick();
        })""")
        assert b.js("document.querySelector('[data-action=item]').dataset.ready==='true'")
        b.js("""const stream=document.querySelector('canvas').captureStream(30);
          stream.addTrack(audioTap.stream.stream.getAudioTracks()[0]);
          const chunks=[],rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8,opus',videoBitsPerSecond:2800000});
          window.endClip=()=>new Promise(ok=>{rec.onstop=()=>{const f=new FileReader();f.onload=()=>ok(f.result.split(',')[1]);f.readAsDataURL(new Blob(chunks,{type:'video/webm'}))};rec.stop()});
          rec.ondataavailable=e=>chunks.push(e.data);rec.start(250);
          window.heatTrace=[];const wave=new Float32Array(audioTap.meter.fftSize);
          const from=rideTelemetry().time;
          let firedAt;
          window.surgeFrame=null;
          function sample(){const s=rideTelemetry();audioTap.meter.getFloatTimeDomainData(wave);
            if(s.cafeHeat>0 && firedAt===undefined){
              firedAt=s.time;
              window.surgeFrame=document.querySelector('canvas').toDataURL('image/png').split(',').at(-1);
            }
            heatTrace.push({t:s.time-from,station:s.s,mph:s.speed,heat:s.cafeHeat,fov:s.fov,range:s.cameraDistance,
                rms:Math.sqrt(wave.reduce((a,v)=>a+v*v,0)/wave.length),held:s.held});
            if(firedAt===undefined?s.time-from<25:s.time-firedAt<3.3)requestAnimationFrame(sample)} sample();""")
        b.capture(root/'surge-ready.png')
        key(b,True,'c','KeyC',67);next_paint(b);key(b,False,'c','KeyC',67)
        b.capture(root/'surge-fired.png')
        b.js("""new Promise(ok=>{const end=rideTelemetry().time+3.2;function tick(){if(rideTelemetry().time>=end)ok();else requestAnimationFrame(tick)}tick()})""")
        rows=b.js('heatTrace')
        at_fire=b.js('window.surgeFrame')
        if at_fire:(root/'surge-first-frame.png').write_bytes(base64.b64decode(at_fire,validate=True))
        key(b,False,'ArrowUp','ArrowUp',38)
        blob=b.js('endClip()')
        (root/'surge-run.webm').write_bytes(base64.b64decode(blob))
        (root/'surge-run.json').write_text(json.dumps(rows,separators=(',',':')))
        assert max(r['heat'] for r in rows)>.9 and rows[-1]['heat']==0
        assert max(r['rms'] for r in rows)>.01 and max(r['mph'] for r in rows)>100
        print('Surge captured with audio',len(rows),'samples, peak MPH',max(r['mph'] for r in rows),flush=True)
    finally:
        b.call('Page.removeScriptToEvaluateOnNewDocument',identifier=hook)


def practice(b, root):
    """Follow the pit's course control while retaining Greta as the chosen rider."""
    root.mkdir(parents=True,exist_ok=True)
    b.open('ride.html?state=day&rider=euro&variant=greta',1440,810)
    summaries=[]
    for course in ['mast','highlander','eureka']:
        if not b.js("document.querySelector('#pit').open"):
            b.js("document.querySelector('#pause').click()")
        b.js("document.querySelector('#course-picker').value="+json.dumps(course)+";document.querySelector('#enter-course').click()")
        end=time.monotonic()+25
        while time.monotonic()<end:
            if b.js("typeof rideTelemetry==='function' && rideTelemetry().course==="+json.dumps(course)):break
            time.sleep(.12)
        st=b.js("rideTelemetry()")
        assert st['course']==course and st['modelId']=='euro-greta'
        if course=='eureka':break
        key(b,True,'ArrowUp','ArrowUp',38)
        end=time.monotonic()+40
        while time.monotonic()<end:
            st=b.js('rideTelemetry()')
            if st['finished']:break
            time.sleep(.12)
        key(b,False,'ArrowUp','ArrowUp',38)
        assert st['finished'] and st['s']>240
        summaries.append({k:st[k] for k in ['course','modelId','s','time','score','waterType']})
        b.capture(root/(course+'-results.png'))
    for course in ['mast','highlander']:
        b.open('ride.html?course='+course+'&rider=euro&variant=greta&state=day&shot=site',1440,810)
        b.js("new Promise(ok=>{function tick(){if(rideTelemetry().frames>10)ok();else requestAnimationFrame(tick)}tick()})")
        b.capture(root/(course+'-shore.png'))
    assert not b.errors,b.errors
    (root/'practice.json').write_text(json.dumps(summaries,indent=2))
    print(summaries,flush=True)


def replay(b, root):
    root.mkdir(parents=True,exist_ok=True)
    b.open('ride.html?state=day&rider=influencer',1280,720)
    b.js("document.querySelector('#pause').click();document.querySelector('#restart').click()")
    key(b,True,'w','KeyW',87)
    def until(t):
        b.js(f"new Promise(ok=>{{function frame(){{if(rideTelemetry().time>={t})ok();else requestAnimationFrame(frame)}}frame()}})")
    for when in [.05,1.1,2.16]:
        until(when)
        key(b,True,'z','KeyZ',90);next_paint(b);key(b,False,'z','KeyZ',90)
    until(4.0)
    key(b,False,'w','KeyW',87)
    st=b.js('rideTelemetry()')
    b.js("document.querySelector('#pause').click()")
    next_paint(b)
    report=dict(events=st['events'],filmed=st['filmedWipeouts'],available=b.js("!document.querySelector('#wipeout-replays').hidden"))
    (root/'influencer-replay.json').write_text(json.dumps(report,indent=2))
    assert report['filmed']>0 and report['available'],report
    b.js("document.querySelector('#wipeout-replays button').click()")
    next_paint(b)
    b.capture(root/'influencer-replay.png')
    b.js("document.querySelector('#restart').click()")
    assert b.js("document.querySelector('#wipeout-replays').hidden")
    print('Replayed actual rival wipeout from the pit and cleared replay on restart',flush=True)


def combat_speed(b, root):
    """Use ordinary inputs at race pace and save the first-use item/SUPER plates."""
    root.mkdir(parents=True, exist_ok=True)
    evidence = []
    def wait_for(test):
        b.js("""new Promise((resolve,reject)=>{const until=performance.now()+35000;
          function frame(){const s=rideTelemetry();if(""" + test + """)resolve();
          else if(performance.now()>until || s.finished)reject('Missed '+s.time+' s / '+s.s+' m');
          else requestAnimationFrame(frame)}frame()})""")
    def tap(name, code, vk):
        key(b,True,name,code,vk)
        next_paint(b)
        key(b,False,name,code,vk)
    def visible_action(action, words):
        condition = """document.querySelector('[data-action=%s]').dataset.ready==='true' &&
            !document.querySelector('#reach-prompt').hidden &&
            document.querySelector('#reach-prompt').textContent.includes(%s)""" % (action, json.dumps(words))
        wait_for(condition)
        evidence.append(dict(prompt=b.js("document.querySelector('#reach-prompt').textContent"), time=b.js('rideTelemetry().time')))
    for action, name, code, vk in [('bash','z','KeyZ',90),('kick','x','KeyX',88)]:
        b.open('ride.html?state=day&rider=cafecito',1280,720)
        key(b,True,'w','KeyW',87)
        try:
            st=b.js("""new Promise((ok,fail)=>{function tick(){const s=rideTelemetry();
                if(s.speed>=70 && s.inReach && s.actionReady.strike && s.actionReady.kick)ok(s);
                else if(s.time>5.5)fail('No high-speed window at browser refresh rate');
                else requestAnimationFrame(tick)}tick()})""")
            tap(name,code,vk)
            contact=b.js("rideTelemetry().events.findLast(e=>e.actor==='player' && e.kind==="+json.dumps(action)+")")
            assert st['speed']>=70 and contact and contact['hit'], (st,contact)
            evidence.append(dict(entryMPH=st['speed'],contact=contact))
            b.capture(root/('at-speed-'+action+'.png'))
            if action=='bash':
                visible_action('item','Press C')
                b.capture(root/'first-cup-prompt.png')
                tap('c','KeyC',67)
                visible_action('super','Press Space')
                b.capture(root/'first-super-prompt.png')
                tap(' ','Space',32)
                assert b.js("rideTelemetry().events.some(e=>e.kind==='super' && e.duration===7)")
                evidence.append(dict(superEvent=b.js("rideTelemetry().events.findLast(e=>e.kind==='super')")))
        finally:
            key(b,False,'w','KeyW',87)
    assert not b.errors, b.errors
    (root/'combat-speed.json').write_text(json.dumps(evidence,indent=2))
    print(evidence,flush=True)


def wall_recovery(b,root):
    """A real full-course start, deliberate underpowered jump, same-side retry."""
    root.mkdir(parents=True,exist_ok=True)
    b.open('ride.html?state=day&rider=cafecito',960,540)
    key(b,True,'w','KeyW',87)
    try:
        b.js("""window.wallRide={rows:[],events:[],seen:new Set(),done:false,brake:false};
          function observe(){const r=window.wallRide,s=rideTelemetry();
            r.rows.push({t:s.time,s:s.s,x:s.x,y:s.y,mph:s.speed});
            for(const e of s.events){const id=[e.time,e.kind,e.actor].join('/');
              if(!r.seen.has(id)){r.seen.add(id);r.events.push(e)}}
            const brake=s.s>565 && s.s<616 && !r.events.some(e=>e.obstacle==='crossing') && s.speed>20;
            if(brake!==r.brake){window.dispatchEvent(new KeyboardEvent(brake?'keydown':'keyup',
              {key:'s',code:'KeyS',bubbles:true}));r.brake=brake}
            if(s.s>690 || s.finished || s.time>85) r.done=true; else requestAnimationFrame(observe)}
          observe()""")
        def wait_for(expr):
            b.js("""new Promise((ok,fail)=>{const until=performance.now()+38500;
              function tick(){if("""+expr+""")ok();else if(wallRide.done || performance.now()>until)fail('missed ride condition at '+rideTelemetry().s);
              else requestAnimationFrame(tick)}tick()})""")
        wait_for('rideTelemetry().s>543')
        b.capture(root/'gate-approach.png')
        wait_for("wallRide.events.some(e=>e.kind==='head-on' && e.obstacle==='crossing' && e.actor==='player')")
        b.capture(root/'short-crossing.png')
        wait_for("wallRide.events.some(e=>e.kind==='recovery' && e.obstacle==='crossing' && e.actor==='player')")
        wait_for('rideTelemetry().s>646')
        b.capture(root/'crossing-retry.png')
        wait_for('wallRide.done')
        report=b.js("({events:wallRide.events.filter(e=>e.actor==='player'),samples:wallRide.rows,end:rideTelemetry()})")
        (root/'ridden-wall.json').write_text(json.dumps(report,separators=(',',':')))
        contact=next(e for e in report['events'] if e.get('obstacle')=='crossing' and e['kind']=='head-on')
        reset=next(e for e in report['events'] if e.get('obstacle')=='crossing' and e['kind']=='recovery')
        assert reset['s']<598 and reset['time']>contact['time'] and report['end']['s']>690
        assert any(e['kind']=='landing' and e['time']>reset['time'] for e in report['events'])
        assert not b.errors,b.errors
        print('Browser short launch, near-side tow, second crossing',contact,reset,report['end']['s'],flush=True)
    finally:
        key(b,False,'s','KeyS',83);key(b,False,'w','KeyW',87)


def frame_trace(b, root):
    """Time slow browser graphics calls and correlate them with gaps between frames."""
    root.mkdir(parents=True,exist_ok=True)
    setup="""window.gpuTimes=[];window.frameTimes=[];window.cpuTasks=[];
      new PerformanceObserver(entries=>cpuTasks.push(...entries.getEntries().map(e=>[e.startTime,e.duration]))).observe({type:'longtask'});
      for(const method of ['compileShader','linkProgram','getProgramParameter','getShaderParameter','useProgram',
          'drawElements','drawElementsInstanced','drawArrays','texImage2D','texSubImage2D','bufferData','bufferSubData','clear','bindFramebuffer','getParameter']){
        const p=WebGL2RenderingContext.prototype, original=p[method];if(!original)continue;
        p[method]=function(...args){let a=performance.now(),v=original.apply(this,args),len=performance.now()-a;
          if(len>=4)gpuTimes.push({method,ms:len,at:a});return v}}
      let last=performance.now();function trace(){let now=performance.now(),s=globalThis.rideTelemetry?.();
        if(s)frameTimes.push({at:now,dt:now-last,s:s.s,t:s.time,draws:s.draws});
        last=now;if(!s || s.time<9.2)requestAnimationFrame(trace)}requestAnimationFrame(trace)"""
    hook=b.call('Page.addScriptToEvaluateOnNewDocument',source=setup)['identifier']
    try:
        b.open('ride.html?rider=cafecito&state=day',1280,720)
        key(b,True,'w','KeyW',87)
        b.js("new Promise(ok=>{function tick(){if(rideTelemetry().time>=8.5)ok();else requestAnimationFrame(tick)}tick()})")
        key(b,False,'w','KeyW',87)
        report=b.js("({calls:gpuTimes,frames:frameTimes,tasks:cpuTasks})")
        (root/'gpu-trace.json').write_text(json.dumps(report,separators=(',',':')))
        print('Slowest GL',sorted(report['calls'],key=lambda v:v['ms'],reverse=True)[:8],flush=True)
        print('Longest frames',sorted(report['frames'],key=lambda v:v['dt'],reverse=True)[:5],flush=True)
    finally:
        b.call('Page.removeScriptToEvaluateOnNewDocument',identifier=hook)


def gator_run(b,root):
    """Record the first heated ridge and release from the ordinary crossing start."""
    root.mkdir(parents=True,exist_ok=True)
    b.open('ride.html?start=crossing&state=day&rider=cafecito',1280,720)
    b.js("new Promise(ok=>{function f(){if(rideTelemetry().frames>=25)ok();else requestAnimationFrame(f)}f()})")
    key(b,True,'w','KeyW',87)
    try:
        report=b.js("""new Promise((ok,fail)=>{
          const canvas=document.querySelector('#water'),shots=[],rows=[];
          const until=performance.now()+30000;
          let rec,stream,chunks=[];
          function tick(){
            const s=rideTelemetry(),g=rideTelemetry('wildlife')[0],range=g.station-Math.max(s.s,s.rivalS);
            if(range<83 && !rec){
              stream=canvas.captureStream(24);
              rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:2200000});
              rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
              rec.onstop=()=>{const reader=new FileReader();
                reader.onload=()=>{stream.getTracks().forEach(t=>t.stop());ok({rows,shots,movie:reader.result.split(',').at(-1)})};
                reader.readAsDataURL(new Blob(chunks,{type:'video/webm'}));
              };rec.start(250);
            }
            if(rec){
              const row={t:s.time,mph:s.speed,playerX:s.x,playerS:s.s,rivalS:s.rivalS,range,...g};
              rows.push(row);
              const name=!shots.length&&g.warning>.48?'warning':shots.length===1&&range<35?'bank':
                shots.length===2&&g.release>.25?'slide':shots.length===3&&g.release>.90?'crossing':null;
              if(name)shots.push({name,row,image:canvas.toDataURL('image/png').split(',').at(-1)});
              if(!g.active){rec.stop();return;}
            }
            if(performance.now()>until){stream?.getTracks().forEach(t=>t.stop());fail('Gator clearance timed out at '+s.s);return;}
            requestAnimationFrame(tick);
          }requestAnimationFrame(tick);
        })""")
    finally:
        key(b,False,'w','KeyW',87)
    (root/'gator-approach.webm').write_bytes(base64.b64decode(report.pop('movie'),validate=True))
    for shot in report['shots']:
        (root/('gator-'+shot['name']+'.png')).write_bytes(base64.b64decode(shot.pop('image'),validate=True))
    (root/'gator-run.json').write_text(json.dumps(report,separators=(',',':')))
    assert [s['name'] for s in report['shots']]==['warning','bank','slide','crossing']
    times=[s['row']['t'] for s in report['shots']]
    assert all(a<b for a,b in zip(times,times[1:]))
    assert not b.errors,b.errors
    print([(s['name'],round(s['row']['range'],1),round(s['row']['t'],2)) for s in report['shots']],flush=True)


def mouse_pit(browser, root, button='middle'):
    """Rebind Pit in its form, then use that mouse button on both sides of the dialog."""
    code={'middle':'Mouse1','left':'Mouse0','right':'Mouse2'}[button]
    root.mkdir(parents=True, exist_ok=True)
    browser.open('ride.html?state=day&rider=cafecito&mix=quiet',1280,720)
    key_name='cape-canal.controls.v1'
    original=browser.js('localStorage.getItem('+json.dumps(key_name)+')')
    def hit(selector, button='left'):
        xy=browser.js("""(s=>{const el=document.querySelector(s);el.scrollIntoView({block:'nearest'});
            const r=el.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]} )("""+json.dumps(selector)+')')
        tap(*xy,button)
    def tap(x,y,button):
        for kind in ('mousePressed','mouseReleased'):
            mask={'middle':4,'right':2,'left':1}[button] if kind=='mousePressed' else 0
            browser.call('Input.dispatchMouseEvent',type=kind,button=button,buttons=mask,x=x,y=y,clickCount=1)
    def state():
        return browser.js("""(()=>({open:document.querySelector('#pit').open,
            phase:rideTelemetry().phase,time:rideTelemetry().time,paused:rideTelemetry().paused}))()""")
    try:
        browser.js("window.pitEdges=[];document.addEventListener('mousedown',e=>pitEdges.push([e.isTrusted,e.button,e.target.id]),true)")
        hit('#pause')
        hit('#control-settings summary')
        browser.js("""const a=document.querySelector('#mapping-action');a.value='pause';
            a.dispatchEvent(new Event('change',{bubbles:true}));""")
        hit('#mapping-bind')
        hit('#mapping-bind',button)
        assert browser.js("rideTelemetry('controls').bindings.KEYS.pause.includes("+json.dumps(code)+')')
        hit('#control-settings summary')
        hit('#restart')
        assert browser.js("document.elementFromPoint(840,350).id==='water'")
        tap(840,350,button)
        countdown=state()
        if countdown['open']: hit('#resume')
        browser.js("new Promise(ok=>{function check(){if(rideTelemetry().phase==='racing')ok();else requestAnimationFrame(check)}check()})")
        tap(840,350,button)
        entered=state()
        assert entered['open']
        hit('#pit-title',button)
        resumed=state()
        browser.capture(root/'after-resume.png')
        record={'button':code,'countdownPit':countdown,'racingPit':entered,'resume':resumed,'trustedEdges':browser.js('pitEdges'),
            'browserErrors':browser.errors}
        (root/'result.json').write_text(json.dumps(record,indent=2)+'\n')
        assert all(row[0] for row in record['trustedEdges'])
        assert countdown['open'] and not resumed['open'] and not resumed['paused'] and not browser.errors,record
    finally:
        if original is None: browser.js('localStorage.removeItem('+json.dumps(key_name)+')')
        else: browser.js('localStorage.setItem('+json.dumps(key_name)+','+json.dumps(original)+')')
