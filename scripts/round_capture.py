"""Named local capture passes for the dock, sheets, proof and regression ride."""
import sys
import fcntl
import tempfile
from pathlib import Path
from PIL import Image
from capture import Browser
root=Path('cook/captures')/sys.argv[1]
mode=sys.argv[2]
# All named passes drive the same real Chrome tab. Hold this for the process
# lifetime so a second capture cannot navigate away during a race or recording.
capture_lock=(Path(tempfile.gettempdir())/'cape-canal-capture-9476.lock').open('a')
fcntl.flock(capture_lock,fcntl.LOCK_EX)
b=Browser()
# Re-read locally edited modules together between Cook rounds. The separate
# frame profiles retain the browser's normal warm-cache behavior.
if mode not in ('audit','frame-trace','frame-detail','profile','profile-small','profile-idle','cpu'):
    b.call('Network.enable')
    b.call('Network.setCacheDisabled',cacheDisabled=True)
def snap(route,name,size=(1440,810),action=None):
    b.open(route,*size)
    if route.startswith('ride.html?shot='):
        b.js("new Promise(resolve=>{function complete(){if(rideTelemetry().frames>=40)resolve();else requestAnimationFrame(complete)}complete()})")
    if action:b.js(action)
    b.js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
    b.capture(root/(name+'.png'))
    print(name, b.js('document.documentElement.dataset.firstFrame || ""'),flush=True)
if mode=='physical-pad':
    import json
    root.mkdir(parents=True,exist_ok=True)
    b.open('ride.html?state=day&rider=cafecito&mix=quiet',1280,720)
    result=b.js("""(()=>({platform:navigator.platform,secure:isSecureContext,focused:document.hasFocus(),
      native:Function.prototype.toString.call(Navigator.prototype.getGamepads).includes('[native code]'),
      pads:Array.from(navigator.getGamepads()).filter(Boolean).map(p=>({id:p.id,mapping:p.mapping,
        connected:p.connected,buttons:p.buttons.length,axes:p.axes.length,active:p.buttons.flatMap((b,i)=>b.pressed?[i]:[]),
        actuator:p.vibrationActuator?.type??null}))}))()""")
    (root/'native-gamepad.json').write_text(json.dumps(result,indent=2))
    print(result,flush=True)
elif mode=='clock-rollover':
    from clock_scenes import follow_dock_clock
    follow_dock_clock(b,root)
elif mode=='clock-startup':
    from clock_scenes import first_motion
    first_motion(b,root)
elif mode=='clock-entry':
    from clock_scenes import enter_ride
    enter_ride(b,root)
elif mode in ('clock-intake','clock-grid'):
    from clock_scenes import capture_lights
    capture_lights(b,root,mode=='clock-grid')
elif mode=='porch-hail':
    for light in ('day','night'):
        for t in (20.5,21.5):
            snap('index.html?state='+light+'&t='+str(t),light+'-'+str(t),(1920,1080))
elif mode=='course-check':
    result=b.js('''(async()=>{const normal=await fetch('data/eureka.json'),fresh=await fetch('data/eureka.json?layout=1',{cache:'reload'});
    const a=await normal.json(),c=await fresh.json();const mod=await import('./app/common.js'),d=await mod.readData('eureka');
    return {url:location.href,keys:Object.keys(a),authored:a.raceDressing?.objects?.length,fresh:c.raceDressing?.objects?.length,normal:d.raceDressing?.objects?.length,from:normal.url,header:normal.headers.get('last-modified'),serviceWorker:!!navigator.serviceWorker.controller}
    })()''')
    print(result,flush=True)
elif mode=='sheets':
    import json
    from urllib.parse import urlencode
    for person in json.loads(Path('data/roster.json').read_text()):
        for variant in person.get('variants',[None]):
            who=variant['modelId'] if variant else person['id']
            query={'id':person['id']}
            if variant: query['variant']=variant['id']
            snap('sheets.html?'+urlencode(query),'sheet-'+who,(1440,640))
            assert b.js('document.documentElement.dataset.model')==who
            im=Image.open(root/('sheet-'+who+'.png'))
            bounds=b.js("(()=>{const r=document.querySelector('canvas').getBoundingClientRect();return [Math.round(r.width*2/3),Math.ceil(r.top),Math.round(r.width),Math.floor(r.bottom)]})()")
            Path('data/portraits').mkdir(exist_ok=True)
            im.crop(tuple(bounds)).convert('RGB').save('data/portraits/'+who+'.jpg',quality=92)
elif mode=='dock':
    for name,q in [('live',''),('day','state=day&t=1'),('idle','state=day&t=3'),('night','state=night&t=1'),('house','state=day&t=1&board=house')]:
        snap('index.html?'+q,name,(1920,1080))
    snap('index.html?state=day&t=1','phone',(390,844))
    snap('index.html?state=day&t=1','moretti',(1440,810),"document.querySelector('.roster-button[data-rider=moretti]').click()")
    for i in range(5):
        snap('index.html?state=day&t=1','layer-'+str(i),(900,740),"document.querySelectorAll('#stops button')["+str(i)+"].click();document.querySelector('#history').scrollIntoView({behavior:'instant'})")
elif mode=='ride-respawn-chime':
    from ride3_audio import ride_respawn
    ride_respawn(b,root)
elif mode=='apex-boots':
    from apex_camera_study import boots
    boots(b,root)
elif mode in ('apex-scout','apex-front'):
    from apex_camera_study import scout
    scout(b,root,front=mode=='apex-front')
elif mode=='apex-survey':
    from apex_camera_study import study
    study(b,root)
elif mode=='apex':
    import json
    frames={}
    for tag,route in [('E5','ride.html?shot=E5'),('E5-side','ride.html?shot=E5&bank=side'),('E5-lip','ride.html?shot=E5&bank=lip'),('E5-approach','ride.html?shot=E5&bank=approach')]:
        snap(route,tag,(1440,810))
        frames[tag]=b.js("""(()=>{const s=rideTelemetry(),r=rideTelemetry('ride3');return {
          rider:s.id,camera:JSON.parse(document.documentElement.dataset.jumpFraming),station:s.s,x:s.x,height:s.y,
          speed:s.speed,pitch:s.pitch,move:r.trick?.kind,canvas:[innerWidth,innerHeight]}})()""")
    (root/'apex.json').write_text(json.dumps({'frames':frames,'browserErrors':b.errors},indent=2))
    assert not b.errors,b.errors
elif mode=='bridge':
    for shot in ['E1','E2']:
        snap('ride.html?shot='+shot,shot+'-bridge',(1056,1408))
elif mode=='perf-sky-check':
    import json
    from PIL import ImageChops
    result={}
    for shot in ['E1','E2']:
        # Both decoders upload the original PNGs through the production renderer.
        script=b.call('Page.addScriptToEvaluateOnNewDocument',source='window.createImageBitmap=undefined;')['identifier']
        try:
            snap('ride.html?shot='+shot,shot+'-image',(1056,1408))
        finally:
            b.call('Page.removeScriptToEvaluateOnNewDocument',identifier=script)
        snap('ride.html?shot='+shot,shot+'-bitmap',(1056,1408))
        with Image.open(root/(shot+'-image.png')) as a, Image.open(root/(shot+'-bitmap.png')) as c:
            diff=ImageChops.difference(a.convert('RGB'),c.convert('RGB'))
            result[shot]=dict(size=a.size,differenceBounds=diff.getbbox())
    (root/'pixel-parity.json').write_text(json.dumps(result))
    assert all(row['differenceBounds'] is None for row in result.values()),result
elif mode in ('ride','action'):
    for shot in (['E1','E2','E3','E4','E5','E6','E7','E8'] if mode=='ride' else ['E3','E5','E4']):
        snap('ride.html?shot='+shot,shot,(1056,1408) if shot in ['E1','E2'] else (1440,810))
elif mode=='audit':
    import json
    root.mkdir(parents=True,exist_ok=True)
    b.call('Network.enable')
    b.call('Network.setCacheDisabled',cacheDisabled=True)
    b.open('index.html',1280,720)
    dock=b.js("Object.fromEntries(performance.getEntriesByType('mark').map(m=>[m.name,Math.round(m.startTime)]))")
    b.call('Network.setCacheDisabled',cacheDisabled=False)
    sizes={}
    for shot in ['E3','E5','E6','E4']:
        b.open('ride.html?shot='+shot+'&shader-check',1440,810)
        b.js('new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))')
        sizes[shot]=b.js("document.documentElement.dataset.riderShare")
    report=dict(dock=dock,riderHeadToHipFraction=sizes,browserErrors=b.errors)
    (root/'browser-audit.json').write_text(json.dumps(report,indent=2))
    print(report,flush=True)
    assert not b.errors
elif mode=='loop-wake-hud':
    from loop_reride import wake_hud
    wake_hud(b,root,phone='phone' in sys.argv[3:])
elif mode=='loop-wildlife':
    from loop_reride import wildlife_hud
    wildlife_hud(b,root)
elif mode=='loop-ride':
    from loop_reride import loop_ride
    loop_ride(b,root,wind='wind' in sys.argv[3:])
elif mode=='official-grid':
    from official_reride import grid
    grid(b,root)
elif mode=='official-ride':
    from official_reride import run
    run(b,root)
elif mode=='wall':
    from reride_checks import wall_recovery
    wall_recovery(b,root)
elif mode=='gator-run':
    from reride_checks import gator_run
    gator_run(b,root)
elif mode=='mouse-pit':
    from reride_checks import mouse_pit
    mouse_pit(b,root,sys.argv[3] if len(sys.argv)>3 else 'middle')
elif mode=='pickup-distance':
    from reride_checks import pickup_distance
    pickup_distance(b,root)
elif mode=='drag-reride':
    from drag_reride import drag_reride
    drag_reride(b,root)
elif mode=='impact-ride':
    from impact_reride import impact_ride
    impact_ride(b,root,sys.argv[3:])
elif mode=='combat-speed':
    from reride_checks import combat_speed
    combat_speed(b,root)
elif mode in ('lesson','ui','signatures','surge-run','practice','replay'):
    from reride_checks import lesson,lineup,signatures,surge_run,practice,replay
    {'lesson':lesson,'ui':lineup,'signatures':signatures,'surge-run':surge_run,'practice':practice,'replay':replay}[mode](b,root)
elif mode=='night-landing':
    snap('ride.html?shot=E4','E4',(1440,810))
elif mode=='dock-wave':
    for state,width,height in [('day',1920,1080),('night',1920,1080),('day',390,844)]:
        for t in (20.5,21.5):
            snap(f'index.html?state={state}&t={t}',f'{state}-{width}-{t}',(width,height))
elif mode=='dock-berth':
    for name,size in [('day',(1920,1080)),('night',(1920,1080)),('phone',(390,844))]:
        state='night' if name=='night' else 'day'
        snap('index.html?state='+state+'&t=2',name,size)
    snap('index.html?state=day&t=23.75','return',(1920,1080))
elif mode=='dock-passage':
    for light,w,h in [('day',1920,1080),('night',1920,1080),('phone',390,844)]:
        for t in (1,5):
            state='night' if light=='night' else 'day'
            snap('index.html?state='+state+'&t='+str(t),light+'-'+str(t),(w,h))
elif mode=='short-dock':
    for name,q,size in [('day','state=day&t=1',(1920,1080)),('night','state=night&t=1',(1920,1080)),('live','',(1440,810)),('phone','state=day&t=1',(390,844))]:
        snap('index.html?'+q,name,size)
elif mode in ('ride-clip','dock-clip','dock-greeting-clip'):
    import base64
    dock=mode!='ride-clip'
    greeting=mode=='dock-greeting-clip'
    dock_route='index.html?state=day' if greeting else 'index.html'
    b.open(dock_route if dock else 'ride.html?state=day&start=crossing',960,540)
    if not dock:b.call('Input.dispatchKeyEvent',type='keyDown',key='ArrowUp',code='ArrowUp',windowsVirtualKeyCode=38)
    if not dock:b.js('new Promise(ok=>setTimeout(ok,2400))')
    if greeting:
        # Follow the page's actual 40-second passage; only the recorder waits.
        b.js('new Promise(ok=>{const target=performance.now()+((18000-performance.now()%40000+40000)%40000);function wait(t){if(t>=target)ok();else requestAnimationFrame(wait)}requestAnimationFrame(wait)})')
    blob=b.js('''(async()=>{
        const stream=document.querySelector('canvas').captureStream(24);
        const mime=['video/webm;codecs=vp8','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
        const rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:2300000});
        const parts=[];rec.ondataavailable=e=>parts.push(e.data);
        const result=new Promise(ok=>rec.onstop=()=>{const f=new FileReader();f.onload=()=>ok(f.result.split(',')[1]);f.readAsDataURL(new Blob(parts,{type:mime}))});
        rec.start(500);const start=performance.now();let frames=0;
        await new Promise(ok=>{const next=()=>{frames++;if((frames>=16 && performance.now()-start>=4000)||performance.now()-start>=16000)ok();else requestAnimationFrame(next)};requestAnimationFrame(next)});
        rec.stop();const encoded=await result;stream.getTracks().forEach(t=>t.stop());return encoded;
    })()''')
    if not dock:b.call('Input.dispatchKeyEvent',type='keyUp',key='ArrowUp',code='ArrowUp',windowsVirtualKeyCode=38)
    if len(blob)<4000:raise RuntimeError('Recorder produced no usable motion frames')
    root.mkdir(parents=True,exist_ok=True);(root/(mode+'.webm')).write_bytes(base64.b64decode(blob))
    print(mode,len(blob),flush=True)
elif mode=='rideqa':
    import json,time
    root.mkdir(parents=True,exist_ok=True)
    b.open('index.html',1280,720)
    b.js("document.querySelector('.play').click()")
    start=time.monotonic()
    while not b.js("document.documentElement.dataset.ready==='ride'"):
        if time.monotonic()-start>30:raise RuntimeError('PLAY navigation failed')
        time.sleep(.1)
    def key(pressed,key,code,vk):
        b.call('Input.dispatchKeyEvent',type='keyDown' if pressed else 'keyUp',key=key,code=code,windowsVirtualKeyCode=vk)
    def tap(keyname,code,vk):
        key(True,keyname,code,vk)
        time.sleep(.18)
        key(False,keyname,code,vk)
    key(True,'ArrowUp','ArrowUp',38)
    samples=[];done=set();start=time.monotonic()
    while time.monotonic()-start<240:
        st=b.js('window.rideTelemetry()')
        if not st:raise RuntimeError('No telemetry')
        samples.append(dict(wall=round(time.monotonic()-start,3),**st))
        for tag,test in [('accelerating',st['speed']>60),('at-speed',st['s']>350),('super',any(e['kind']=='super' for e in st['events'])),('crossing',st['s']>620 and st['y']>1),('finish',st['finished'])]:
            if test and tag not in done:
                b.capture(root/('ridden-'+tag+'.png'));done.add(tag)
        if st['finished']:break
        if st['charge']>=.999:tap(' ','Space',32)
        if st['held']:tap('c','KeyC',67)
        if int(st['time']*2)%3==0:tap('z','KeyZ',90)
        time.sleep(.15)
    key(False,'ArrowUp','ArrowUp',38)
    (root/'ride-trace.json').write_text(json.dumps(samples,separators=(',',':')))
    if not samples[-1]['finished']:raise RuntimeError('Real-time browser run did not finish')
    b.js("document.querySelector('#restart').click()")
    after=b.js('window.rideTelemetry()')
    assert after['s']<2 and after['score']==0 and not after['finished']
    print('Finished and restarted via normal UI.',len(samples),'samples; wall seconds',samples[-1]['wall'],flush=True)
elif mode=='surge-quiet':
    from reride_checks import surge_run
    surge_run(b,root,quiet=True)
elif mode in ('ride3-course','ride3-night','ride3-approach','ride3-approach-night','ride3-items','ride3-items-night'):
    from ride3_course import drive
    stop_at='weir-approach' if mode.startswith('ride3-approach') else 'item-approach' if mode.startswith('ride3-items') else None
    drive(b,root,mode.endswith('night'),stop_at)
elif mode=='space-lip':
    from ride3_course import drive
    drive(b,root,stop_at='landing',hop_key='Space',hop_ms=65)
elif mode in ('one-hander','can-can'):
    from ride3_course import drive
    drive(b,root,stop_at=mode,trick=mode)
elif mode=='ride3-audio':
    from ride3_audio import measure_cues
    measure_cues(b,root)
elif mode=='quiet-audio':
    from quiet_audio import quiet_audio
    quiet_audio(b,root)
elif mode=='frame-detail':
    from frame_detail import frame_detail
    frame_detail(b,root)
elif mode=='frame-trace':
    from reride_checks import frame_trace
    frame_trace(b,root)
elif mode=='cpu':
    import time,json,collections
    b.open('ride.html?state=day',1280,720); b.call('Profiler.enable'); b.call('Profiler.start')
    b.call('Input.dispatchKeyEvent',type='keyDown',key='ArrowUp',code='ArrowUp',windowsVirtualKeyCode=38)
    time.sleep(8);prof=b.call('Profiler.stop')['profile'];b.call('Profiler.disable')
    b.call('Input.dispatchKeyEvent',type='keyUp',key='ArrowUp',code='ArrowUp',windowsVirtualKeyCode=38)
    hist=collections.Counter()
    names={n['id']:n['callFrame']['functionName']+' '+n['callFrame']['url'].split('/')[-1] for n in prof['nodes']}
    for i,d in zip(prof['samples'],prof['timeDeltas']):hist[names[i]]+=d/1000
    print(hist.most_common(20),flush=True)
    root.mkdir(parents=True,exist_ok=True);(root/'cpu-profile.json').write_text(json.dumps(hist.most_common(40)))
elif mode in ('profile','profile-cold','profile-small','profile-idle'):
    import json,time
    b.open('ride.html?state=day',* ((640,360) if mode=='profile-small' else (1280,720)))
    b.call('Input.dispatchKeyEvent',type='keyDown',key='ArrowUp',code='ArrowUp',windowsVirtualKeyCode=38)
    b.js("new Promise(ok=>{function ready(){if(rideTelemetry().phase==='racing')ok();else requestAnimationFrame(ready)}ready()})")
    start=time.monotonic()
    if mode=='profile-idle':b.js("document.querySelector('canvas').width=1;document.querySelector('canvas').height=1")
    report=b.js('''new Promise(ok=>{
        const intervals=[],start=performance.now(),initial=rideTelemetry(),date=Date.now();
        let prev=start;
        function frame(t){
          intervals.push(t-prev);prev=t;
          if(t-start<6000)requestAnimationFrame(frame);else{
          const gl=document.querySelector('canvas').getContext('webgl2'),info=gl?.getExtension('WEBGL_debug_renderer_info');
          ok({browserMs:performance.now()-start,dateMs:Date.now()-date,simMs:(rideTelemetry().time-initial.time)*1000,intervals,gpu:info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):null,stats:rideTelemetry().draws})}}
        requestAnimationFrame(frame);
      })''')
    report['harnessMs']=1000*(time.monotonic()-start)
    report['firstFrameMs']=b.js('Number(document.documentElement.dataset.firstFrame)')
    root.mkdir(parents=True,exist_ok=True);(root/('frame-'+mode+'.json')).write_text(json.dumps(report))
    print({k:v for k,v in report.items() if k!='intervals'},'frames',len(report['intervals']),'largest intervals',sorted(report['intervals'])[-6:],flush=True)
    b.call('Input.dispatchKeyEvent',type='keyUp',key='ArrowUp',code='ArrowUp',windowsVirtualKeyCode=38)
elif mode=='gate':
    import json,time
    root.mkdir(parents=True,exist_ok=True)
    b.open('ride.html?start=crossing&state=day&shader-check',1280,720)
    start=b.js('rideTelemetry()')
    b.capture(root/'crossing-idle.png')
    samples=b.js("""new Promise(ok=>{
        const samples=[], start=performance.now();
        function sample(){const s=rideTelemetry();samples.push([s.waveTime,s.y,s.pitch,s.s,s.time,s.rivalS]);
          if(performance.now()-start>=20000)ok(samples);else requestAnimationFrame(sample)} sample()})""")
    assert len(samples)>5 and max(r[1] for r in samples)-min(r[1] for r in samples)>.15
    assert all(r[3]==start['s'] and r[4]==0 and r[5]==start['rivalS'] for r in samples)
    b.js("document.querySelector('#pause').click()")
    a=b.js('rideTelemetry()');time.sleep(.4);c=b.js('rideTelemetry()')
    assert a['waveTime']==c['waveTime'] and c['paused']
    b.js("document.querySelector('#resume').click()")
    def key(down,key,code,vk):
        b.call('Input.dispatchKeyEvent',type='keyDown' if down else 'keyUp',key=key,code=code,windowsVirtualKeyCode=vk)
    key(True,'ArrowUp','ArrowUp',38)
    b.js("new Promise(ok=>{function ready(){if(rideTelemetry().time>=4.9)ok();else requestAnimationFrame(ready)}ready()})")
    key(True,'Shift','ShiftLeft',16);key(True,'ArrowRight','ArrowRight',39);time.sleep(1.27)
    hud=b.js("document.querySelector('#carve-status').textContent")
    b.capture(root/'carve-tier.png')
    key(False,'Shift','ShiftLeft',16);key(False,'ArrowRight','ArrowRight',39);key(False,'ArrowUp','ArrowUp',38)
    race=b.js("new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok(rideTelemetry()))))")
    print('Carve release',hud,race['speed'],[(e['kind'],e.get('tier')) for e in race['events']],flush=True)
    assert race['speed']>40 and race['s']>start['startS'] and any(e['kind']=='carve-boost' for e in race['events'])
    b.js("document.querySelector('#pause').click();document.querySelector('#restart').click()")
    restart=b.js('rideTelemetry()')
    assert restart['s']==start['startS'] and restart['time']==0
    result=dict(start=start['s'],idleSeconds=samples[-1][0]-samples[0][0],idleFrames=len(samples),
        idleHeave=max(r[1] for r in samples)-min(r[1] for r in samples),pausedWaveTime=a['waveTime'],
        hud=hud,events=race['events'],restart=restart['s'],errors=b.errors)
    (root/'crossing-ride.json').write_text(json.dumps(result,indent=2));print(result,flush=True)
elif mode=='ride3-phone':
    from ride3_phone import phone_pass
    phone_pass(b,root)
elif mode=='mobileqa':
    import time
    b.open('ride.html',390,844)
    rect=b.js("(()=>{const r=document.querySelector('[data-input=throttle]').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()")
    b.call('Emulation.setTouchEmulationEnabled',enabled=True,maxTouchPoints=5)
    b.call('Input.dispatchTouchEvent',type='touchStart',touchPoints=[dict(x=rect[0],y=rect[1],id=1)])
    b.js("new Promise(ok=>{function ready(){if(rideTelemetry().time>=2)ok();else requestAnimationFrame(ready)}ready()})")
    b.call('Input.dispatchTouchEvent',type='touchEnd',touchPoints=[])
    st=b.js('window.rideTelemetry()');print('Touch launch speed',st['speed'],flush=True)
    assert st['speed']>0
    b.capture(root/'touch-launch.png')
    b.call('Emulation.setTouchEmulationEnabled',enabled=False)
b.ws.close()
