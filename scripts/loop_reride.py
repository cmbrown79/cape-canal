"""Drive the shipped page using synthetic keyboard edges and a CDP touch restart.
The page owns the clock, physics, route, camera, DOM buttons and race results.
"""
import base64
import json
import time
from collections import Counter
from pathlib import Path
from PIL import Image, ImageChops

# The pilot reads the public snapshot and dispatches the same keyboard events as
# a physical keyboard. It has no reference to the simulator or either hull.
PILOT = r"""(gates, negative) => {
  const keys={gas:['ArrowUp','ArrowUp'],brake:['ArrowDown','ArrowDown'],left:['ArrowLeft','ArrowLeft'],
    right:['ArrowRight','ArrowRight'],carve:['ShiftLeft','Shift'],item:['KeyE','e'],bash:['KeyZ','z']};
  const trace=[],inputs=[],changes=[],held=new Set();
  let stopped=false, lastTime=-Infinity, lastPassed=-1,wrongStage=0,previous=null;
  let exitUntil=0,exitSide=0,reenter=false;
  const path=[{x:-5,s:1206},{x:8,s:1211},{x:8,s:1189}];
  const sign=(x,lim)=>Math.abs(x)>lim?Math.sign(x):0;
  function set(control,down,st) {
    if(held.has(control)===down)return;
    if(down)held.add(control);else held.delete(control);
    const [code,key]=keys[control],type=down?'keydown':'keyup';
    const e=new KeyboardEvent(type,{key,code,bubbles:true,cancelable:true});
    document.querySelector('#water').dispatchEvent(e);
    inputs.push({time:st.time,ms:performance.now(),code,type,trusted:e.isTrusted});
  }
  function stop(){stopped=true;const st=rideTelemetry();for(const k of [...held])set(k,false,st);}
  const record=st=>({t:st.time,x:st.x,y:st.y,s:st.s,heading:st.heading,cameraY:st.cameraY,
    rivalX:st.rivalX,rivalY:st.rivalY,rivalS:st.rivalS,
    rivalHeading:st.rivalHeading,speed:st.speed,lap:st.lap,next:st.nextGate,passed:st.gatesPassed,
    rivalPassed:st.rivalGates,missed:st.missedGate,phase:st.phase,beat:st.beat,split:st.lapSplit,
    place:document.querySelector('.place-number').textContent,official:st.official.job,
    stream:rideTelemetry('slipstream')});
  function frame(){
    if(stopped)return;
    const st=rideTelemetry(),r=record(st);
    if(st.time-lastTime>=.12 || lastPassed!==st.gatesPassed || st.finished) {
      trace.push(r);lastTime=st.time;
    }
    if(lastPassed!==st.gatesPassed){
      if(previous && lastPassed>=0){
        const g=gates[lastPassed%gates.length];
        const signed=p=>(p.x-g.x)*g.nx+(p.s-g.s)*g.ns;
        const before=signed(previous),after=signed(st),f=-before/(after-before);
        const x=previous.x+f*(st.x-previous.x),s=previous.s+f*(st.s-previous.s);
        r.crossing={gate:g.name,before,after,offset:(x-g.x)*g.ns-(s-g.s)*g.nx,width:g.width};
      }
      changes.push(r);lastPassed=st.gatesPassed;
    }
    if(st.phase==='racing' && loopProof.place!==r.place){
      const el=document.querySelector('.place-number'),animation=el.getAnimations()[0];
      loopProof.places.push({time:st.time,from:loopProof.place,to:r.place,
        animation:animation && {duration:animation.effect.getTiming().duration,
          transforms:animation.effect.getKeyframes().map(f=>f.transform)}});
      loopProof.place=r.place;
    }
    if(st.finished){stop();return;}
    if(st.phase==='racing') {
      const gate=gates[st.gatesPassed%gates.length],dx=gate.x-st.x,ds=gate.s-st.s;
      let tx,ts,pace;
      if(negative) {
        const target=path[wrongStage],d=Math.hypot(target.x-st.x,target.s-st.s);
        if(wrongStage<2 && d<1.9)wrongStage++;
        tx=path[wrongStage].x;ts=path[wrongStage].s;
        pace=wrongStage===0?Math.min(47,15+.70*d):13;
        if(previous && previous.s>gate.s && st.s<=gate.s && wrongStage===2) {
          const u=(gate.s-previous.s)/(st.s-previous.s);
          const x=previous.x+u*(st.x-previous.x);
          loopProof.reverse={x,s:gate.s,passed:st.gatesPassed,inside:Math.abs(x-gate.x)<gate.width/2-.4};
          stop();return;
        }
      } else {
        const distance=Math.hypot(dx,ds),behind=dx*gate.nx+ds*gate.ns;
        if(!st.missedGate || behind>8)reenter=false;
        else if(behind<=0)reenter=true;
        const lead=reenter?-13:2.4;
        tx=gate.x+gate.nx*lead;ts=gate.s+gate.ns*lead;
        // The winning ski stays solid at the timing line. Cross its open
        // lane when finishing or coming the other way on an earlier lap.
        const line=gates.at(-1);
        if(st.rivalGates===st.laps*gates.length && (gate.turn==='line' ||
            (gate.entry && gate.ns<0 && st.s>line.s-2 && st.s<line.s+34))){
          tx=line.x+Math.sign(line.x-st.rivalX || 1)*line.width*.32;
          ts=line.s+gate.ns*3;
        }
        pace=gate.turn==='line'?62:gate.entry?Math.max(19,Math.min(61,15+distance)):21;
        if(reenter)pace=15;
        // Follow the nearest shoulder on a straight; hold outward helm
        // through the edge once charged, then take the gate normally.
        const w=r.stream;
        if(w.leader==='rival' && w.shoulderM>0 && behind>13 && pace>25 && w.gapM>4 && w.gapM<55){
          const side=w.side || 1,look=8+st.speed*.09;
          if(w.slingReady && st.time>=exitUntil){exitUntil=st.time+.52;exitSide=side;}
          const offset=side*(w.shoulderM+(st.time<exitUntil?3.7:0));
          tx=w.trailX+w.normalX*offset-w.normalS*look;
          ts=w.trailS+w.normalS*offset+w.normalX*look;
        }
      }
      const aim=Math.atan2(tx-st.x,ts-st.s)-st.heading,err=Math.atan2(Math.sin(aim),Math.cos(aim));
      const exit=st.time<exitUntil && !r.stream.slingTime;
      const steer=exit?exitSide:sign(err,.067);
      set('left',steer<0,st);set('right',steer>0,st);
      // A carve entry now snaps the bow 12 degrees. Use plain helm to trim the straight.
      set('carve',!exit && Math.abs(err)>.42,st);
      set('brake',!exit && st.speed>pace+.6,st);
      set('gas',(negative || st.time>.75) && (exit || st.speed<=pace+.6),st);
      set('item',!negative && !!st.held,st);set('bash',!negative && st.actionReady.strike && !held.has('bash'),st);
    }
    previous=st;requestAnimationFrame(frame);
  }
  window.loopProof={trace,inputs,changes,places:[],stop,reverse:null};
  requestAnimationFrame(frame);
}"""


# One live frame, same camera and simulation tick. Redraw only to measure the
# rival ribbon's pixel contribution. Restore it before the compositor presents.
WIND_FRAME = r"""(async()=>{
  const {Scene}=await import('./vendor/three.module.js');
  const original=Scene.prototype.onAfterRender;
  const proof=window.coneFrame={cancel:()=>{Scene.prototype.onAfterRender=original;}};
  Scene.prototype.onAfterRender=function(renderer,scene,camera){
    original.apply(this,arguments);
    if(!scene.userData.raceWakeSurface || renderer.getRenderTarget() || !window.loopProof)return;
    const s=rideTelemetry(),d=rideTelemetry('slipstream');
    if(s.phase!=='racing' || s.speed<30 || d.leader!=='rival' || !d.cones.rival || d.draft<.56)return;
    // Take the two meshes in their player/rival creation order.
    const ribbons=scene.getObjectsByProperty('name','Slipstream on the wake shoulders');
    if(ribbons.length!==2)return;
    proof.cancel();
    const capture=()=>renderer.domElement.toDataURL('image/png').split(',')[1];
    const rival=ribbons[1];
    proof.at={t:s.time,mph:s.speed,gapM:d.gapM,charge:d.draft,place:document.querySelector('.place-number').innerText};
    proof.visible=capture();
    try{
      rival.visible=false;renderer.render(scene,camera);proof.hidden=capture();
    }finally{
      rival.visible=true;renderer.render(scene,camera);proof.restored=capture();
    }
  };
})()"""


def loop_ride(b, root, wind=False):
    root.mkdir(parents=True, exist_ok=True)
    gates = json.loads(Path('data/authoring/eureka-loop.json').read_text())['gates']
    shots = set()

    def wait(expr, seconds=30):
        until = time.monotonic() + seconds
        while time.monotonic() < until:
            if b.js(expr):
                return
            time.sleep(.06)
        raise AssertionError((expr, b.js('location.href')))

    def tap(selector, touch=False):
        point=b.js("""(s=>{const el=document.querySelector(s);el.scrollIntoView({block:'nearest'});
          const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
          return {x,y,hit:el.contains(document.elementFromPoint(x,y))}})("""+json.dumps(selector)+')')
        assert point.pop('hit'), (selector, point)
        if touch:
            b.call('Input.dispatchTouchEvent',type='touchStart',touchPoints=[dict(point,id=1)])
            b.call('Input.dispatchTouchEvent',type='touchEnd',touchPoints=[])
        else:
            for edge in ('mousePressed','mouseReleased'):
                b.call('Input.dispatchMouseEvent',type=edge,button='left',clickCount=1,**point)

    def shot(name):
        if name not in shots:
            b.capture(root / ('loop-' + name + '.png'))
            shots.add(name)

    def capture_wildlife(st):
        animal=st['wildlife'][0]
        visible=animal['active'] and max(animal['warning'],animal['push'],animal['release'])>.01
        phase='warning' if visible else 'return' if st['lap']>1 and animal['dive']==1 else None
        if phase is None or phase in report['wildlife']:
            return
        encoded=b.js("document.querySelector('#canal-map').toDataURL('image/png').split(',')[1]")
        path=root/('map-gator-'+phase+'.png')
        path.write_bytes(base64.b64decode(encoded))
        with Image.open(path) as frame:
            pixels=Counter(frame.convert('RGB').getdata())[(251,125,101)]
        if visible!=(pixels>0):
            return
        report['wildlife'][phase]={'time':st['time'],'lap':st['lap'],'animal':animal,'markerPixels':pixels}
        shot('gator-'+phase)

    def drive(negative):
        if wind and not negative:
            b.js(WIND_FRAME)
        b.js('(' + PILOT + ')(' + json.dumps(gates) + ',' + json.dumps(negative) + ')')
        tap('#start-race')
        if not negative:
            shot('flag')
        deadline = time.monotonic() + (60 if negative else 160)
        while time.monotonic() < deadline:
            st = b.js("""({...rideTelemetry(),reverse:loopProof.reverse,stream:rideTelemetry('slipstream'),wildlife:rideTelemetry('wildlife'),
                       call:document.querySelector('.official-call').innerText,
                       bearing:document.querySelector('#gate-bearing').innerText})""")
            if negative:
                if st['missedGate'] and st['gatesPassed'] == 0:
                    shot('missed-gate')
                if st['reverse']:
                    assert st['reverse']['inside'] and st['reverse']['passed'] == 0, st['reverse']
                    shot('wrong-way')
                    break
            else:
                if st['phase'] == 'racing' and st['time'] > .25:
                    if st['wildlife'] and len(report['wildlife'])<2:
                        capture_wildlife(st)
                    if st['official']['job']=='final-stretch' and 'final-stretch' not in shots:
                        report['official']={'before':st,'call':st['call']}
                        shot('final-stretch')
                        report['official']['after']=b.js('rideTelemetry()')
                    stream=st['stream']
                    if stream['cones']['rival'] and stream['cones']['player'] and stream['leader']=='rival' and st['speed']>28:
                        shot('wind-cones')
                        if stream['draft']>.55:
                            shot('charged-cone')
                    if stream['slingTime']>0:
                        shot('slingshot')
                    bearing=st['bearing']
                    if bearing.startswith('Gate ahead') and st['speed']>52 and st['time']>7:
                        if 'gate-ahead' not in shots:
                            report['gateAhead']={'t':st['time'],'text':bearing,'speed':st['speed']}
                            shot('gate-ahead')
                    if st['speed']>=54 and abs(st['rivalS']-st['s'])>16:
                        name='day-minimap-'+('north' if abs(st['heading'])<1 else 'south')
                        if name not in shots:
                            box=b.js("document.querySelector('#canal-map').getBoundingClientRect().toJSON()")
                            assert box['width']>0 and b.js("document.querySelector('#drag-readout').hidden")
                            shot(name)
                            with Image.open(root/('loop-'+name+'.png')) as im:
                                crop=im.convert('RGB').crop(tuple(round(box[k]) for k in ('left','top','right','bottom')))
                                colors=Counter(crop.getdata())
                            pixels={role:colors[color] for role,color in {
                                'player':(247,244,201),'rival':(247,144,112),'canal':(32,89,90)}.items()}
                            report['maps'][name]={'beforeMPH':st['speed'],'afterMPH':b.js('rideTelemetry().speed'),
                                                  'box':box,'pixels':pixels,'t':st['time']}
                    if abs(st['rivalS']-st['s']) < 6 and abs(st['rivalX']-st['x']) < 5:
                        shot('paired-bows')
                    if st['nextGate'] == 'South entry' and st['heading']**2 > 4 and st['lap'] == 1:
                        shot('southbound')
                    if st['lap'] in (2, 3):
                        shot('lap-' + str(st['lap']))
                if st['finished']:
                    shot('finish')
                    break
            time.sleep(.08)
        else:
            raise AssertionError(('Circuit pilot timed out',st['time'],st['nextGate'],st['x'],st['s']))
        return b.js("loopProof.stop(); ({trace:loopProof.trace,inputs:loopProof.inputs,changes:loopProof.changes,reverse:loopProof.reverse,places:loopProof.places})")

    report = {'entry':[], 'maps':{}, 'wildlife':{}, 'syntheticKeyboardEvents': True,
              'inputMethod': 'DOM KeyboardEvent edges; CDP touch for restart smoke'}
    touch_enabled = False
    output = root / 'loop-ride.json'
    try:
        viewport=(960,600) if wind else (1200,720)
        b.open('index.html',*viewport)
        report['entry'].append(b.js('location.href'))
        tap('a.play')
        wait("location.pathname==='/ride.html' && document.documentElement?.dataset.ready==='ride'")
        report['entry'].append(b.js('location.href'))
        light=b.js("(async()=>(await import('./app/common.js')).localClock())()")
        if light['state']!='day':
            b.open('ride.html?state=day',*viewport)
            report['entry'].append(b.js('location.href'))
        tap('#pause')
        b.js("document.querySelector('#course-picker').value='eureka-loop'")
        tap('#enter-course')
        wait("document.documentElement?.dataset.ready==='ride' && window.rideTelemetry?.().course==='eureka-loop'")
        tap('#change-rider')
        tap('#rider-slots [data-rider=cafecito]')
        tap('#confirm-rider')
        report['route']=b.js('location.href')
        report['entry'].append(report['route'])
        report['light']=b.js("new URL(location.href).searchParams.get('state')") or light['state']
        report['audioSink']=b.js("(async()=>{const c=new AudioContext();try{return c.sinkId.type}finally{await c.close()}})()")
        assert report['audioSink']=='none'
        start = b.js('rideTelemetry()')
        assert start['phase'] == 'idle' and start['lap'] == 1 and start['time'] == 0
        shot('start')
        report['wrongWay'] = drive(True)
        b.js("document.querySelector('#pause').click();document.querySelector('#restart').click()")
        heat = report['heat'] = drive(False)
        if wind:
            report['coneFrame']=b.js('coneFrame.at')
            assert report['coneFrame'],'No charged cone observed'
            for name in ('visible','hidden','restored'):
                data=b.js('coneFrame.'+name)
                (root/('cone-'+name+'.png')).write_bytes(base64.b64decode(data))
            with Image.open(root/'cone-visible.png') as on, Image.open(root/'cone-hidden.png') as off, Image.open(root/'cone-restored.png') as again:
                diff=ImageChops.difference(on.convert('RGB'),off.convert('RGB'))
                residual=ImageChops.difference(on.convert('RGB'),again.convert('RGB'))
                pixels=sum(max(p)>=8 for p in diff.getdata())
                report['coneFrame'].update(changedPixelsAtLeast8RGB=pixels,bounds=diff.getbbox(),
                                           restoreBounds=residual.getbbox())
                assert pixels>0 and residual.getbbox() is None, report['coneFrame']
        assert [row['passed'] for row in heat['changes']] == list(range(22))
        for row in heat['changes'][1:]:
            cross=row['crossing']
            assert cross['before']<=0<=cross['after'] and abs(cross['offset'])<=cross['width']/2, cross
        st = b.js('rideTelemetry()')
        assert st['finished'] and st['gatesPassed'] == 21 and st['lap'] == 3
        for run in ('wrongWay','heat'):
            for row in report[run]['trace']:
                assert row['y'] is not None and abs(row['y']) < 1, ('Player left water', row)
                assert row['rivalY'] is not None and abs(row['rivalY']) < 1, ('Rival left water', row)
                assert row['cameraY'] is not None and row['cameraY'] > 1, ('Camera submerged', row)
        assert b.js("document.querySelector('#pit').open && !document.querySelector('#restart').hidden")
        report['finish'] = st
        b.js("document.querySelector('#restart').click()")
        restart = report['restart'] = b.js('rideTelemetry()')
        assert restart['phase'] == 'idle' and restart['gatesPassed'] == 0 and restart['s'] == start['s']
        shot('restart')
        # Real touch contact via DevTools. No scripted pointercapture or key fallback.
        b.call('Emulation.setDeviceMetricsOverride',width=390,height=844,screenWidth=390,screenHeight=844,deviceScaleFactor=1,mobile=True)
        b.call('Emulation.setTouchEmulationEnabled',enabled=True,maxTouchPoints=3)
        touch_enabled = True
        b.js('new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))')
        tap('#start-race',touch=True)
        wait("rideTelemetry().phase==='racing'")
        x,y=b.js("(()=>{const el=document.querySelector('.gas'),r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;if(!el.contains(document.elementFromPoint(x,y)))throw Error('Gas obscured');return [x,y]})()")
        b.call('Input.dispatchTouchEvent',type='touchStart',touchPoints=[dict(x=x,y=y,id=1)])
        b.js("new Promise((ok,fail)=>{const end=performance.now()+11000;function f(){if(rideTelemetry().speed>8)ok();else if(performance.now()>end)fail('Touch start timeout');else requestAnimationFrame(f)}f()})")
        report['touchStart']=b.js('rideTelemetry()')
        shot('touch-start')
        assert b.js("rideTelemetry('controls').scheme==='TOUCH'")
        assert {'start','flag','missed-gate','wrong-way','paired-bows','southbound','lap-2','lap-3','finish','restart','touch-start','wind-cones','final-stretch'} <= shots
        assert report['maps'] and all(min(m['pixels'].values())>0 for m in report['maps'].values()), report['maps']
        assert set(report['wildlife'])=={'warning','return'},report['wildlife']
        # Screenshot encoding can outlast the sign. Assert the rendered cue
        # at capture request time and retain the completion sample separately.
        sign=report['official']['before']
        assert sign['lap']==3 and sign['official']['visible'] and sign['official']['job']=='final-stretch'
        assert 'Final stretch' in report['official']['call'], report['official']['call']
        assert not b.errors, b.errors
        report['passed']=True
    except Exception as exc:
        report['failure']=str(exc)
        raise
    finally:
        b.js('window.loopProof?.stop()')
        if wind:
            b.js('window.coneFrame?.cancel()')
        if touch_enabled:
            b.call('Input.dispatchTouchEvent',type='touchEnd',touchPoints=[])
            b.call('Emulation.setTouchEmulationEnabled',enabled=False)
        b.call('Emulation.setDeviceMetricsOverride',width=1200,height=720,deviceScaleFactor=1,mobile=False)
        report['shots']=sorted(shots)
        if 'heat' not in report:
            report['incomplete']=b.js('window.loopProof && ({trace:loopProof.trace,inputs:loopProof.inputs,changes:loopProof.changes})')
        report['keyboardCounts']={k:dict(Counter(e['code']+' '+e['type'] for e in report[k]['inputs']))
                                  for k in ('wrongWay','heat') if k in report}
        report['browserErrors']=b.errors
        output.write_text(json.dumps(report,indent=2))
    print('Loop re-ride', st['time'], 's, 21 ordered gates, 3 laps;', output,flush=True)


def wildlife_hud(b, root):
    """Read the hazard marker and label at their actual desktop and phone sizes."""
    root.mkdir(parents=True, exist_ok=True)
    results={}
    touch_held=key_held=False
    def wait(expr):
        b.js("new Promise((ok,fail)=>{const end=performance.now()+22000;function f(){if("+expr+")ok();else if(performance.now()>end)fail(Error('HUD state timeout'));else requestAnimationFrame(f)}f()})")
    def point(selector):
        return b.js("(()=>{const e=document.querySelector("+json.dumps(selector)+"),r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()")
    try:
        for device,width,height in [('desktop',1200,720),('phone',390,844)]:
            phone=device=='phone'
            b.call('Emulation.setTouchEmulationEnabled',enabled=phone,maxTouchPoints=3)
            b.open('ride.html?course=eureka-loop&rider=cafecito&state=day&mix=quiet',width,height)
            if phone:
                b.call('Emulation.setDeviceMetricsOverride',width=width,height=height,deviceScaleFactor=1,mobile=True)
            start=point('#start-race')
            if phone:
                b.call('Input.dispatchTouchEvent',type='touchStart',touchPoints=[dict(start,id=1)])
                b.call('Input.dispatchTouchEvent',type='touchEnd',touchPoints=[])
            else:
                for kind in ('mousePressed','mouseReleased'):
                    b.call('Input.dispatchMouseEvent',type=kind,button='left',clickCount=1,**start)
            wait("!document.querySelector('#map-wildlife').hidden && rideTelemetry().phase==='racing'")
            if phone:
                b.call('Input.dispatchTouchEvent',type='touchStart',touchPoints=[dict(point('.gas'),id=2)])
                touch_held=True
            else:
                b.call('Input.dispatchKeyEvent',type='rawKeyDown',key='w',code='KeyW',windowsVirtualKeyCode=87)
                key_held=True
            results[device]={}
            for state in ('live','dived'):
                if state=='dived':
                    wait("rideTelemetry('wildlife')[0]?.dive===1 && document.querySelector('#map-wildlife').hidden")
                b.capture(root/(device+'-'+state+'.png'))
                results[device][state]=b.js("""(()=>{const e=document.querySelector('#map-wildlife'),map=document.querySelector('#canal-map'),a=rideTelemetry();
                  const rect=e.getBoundingClientRect(),image=map.getContext('2d').getImageData(0,0,map.width,map.height).data;
                  let n=0;for(let i=0;i<image.length;i+=4)if(image[i]===251&&image[i+1]===125&&image[i+2]===101)n++;
                  return {label:e.textContent,visible:e.checkVisibility(),font:getComputedStyle(e).fontSize,width:rect.width,height:rect.height,
                    viewport:[innerWidth,innerHeight],mapWidth:map.getBoundingClientRect().width,markerPixels:n,scheme:rideTelemetry('controls').scheme,
                    hazard:rideTelemetry('wildlife')[0],time:a.time,speed:a.speed};})()""")
            if phone:
                b.call('Input.dispatchTouchEvent',type='touchEnd',touchPoints=[])
                touch_held=False
            else:
                b.call('Input.dispatchKeyEvent',type='keyUp',key='w',code='KeyW',windowsVirtualKeyCode=87)
                key_held=False
            live,dived=results[device]['live'],results[device]['dived']
            assert live['visible'] and live['markerPixels'] and live['width']>20 and live['height']>=12
            assert not dived['visible'] and not dived['markerPixels']
            assert dived['scheme']==('TOUCH' if phone else 'KEYS')
        assert not b.errors,b.errors
    finally:
        if touch_held:
            b.call('Input.dispatchTouchEvent',type='touchEnd',touchPoints=[])
        if key_held:
            b.call('Input.dispatchKeyEvent',type='keyUp',key='w',code='KeyW',windowsVirtualKeyCode=87)
        b.call('Emulation.setTouchEmulationEnabled',enabled=False)
        b.call('Emulation.setDeviceMetricsOverride',width=1200,height=720,deviceScaleFactor=1,mobile=False)
        (root/'live-hud.json').write_text(json.dumps(results,indent=2)+'\n')


def wake_hud(b, root, phone=False):
    """Read the ordinary circuit instruments at the same tick as the earned draft."""
    root.mkdir(parents=True, exist_ok=True)
    viewport = (390, 844) if phone else (960, 600)
    b.open('ride.html?course=eureka-loop&rider=cafecito&state=day&mix=quiet', *viewport)
    gates = json.loads(Path('data/authoring/eureka-loop.json').read_text())['gates']
    b.js('(' + PILOT + ')(' + json.dumps(gates) + ',false)')
    b.js("document.querySelector('#start-race').click()")
    report = {'viewport': viewport, 'route': b.js('location.href'), 'events': {}}
    end = time.monotonic() + 75
    try:
        while time.monotonic() < end:
            sample = b.js("""(()=>{const s=rideTelemetry(), d=rideTelemetry('slipstream');
              const node=id=>document.getElementById(id), visible=id=>!!node(id).getClientRects().length;
              return {phase:s.phase,t:s.time,mph:s.speed,charge:d.draft,sling:d.slingTime,zone:d.zone,
                cue:node('wake-cue').innerText,meter:node('draft-charge').value,cueVisible:visible('wake-cue'),
                meterVisible:visible('draft-charge'),gate:node('gate-bearing').innerText,map:visible('canal-map'),
                panel:node('lap-readout').getBoundingClientRect().toJSON(),
                actions:node('actions').getBoundingClientRect().toJSON(),dragVisible:visible('drag-readout')};})()""")
            if sample['phase'] == 'racing':
                event = ('slingshot' if sample['sling'] > 0 else 'charge' if sample['zone'] == 'shoulder'
                         and sample['charge'] > .55 else 'clear' if sample['zone'] == 'clear' else None)
                if event and event not in report['events']:
                    report['events'][event] = sample
                    b.capture(root / (event + '.png'))
                if len(report['events']) == 3:
                    break
            time.sleep(.025)
    finally:
        b.js('loopProof.stop()')
        report['errors'] = b.errors
        (root / 'circuit-wake.json').write_text(json.dumps(report, indent=2))
    assert set(report['events']) == {'clear', 'charge', 'slingshot'} and not b.errors, report
    clear, charged, release = (report['events'][name] for name in ('clear', 'charge', 'slingshot'))
    assert not clear['cueVisible'] and not clear['meterVisible'], clear
    assert 'Wake shoulder' in charged['cue'] and charged['meterVisible'] and charged['meter'] > 0, charged
    assert release['cue'] == 'Slingshot' and release['cueVisible'] and not release['meterVisible'], release
    for s in (clear, charged, release):
        assert s['map'] and s['gate'] and not s['dragVisible'], s
        panel, actions = s['panel'], s['actions']
        assert panel['right'] <= actions['left'] or panel['bottom'] <= actions['top'], s
    print(report, flush=True)
