"""390×844 rendered input check on the shared, locked local Chrome capture target."""
import json
import time
from PIL import Image
from capture import Browser

ORIGIN = 'http://127.0.0.1:8769'
SAFARI = ('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) '
          'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1')
# Safari's permission API is absent in Chrome. This shim observes the real
# trusted click / transient activation; orientation events still come from CDP.
PERMISSION = """
if(location.origin==='http://127.0.0.1:8769'){
  window.__phonePointers=[];
  for(const type of ['touchstart','touchend','touchcancel','pointerdown','pointercancel','pointerup','lostpointercapture','mousedown','click']){
    addEventListener(type,e=>window.__phonePointers.push({type,trusted:e.isTrusted,id:e.pointerId,
      input:e.target.closest?.('[data-input]')?.dataset.input||e.target.id,x:e.clientX,y:e.clientY,
      viewport:[visualViewport.scale,visualViewport.offsetLeft,visualViewport.offsetTop]}),true);
  }
  let click=null;
  window.addEventListener('click',e=>{
    click={trusted:e.isTrusted,button:e.target.closest('button,a')?.textContent.trim()};
    queueMicrotask(()=>click=null);
  },true);
  DeviceOrientationEvent.requestPermission=()=>{
    const a={active:navigator.userActivation.isActive,trusted:window.event?.isTrusted===true,
      type:window.event?.type,button:window.event?.target?.closest('button,a')?.textContent.trim()||click?.button,
      path:location.pathname,answer:location.search.includes('deny-motion')?'denied':'granted'};
    const log=JSON.parse(sessionStorage.getItem('cape-r17-phone-proof')||'[]');
    log.push(a);sessionStorage.setItem('cape-r17-phone-proof',JSON.stringify(log));
    return Promise.resolve(a.active && a.trusted && a.type==='click'?a.answer:'denied');
  };
  window.addEventListener('deviceorientation', e=>window.__phoneOrientation={trusted:e.isTrusted,beta:e.beta,gamma:e.gamma});
}
"""

def phone_pass(b, root):
    root.mkdir(parents=True, exist_ok=True)
    report={'environment':'Local desktop Chrome with CDP touch, orientation override, Safari user-agent and permission shim',
            'physicalPhone':False,'png':[],'samples':{}}
    proof="JSON.parse(sessionStorage.getItem('cape-r17-phone-proof')||'[]')"
    host=b
    isolated=[]
    errors=[]
    def fresh(name,ua):
        nonlocal b
        if isolated:
            errors.extend(b.errors)
            b.ws.close()
            host.call('Target.closeTarget',targetId=isolated.pop())
        target=host.call('Target.createTarget',url='about:blank')['targetId']
        isolated.append(target)
        b=Browser(target_id=target)
        report.setdefault('targetIds',{})[name]=target
        b.call('Network.enable')
        b.call('Network.setCacheDisabled',cacheDisabled=True)
        b.call('Page.bringToFront')
        b.call('Emulation.setDeviceMetricsOverride',width=390,height=844,deviceScaleFactor=1,mobile=True,
               screenWidth=390,screenHeight=844,screenOrientation={'type':'portraitPrimary','angle':0})
        b.call('Emulation.setTouchEmulationEnabled',enabled=True,maxTouchPoints=5)
        b.call('Emulation.setUserAgentOverride',userAgent=ua)
        b.call('Page.addScriptToEvaluateOnNewDocument',source=PERMISSION)

    def save(name,row):
        output=root/name
        tmp=output.with_suffix('.tmp')
        tmp.write_text(json.dumps(row,indent=2)+'\n')
        tmp.replace(output)

    def wait(expr, timeout=12):
        start=time.monotonic()
        while time.monotonic()-start<timeout:
            result=b.js(expr)
            if result: return result
            time.sleep(.06)
        raise AssertionError((expr,b.js("({url:location.href,status:document.querySelector('#render-status')?.textContent,controls:window.rideTelemetry?.('controls')})")))

    def arm_touch():
        # Re-attach touch emulation to the live renderer after navigation.
        # A stale compositor route can synthesize clicks without delivering
        # touchstart or pointerdown to any element in the new document.
        b.call('Emulation.setTouchEmulationEnabled',enabled=False)
        b.call('Emulation.setTouchEmulationEnabled',enabled=True,maxTouchPoints=5)
        b.js('new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))')

    def route(path, ready):
        url=ORIGIN+'/'+path
        print('phone route',path,flush=True)
        b.call('Page.navigate',url=url)
        wait('location.href==='+json.dumps(url)+' && document.documentElement?.dataset.ready==='+json.dumps(ready),35)
        arm_touch()

    def point(selector, finger=1):
        xy=b.js("""(s=>{const el=document.querySelector(s),r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
          return {x,y,visible:r.width>0&&r.height>0,hit:el.contains(document.elementFromPoint(x,y))}})("""+json.dumps(selector)+')')
        assert xy['visible'] and xy['hit'],(selector,xy)
        return {'x':xy['x'],'y':xy['y'],'id':finger,'radiusX':3,'radiusY':3,'force':.65}

    def touch(kind, points):
        b.call('Input.dispatchTouchEvent',type=kind,touchPoints=points)

    def tap(selector):
        touch('touchStart',[point(selector)])
        time.sleep(.075)
        touch('touchEnd',[])
        time.sleep(.12)

    def start_contacts(points):
        # Only retry an undelivered transport packet; once Chrome dispatches
        # touchstart, an incorrect game state must fail the assertion.
        for attempt in range(2):
            before=b.js("window.__phonePointers.filter(e=>e.type==='touchstart').length")
            for count in range(1,len(points)+1):
                touch('touchStart',points[:count])
            time.sleep(.12)
            delivered=b.js("window.__phonePointers.filter(e=>e.type==='touchstart').length")-before
            if delivered:
                assert delivered==len(points),('partial touch delivery',delivered,len(points))
                return 'dispatchTouchEvent'
            touch('touchEnd',[])
            report.setdefault('transportRetries',[]).append({'path':b.js('location.pathname+location.search'),'attempt':attempt+1})
            arm_touch()
        if len(points)==1:
            point=points[0]
            xy={'x':int(point['x']),'y':int(point['y'])}
            b.call('Input.emulateTouchFromMouseEvent',type='mousePressed',button='left',**xy)
            time.sleep(.12)
            if b.js("window.__phonePointers.filter(e=>e.type==='touchstart').length")>before:
                return 'emulateTouchFromMouseEvent'
            b.call('Input.emulateTouchFromMouseEvent',type='mouseReleased',button='left',**xy)
        return None

    def sample(name):
        value=b.js("""(()=>{const d=rideTelemetry('controls'),s=rideTelemetry();return {
          scheme:d.scheme,phase:d.phase,paused:d.paused,input:d.input,tilt:d.tilt,
          speed:s.speed,station:s.s,waveTime:s.waveTime,time:s.time,raw:window.__phoneOrientation,
          tip:document.querySelector('#grid-tip').textContent,launchInstruction:document.querySelector('#rev-tip').textContent,
          badge:document.querySelector('#control-scheme').textContent}})()""")
        report['samples'][name]=value
        return value

    def shot(name):
        path=root/(name+'.png')
        b.capture(path)
        with Image.open(path) as im: assert im.size==(390,844),im.size
        report['png'].append(path.name)

    def sensor(beta, gamma):
        b.call('DeviceOrientation.setDeviceOrientationOverride',alpha=0,beta=beta,gamma=gamma)
        wait('Math.abs((window.__phoneOrientation?.beta??999)-'+str(beta)+')<.1 && Math.abs((window.__phoneOrientation?.gamma??999)-('+str(gamma)+'))<.1')

    try:
        fresh('dock-to-ride',SAFARI)
        route('index.html?state=day','dock')
        b.js("sessionStorage.removeItem('cape-r17-phone-proof')")
        report['viewport']=b.js("({w:innerWidth,h:innerHeight,scale:devicePixelRatio,maxTouchPoints:navigator.maxTouchPoints,coarse:matchMedia('(pointer:coarse)').matches,touchEvent:typeof TouchEvent,onTouchStart:'ontouchstart' in window,secure:isSecureContext,ua:navigator.userAgent})")
        assert report['viewport']['w']==390 and report['viewport']['h']==844
        tap('a.play')
        wait("location.pathname==='/ride.html' && document.documentElement?.dataset.ready==='ride'",35)
        arm_touch()
        assert b.js("new URL(location.href).searchParams.get('tilt')")== 'granted',b.js(proof)
        assert len(b.js(proof))==1,b.js(proof)
        sensor(45,0)
        wait("rideTelemetry('controls').tilt.calibrated")
        sample('dock-play-posture')
        if b.js("rideTelemetry().phase==='countdown'"):
            wait("document.querySelector('#rev-tip').textContent==='Pitch forward just after 2'")
            report['visibleLaunchInstructionCount']=b.js("Array.from(document.querySelectorAll('#grid-tip,#rev-target,#rev-tip')).filter(n=>n.getClientRects().length && n.textContent.includes('just after 2')).length")
            assert report['visibleLaunchInstructionCount']==1
            shot('phone-grid-tilt')
        wait("rideTelemetry().phase==='racing'")
        sensor(29,21)
        wait("rideTelemetry('controls').input.throttle>.55 && rideTelemetry('controls').input.steer>.4 && rideTelemetry().speed>3")
        val=sample('tilt-right-gas')
        assert val['scheme']=='TILT' and val['raw']['trusted'] and val['badge']=='TILT'
        shot('phone-tilt-drive')
        sensor(29,-21)
        wait("rideTelemetry('controls').input.steer<-.4")
        sample('tilt-left')
        tap('#recenter-tilt')
        val=sample('recentered')
        assert abs(val['input']['steer'])<.02 and val['input']['throttle']==0,val
        gas=point('[data-input=throttle]')
        right=point('[data-input=right]',2)
        report['drivePoints']=[gas,right]
        assert start_contacts([gas,right])=='dispatchTouchEvent','No trusted multi-touch events delivered'
        wait("rideTelemetry('controls').scheme==='TOUCH' && rideTelemetry('controls').input.steer===1 && rideTelemetry().speed>12")
        val=sample('touch-gas-right')
        assert val['input']['throttle']==1 and val['badge']=='TOUCH',val
        shot('phone-touch-drive')
        touch('touchEnd',[])
        wait("rideTelemetry('controls').input.steer===0 && rideTelemetry('controls').input.throttle===0")
        b.call('Input.dispatchKeyEvent',type='keyDown',key='a',code='KeyA',windowsVirtualKeyCode=65)
        try:
            val=sample('touch-to-keys')
            assert val['scheme']=='KEYS' and val['input']['steer']==-1
        finally:
            b.call('Input.dispatchKeyEvent',type='keyUp',key='a',code='KeyA',windowsVirtualKeyCode=65)
        report['drivePointerTrace']=b.js('window.__phonePointers')
        tap('#pause')
        paused=sample('pause')
        time.sleep(.35)
        still=sample('still-paused')
        assert paused['paused'] and (paused['time'],paused['waveTime'],paused['station'])==(still['time'],still['waveTime'],still['station'])
        tap('#control-settings summary')
        shot('phone-pit-bindings')
        tap('#control-settings summary')
        tap('#resume')
        wait("!rideTelemetry().paused && rideTelemetry().time>"+str(still['time']))
        calls=b.js(proof)
        report['drivePassed']=True
        save('phone-drive.json',{k:report[k] for k in ['environment','viewport','png','samples','drivePointerTrace','drivePassed']})
        fresh('webview',SAFARI+' Instagram 329.0')
        route('ride.html?state=day&start=crossing','ride')
        wait("!document.querySelector('#webview-tilt').hidden")
        shot('phone-webview')
        tap('#start-race')
        val=sample('webview')
        assert val['tilt']['permission']=='webview' and val['scheme']=='TOUCH'
        assert b.js("document.querySelector('#webview-tilt').innerText")=='Open in Safari for tilt'
        assert b.js(proof)==[]
        fresh('permission-denied',SAFARI)
        route('ride.html?state=day&deny-motion','ride')
        assert b.js(proof)==[]
        assert sample('direct-before-ride')['phase']=='idle'
        tap('#start-race')
        wait("rideTelemetry('controls').tilt.permission==='denied'")
        report['permissionCalls']=calls+b.js(proof)
        assert len(report['permissionCalls'])==2
        # Wait for GO before driving the denied-permission route. This checks the
        # ordinary racing hit targets after the starting plate has retracted.
        wait("rideTelemetry().phase==='racing'")
        gas=point('[data-input=throttle]')
        denied=sample('denied-at-go')
        assert denied['scheme']=='TOUCH' and denied['tilt']['permission']=='denied'
        delivery=start_contacts([gas])
        report['deniedDriveTransport']=delivery
        if delivery:
            wait("rideTelemetry().speed>3")
            assert sample('denied-touch-drive')['scheme']=='TOUCH'
            if delivery=='dispatchTouchEvent': touch('touchEnd',[])
            else: b.call('Input.emulateTouchFromMouseEvent',type='mouseReleased',button='left',x=int(gas['x']),y=int(gas['y']))
        else:
            report['unverified']=['Denied-route acceleration: neither CDP touch transport delivered a touchstart to the document.']
        shot('phone-denied-fallback')
        report['permissionCalls']=calls+b.js(proof)
        assert [r['path'] for r in report['permissionCalls']]==['/index.html','/ride.html']
        assert all(r['active'] and r['trusted'] and r['type']=='click' for r in report['permissionCalls'])
        assert not errors+b.errors,errors+b.errors
        report['checks']={'tiltTouchDrive':True,'realPause':True,'gesturePermission':True,'webviewFallback':True,
                          'deniedDrive':True if delivery else 'CDP contact undelivered'}
        report['status']='pass' if delivery else 'partial'
        report['passed']=bool(delivery)
    except Exception as exc:
        report['failure']=str(exc)
        raise
    finally:
        try:
            report['pointerTraceLastPage']=b.js('window.__phonePointers')
            report['browserErrors']=errors+b.errors
            report['passed']=bool(report.get('passed')) and not report['browserErrors']
            save('phone-pass.json' if 'checks' in report else 'phone-attempt.json',report)
        finally:
            if isolated:
                if b is not host: b.ws.close()
                host.call('Target.closeTarget',targetId=isolated.pop())
    print('390×844 phone controls:',report['passed'],report['png'],flush=True)
