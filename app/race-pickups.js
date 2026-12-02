import {sweepHull} from './solid-contact.js';
import {raceMeters} from './loop.js';

const kinds = ['cafecito', 'citrus', 'stink'];
const labels = {cafecito:'Cafecito', doble:'Cafecito doble', citrus:'Citrus Cell', stink:'Skunk Ape Stink Bomb'};
export const isPickup = kind => kinds.includes(kind);
export const purseFactor = rider => 1 + .005 * (rider.doubloons || 0);
const contexts = new WeakMap();
const revealM = 105;

// Authored centres identify a sighted approach or exit. The wings form a shallow
// arc across the lanes. Weed-bed triples follow the risky line longitudinally.
export function expandPickupLines(objects, waterAt) {
  const out = [];
  for (const o of objects) {
    if (!isPickup(o.kind) || !o.formation) {out.push(o); continue;}
    const dir = o.direction || 1, weed = o.formation === 'weed-line';
    const spacing=weed?1:(o.wingSpacing??4);
    const add = (placement, offset) => {
      const water = waterAt(placement.s);
      if (!water) throw new Error('Dry pickup placement '+placement.id);
      placement.x = Math.max(water.left+1.5, Math.min(water.right-1.5, o.x+offset));
      out.push(placement);
    };
    for (const wing of [0,-1,1]) {
      const base = wing === 0 ? o.kind : kinds[(kinds.indexOf(o.kind)+(wing<0?1:2))%3];
      add({...o,id:wing?o.id+(wing<0?'-port':'-starboard'):o.id,kind:base,baseKind:base,
        group:o.id,wing,s:o.s+dir*(weed?wing*6:Math.abs(wing)*2.6)},wing*spacing);
    }
    for (let i=0; i<5; i++) {
      // Doubloons trace the exit back toward the racing line.
      const s = o.s + dir*(8+i*3.6);
      const water = waterAt(s);
      if (!water) throw new Error('Dry doubloon placement '+o.id);
      add({id:o.id+'-gold-'+i,kind:'doubloon',s,width:.72,length:.72},
        (water.center-o.x)*i/4);
    }
  }
  return out;
}

function roll(id,cycle) {
  let hash=2166136261;
  for (const c of id+'/'+cycle) hash=Math.imul(hash^c.charCodeAt(0),16777619);
  hash=Math.imul(hash^(hash>>>16),0x45d9f3b);
  return ((hash^(hash>>>16))>>>0)/4294967296;
}

function recoveryWing(ctx,group,trailer,leader) {
  const pair=ctx.wings.get(group);
  if(!pair?.port || !pair.starboard)return Math.sign(trailer.x-leader.x)||-1;
  const nx=Math.cos(trailer.heading),ns=-Math.sin(trailer.heading);
  const port=Math.abs((pair.port.x-trailer.x)*nx+(pair.port.s-trailer.s)*ns);
  const starboard=Math.abs((pair.starboard.x-trailer.x)*nx+(pair.starboard.s-trailer.s)*ns);
  return port<=starboard+.001?-1:1;
}

function reveal(state,o,ctx) {
  const a=state,b=state.rival;
  const da=Math.hypot(a.s-o.s,a.x-o.x), db=Math.hypot(b.s-o.s,b.x-o.x);
  if (Math.min(da,db)>revealM) return;
  o.revealed=true;
  if (!o.group) return; // Fixed placements in test or older course data.
  const gap=raceMeters(a,ctx.course.circuit)-raceMeters(b,ctx.course.circuit);
  const weight=Math.min(1,Math.max(0,(Math.abs(gap)-7)/55));
  // The centre favours the racer approaching it. One wing offers the chaser
  // a recovery choice even when both racers use exactly the same line.
  const trailer=gap<0?a:b;
  const leader=trailer===a?b:a;
  const target=o.wing && o.wing===recoveryWing(ctx,o.group,trailer,leader)?trailer:da<db?a:b;
  const n=roll(o.id,o.cycle||0);
  o.kind=o.baseKind;
  if(n<weight*.85) o.kind=target===trailer?'cafecito':roll(o.id+'front',o.cycle||0)<.5?'stink':'citrus';
}

export function resetPickups(state,course,waterAt,wetAt) {
  const ctx={course,waterAt,wetAt,serial:0,wings:new Map(),objects:state.objects.filter(o=>isPickup(o.kind)||o.kind==='doubloon')};
  // Atlas groups turn with their canal. Their authored port and starboard
  // positions survive respawns and identify which line the chaser can reach.
  if(course.atlas)for(const o of ctx.objects){
    if(!o.group || Math.abs(o.wing)!==1)continue;
    const pair=ctx.wings.get(o.group)??{};
    pair[o.wing<0?'port':'starboard']=o;
    ctx.wings.set(o.group,pair);
  }
  contexts.set(state,ctx);
  for(const r of [state,state.rival]) Object.assign(r,{held:null,doubloons:0,pickupTarget:null,hasPickedUp:false,heldAt:0});
  for(const o of ctx.objects) if(isPickup(o.kind)) {
    o.revealed=false;
    reveal(state,o,ctx);
  }
}

// Point a distant chaser at a revealed pot only when there is a wet approach
// from this ski. A neighbouring canal can be only metres away across dry land.
export function visibleRecoveryCup(state){
  const ctx=contexts.get(state);
  if(!ctx?.wetAt || state.airborne || state.reverseSpeed || state.finishTime!=null)return null;
  if(ctx.nextSightCheck>state.time && ctx.nextSightCheck-state.time<.2){
    const cup=ctx.sightedCup;
    return cup?.active && cup.kind==='cafecito'?cup:null;
  }
  ctx.nextSightCheck=state.time+.13;
  ctx.sightedCup=null;
  const fx=Math.sin(state.heading),fs=Math.cos(state.heading);
  let nearest=82;
  for(const cup of ctx.objects){
    if(cup.kind!=='cafecito' || !cup.active || !cup.revealed)continue;
    const dx=cup.x-state.x,ds=cup.s-state.s,range=Math.hypot(dx,ds);
    if(range>=nearest || range<2 || dx*fx+ds*fs<range*.83)continue;
    const steps=Math.ceil(range/3);
    let wet=true;
    for(let i=1;i<=steps && wet;i++)wet=!!ctx.wetAt(state.x+dx*i/steps,state.s+ds*i/steps);
    if(wet){nearest=range;ctx.sightedCup=cup;}
  }
  return ctx.sightedCup;
}

export function spillDoubloons(state,rider,event,count=3) {
  const ctx=contexts.get(state), lost=Math.min(rider.doubloons,Math.max(0,Math.floor(count)));
  if(!lost) return 0;
  const ids=[];
  const heading=rider.heading;
  for(let i=0;i<lost;i++) {
    const side=(i-(lost-1)/2)*1.8, back=3.3+Math.abs(side)*.35;
    let s=rider.s-back*Math.cos(heading)-side*Math.sin(heading);
    let x=rider.x-back*Math.sin(heading)+side*Math.cos(heading);
    if(ctx.wetAt) {
      if(!ctx.wetAt(x,s)) {x=rider.x;s=rider.s;}
      if(!ctx.wetAt(x,s))continue;
    } else {
      if(!ctx.waterAt(s)) s=rider.s;
      if(!ctx.waterAt(s)) {
        const edges=ctx.course.crossing?.gapS;
        if(edges) s=Math.abs(s-edges[0])<Math.abs(s-edges[1])?edges[0]-4:edges[1]+4;
      }
      const banks=ctx.waterAt(s);
      if(!banks)continue;
      x=Math.max(banks.left+.6,Math.min(banks.right-.6,x));
    }
    const o={kind:'doubloon',id:'spilled-gold-'+ctx.serial++,x,s,width:.72,length:.72,active:true,
      spillTime:state.time,fromX:rider.x,fromS:rider.s,fromY:rider.y,readyAt:state.time+.38};
    state.objects.push(o);ctx.objects.push(o);ids.push(o.id);
  }
  rider.doubloons-=ids.length;
  if(ids.length) event('doubloon-spill',rider,{item:'doubloon',count:ids.length,purse:rider.doubloons,objectIds:ids});
  return ids.length;
}

export function stepPickups(state,playerFrom,rivalFrom,event) {
  const ctx=contexts.get(state);
  const racers=[state,state.rival], from=[playerFrom,rivalFrom];
  const nearest=[null,null], ranges=[5.01,5.01], contacts=[];
  for(const o of ctx.objects) {
    const gold=o.kind==='doubloon';
    if(!o.active && o.respawnAt<=state.time+1e-9) {
      o.active=true;o.cycle=(o.cycle||0)+1;o.respawnTime=state.time;delete o.respawnAt;
      if(!gold) {
        o.revealed=false;reveal(state,o,ctx);
        event('pickup-respawn',racers[o.lastCollector],{item:o.kind,objectId:o.id,x:o.x,s:o.s});
      }
    }
    if(!o.active || o.readyAt>state.time) continue;
    if(!gold && !o.revealed) reveal(state,o,ctx);
    for(let i=0;i<2;i++) {
      const r=racers[i];
      if(r.id==='king-carlos' || r.airborne || r.finished || r.surface==='tow' || (gold && r.doubloons>=10)) continue;
      const ds=o.s-r.s, dx=o.x-r.x;
      if(Math.abs(ds)>6+Math.abs(r.s-from[i].s) || Math.abs(dx)>6+Math.abs(r.x-from[i].x)) continue;
      const d=Math.hypot(dx,ds);
      if(!gold && d<=5 && d<ranges[i] && dx*Math.sin(r.heading)+ds*Math.cos(r.heading)>=0) {
        nearest[i]=o;ranges[i]=d;
      }
      const hit=sweepHull(o,from[i],r);
      if(hit) contacts.push({fraction:hit.fraction,o,i});
    }
  }
  for(let i=0;i<2;i++) {
    const o=nearest[i],r=racers[i];
    if(o && o.id!==r.pickupTarget) event('pickup-approach',r,{item:o.kind,objectId:o.id,distance:ranges[i]});
    r.pickupTarget=o?.id??null;
  }
  contacts.sort((a,b)=>a.fraction-b.fraction);
  for(const {o,i} of contacts) {
    const r=racers[i];
    if(!o.active) continue;
    if(o.kind==='doubloon') {
      if(r.doubloons>=10) continue;
      r.doubloons++;
      event('doubloon',r,{item:'doubloon',objectId:o.id,purse:r.doubloons,spilled:o.spillTime!==undefined});
      // Fixed doubloons are available on the next circuit pass.
      if(state.loop && o.spillTime===undefined) o.respawnAt=state.time+3;
    } else {
      const old=r.held,coffee=old==='cafecito'||old==='doble';
      const item=o.kind==='cafecito' && coffee?'doble':o.kind;
      const discarded=old && old!==item && !(coffee && item==='doble')?old:null;
      r.held=item;r.heldAt=state.time;
      event('pickup',r,{item,sourceItem:o.kind,objectId:o.id,discarded,first:!r.hasPickedUp},i?'':labels[item]);
      r.hasPickedUp=true;
      o.respawnAt=state.time+3;
    }
    o.active=false;o.lastCollector=i;
  }
}
