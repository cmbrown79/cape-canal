"""Sample the live sky and water programs in the dock and the four clock shot cards."""
import json

# Read the shader uniforms from the visible render, including its reflected-water
# source. Test instrumentation is removed on the same frame and never moves the sun.
LIGHT = """(async()=>{
  const T=await import('./vendor/three.module.js'),proto=T.Scene.prototype;
  const own=Object.hasOwn(proto,'onAfterRender'), original=proto.onAfterRender;
  let sample;
  try {
    proto.onAfterRender=function(renderer,scene,camera,...rest) {
      original.call(this,renderer,scene,camera,...rest);
      if(sample || renderer.getRenderTarget())return;
      const sky=scene.getObjectByName('Gulf sky')?.material.uniforms;
      if(!sky?.sunDir)return;
      const water=scene.getObjectByName('GIS water surface')?.material.uniforms;
      const key=scene.getObjectByProperty('isDirectionalLight',true);
      sample={sky:sky.topColor.value.getHexString(),horizon:sky.horizon.value.getHexString(),
        sun:sky.sunDir.value.toArray(),surfaceSun:water?.sunDir.value.toArray(),night:sky.night.value,
        keyColour:key?.color.getHexString(),keyPower:key?.intensity,camera:camera.matrixWorld.toArray(),
        course:document.documentElement.dataset.ready,firstFrameMs:Number(document.documentElement.dataset.firstFrame)};
    };
    for(let i=0;i<140&&!sample;i++)await new Promise(requestAnimationFrame);
    if(!sample)throw Error('The current frame exposed no visible Gulf sky');
    return sample;
  } finally {if(own)proto.onAfterRender=original;else delete proto.onAfterRender;}
})()"""

def capture_lights(browser,folder,full):
    folder.mkdir(parents=True,exist_ok=True)
    measurements={}
    for shot in ('S1','E3','E4','E7','E8'):
        for light in (('day','sunset','night','dawn') if full else ('dawn','sunset')):
            name=shot+'-'+light
            route=('index.html?t=2' if shot=='S1' else 'ride.html?shot='+shot)+'&state='+light
            if full: route+='&shader-check'
            browser.open(route,960,540)
            if shot!='S1':
                browser.js('new Promise(ok=>{function sample(){if(rideTelemetry().frames>=20)ok();else requestAnimationFrame(sample)}sample()})')
            measurements[name]=browser.js(LIGHT)
            browser.capture(folder/(name+'.png'))
            (folder/'samples.json').write_text(json.dumps(measurements,indent=2)+'\n')
            print(name,measurements[name]['sky'],flush=True)
    assert not browser.errors,browser.errors


def enter_ride(browser,folder):
    """Enter once at a pinned light via a card, then via PLAY at a local November dawn."""
    import time
    folder.mkdir(parents=True,exist_ok=True)
    def click(selector):
        point=browser.js("""(selector=>{const el=document.querySelector(selector);
          el.scrollIntoView({behavior:'instant',block:'center',inline:'center'});const r=el.getBoundingClientRect();
          return {x:r.x+r.width/2,y:r.y+r.height/2};})("""+json.dumps(selector)+')')
        for edge in ('mousePressed','mouseReleased'):
            browser.call('Input.dispatchMouseEvent',type=edge,button='left',clickCount=1,**point)
    def transition():
        deadline=time.monotonic()+30
        while time.monotonic()<deadline:
            if browser.js("location.pathname.endsWith('/ride.html') && document.documentElement?.dataset.ready==='ride'"):return
            time.sleep(.08)
        raise RuntimeError('Dock tap did not reach the ride')
    def sample():
        return dict(light=browser.js(LIGHT),url=browser.js('location.href'))
    result={}
    browser.open('index.html?state=dawn&mix=quiet&t=2',1280,720)
    result['pinnedDock']=sample()
    click('.roster-button[data-rider=mick]')
    assert browser.js("document.querySelector('#card').open")
    click('.ride-as')
    transition()
    result['pinnedRide']=sample()
    assert browser.js("new URL(location.href).searchParams.get('state')==='dawn' && new URL(location.href).searchParams.get('mix')==='quiet' && rideTelemetry().id==='mick'")
    browser.capture(folder/'mick-dawn.png')

    # The system clock is never touched. Override the JS Date constructor in
    # these two local documents; application animation remains on performance.now.
    pin=browser.call('Page.addScriptToEvaluateOnNewDocument',source="""
      if(location.origin==='http://127.0.0.1:8769'){
        const Real=Date, t=Real.parse('2026-11-18T12:05:00Z');
        window.Date=class extends Real {
          constructor(...args){super(...(args.length?args:[t]));}
          static now(){return t;}
        };
      }""")['identifier']
    try:
        browser.open('index.html?t=2',1280,720)
        result['clockDock']=sample()
        result['capeClock']=browser.js("document.querySelector('#clock').textContent")
        assert '7:05' in result['capeClock']
        click('.play')
        transition()
        result['clockRide']=sample()
        assert browser.js("!new URL(location.href).searchParams.has('state')")
        for key in ('pinnedDock','pinnedRide','clockDock','clockRide'):
            assert result[key]['light']['sky']==result['pinnedDock']['light']['sky']
        (folder/'paths.json').write_text(json.dumps(dict(result,errors=browser.errors),indent=2)+'\n')
        assert not browser.errors,browser.errors
    finally:
        browser.call('Page.removeScriptToEvaluateOnNewDocument',identifier=pin)
    print(result['capeClock'],result['clockRide']['url'],flush=True)


def first_motion(browser,folder):
    folder.mkdir(parents=True,exist_ok=True)
    passes={}
    for label,light,width,height in [
        ('dawn-desktop','dawn',1920,1080),('day-desktop','day',1920,1080),
        ('dawn-phone','dawn',390,844),('dawn-desktop-repeat','dawn',1920,1080)]:
        browser.open('index.html?state='+light,width,height)
        passes[label]=browser.js("""(()=>({width:innerWidth,height:innerHeight,
          marks:Object.fromEntries(performance.getEntriesByType('mark')
            .filter(m=>m.name.startsWith('dock:')).map(m=>[m.name.slice(5),Math.round(m.startTime)])),
          resources:performance.getEntriesByType('resource').filter(r=>r.initiatorType==='script')
            .reduce((n,r)=>n+r.transferSize,0)}))()""")
        (folder/'timings.json').write_text(json.dumps(passes,indent=2)+'\n')
        print(label,passes[label]['marks'].get('first-frame-raf'),passes[label]['marks'].get('second-frame-raf'),flush=True)
    assert not browser.errors,browser.errors


def follow_dock_clock(browser,folder):
    """Advance only Date in one unpinned dock document across the four real light changes."""
    import time
    folder.mkdir(parents=True,exist_ok=True)
    instants=[
        ('early-night','2026-11-18T11:29:00Z','6:29','08142f'),
        ('first-light','2026-11-18T11:31:00Z','6:31','345c9a'),
        ('day','2026-11-18T12:39:00Z','7:39','1486d4'),
        ('last-light','2026-11-18T21:51:00Z','4:51','6674ab'),
        ('late-night','2026-11-18T22:59:00Z','5:59','08142f')
    ]
    token=browser.call('Page.addScriptToEvaluateOnNewDocument',source="""
        if(location.origin==='http://127.0.0.1:8769'){
          const Native=Date;
          let moment=Native.parse('2026-11-18T11:29:00Z');
          window.setLocalTestTime=iso=>{moment=Native.parse(iso);};
          window.Date=class extends Native{
            constructor(...args){super(...(args.length?args:[moment]));}
            static now(){return moment;}
          };
        }""")['identifier']
    result={}
    try:
        browser.open('index.html?t=2',1280,720)
        origin=browser.js('performance.timeOrigin')
        for label,instant,clock,sky in instants:
            browser.js('setLocalTestTime('+json.dumps(instant)+')')
            until=time.monotonic()+15
            while time.monotonic()<until:
                header=browser.js("document.getElementById('clock').textContent")
                if clock in header:
                    light=browser.js(LIGHT)
                    if light['sky']==sky:
                        break
                time.sleep(.09)
            else:
                raise AssertionError((label,header,sky))
            assert light['sun']==light['surfaceSun']
            assert browser.js('performance.timeOrigin')==origin
            result[label]={'localTime':header,'light':light}
            browser.capture(folder/(label+'.png'))
        assert not browser.errors,browser.errors
        (folder/'sequence.json').write_text(json.dumps(dict(origin=origin,sequence=result,errors=browser.errors),indent=2)+'\n')
    finally:
        browser.call('Page.removeScriptToEvaluateOnNewDocument',identifier=token)
