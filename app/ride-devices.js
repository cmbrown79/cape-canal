import {floatingStick} from './thumb.js';
import {createRaceInput,padValues,posture,createTiltCalibration,smoothTilt,tiltValues,pitchDelta,rumbleFor} from './ride-controls.js';
import {createPitchGesture,installTiltTouches} from './tilt-gestures.js';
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
  const gestures=new Map();
  function resetButtons(){
    gestures.clear();
    for(const b of buttons)delete b.dataset.pressing;
  }
  const panel=controlPanel(bindings,refresh);
  const previousPads=new Map(), blocked=new Set();
  let selectedPad=null, pad=null, calibration=null, calibrationTask=null, lastRumble=null;
  const rumbleQueue=[];
  let rumbling=false, nextRumbleAt=0;
  let permission=webview?'webview':entry||'idle', requested=null, motionOn=validGrant(permission);
  let position=null, filtered=null, center=null, orientation=null, findCenter=null;
  let pitch=createPitchGesture();
  function resetMotion({keepTouches=false}={}){
    filtered=null;
    pitch=createPitchGesture();
    if(!keepTouches)resetTouches();
  }
  let shown='';
  const now=()=>performance.now();
  const current=()=>input.read(now());
  const active=()=>enabled() && !menuRoot();
  const racing=()=>active() && phase()==='racing';
  const use=s=>{
    if(input.scheme==='TILT' && s!=='TILT')resetMotion();
    if(input.scheme==='TOUCH' && s!=='TOUCH'){
      resetStick();
      resetButtons();
      if(s==='TILT')input.clear();
    }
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
      motionStatus();
      refresh();
    }
  }
  function changed(pulse=false) {latch(pulse);paint();}
  // The race latches the rising edge even if a paint never sees it held.
  function tap(action,side=0){
    if(!racing() || input.scheme!=='TILT')return;
    input.press('tilt-tap','TOUCH',action,1,now(),side);
    changed();
    input.release('tilt-tap',now(),false);
    changed();
  }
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
    resetMotion();
    input.clear();resetStick();resetButtons();
    rumbleQueue.length=0;
    for(const [index,p] of previousPads) for(const [t,v] of Object.entries(p.values)) if(v) blocked.add(index+':'+t);
    samplePads(resetAt,true);
    panel.stop();paint();
  }
  const ask=el('tilt-choice');
  const preference='cape-canal.mobile';
  const feelKey='cape-canal.tilt-feel';
  let feel='standard';
  try{if(storage?.getItem(feelKey)==='calm')feel='calm';}catch{}
  for(const mode of ['calm','standard']){
    el('tilt-'+mode).onclick=()=>{
      feel=mode;
      try{storage?.setItem(feelKey,mode);}catch{}
      motionStatus();
    };
  }
  const failures={
    denied:'Tilt denied',blocked:'Tilt request blocked',error:'Tilt request failed',
    insecure:'Tilt needs HTTPS',webview:'Open in Safari for tilt',unavailable:'Tilt unavailable'
  };
  const signalWindow=2500;
  let lastSample=0,lastReading=0,signal='',raw=null,quiet=false;
  function stageCalibration(options) {
    if(!motionOn)return;
    resetMotion(options);
    center=null;
    findCenter=createTiltCalibration();
    input.setTilt({steer:0,throttle:0});
    motionStatus();
  }
  function motionStatus() {
    const live=motionOn && input.scheme==='TILT';
    const granted=permission==='granted'?'Tilt granted':'Tilt';
    const failed=failures[permission] || (signal && granted+' · '+signal);
    let state=failed || 'Tilt off';
    if(permission==='asking')state='Requesting tilt…';
    else if(motionOn){
      if(!live)state='Tilt paused';
      else if(!position || quiet)state=granted+' · Waiting for motion';
      else state=center?'Tilt on':granted+' · Hold steady';
    }
    const text=state+(live?'':' · '+(input.scheme==='TOUCH'?'Stick':input.scheme));
    const badge=el('tilt-state');
    badge.hidden=!mobile || permission==='idle';
    badge.textContent=text;
    badge.dataset.warning=String(!!failed);
    el('mobile-controls').hidden=!mobile;
    el('motion-status').hidden=!mobile;
    el('recenter-tilt').hidden=!live || !position;
    el('tilt-feel').hidden=!live;
    el('tilt-calm').setAttribute('aria-pressed',String(feel==='calm'));
    el('tilt-standard').setAttribute('aria-pressed',String(feel==='standard'));
    el('pit-touch').setAttribute('aria-pressed',String(input.scheme==='TOUCH'));
    el('pit-tilt').setAttribute('aria-pressed',String(live));
    el('motion-status').textContent=text;
    el('tilt-detail').textContent=text+(permission==='denied'?'. Tap Tilt to ask again.':'');
    el('retry-tilt').hidden=!mobile || !failed || ['webview','insecure','unavailable'].includes(permission);
    el('pit-tilt').disabled=permission==='asking';
  }
  function choose(s,remember=false,loss=''){
    permission=s;
    signal=loss;
    quiet=false;
    motionOn=validGrant(s) && !loss;
    raw=position=orientation=null;
    resetMotion();
    center=findCenter=null;
    lastSample=now();
    if(remember && (motionOn || s==='off'))try{storage?.setItem(preference,motionOn?'yes':'no');}catch{}
    if(!loss || input.scheme==='TILT'){
      resetStick();
      use(motionOn?'TILT':'TOUCH');
      input.setTilt({steer:0,throttle:0});
    }
    motionStatus();paint();
  }
  function requestMotion(remember=false){
    if(requested)return requested;
    const grant=requestRideTilt();
    choose('asking');
    requested=grant.then(s=>{
      if(permission==='asking')choose(s,remember);
    }).finally(()=>{requested=null;});
    return requested;
  }
  function driveTilt(sample,time){
    const drive=tiltValues(sample,center);
    if(!pitch.braking(time))drive.brake=0;
    input.setTilt(drive);
  }
  function checkMotion(){
    if(!motionOn)return;
    const time=now();
    const gap=time-lastSample;
    // Some sensors stop reporting once still. After a missing 30 Hz sample,
    // evaluate the tail from the last event, without counting polls as data.
    if(filtered && gap>34 && active() && input.scheme==='TILT'){
      const tail=filtered===position?position:smoothTilt(filtered,position,gap,feel);
      if(tail===position) filtered=position;
      driveTilt(tail,time);
    }
    // A steady, centred grip may stop producing updates. Confirm silence
    // for a second window only when there is no held drive to go stale.
    // Re-centering clears the drive and retains the last valid signal.
    if(gap>signalWindow){
      const drive=position && input.scheme==='TILT' && tiltValues(position,center);
      if(drive && !drive.steer && !drive.throttle && !drive.brake && gap<=2*signalWindow){
        if(!quiet){quiet=true;motionStatus();}
      }else choose(permission,false,position?'Signal lost':'No signal');
      return;
    }
    if(quiet){quiet=false;motionStatus();}
  }
  function launch(){
    if(!mobile || input.scheme==='PAD'){begin();return;}
    let yes=false;
    try{yes=storage?.getItem(preference)==='yes';}catch{}
    ask.showModal();
    el(yes?'tilt-yes':'tilt-no').focus();
  }
  el('tilt-yes').onclick=()=>{
    const grant=requestMotion(true);
    ask.close();
    grant.then(begin);
  };
  el('tilt-no').onclick=()=>{ask.close();choose('off',true);begin();};
  ask.addEventListener('cancel',e=>{e.preventDefault();el('tilt-no').click();});
  el('pit-touch').onclick=()=>choose('off',true);
  el('pit-tilt').onclick=()=>requestMotion(true);
  el('retry-tilt').onclick=()=>requestMotion(true);
  el('recenter-tilt').onclick=()=>stageCalibration();
  // A native button beside the canvas owns the entire touch. Leave any
  // other finger on the water alone, especially a charged carve.
  const recenter=el('ride-recenter');
  if(recenter)recenter.onclick=()=>{
    if(input.scheme!=='TILT' || !racing())return;
    advance(now());
    stageCalibration({keepTouches:true});
    canvas.focus({preventScroll:true});
  };
  motionStatus();
  window.addEventListener('deviceorientation',e=>{
    if(!motionOn || webview || !enabled())return;
    const angle=((screen.orientation?.angle ?? window.orientation ?? 0)+360)%360;
    const sample=posture(e.beta,e.gamma,angle);
    if(!sample)return;
    raw={beta:e.beta,gamma:e.gamma,angle};
    position=sample;
    const previousTime=lastReading;
    lastReading=keyTime(e);
    lastSample=now();
    if(orientation!==angle){orientation=angle;stageCalibration();}
    if(input.scheme!=='TILT')return;
    checkMotion();
    // Re-center collects a fresh grip even with the Pit open. No driving
    // until both axes have settled, including if the countdown has ended.
    if(!center){
      center=findCenter(sample,lastSample);
      if(center){findCenter=null;motionStatus();}
      return;
    }
    if(!active())return;
    advance(lastSample);
    if(!active())return;
    // A quiet sensor can wake with one noisy reading. The silent gap is
    // not evidence that the new lean has been held that long.
    const interval=Math.max(0,Math.min(1000/30,lastReading-previousTime));
    filtered=smoothTilt(filtered || center,sample,interval,feel);
    const flick=pitch.sample(pitchDelta(sample.pitch,center.pitch),lastReading,racing());
    driveTilt(filtered,lastSample);
    if(flick)tap('flick');
    else changed();
  });
  const resetStick=floatingStick(el('touch'),(steer,gas,carve)=>{
    if(!active() || input.scheme!=='TOUCH')return;
    advance(now());
    input.setTilt({steer,throttle:Math.max(0,gas),brake:Math.max(0,-gas),carve});
    changed();
  });
  const navTarget=e=>e.target?.closest?.('a,button,summary,input,select,textarea,[contenteditable=true],dialog');
  const resetTouches=installTiltTouches(canvas,{
    active:()=>racing() && input.scheme==='TILT',timeOf:keyTime,advance,tap,input,changed
  });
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
  // Guard holds across the canvas and HUD, even when Mouse2 is unbound.
  el('track').addEventListener('contextmenu',e=>{
    if(racing() && (e.pointerType==='touch' || (mobile && !e.pointerType))) e.preventDefault();
  });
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
  // A short upward stroke on the same glass fires kick instead of strike.
  for(const b of buttons){
    const a=b.dataset.input;
    b.addEventListener('pointerdown',e=>{
      if(input.scheme==='TILT' || e.button!==0 || !mayDrive(a))return;
      e.preventDefault();if(e.isTrusted)b.setPointerCapture(e.pointerId);
      advance(now());
      if(a==='bash'){
        gestures.set(e.pointerId,e.clientY);b.dataset.pressing='true';
      }else if(press('touch:'+e.pointerId,'TOUCH',a))changed();
    });
    function end(e){
      const id='touch:'+e.pointerId,cancel=e.type!=='pointerup';
      if(gestures.has(e.pointerId)){
        const dy=gestures.get(e.pointerId)-e.clientY;
        gestures.delete(e.pointerId);b.dataset.pressing='false';
        if(!cancel){
          advance(now());
          if(press(id,'TOUCH',dy>19?'kick':'bash'))changed();
        }
      }
      release(id,cancel);
    }
    for(const type of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(type,end);
    b.addEventListener('click',e=>{
      if(input.scheme==='TILT' || e.detail || !mayDrive(a))return;
      advance(now());
      if(press('assist','TOUCH',a)){changed();release('assist');}
    });
  }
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
      if(input.scheme==='PAD')use(motionOn?'TILT':fallback);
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
    checkMotion();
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
        if(selectedPad===null) {use('PAD');selectedPad=index;calibration=old.calibration;el('pad-status').textContent=p.id;}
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
  return {launch,input,current,reset,paint,samplePads,requestMotion,stageCalibration,feedback,
    get sensor(){return raw;},
    get permissionRequest(){return requested;},
    telemetry:()=>({scheme:input.scheme,phase:phase(),paused:!!menuRoot(),input:current(),
      pad:pad && {id:pad.id,index:pad.index,mapping:pad.mapping,axes:[...pad.axes],buttons:pad.buttons.map(b=>b.value),
        calibration,actuator:!!pad.vibrationActuator},tilt:{permission,signal,raw,calibrated:!!center,posture:position,center},
      bindings:bindings.map,lastRumble})};
}
