// Physical bindings are stored separately from race actions. Axis halves are
// independently bindable so nonstandard pads can put either pedal on a stick.
export const SPACE_HOLD_MS = 180;
export const BINDINGS_KEY = 'cape-canal.controls.v2';
export const actions = {
  throttle:'Gas', brake:'Brake / reverse', left:'Steer left', right:'Steer right',
  jump:'Jump', carve:'Hop-carve / trim', bash:'Punch', kick:'Kick', item:'Use item', super:'Burn SUPER',
  dual:'Hold carve / tap SUPER', pause:'Pit / resume', upMenu:'Menu up', downMenu:'Menu down',
  leftMenu:'Menu left', rightMenu:'Menu right', accept:'Menu select', back:'Menu back'
};
const defaults = {
  KEYS:{throttle:['KeyW','ArrowUp'],brake:['KeyS','ArrowDown'],left:['KeyA','ArrowLeft'],right:['KeyD','ArrowRight'],
    jump:['KeyJ'],carve:['ShiftLeft','ShiftRight'],bash:['Mouse0','KeyZ'],kick:['Mouse2','KeyX'],item:['KeyE','KeyC'],super:['KeyF'],dual:['Space'],pause:['Escape']},
  PAD:{throttle:['B7'],brake:['B6'],left:['A0-','B14'],right:['A0+','B15'],jump:['B3'],carve:['B4','B5'],bash:['B2'],kick:['B1'],
    item:['B0'],super:['B11'],dual:[],pause:['B9'],upMenu:['B12'],downMenu:['B13'],leftMenu:['B14'],rightMenu:['B15'],accept:['B0'],back:['B1']}
};
const menu = a => /Menu$/.test(a) || ['accept','back'].includes(a);
export const bindingActions = scheme => Object.keys(defaults[scheme]);
const padNames=['A','B','X','Y','LB','RB','LT','RT','View','Start','LS','RS','D-pad ↑','D-pad ↓','D-pad ←','D-pad →','Home'];
const keyNames={ArrowUp:'↑',ArrowDown:'↓',ArrowLeft:'←',ArrowRight:'→',ShiftLeft:'L Shift',ShiftRight:'R Shift',
  Mouse0:'LMB',Mouse1:'MMB',Mouse2:'RMB',Escape:'Esc'};
export function tokenLabel(code) {
  if (/^B\d+$/.test(code)) return padNames[Number(code.slice(1))] || 'Button '+code.slice(1);
  const axis = /^A(\d+)([+-])$/.exec(code);
  if (axis) {
    const n=Number(axis[1]), positive=axis[2]==='+';
    return (n<4 ? (n<2?'LS ':'RS ')+(n%2 ? (positive?'↓':'↑') : (positive?'→':'←')) : 'Axis '+n+axis[2]);
  }
  return keyNames[code] || code.replace(/^(Key|Digit)/,'').replace(/^Mouse/,'Mouse ');
}
const touchNames={throttle:'Stick up',brake:'Stick down',left:'Stick ←',right:'Stick →',jump:'Double chevron',carve:'Full turn',bash:'Tap fist',kick:'Swipe fist up',item:'Item',super:'SUPER',pause:'Pit'};
export const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
function validToken(s, t) {
  return typeof t==='string' && (s==='PAD' ? /^(B\d{1,2}|A\d{1,2}[+-])$/ : /^[A-Za-z][A-Za-z0-9]{0,30}$/).test(t);
}
export function createBindings(storage) {
  const fresh=()=>JSON.parse(JSON.stringify(defaults));
  let map=fresh();
  try {
    const saved=JSON.parse(storage?.getItem(BINDINGS_KEY));
    for(const s of ['KEYS','PAD']) for(const a of bindingActions(s)) {
      const list=saved?.[s]?.[a];
      if(Array.isArray(list) && list.every(t=>validToken(s,t))) map[s][a]=[...new Set(list)];
    }
  } catch {}
  function save(){try{storage?.setItem(BINDINGS_KEY,JSON.stringify(map));}catch{}}
  function assign(s,a,slot,t) {
    if(!bindingActions(s).includes(a) || (t && !validToken(s,t))) return;
    // Race and menu contexts may reuse a button. Pit/resume spans both.
    for(const b of bindingActions(s)) if(t && b!==a && (menu(a)===menu(b) || a==='pause' || b==='pause'))
      map[s][b]=map[s][b].filter(v=>v!==t);
    const list=map[s][a].slice();
    list.splice(slot,1,...(t?[t]:[]));
    map[s][a]=[...new Set(list)];
    save();
  }
  function label(s,a,all=false) {
    if(s==='TILT') {
      const motion={throttle:'Pitch forward',brake:'Pitch back',left:'Lean left',right:'Lean right'};
      return motion[a] || touchNames[a];
    }
    if(s==='TOUCH') return touchNames[a];
    const labels=(map[s][a]||[]).map(tokenLabel);
    if(a==='super' || a==='carve') {
      for(const t of map[s].dual) labels.push((a==='carve'?'Hold ':'Tap ')+tokenLabel(t));
    }
    return (all ? labels.join(' / ') : labels[0]) || 'Unbound';
  }
  return {get map(){return map;},assign,label,reset(){map=fresh();save();}};
}

export function deadzone(value,center=0,margin=.12) {
  const delta=value-center;
  const span=delta<0 ? 1+center : 1-center;
  return Math.sign(delta)*clamp((Math.abs(delta)-margin)/Math.max(.01,span-margin),0,1);
}
const response=value=>Math.sign(value)*Math.abs(value)**1.7;
export function padValues(pad,calibration={}) {
  const values={};
  pad.buttons.forEach((b,i)=>{
    const rest=calibration.buttons?.[i] || 0;
    const v=clamp(((typeof b==='number'?b:b.value)-rest-.025)/Math.max(.01,1-rest-.025),0,1);
    if(v>0) values['B'+i]=v;
  });
  pad.axes.forEach((v,i)=>{
    const n=deadzone(v,calibration.axes?.[i]||0,.18);
    if(n) values['A'+i+(n<0?'-':'+')]=response(Math.abs(n));
  });
  return values;
}
export function posture(beta,gamma,angle) {
  if(!Number.isFinite(beta) || !Number.isFinite(gamma)) return null;
  // In portrait the sensor already reports the two axes we need. Projecting
  // gravity shortens a lean by cos(beta), losing steering in upright grips.
  if(angle===0) return {roll:gamma,pitch:beta};
  const r=Math.PI/180, b=beta*r, g=gamma*r, a=angle*r;
  // Project gravity onto the rider's screen, including landscape rotation.
  const x=Math.cos(b)*Math.sin(g), y=Math.sin(b), z=Math.cos(b)*Math.cos(g);
  return {roll:Math.atan2(x*Math.cos(a)+y*Math.sin(a),Math.hypot(z,y*Math.cos(a)-x*Math.sin(a)))/r,
    pitch:Math.atan2(y*Math.cos(a)-x*Math.sin(a),z)/r};
}
export function tiltValues(p,center) {
  if(!p || !center) return {steer:0,throttle:0};
  const pitch=(center.pitch-p.pitch+540)%360-180;
  const drive=deadzone(clamp(pitch/15,-1,1),0,2/15);
  return {steer:deadzone(clamp((p.roll-center.roll)/15,-1,1),0,2/15),
    throttle:Math.max(0,drive),brake:Math.max(0,-drive)};
}

export function createRaceInput(bindings, initial='KEYS') {
  let scheme=initial, tilt={steer:0,throttle:0};
  const held=new Map();
  const driveEdges=[];
  function recordDrive(time,before) {
    const after=read(time);
    if(before.steer===after.steer && before.brake===after.brake && before.throttle===after.throttle) return;
    // DOM dispatch order breaks ties. Duplicate or oppositely signed edges at
    // the same instant produce no simulated time between them.
    const tail=driveEdges.at(-1);
    if(tail && time<=tail.time) {tail.after=after;return;}
    if(driveEdges.length===64) driveEdges.shift();
    driveEdges.push({time,before,after});
  }
  const isMotion=s=>s==='TILT'||s==='TOUCH';
  function switchTo(s) {
    if(s===scheme) return;
    for(const [id,p] of held) if(!isMotion(s) || p.device!=='TOUCH') held.delete(id);
    driveEdges.length=0;
    tilt={steer:0,throttle:0};
    scheme=s;
  }
  function press(id,device,action,value,now) {
    if(!action || !value) return;
    if(!(device==='TOUCH' && scheme==='TILT' && !['left','right','throttle'].includes(action))) switchTo(device);
    const previous=held.get(id);
    if(previous) previous.value=value;
    else held.set(id,{device,action,value,since:now});
  }
  function release(id,now,full) {
    const p=held.get(id);
    held.delete(id);
    return !!(p?.action==='dual' && full && now-p.since<SPACE_HOLD_MS);
  }
  function read(now) {
    const v={};
    for(const p of held.values()) {
      let a=p.action;
      if(a==='dual') {
        if(now-p.since<SPACE_HOLD_MS) continue;
        a='carve';
      }
      v[a]=Math.max(v[a]||0,p.value);
    }
    const motion=isMotion(scheme);
    const brake=v.brake || (motion && tilt.brake) || 0;
    // A held touch brake overrides pitch gas until the rider lifts their finger.
    return {throttle:Math.max(v.throttle||0,motion && !brake?tilt.throttle:0),brake,reverse:brake,
      steer:clamp((v.right||0)-(v.left||0)+(motion?response(tilt.steer):0),-1,1),
      keySteer:scheme==='KEYS',
      strikeSide:scheme==='TILT'?Math.sign(tilt.steer):0,
      jump:!!v.jump,carve:!!v.carve || !!(motion && (tilt.carve || Math.abs(tilt.steer)>.91 || v.jump && Math.abs(tilt.steer)>.18)),bash:!!v.bash,kick:!!v.kick,item:!!v.item,super:!!v.super};
  }
  function stepRace(race,from,to,budget=to-from) {
    if(budget<=0) return;
    let firstHold=Infinity;
    for(const p of held.values()) if(p.action==='dual') firstHold=Math.min(firstHold,p.since+SPACE_HOLD_MS);
    function step(start,end,drive) {
      if(end<=start) return;
      function apply(at,until) {
        const v=read(at);
        if(drive) {
          v.steer=drive.steer; v.throttle=drive.throttle;
          v.brake=v.reverse=drive.brake;
        }
        race.step((until-at)/1000,v);
      }
      if(firstHold>start && firstHold<end) {
        apply(start,firstHold);
        start=firstHold;
      }
      apply(start,end);
    }
    if(!driveEdges.length) {step(to-budget,to);return;}

    // Edges arriving behind an already displayed frame can still describe a
    // completed tap. Consume it once within the current simulation allowance.
    let start=Math.min(from,driveEdges[0].time);
    let drive=driveEdges[0].before;
    const spans=[];
    function span(end) {
      if(end>start) spans.push({start,end,drive});
      start=end;
    }
    let used=0;
    for(const edge of driveEdges) {
      if(edge.time>to) break;
      span(Math.max(start,edge.time));
      drive=edge.after;
      used++;
    }
    span(to);
    driveEdges.splice(0,used);
    // Give observed steering/braking its share of the existing frame budget
    // first. Spend the balance on the surrounding straight running, in order.
    let maneuver=0;
    for(const s of spans) if(s.drive.steer || s.drive.brake) maneuver+=s.end-s.start;
    const scale=maneuver>budget?budget/maneuver:1;
    let straight=Math.max(0,budget-maneuver);
    for(const s of spans) {
      let ms=Math.min(budget,s.end-s.start);
      if(!s.drive.steer && !s.drive.brake) {
        ms=Math.min(ms,straight);
        straight-=ms;
      } else ms=Math.min(budget,(s.end-s.start)*scale);
      step(s.end-ms,s.end,s.drive);
      budget-=ms;
    }
  }
  return {stepRace,recordDrive,heldAction:id=>held.get(id)?.action,get scheme(){return scheme;},switchTo,press,release,read,has:id=>held.has(id),
    setTilt:v=>{tilt=v;},clear:()=>{driveEdges.length=0;held.clear();tilt={steer:0,throttle:0};},
    action:(s,t,forMenu=false)=>bindingActions(s).find(a=>(a==='pause'||menu(a)===forMenu)&&bindings.map[s][a].includes(t))};
}
export function rumbleFor(e) {
  const human=e.actor==='player';
  if(e.hit && ['bash','kick','ram','stink-hit','ball-hit'].includes(e.kind)) {
    if(human) return ['landed',95,.48,.84];
    if(e.target==='player') return ['received',180,.95,.55];
  }
  if(!human) return null;
  if(e.kind==='doubloon-spill') return ['spill',145,.65,.88];
  if(e.kind==='go') return ['go',100,.52,.55];
  if(['super','carve-boost','slingshot','glide-boost','glide','glide-panel','trick-boost','shoulder-boost'].includes(e.kind) ||
     (e.kind==='item' && ['cafecito','doble'].includes(e.item)) || (e.kind==='drag-launch' && e.result==='clean') ||
     (e.kind==='landing' && e.bonus>0)) return ['boost',115,.56,.58];
  return null;
}
