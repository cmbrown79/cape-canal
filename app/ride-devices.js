import {createRaceInput,padValues,posture,tiltValues,rumbleFor} from './ride-controls.js';
import {requestRideTilt,inAppBrowser} from './tilt-entry.js';
import {controlPanel,navigateMenu} from './ride-control-panel.js';

const standBy=.055;
const validGrant=s=>['granted','listen'].includes(s);
export function installRideDevices({canvas,bindings,phase,menuRoot,enabled,advance,latch,full,begin,pause,resume,refresh,storage,entry}) {
  const el=id=>document.getElementById(id);
  const webview=inAppBrowser(navigator.userAgent);
  const mobile=webview || matchMedia('(any-pointer: coarse)').matches || navigator.maxTouchPoints>0;
  const fallback=mobile?'TOUCH':'KEYS';
  const input=createRaceInput(bindings,fallback);
  const buttons=Array.from(document.querySelectorAll('[data-input]'));
  const panel=controlPanel(bindings,refresh);
  const previousPads=new Map(), blocked=new Set();
  let selectedPad=null, pad=null, calibration=null, calibrationTask=null, lastRumble=null;
  const rumbleQueue=[];
  let rumbling=false, nextRumbleAt=0;
  let permission=webview?'webview':entry||'idle', requested=null, motionOn=validGrant(permission);
  let position=null, center=null, orientation=null, centerUntil=0, anchor=null, calibrated=false;
  let shown='', tiltStatus='';
  const now=()=>performance.now();
  const current=()=>input.read(now());
  const active=()=>enabled() && !menuRoot();
  const racing=()=>active() && phase()==='racing';
  const use=s=>{
    if(input.scheme==='TILT' && s!=='TILT') anchor=position;
    if(s!=='PAD') rumbleQueue.length=0;
    input.switchTo(s);
  };
  const menu=()=>{
    const root=menuRoot();
    if(root?.id==='tattoo-dialog') return el('shop-close').click();
    return root?.id==='rider-select' ? el('cancel-rider').click() : resume();
  };
  function paint() {
    const v=current();
    for(const b of buttons) {
      const a=b.dataset.input;
      const held=a==='left'?v.steer<0:a==='right'?v.steer>0:v[a];
      const flag=String(!!held);
      if(b.dataset.held!==flag) b.dataset.held=flag;
    }
    if(shown!==input.scheme) {
      shown=input.scheme;
      document.body.dataset.scheme=shown;
      el('control-scheme').textContent=shown;
      refresh();
    }
  }
  function changed(pulse=false) {latch(pulse);paint();}
  function mayDrive(a) {return active() && (phase()==='racing' || (a==='throttle' && ['idle','countdown'].includes(phase())));}
  function press(id,s,a,v=1) {
    if(!mayDrive(a)) return false;
    if(s!=='TOUCH' || input.scheme!=='TILT' || ['left','right','throttle'].includes(a)) use(s);
    // Only a full SUPER meter needs to distinguish a short tap from a hold.
    const action=a==='dual' && !full()?'carve':a;
    input.press(id,s,action,v,now());
    if(phase()==='idle' && a==='throttle') begin();
    return true;
  }
  function release(id,cancel=false,time=now(),drive=false) {
    if(!input.has(id)) return false;
    const before=drive?input.read(time):null;
    if(!drive) advance(time);
    const pulse=input.release(id,time,!cancel && racing() && full());
    if(drive) input.recordDrive(time,before);
    changed(pulse);
    return true;
  }
  let resetAt=-Infinity;
  function reset() {
    resetAt=now();
    input.clear();
    rumbleQueue.length=0;
    for(const [index,p] of previousPads) for(const [t,v] of Object.entries(p.values)) if(v) blocked.add(index+':'+t);
    samplePads(resetAt,true);
    panel.stop();paint();
  }
  function stageCalibration() {
    center=position;
    calibrated=!!center;
    centerUntil=now()+350;
    anchor=position;
    input.setTilt({steer:0,throttle:0});
  }
  function motionStatus() {
    el('recenter-tilt').hidden=!mobile || webview;
    const label=motionOn?'Re-center':'Enable tilt';
    el('recenter-tilt').textContent=label;
    el('recenter-tilt').title=motionOn?'Hold the device in your riding posture and re-center tilt':'Enable tilt steering';
    el('webview-tilt').hidden=!webview;
    el('motion-status').hidden=!mobile;
    el('motion-status').textContent=webview?'Touch driving · Open in Safari for tilt':
      tiltStatus || ({denied:'Tilt permission declined · Touch driving',unavailable:'Motion sensor unavailable · Touch driving',
        granted:'Tilt enabled · Lean to steer and pitch forward for gas',listen:'Lean to steer and pitch forward for gas'}[permission]||'Touch controls available');
  }
  function requestMotion(force=false) {
    if(!mobile || webview || (!force && permission!=='idle') || requested) return;
    requested=requestRideTilt().then(s=>{
      permission=s;motionOn=validGrant(s);tiltStatus='';
      if(motionOn) stageCalibration();
      motionStatus();
    }).finally(()=>{requested=null;});
  }
  function recenter() {
    if(racing()) canvas.focus({preventScroll:true});
    if(!motionOn || !position){requestMotion(true);return;}
    stageCalibration();
    use('TILT');tiltStatus='Riding posture centered';
    motionStatus();paint();
  }
  el('recenter-tilt').onclick=recenter;
  el('pit-tilt').onclick=recenter;
  el('pit-tilt').hidden=!mobile || webview;
  motionStatus();
  window.addEventListener('deviceorientation',e=>{
    if(!motionOn || webview || !enabled()) return;
    const angle=screen.orientation?.angle ?? window.orientation ?? 0;
    const sample=posture(e.beta,e.gamma,angle);
    if(!sample) return;
    position=sample;
    if(orientation!==angle || !center) {
      orientation=angle;stageCalibration();
      if(active() && input.scheme==='TOUCH' && !buttons.some(b=>b.dataset.held==='true')) use('TILT');
    }
    if(!active()) return;
    if(now()<centerUntil && phase()!=='racing') {center=position;anchor=position;}
    // After a deliberate switch, a motion threshold relative to the handoff
    // posture prevents natural drift from stealing the pad or keyboard.
    const movement=tiltValues(position,anchor);
    if(input.scheme!=='TILT') {
      if(buttons.some(b=>b.dataset.held==='true' && ['left','right','throttle'].includes(b.dataset.input)) ||
        (Math.abs(movement.steer)<.29 && movement.throttle<.32)) return;
      use('TILT');
    }
    advance(now());
    if(!active()) return;
    input.setTilt(tiltValues(position,center));paint();
  });

  const navTarget=e=>e.target.closest?.('a,button,summary,input,select,textarea,[contenteditable=true],dialog');
  const driveAction=a=>a==='left' || a==='right' || a==='brake' || a==='throttle';
  function keyTime(e) {
    const t=now(),stamp=e.timeStamp;
    if(!e.isTrusted || !Number.isFinite(stamp) || stamp<=0) return t;
    return Math.min(t,stamp>1e12?stamp-performance.timeOrigin:stamp);
  }
  window.addEventListener('keydown',e=>{
    if(e.repeat || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
    const root=menuRoot();
    if(root && panel.capture('KEYS',e.code)){e.preventDefault();return;}
    const a=input.action('KEYS',e.code);
    if(!enabled() || !a) return;
    if(a==='pause') {
      if(root && e.code==='Escape') return; // native modal cancel
      if(!root && phase()==='idle' && navTarget(e)) return;
      if(root && navTarget(e) && (['Enter','Space','Tab'].includes(e.code) ||
        e.target.closest?.('input:not([type=checkbox]),select,textarea,[contenteditable=true]'))) return;
      use('KEYS');paint();
      if(racing()) e.preventDefault();
      if(root) menu();else pause();
      return;
    }
    if(!mayDrive(a) || navTarget(e)) return;
    const id='key:'+e.code;
    if(input.has(id)) return;
    if(racing()) e.preventDefault();
    const time=keyTime(e);
    if(time<resetAt) return;
    const drive=racing() && driveAction(a);
    const before=drive?input.read(time):null;
    if(!drive) advance(now());
    if(press(id,'KEYS',a)) {
      if(drive) input.recordDrive(time,before);
      changed();
    }
  });
  window.addEventListener('keyup',e=>{
    const id='key:'+e.code,time=keyTime(e);
    if(time<resetAt) return;
    const drive=racing() && driveAction(input.heldAction(id));
    release(id,false,drive?time:now(),drive);
  });
  // Mouse buttons may be chorded and released outside the canvas. Pointerdown
  // alone misses the second mouse button, so listen to actual mouse edges.
  function mouseDown(e) {
    if(e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || !enabled()) return;
    const a=input.action('KEYS','Mouse'+e.button);
    if(a==='pause') {
      const root=menuRoot();
      if(panel.listening || (root && e.currentTarget!==root)) return;
      // Keep primary clicks on menu controls available when LMB is Pit.
      if(root && e.button===0 && e.target.closest?.('button,summary,a,label,select,input,textarea,[contenteditable=true]')) return;
      e.preventDefault();use('KEYS');paint();
      if(root) menu();else pause();
      return;
    }
    if(e.currentTarget!==canvas || !a || !mayDrive(a)) return;
    e.preventDefault();canvas.focus({preventScroll:true});
    advance(now());if(press('mouse:'+e.button,'KEYS',a)) changed();
  }
  for(const surface of [canvas,el('pit'),el('rider-select'),el('tattoo-dialog')]) {
    surface.addEventListener('mousedown',mouseDown);
    surface.addEventListener('contextmenu',e=>{
      const a=input.action('KEYS','Mouse2');
      if((a==='pause' && enabled()) || (surface===canvas && a && mayDrive(a))) e.preventDefault();
    });
  }
  window.addEventListener('mouseup',e=>release('mouse:'+e.button));
  const bindButton=el('mapping-bind');
  bindButton.addEventListener('mousedown',e=>{
    if(panel.capture('KEYS','Mouse'+e.button)) {
      e.preventDefault();
      if(e.button===0) bindButton.addEventListener('click',ev=>ev.stopImmediatePropagation(),{once:true,capture:true});
    }
  });
  bindButton.addEventListener('contextmenu',e=>e.preventDefault());
  const nativeTouch=typeof window.TouchEvent==='function' || 'ontouchstart' in window;
  // The full-size track remains under the same compositor hit region through
  // countdown, racing and device changes. Resolve each contact to its button.
  if(nativeTouch) el('track').addEventListener('touchstart',e=>{
    let accepted=false;
    for(const finger of e.changedTouches) {
      const action=finger.target.closest?.('[data-input]')?.dataset.input;
      if(!action || !mayDrive(action)) continue;
      if(!accepted) advance(now());
      accepted=press('finger:'+finger.identifier,'TOUCH',action) || accepted;
    }
    if(accepted){e.preventDefault();changed();}
  },{passive:false});
  for(const b of buttons) {
    const a=b.dataset.input;
    b.addEventListener('pointerdown',e=>{
      if((e.pointerType==='touch' && nativeTouch) || e.button!==0 || !mayDrive(a)) return;
      advance(now());
      const source=e.pointerType==='mouse'?'KEYS':'TOUCH';
      if(!press('touch:'+e.pointerId,source,a)) return;
      e.preventDefault();
      if(e.pointerType!=='mouse' || racing()) b.setPointerCapture(e.pointerId);
      changed();
    });
    b.addEventListener('click',e=>{
      if(e.detail || !mayDrive(a)) return;
      advance(now());
      if(press('assist','KEYS',a)){changed();release('assist');}
    });
    b.addEventListener('lostpointercapture',e=>release('touch:'+e.pointerId,true));
  }
  for(const type of ['touchend','touchcancel']) window.addEventListener(type,e=>{
    for(const finger of e.changedTouches) release('finger:'+finger.identifier,type==='touchcancel');
  },{passive:true});
  window.addEventListener('pointerup',e=>release('touch:'+e.pointerId));
  window.addEventListener('pointercancel',e=>release('touch:'+e.pointerId,true));

  function loadCal(p) {
    try{return JSON.parse(storage?.getItem('cape-canal.pad.v1.'+p.id))||{};}catch{return {};}
  }
  function forget(index) {
    const prev=previousPads.get(index);
    if(!prev) return;
    for(const t of Object.keys(prev.values)) input.release('pad:'+index+':'+t,now(),false);
    for(const t of [...blocked]) if(t.startsWith(index+':')) blocked.delete(t);
    previousPads.delete(index);
    if(index===selectedPad) {
      selectedPad=null;pad=calibration=calibrationTask=null;
      if(input.scheme==='PAD') use(fallback);
      el('pad-status').textContent='Controller disconnected';
    }
    changed();
  }
  window.addEventListener('gamepaddisconnected',e=>forget(e.gamepad.index));
  el('calibrate-pad').onclick=()=>{
    if(!pad){el('pad-status').textContent='Press a button on the controller first.';return;}
    calibrationTask={index:pad.index,after:now()+800};
    el('pad-status').textContent='Release both triggers and center the sticks…';
  };
  function calibrate(p,time) {
    if(!calibrationTask || calibrationTask.index!==p.index || time<calibrationTask.after) return;
    calibrationTask=null;
    if(p.axes.some(v=>Math.abs(v)>.45) || [6,7].some(i=>(p.buttons[i]?.value||0)>.35)) {
      el('pad-status').textContent='Move sticks and triggers to neutral, then calibrate again.';return;
    }
    calibration={axes:Array.from(p.axes),buttons:p.buttons.map((b,i)=>[6,7].includes(i)?b.value:0)};
    try{storage?.setItem('cape-canal.pad.v1.'+p.id,JSON.stringify(calibration));}catch{}
    previousPads.get(p.index).calibration=calibration;
    el('pad-status').textContent='Controller neutral calibrated';
  }
  function samplePads(time,baseline=false) {
    if(!enabled()) return;
    let pads;
    try{pads=Array.from(navigator.getGamepads?.()||[]).filter(p=>p && p.connected!==false);}catch{return;}
    for(const index of previousPads.keys()) if(!pads.some(p=>p.index===index)) forget(index);
    for(const p of pads) {
      const index=p.index;
      let old=previousPads.get(index);
      if(old && old.id!==p.id) {forget(index);old=null;}
      if(!old) {
        old={id:p.id,values:{},anchor:{},calibration:loadCal(p)};
        // A held control on a newly exposed pad is a baseline sample, not a
        // new binding choice. Wait for its next physical edge.
        if(panel.listening) old.values=padValues(p,old.calibration);
        previousPads.set(index,old);
        if(selectedPad===null) {selectedPad=index;calibration=old.calibration;el('pad-status').textContent=p.id;}
      }
      if(selectedPad===index) pad=p;
      calibrate(p,time);
      const values=padValues(p,old.calibration), prev=old.values;
      const tokens=new Set([...Object.keys(values),...Object.keys(prev)]);
      if(baseline) {
        // Sample during reset/resume as well: a held axis may have changed
        // after the last displayed frame. Only its return to neutral rearms it.
        old.values=old.anchor=values;
        for(const token of tokens) {
          const id=index+':'+token;
          if(values[token]) blocked.add(id);else blocked.delete(id);
        }
        continue;
      }
      if(input.scheme==='PAD') old.anchor=prev;
      const moved=[...tokens].some(t=>!blocked.has(index+':'+t) && values[t]>0 &&
        (Math.abs(values[t]-(old.anchor[t]||0))>standBy || (!prev[t] && values[t]>.025)));
      const root=menuRoot(), binding=panel.listening;
      const edge=t=>(values[t]||0)>=.55 && (prev[t]||0)<.55 && !blocked.has(index+':'+t);
      old.values=values;
      if(moved) {
        if(selectedPad!==null && selectedPad!==index) {
          for(const token of Object.keys(previousPads.get(selectedPad)?.values||{}))
            input.release('pad:'+selectedPad+':'+token,time,false);
        }
        selectedPad=index;pad=p;calibration=old.calibration;
        if(input.scheme!=='PAD') use('PAD');
      }
      let routed=false, routeToken;
      for(const t of tokens) {
        const v=values[t]||0,id='pad:'+index+':'+t;
        if(!v) blocked.delete(index+':'+t);
        if(input.has(id) && !v) release(id);
        if(!v || !edge(t) || index!==selectedPad) continue;
        routeToken=t;
        if(binding) {panel.capture('PAD',t);routed=true;break;}
        const a=input.action('PAD',t,!!root);
        if(a==='pause') {if(root) menu();else pause();routed=true;break;}
        if(root) {
          if(a==='back') menu();else if(a) navigateMenu(a,root);
          routed=true;break;
        }
        if(phase()==='idle' && input.action('PAD',t,true)==='accept') {begin();routed=true;break;}
      }
      if(routed) blocked.add(index+':'+routeToken);
      if(!routed && !root && input.scheme==='PAD' && selectedPad===index) {
        for(const t of tokens) {
          if(!values[t] || blocked.has(index+':'+t) || values[t]===prev[t] && input.has('pad:'+index+':'+t)) continue;
          if(press('pad:'+index+':'+t,'PAD',input.action('PAD',t),values[t])) latch(false);
        }
      }
      if(input.scheme==='PAD') old.anchor=values;
    }
    playNextRumble();paint();
  }
  function feedback(event) {
    const effect=rumbleFor(event);
    if(!effect || input.scheme!=='PAD' || !pad?.vibrationActuator) return;
    if(rumbleQueue.length<5) rumbleQueue.push({effect,index:pad.index});
    playNextRumble();
  }
  function playNextRumble() {
    if(rumbling || !rumbleQueue.length || now()<nextRumbleAt) return;
    const {effect,index}=rumbleQueue.shift();
    if(input.scheme!=='PAD' || pad?.index!==index) return;
    const actuator=pad.vibrationActuator;
    if(typeof actuator?.playEffect!=='function') return;
    const [cue,duration,strongMagnitude,weakMagnitude]=effect;
    const record={cue,duration,status:'requested'};lastRumble=record;rumbling=true;
    // Simultaneous GO/launch or received/spill cues would otherwise preempt
    // each other. Drain at most one new effect on the next input poll.
    try{Promise.resolve(actuator.playEffect('dual-rumble',{duration,startDelay:0,strongMagnitude,weakMagnitude}))
      .then(v=>record.status=v||'completed',()=>record.status='unavailable')
      .finally(()=>{rumbling=false;nextRumbleAt=now()+32;});}catch{record.status='unavailable';rumbling=false;}
  }
  return {input,current,reset,paint,samplePads,requestMotion,stageCalibration,feedback,
    get permissionRequest(){return requested;},
    telemetry:()=>({scheme:input.scheme,phase:phase(),paused:!!menuRoot(),input:current(),
      pad:pad && {id:pad.id,index:pad.index,mapping:pad.mapping,axes:[...pad.axes],buttons:pad.buttons.map(b=>b.value),
        calibration,actuator:!!pad.vibrationActuator},tilt:{permission,calibrated,posture:position,center},
      bindings:bindings.map,lastRumble})};
}
