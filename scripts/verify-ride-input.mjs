// Deterministic integration of the shipped device listeners, bindings, menu,
// HUD and race latch. EventTarget doubles provide synthetic physical samples.
import {isolateRace} from './race-fixture.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createBindings,createRaceInput,SPACE_HOLD_MS,posture,tiltValues} from '../app/ride-controls.js';
import {installRideDevices} from '../app/ride-devices.js';
import {requestRideTilt} from '../app/tilt-entry.js';
import {createRideHUD} from '../app/ride-hud.js';
import {createRace} from '../app/race.js';
import {circuitCourse} from '../app/loop.js';
import {resolveRider} from '../app/roster.js';

const course=JSON.parse(readFileSync(new URL('../data/eureka.json',import.meta.url)));
const page=readFileSync(new URL('../ride.html',import.meta.url),'utf8');
const index=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const checks=[];
class Target extends EventTarget {
  constructor(id=''){super();Object.assign(this,{id,dataset:{},children:[],style:{setProperty(){}},classList:{toggle(){}},hidden:false,textContent:'',selectedIndex:0});}
  add(node){this.children.push(node);}
  append(node){
    if(node.parentElement)node.parentElement.children=node.parentElement.children.filter(n=>n!==node);
    this.children.push(node);node.parentElement=this;
  }
  replaceChildren(...items){this.children=items;this.selectedIndex=0;}
  get value(){return this.children[this.selectedIndex]?.value??this._value;}
  set value(v){this._value=v;}
  get length(){return this.children.length;}
  getClientRects(){return [1];}
  closest(selector){return selector==='button'?this.parentButton:selector==='[data-input]' && this.dataset.input?this:null;}
  querySelector(q){return this[q]??=new Target(q);}
  querySelectorAll(){return this.children;}
  attrs=new Set();
  hasAttribute(k){return this.attrs.has(k);}
  removeAttribute(k){if(this.attrs.delete(k))delete this[k];}
  toggleAttribute(k,on=!this.hasAttribute(k)){
    if(on)this.setAttribute(k,'');else this.removeAttribute(k);
    return on;
  }
  setAttribute(k,v){this.attrs.add(k);this[k]=v;}
  focus(){document.activeElement=this;}
  click(){this.onclick?.();}
  setPointerCapture(id){this.capture=id;}
  animate(){return {cancel(){}};}
}
const event=(target,type,data={})=>{
  const e=Object.assign(new Event(type,{cancelable:true}),data);target.dispatchEvent(e);return e;
};
const store=new Map();
const storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
const elements=new Map([...page.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Target(m[1])]));
const el=id=>{assert(elements.has(id),id);return elements.get(id);};
const byInput=Array.from(page.matchAll(/<button\b[^>]*data-input="([^"]+)"/g),m=>{
  const b=new Target();b.dataset.input=m[1];return b;
});
const bound=Array.from(page.matchAll(/data-bind="([^"]+)"/g),m=>{const n=new Target();n.dataset.bind=m[1];return n;});
const actionButtons=byInput.filter(n=>['item','super','bash','kick'].includes(n.dataset.input));
for(const n of actionButtons)n.dataset.action=n.dataset.input==='bash'?'strike':n.dataset.input;
el('item').parentButton=actionButtons.find(n=>n.dataset.input==='item');
el('touch').firstElementChild=new Target();
const win=new Target(),canvas=el('water'),doc={getElementById:el,body:new Target(),querySelectorAll:s=>
  s==='[data-bind]'?bound:s==='[data-action]'?actionButtons:s==='#touch [data-input]'?byInput.slice(4):byInput};
const pad={id:'simulated Xbox',index:0,connected:true,mapping:'standard',axes:[0,0,0,0],
  buttons:Array.from({length:17},()=>({value:0})),vibrationActuator:{playEffect(type,params){pulses.push({type,...params});return Promise.resolve('complete');}}};
const pulses=[];let pads=[],time=0,p='idle',root=null,refreshes=0,full=true,superEdges=0;
const nav={getGamepads:()=>pads,maxTouchPoints:2,userAgent:'mobile test'};
Object.assign(win,{ontouchstart:null,navigator:nav,location:{href:'https://example.invalid/',origin:'https://example.invalid'}});
Object.defineProperty(globalThis,'navigator',{configurable:true,value:nav});
Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>time}});
Object.assign(globalThis,{window:win,document:doc,screen:{orientation:{angle:0}},matchMedia:()=>({matches:true}),
  Option:class {constructor(label,v){this.label=label;this.value=String(v);}}});
el('mapping-device').replaceChildren(new Option('Keyboard','KEYS'),new Option('Controller','PAD'));
el('pit').ownerDocument=doc;
const first=new Target(),second=new Target();el('pit').children=[first,second];
let bindings=createBindings(storage),device;
const paused=()=>{root=el('pit');device.reset();first.focus();};
const resumed=()=>{root=null;device.reset();canvas.focus();};
device=installRideDevices({canvas,storage,bindings,phase:()=>p,enabled:()=>true,menuRoot:()=>root,
  advance:()=>{},latch:edge=>{if(edge)superEdges++;},full:()=>full,begin:()=>{p='countdown';},pause:paused,resume:resumed,
  refresh:()=>refreshes++,entry:null});
const key=(type,code,data)=>event(win,type,{code,...data});
const read=()=>device.current();
const poll=(dt=16)=>{time+=dt;device.samplePads(time);};
const button=(i,v)=>{pad.buttons[i].value=v;poll();};
const orient=(beta,gamma)=>event(win,'deviceorientation',{beta,gamma});
function hold(beta,gamma,count=45){
  for(let i=0;i<count;i++){poll(1000/60);orient(beta,gamma);}
}
assert(!key('keydown','KeyZ').defaultPrevented && !read().bash);
assert(!event(canvas,'contextmenu').defaultPrevented);
assert(!key('keydown','KeyW').defaultPrevented);assert.equal(p,'countdown');assert.equal(read().throttle,1);key('keyup','KeyW');
p='racing';
assert(key('keydown','KeyW').defaultPrevented);assert.equal(read().throttle,1);key('keyup','KeyW');
assert(!key('keydown','KeyW',{ctrlKey:true}).defaultPrevented);
checks.push('idle/countdown throttle staging, native navigation and racing-only capture');
key('keydown','Space');time+=179;assert.equal(read().carve,false);key('keyup','Space');assert.equal(superEdges,1);
full=false;key('keydown','Space');assert(read().carve);time+=60;
full=true;key('keyup','Space');assert(!read().carve);assert.equal(superEdges,1);
key('keydown','Space');time+=180;assert.equal(read().carve,true);key('keyup','Space');assert.equal(superEdges,1);
key('keydown','ShiftLeft');assert(read().carve);key('keyup','ShiftLeft');
event(canvas,'mousedown',{button:0});event(canvas,'mousedown',{button:2});assert(read().bash && read().kick);
assert(event(canvas,'contextmenu').defaultPrevented);
event(win,'mouseup',{button:0});event(win,'mouseup',{button:2});assert(!read().bash && !read().kick);
checks.push('179 ms full-gauge release, immediate below-full Space hop retained as meter fills, 180 ms hold, immediate Shift and chorded mouse');
const race=createRace(course,'mick');race.state.charge=1;race.state.speed=40;
const state=createRaceInput(bindings);
state.press('turn','KEYS','right',1,0);state.press('dual','KEYS','dual',1,0);state.stepRace(race,0,179);
assert(!race.state.events.some(e=>e.kind==='carve-hop'));
if(state.release('dual',179,true)) race.step(0,{super:true});
race.step(0,{});race.step(1/120,{});assert.equal(race.state.events.filter(e=>e.kind==='super').length,1);
state.press('dual','KEYS','dual',1,0);
const intervals=[];state.stepRace({step:(dt,v)=>intervals.push([Math.round(dt*1000),v.carve])},0,230);
assert.deepEqual(intervals,[[180,false],[50,true]]);
const hops=[];
for(const [scheme,code] of [['KEYS','Space'],['KEYS','ShiftLeft'],['PAD','B4'],['PAD','B5']]) {
  const turn=createRace(course,'mick');
  turn.state.speed=40;turn.state.charge=1;
  const ctl=createRaceInput(bindings,scheme);
  ctl.press('steer',scheme,'right',1,0);ctl.press(code,scheme,ctl.action(scheme,code),1,0);
  ctl.stepRace(turn,0,230);
  assert(!ctl.release(code,230,true));
  ctl.stepRace(turn,230,260);
  const hop=turn.state.events.find(e=>e.kind==='carve-hop');
  assert(hop && turn.state.charge===1 && !turn.state.events.some(e=>e.kind==='super'));
  assert(code==='Space'?hop.time>=.18:hop.time<=1/120);
  hops.push({scheme,code,hopMs:Math.round(hop.time*1000)});
}
checks.push('40 MPH full-gauge steering: tap yields only SUPER; Space hold, Shift and either bumper each hop once with charge retained');

const lipRace=createRace(course,'cafecito'), lipState=lipRace.state;
const ramp=course.raceDressing.objects.find(o=>o.required && o.kind==='ramp');
Object.assign(lipState,{s:ramp.s-8,x:ramp.x,speed:72,charge:.6});
let pressedAt=null,released=false;
const jumpKeys=['Space','KeyZ','KeyX'];
full=false;
while(lipState.time<5 && !lipState.events.some(e=>e.kind==='landing' && e.actor==='player')) {
  if(pressedAt===null && ramp.s+ramp.length-lipState.s<=.075*lipState.speed*.44704) {
    pressedAt=lipState.time;
    for(const code of jumpKeys)key('keydown',code);
  } else if(pressedAt!==null && !released && lipState.time-pressedAt>=.060) {
    for(const code of jumpKeys)key('keyup',code);
    released=true;
  }
  lipRace.step(1/120,read());time+=1000/120;
}
const lipLaunch=lipState.events.find(e=>e.kind==='launch' && e.actor==='player');
const lipLanding=lipState.events.find(e=>e.kind==='landing' && e.actor==='player');
assert(released && lipLaunch.time-pressedAt<.15 && lipLaunch.time>pressedAt);
assert.equal(lipLanding.completed,1);assert.equal(lipLanding.bonus,.96);
assert(!lipState.events.some(e=>e.actor==='player' && ['super','strike-windup'].includes(e.kind)));
full=true;
checks.push('60% SUPER, Space and both strikes before the lip: a short tap completes one aerial and lands a 0.96 s boost');

pads=[pad];poll();assert.equal(device.input.scheme,'PAD');
button(7,.5);assert.equal(device.input.scheme,'PAD');assert(Math.abs(read().throttle-.487)<.001);
pad.axes[0]=-.5;poll();assert(Math.abs(read().steer+.202)<.001);
button(4,1);assert(read().carve);button(4,0);assert(!read().carve);
key('keydown','KeyD');assert.equal(device.input.scheme,'KEYS');assert.equal(read().steer,1);
poll();assert.equal(device.input.scheme,'KEYS');pad.axes[0]=-.82;poll();assert.equal(device.input.scheme,'PAD');assert(read().steer<-.65);
button(6,.55);assert(read().brake>0 && read().brake===read().reverse);button(6,0);
for(const [i,a] of [[2,'bash'],[1,'kick'],[0,'item'],[11,'super'],[3,'jump']]) {button(i,1);assert(read()[a]);button(i,0);assert(!read()[a]);}
for(const e of [{kind:'bash',hit:true},{kind:'kick',actor:'rival',target:'player',hit:true},{kind:'go'},{kind:'item',item:'doble'},{kind:'glide'},{kind:'doubloon-spill'}])
  device.feedback({actor:'player',...e});
for(let i=0;i<6;i++){await new Promise(r=>setImmediate(r));poll(40);}
assert.equal(pulses.length,6);
assert.equal(device.telemetry().lastRumble.cue,'spill');
// Coach's projectile reports the release separately from confirmed contact.
for(const action of ['bash','kick']){
  const count=pulses.length;
  for(const event of [{kind:'ball-release'},{kind:'ball-down'},{kind:'ball-hit',hit:false}])
    device.feedback({actor:'player',action,...event});
  await new Promise(r=>setImmediate(r));poll(40);
  assert.equal(pulses.length,count);
  device.feedback({actor:'player',target:'rival',kind:'ball-hit',action,hit:true});
  await new Promise(r=>setImmediate(r));poll(40);
  assert.equal(pulses.length,count+1);
  assert.equal(device.telemetry().lastRumble.cue,'landed');
  assert.equal(pulses.at(-1).duration,95);
}
checks.push('only confirmed thrown and kicked ball contacts request the landed controller effect');
checks.push('analog RT/LT, stick sign and range, Xbox actions, hot-swap and vibrationActuator calls');
button(9,1);assert(root);assert(!read().throttle && !read().carve);
button(9,0);button(13,1);assert.equal(doc.activeElement,second);button(13,0);
let clicked=false;second.onclick=()=>{clicked=true;};button(0,1);assert(clicked);button(0,0);
el('calibrate-pad').onclick();pad.axes[0]=.13;pad.buttons[7].value=.04;poll(850);
assert.equal(device.telemetry().pad.calibration.axes[0],.13);
button(9,1);assert(!root);button(9,0);assert(!read().throttle && !read().steer);
el('shop-close').onclick=()=>{root=el('pit');};
for(const padButton of [1,9]){
  root=el('tattoo-dialog');button(padButton,1);
  assert.equal(root,el('pit'));button(padButton,0);
}
resumed();
checks.push('Haji counter sends pad Back and Start to the paused Pit');
pad.buttons[7].value=1;pad.axes[0]=1;poll();assert.equal(read().throttle,1);assert.equal(read().steer,1);
pads=[];poll();assert.equal(device.input.scheme,'TOUCH');assert(!read().throttle && !read().steer);
checks.push('Start pauses/resumes, D-pad focus and A selects, calibrated full-scale input, disconnect clears held pedals');
key('keydown','Escape');assert(root);
el('mapping-action').selectedIndex=Object.keys(bindings.map.KEYS).indexOf('item');el('mapping-action').onchange();
el('mapping-bind').onclick();assert(key('keydown','KeyQ').defaultPrevented);
assert.equal(bindings.label('KEYS','item'),'Q');assert.equal(createBindings(storage).label('KEYS','item'),'Q');
el('mapping-device').selectedIndex=1;el('mapping-device').onchange();
el('mapping-action').selectedIndex=Object.keys(bindings.map.PAD).indexOf('item');el('mapping-action').onchange();
el('mapping-bind').onclick();pad.buttons.forEach(b=>b.value=0);pads=[pad];poll();button(2,1);button(2,0);
assert.equal(createBindings(storage).label('PAD','item'),'X');assert(root);
resumed();key('keydown','KeyQ');assert(read().item);key('keyup','KeyQ');
checks.push('menu key and pad capture, persistent bindings, immediate action and prompt updates');
win.DeviceOrientationEvent={requestPermission:()=>Promise.resolve('granted')};
await device.requestMotion();hold(45,0);hold(30,21,12);
assert.equal(device.input.scheme,'TILT');
assert(read().steer>.4 && read().throttle>.5 && read().strikeSide===1);
const touch=a=>byInput.find(n=>n.dataset.input===a);
const centre=el('ride-recenter');
const finger={button:0,pointerId:8,pointerType:'touch',clientX:195,clientY:810};
event(centre,'pointerdown',finger);
poll(600);
assert(!read().item && !read().bash && !read().super && !read().carve);
event(centre,'pointerup',finger);
centre.click();
assert.equal(device.input.scheme,'TILT');
assert.equal(device.telemetry().tilt.center,null);
assert.equal(read().steer+read().throttle,0);
hold(53,-4,30);
assert.equal(device.telemetry().tilt.calibrated,false);
hold(53,-4,15);
assert.deepEqual(device.telemetry().tilt.center,{pitch:53,roll:-4});
event(touch('jump'),'pointerdown',{pointerId:4,button:0});
assert(!read().jump && device.input.scheme==='TILT');
event(touch('jump'),'pointercancel',{pointerId:4});assert(!read().jump);
el('pit-touch').click();orient(25,15);
assert.equal(device.input.scheme,'TOUCH');assert(!read().throttle);
event(touch('jump'),'pointerdown',{pointerId:4,button:0});
assert(read().jump);
event(touch('jump'),'pointercancel',{pointerId:4});assert(!read().jump);
event(el('touch'),'pointerdown',{pointerId:3,clientX:90,clientY:700,button:0});
event(el('touch'),'pointermove',{pointerId:3,clientX:90,clientY:620});
assert.equal(read().throttle,1);
event(el('touch'),'pointercancel',{pointerId:3});assert(!read().throttle);
for(const angle of [-90,90]) {
  const neutral=posture(0,0,angle),v=tiltValues(posture(20,0,angle),neutral);
  assert(Math.abs(v.steer)>.6 && Math.sign(v.steer)===Math.sign(angle));
}
checks.push('tilt re-centre tap, stillness gate, landscape axes, pitch gas and stick-only jump button');
assert(index.includes('app/dock-ride-entry.js'));assert(!/<kbd>[^<]+</.test(page));
let req=0;
win.DeviceOrientationEvent={requestPermission(){req++;return Promise.resolve('granted');}};
event(touch('bash'),'pointerdown',finger);
event(touch('item'),'pointerdown',{...finger,pointerId:9});
assert(read().item && touch('bash').dataset.pressing);
const request=device.requestMotion();
assert.equal(req,1);
await request;
assert(!read().item && !touch('bash').dataset.pressing);
event(touch('bash'),'pointerup',finger);
event(touch('item'),'pointerup',{...finger,pointerId:9});
assert(!read().bash && !read().kick && device.input.scheme==='TILT');
win.DeviceOrientationEvent.requestPermission=()=>Promise.resolve('denied');
assert.equal(await requestRideTilt(win),'denied');
win.DeviceOrientationEvent.requestPermission=()=>Promise.reject(new DOMException('Gesture missing','NotAllowedError'));
assert.equal(await requestRideTilt(win),'blocked');
win.DeviceOrientationEvent.requestPermission=()=>{throw Error('No response')};
assert.equal(await requestRideTilt(win),'error');
win.isSecureContext=false;
assert.equal(await requestRideTilt(win),'insecure');
win.isSecureContext=true;
delete win.DeviceOrientationEvent;
assert.equal(await requestRideTilt(win),'unavailable');
win.DeviceOrientationEvent={};
assert.equal(await requestRideTilt(win),'listen');
win.navigator.userAgent='Instagram';
assert.equal(await requestRideTilt(win),'webview');
checks.push('synchronous opt-in permission, denial and in-app browser fallback');
key('keydown','KeyW');key('keyup','KeyW');
const hud=createRideHUD((a,all)=>bindings.label(device.input.scheme,a,all));hud.reset(resolveRider('mick'));
const st=race.state;st.inReach=true;Object.assign(st.actionReady,{strike:true,kick:true,super:false,item:false});
hud.update(st,'racing',true);assert.match(el('reach-prompt').textContent,/LMB/);
st.events.push({kind:'pickup',actor:'player',item:'doble',first:true});st.held='doble';st.actionReady.item=true;
hud.update(st,'racing',true);assert.match(el('reach-prompt').textContent,/Cafecito doble · Press Q to surge longer/);
bindings.assign('KEYS','item',0,'KeyI');hud.bindingsChanged();hud.update(st,'racing',true);
assert.match(el('reach-prompt').textContent,/Press I/);
hud.grid('countdown',2.5,0,false,st.drag,null);st.drag.stagedLaunch='neutral';hud.update(st,'countdown',true);assert.match(el('rev-tip').textContent,/Hold W just after 2/);
assert(el('grid-tip').hidden && !el('grid-tip').textContent);
st.drag.stagedLaunch='bog';hud.update(st,'countdown',true);assert.match(el('rev-tip').textContent,/Early on 3/);
assert(bound.filter(n=>n.dataset.bind==='item').every(n=>n.textContent==='I'));
checks.push('first pickup interrupts combat, doble lesson, live remap of lesson/grid/action cards and bound rev instruction');
for(const [phase,seconds,time,beat,word] of [
  ['countdown',3,0,'3','READY'],['countdown',1.9,0,'2','READY'],['countdown',.8,0,'1','SET'],
  ['racing',0,.89,'GO','GO'],['racing',0,.9,'','']
]){
  assert.equal(hud.grid(phase,seconds,time,false,st.drag,null),beat);
  assert.equal(el('countdown').textContent,word);
  assert.equal(el('signal').hidden,!word);
}
checks.push('READY SET GO keeps numeric launch beats and clears at 0.9 race seconds');
for(const mouseButton of [0,2]) {
  bindings.assign('KEYS','throttle',0,'Mouse'+mouseButton);
  p='idle';
  event(canvas,'mousedown',{button:mouseButton});
  assert.equal(p,'countdown');
  event(win,'mouseup',{button:mouseButton});
  const start=createRace(course,'cafecito');
  for(let frame=0;frame<180;frame++){
    if(frame===68){
      assert(event(canvas,'mousedown',{button:mouseButton}).defaultPrevented);
      if(mouseButton===2)assert(event(canvas,'contextmenu').defaultPrevented);
    }
    start.prepareLaunch(1/60,read(),3-frame/60);
    start.idle(1/60);
  }
  p='racing';start.step(1,read());
  assert.equal(start.state.drag.launch,'clean');assert(start.state.speed>27);
  event(win,'mouseup',{button:mouseButton});assert.equal(read().throttle,0);
}
checks.push('remapped left and right mouse gas start idle grids, stage clean after two and remain held through GO');

bindings.assign('KEYS','pause',0,'Mouse1');
for(const phase of ['countdown','racing']){
  p=phase;
  assert(event(canvas,'mousedown',{button:1}).defaultPrevented);
  assert.equal(root,el('pit'));
  assert(event(el('pit'),'mousedown',{button:1}).defaultPrevented);
  assert.equal(root,null);
}
bindings.reset();
checks.push('remapped mouse Pit opens and resumes the countdown and the race');
const circuit=JSON.parse(readFileSync(new URL('../data/authoring/eureka-loop.json',import.meta.url)));
const loop=isolateRace(createRace(circuitCourse(course,circuit),'cafecito'));
hud.reset(resolveRider('cafecito'));
hud.grid('countdown',2,0,false,null,loop.state.loop);
assert.equal(el('countdown').textContent,'READY');
assert.equal(hud.grid('countdown',1,0,false,null,loop.state.loop),'1');
assert.equal(el('countdown').textContent,'SET');
hud.update(loop.state,'countdown',true);assert(el('race-gap').hidden);
for(let tick=0;tick<120;tick++){
  loop.step(1/120,{throttle:true,bash:tick===1});
  if(loop.state.events.some(e=>e.kind==='bash' && e.hit))break;
}
assert(loop.state.events.some(e=>e.actor==='player' && e.kind==='bash' && e.hit));
hud.grid('racing',0,loop.state.time,false,null,loop.state.loop);
hud.update(loop.state,'racing',true);
assert(el('drag-readout').hidden && !el('lap-readout').hidden);
assert(!el('race-gap').hidden && el('race-gap').parentElement===el('lap-readout'));
assert.equal(el('race-gap').textContent,Math.round(loop.state.slipstream.gapM)+' m behind');
const wakePanel=el('lap-readout');
const stream=loop.state.slipstream;
const checkWake=(zone,charge,sling=0)=>{
  const preview={...stream,wake:{...stream.wake,leader:'rival',zone,side:1},draft:charge,slingReady:charge>=1,releaseSide:charge>=1?1:0,slingTime:sling};
  hud.update({...loop.state,slipstream:preview},'racing',true);
};
checkWake('shoulder',.67);
assert.equal(el('wake-cue').parentElement,wakePanel);
assert(!el('wake-cue').hidden && !el('draft-charge').hidden);
assert.equal(el('draft-charge').value,.67);
assert(el('wake-cue').textContent.includes(bindings.label(device.input.scheme,'throttle')));
checkWake('shoulder',1);
assert(el('wake-cue').textContent.endsWith(bindings.label(device.input.scheme,'right')));
const previousScheme=document.body.dataset.scheme;
document.body.dataset.scheme='TILT';
const tiltHUD=createRideHUD(action=>bindings.label('TILT',action));
tiltHUD.reset(resolveRider('cafecito'));
const tilted={...loop.state,slipstream:{...stream,wake:{...stream.wake,leader:'rival',zone:'shoulder',side:1},
  draft:.7,slingReady:false,slingTime:0}};
tiltHUD.update(tilted,'racing',true);
assert.equal(el('wake-cue').textContent,'Wake shoulder · Pitch forward');
Object.assign(tilted.slipstream,{slingReady:true,releaseSide:1});
tiltHUD.update(tilted,'racing',true);
assert.equal(el('wake-cue').textContent,'Slingshot ready · Lean right');
// Outside the crest the motor still grants a short outward release on either side.
tilted.slipstream.wake.zone='clear';
for(const side of [-1,1]){
  tilted.slipstream.releaseSide=side;
  tilted.slipstream.wake.side=side;
  tiltHUD.update(tilted,'racing',true);
  assert.equal(el('wake-cue').textContent,'Slingshot ready · Lean '+(side<0?'left':'right'));
  assert.equal(el('draft-charge').value,1);
}
Object.assign(tilted.slipstream,{slingReady:false,releaseSide:0,gapM:20});
Object.assign(tilted.slipstream.wake,{zone:'clear',side:1,shoulderM:3.2});
tiltHUD.update(tilted,'racing',true);
assert.equal(el('wake-cue').textContent,'Lean left toward the wake edge');
tilted.slipstream.wake.side=-1;
tiltHUD.update(tilted,'racing',true);
assert.equal(el('wake-cue').textContent,'Lean right toward the wake edge');
tilted.velocityHeading=tilted.heading;
const crest=tilted.slipstream.wake;
Object.assign(crest,{zone:'rough',normalX:Math.cos(tilted.heading),normalS:-Math.sin(tilted.heading)});
for(const sign of [-1,1]){
  Object.assign(crest,{side:sign,offsetM:sign*1.2});
  tiltHUD.update(tilted,'racing',true,{clearance:()=>25});
  assert.equal(el('wake-cue').textContent,'Rough wake');
  tilted.time+=.21;
  tiltHUD.update(tilted,'racing',true,{clearance:()=>25});
  assert.equal(el('wake-cue').textContent,'Rough wake · Lean '+(sign<0?'left':'right')+' to the white edge');
  tiltHUD.update(tilted,'racing',true,{clearance:()=>1.5});
  assert.equal(el('wake-cue').textContent,'Rough wake');
}
tilted.velocityHeading=tilted.heading-.45;
tiltHUD.update({...tilted,speed:75},'racing',true,{clearance:()=>25});
assert.equal(el('wake-cue').textContent,'Rough wake');
tilted.velocityHeading=tilted.heading;
crest.offsetM=.2;
tiltHUD.update(tilted,'racing',true,{clearance:()=>25});
assert.equal(el('wake-cue').textContent,'Rough wake');
crest.zone='clear';
tilted.slipstream.rivalAction='wide';
tiltHUD.update(tilted,'racing',true);
assert.equal(el('wake-cue').textContent,'Rival wide · Take the inside');
Object.assign(tilted.slipstream,{rivalAction:'race',gapM:82});
tilted.slipstream.wake.shoulderM=0;
tiltHUD.update({...tilted,held:null},'racing',true);
assert.equal(el('wake-cue').textContent,'Beyond the wake · Look for a cafecito');
tiltHUD.update({...tilted,held:'doble'},'racing',true);
assert.equal(el('tilt-item').textContent,'Cafecito doble');
assert(el('wake-cue').textContent.includes(bindings.label('TILT','item')));
document.body.dataset.scheme=previousScheme;
checkWake('clear',0,.4);
assert.equal(el('wake-cue').textContent,'Slingshot');
checkWake('clear',0);
assert(el('wake-cue').hidden && el('draft-charge').hidden);
checks.push('circuit wake cues follow earned draft, active bindings and slingshot; clear water leaves only lap guidance');
const positions=new Set([el('race-gap').dataset.place]);
for(let tick=0;tick<180;tick++){
  loop.step(1/120,{throttle:true});hud.update(loop.state,'racing',true);
  positions.add(el('race-gap').dataset.place);
}
assert.deepEqual([...positions],['behind','even','ahead']);
hud.grid('finished',0,loop.state.time,false,null,loop.state.loop);
hud.update(loop.state,'finished',true);assert(el('race-gap').hidden);
checks.push('loop contact shows the signed course-distance gap on the hit tick alongside lap instruments');
const airRide=createRace(course,'mick').state,deck=airRide.objects.find(o=>o.required);
const trickBindings=createBindings();
trickBindings.assign('KEYS','carve',0,'KeyJ');
let trickScheme='KEYS';
const trickHUD=createRideHUD(a=>trickBindings.label(trickScheme,a));
trickHUD.reset(resolveRider('mick'));
Object.assign(airRide,{s:deck.lipS-55,speed:75});
trickHUD.update(airRide,'racing',true);
assert.match(el('reach-prompt').textContent,/J at the lip · LMB \+ RMB/);
trickScheme='PAD';trickHUD.bindingsChanged();trickHUD.update(airRide,'racing',true);
assert.match(el('reach-prompt').textContent,/LB at the lip · X \+ B/);
Object.assign(airRide,{airborne:true,trick:{armed:true,tier:'big',kind:null}});
trickHUD.update(airRide,'racing',true);
for(const [action,label] of [['strike','One-hander'],['kick','Can-can']]){
  const button=actionButtons.find(b=>b.dataset.action===action);
  assert.equal(button.dataset.ready,'true');assert.equal(button.querySelector('small').textContent,label);
}
Object.assign(airRide.trick,{kind:'one-hander',started:airRide.time});
trickHUD.update(airRide,'racing',true);
assert.equal(el('notice').textContent,'One-hander');
assert.equal(actionButtons.find(b=>b.dataset.action==='kick').querySelector('small').textContent,'Superman');
checks.push('mapped lip lesson changes with the active scheme and airborne actions show the available tricks');
const cargo=el('item').parentButton;
const award=createRace(course,'mick').state;
Object.assign(award,{time:3,heldAt:3,held:'cafecito'});
award.actionReady.item=true;
trickHUD.update(award,'racing');
assert.equal(cargo.dataset.ready,'true');
assert(cargo.hasAttribute('data-spinning') && !cargo.hasAttribute('data-won'));
Object.assign(award,{time:3.4,heldAt:3.4,held:'doble'});
trickHUD.update(award,'racing');
award.time=3.92;trickHUD.update(award,'racing');
assert(cargo.hasAttribute('data-spinning'));
award.time=4.11;trickHUD.update(award,'racing');
assert(cargo.hasAttribute('data-won') && cargo.dataset.item==='doble');
Object.assign(award,{time:5,heldAt:5,held:'citrus'});
trickHUD.update(award,'racing');
award.held=null;trickHUD.update(award,'racing');
assert.equal(cargo.dataset.item,'empty');
assert(!cargo.hasAttribute('data-spinning') && !cargo.hasAttribute('data-won'));
checks.push('immediate use, replacement and lock during the item reel');
const demoHUD=createRideHUD(a=>bindings.label('TILT',a),{id:'eureka-demo'});
demoHUD.reset(resolveRider('mick'));
document.body.dataset.scheme='TILT';
const demo={...award,place:3,charge:.67,held:'citrus',demoDuel:{}};
demoHUD.update(demo,'racing',true);
assert.equal(el('demo-rank').textContent,'3rd');
assert.equal(el('tilt-item').textContent,'Citrus Cell');
assert.equal(el('heat').value,.67);
assert.equal(el('percent').textContent,'67%');
demoHUD.update({...demo,held:null,charge:1},'racing',true);
assert(el('tilt-item').hidden);
assert.equal(el('percent').textContent,'100%');
checks.push('demo tilt retains passive rank, held item and live SUPER charge');
// Exercise the same buttons as the rider. A prior denial must never suppress
// a new request, or pretend the stick was the rider's preference.
win.navigator.userAgent='iPhone Safari';
const grid=el('tilt-choice');
grid.showModal=()=>grid.open=true;
grid.close=()=>grid.open=false;
p='idle';root=null;
let attempts=0,answer='denied';
win.DeviceOrientationEvent={requestPermission(){attempts++;return Promise.resolve(answer);}};
device.launch();assert(grid.open);el('tilt-yes').click();
assert.equal(attempts,1);
await device.permissionRequest;
const status=()=>el('tilt-state').textContent;
assert.match(status(),/Tilt denied.*Stick/i);
assert(!el('tilt-state').hidden && !el('retry-tilt').hidden);
assert.match(el('motion-status').textContent,/denied/i);
assert.match(el('tilt-detail').textContent,/denied.*stick/i);
assert.equal(device.input.scheme,'TOUCH');
paused();el('retry-tilt').click();assert.equal(attempts,2);await device.permissionRequest;
assert.match(status(),/denied/i);
answer='granted';el('pit-tilt').click();assert.equal(attempts,3);await device.permissionRequest;
assert.match(status(),/granted.*waiting/i);
orient(null,5);orient(32,NaN);assert(!device.telemetry().tilt.calibrated);
resumed();poll(2600);
assert.match(status(),/granted.*no signal.*stick/i);
assert.equal(device.telemetry().tilt.permission,'granted');
assert.equal(device.input.scheme,'TOUCH');
assert(!read().throttle && !read().steer);
el('retry-tilt').click();await device.permissionRequest;
poll(1800);orient(85,4);
assert.match(status(),/hold steady/i);
hold(85,4);hold(85,19,12);
assert.equal(read().steer,1);assert.equal(read().throttle,0);
assert.match(status(),/tilt on/i);
p='racing';hold(70,-11,12);
assert.equal(read().steer,-1);assert.equal(read().throttle,1);
paused();orient(50,-6);el('recenter-tilt').click();hold(50,-6);resumed();orient(50,-6);
assert(!read().throttle && !read().steer && !read().brake);
hold(35,9,12);assert.equal(read().throttle,1);
poll(2600);assert(!read().steer && !read().throttle);
assert.match(status(),/signal lost.*stick/i);
el('pit-touch').click();orient(20,5);
assert.match(status(),/tilt off.*stick/i);
assert.equal(device.input.scheme,'TOUCH');
checks.push('grid denial, pit and settings retry, invalid and late samples, live lean, pitch, recenter, signal loss and manual stick');
console.log(JSON.stringify({source:'Node, synthetic devices and DOM; shipped input, HUD and fixed-step race',checks,spaceHoldMs:SPACE_HOLD_MS,intervals,hops,
  vibrationCalls:pulses.length,schemeAndBindingRefreshes:refreshes},null,2));
