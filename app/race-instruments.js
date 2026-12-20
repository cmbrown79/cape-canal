import {raceMeters} from './loop.js';
import {atlasMap} from './atlas-instruments.js';

// The ride mounts the chart before constructing its text HUD. Bind the course
// to that chart so both instruments read the same selection across restarts.
const mountedCourses=new WeakMap();
export function courseForMap(canvas){return mountedCourses.get(canvas);}

// Combat follows the nearest ski. Race margins compare with the best rival,
// including after several hulls have crossed the same timing plane.
function aheadOf(a,b,circuit){
  if(a.finished && b.finished)return a.finishTime<b.finishTime;
  if(a.finished || b.finished)return !!a.finished;
  return raceMeters(a,circuit)>raceMeters(b,circuit);
}
export function frontRival(state,circuit){
  if(!state.rivals)return state.rival;
  return state.rivals.reduce((best,r)=>aheadOf(r,best,circuit)?r:best);
}
export function raceLead(state,circuit){
  return raceMeters(state,circuit)-raceMeters(frontRival(state,circuit),circuit);
}
export function raceRank(state,circuit){
  if(state.place!=null)return state.place;
  let rank=1;
  for(const r of state.rivals??[state.rival])if(aheadOf(r,state,circuit))rank++;
  return rank;
}
const ordinals=['','1st','2nd','3rd','4th'];
export function showPosition(node,state,circuit){
  const rank=raceRank(state,circuit);
  if(node.textContent!==ordinals[rank]){
    node.textContent=ordinals[rank];
    node.setAttribute('aria-label','Position '+rank+' of '+(1+(state.rivals?.length??1)));
  }
  return rank;
}

export function writeRaceGap(node,state,lead){
  let text,place,bearing='';
  const winner=state.rivals?.reduce((first,r)=>r.finished && Number.isFinite(r.finishTime) &&
    (!first || r.finishTime<first.finishTime)?r:first,null)??state.rival;
  if(winner.finished && Number.isFinite(winner.finishTime)){
    const seconds=Math.max(0,state.time-winner.finishTime);
    const name=winner===state.rival?state.demoDuel?.name:null;
    text=(name??'Rival')+' finished · +'+seconds.toFixed(1)+' s';
    place='behind';
  }else if(state.demoDuel){
    const d=state.demoDuel;
    // The bearing and name describe the same nearby rider.
    lead=-d.gapM;
    const dx=state.rival.x-state.x,ds=state.rival.s-state.s;
    const angle=Math.atan2(dx,ds)-state.heading;
    bearing=['↑','↗','→','↘','↓','↙','←','↖'][(Math.round(angle/(Math.PI/4))%8+8)%8];
    const relative=Math.abs(lead)<2?'alongside':lead>0?'behind':'ahead';
    text=d.name+' '+relative+' · '+d.side+' · '+Math.round(d.rangeM)+' m';
    place=lead>0?'ahead':lead<0?'behind':'even';
  }else if(Math.abs(lead)<.05){
    text='Even';
    place='even';
  }else{
    const metres=Math.abs(lead);
    place=lead>0?'ahead':'behind';
    text=(metres<1?metres.toFixed(1):Math.round(metres))+' m '+place;
  }
  if(node.textContent!==text)node.textContent=text;
  if(node.dataset.place!==place)node.dataset.place=place;
  if(bearing && node.dataset.bearing!==bearing)node.dataset.bearing=bearing;
  else if(!bearing && node.dataset.bearing)delete node.dataset.bearing;
}

// Once both hulls have passed the same finish gate, their route metres
// coincide. The two measured crossing times continue to distinguish the finish.
export function flagGap(state,circuit){
  const other=frontRival(state,circuit);
  if(!state.finished || !other)return null;
  if(other.finished && Number.isFinite(other.finishTime) && Number.isFinite(state.finishTime)){
    const delta=state.finishTime-other.finishTime;
    if(delta===0)return 'Level at the line';
    const seconds=Math.abs(delta);
    const clock=seconds<.001?'under 0.001':seconds.toFixed(seconds<.1?3:2);
    return clock+' s '+(delta>0?'behind':'ahead');
  }
  if(other.finished || state.place!==1)return null;
  const metres=Math.max(0,raceLead(state,circuit));
  return (metres<1?metres.toFixed(1):Math.round(metres))+' m ahead';
}

// The course outline and gate bearings use the same metres as the hull solver.
function circuitMap(canvas,course){
  const [south,north]=course.circuit.limits;
  const rows=course.sections.filter(r=>r.s>=south && r.s<=north && Number.isFinite(r.left+r.right));
  if(rows.length<2)return null;
  const left=Math.min(...rows.map(r=>r.left)),right=Math.max(...rows.map(r=>r.right));
  const width=76,height=112,scale=Math.min((width-10)/(right-left),(height-10)/(north-south));
  const x=v=>width/2+(v-(left+right)/2)*scale;
  const y=s=>height/2-(s-(north+south)/2)*scale;
  const outline=new Path2D();
  rows.forEach((r,i)=>i?outline.lineTo(x(r.left),y(r.s)):outline.moveTo(x(r.left),y(r.s)));
  for(let i=rows.length-1;i>=0;i--)outline.lineTo(x(rows[i].right),y(rows[i].s));
  outline.closePath();
  const gates=course.circuit.gates;
  const route=new Path2D(), ticks=new Path2D();
  const mid=(a,b)=>(a+b)*.5;
  route.moveTo(x(mid(gates.at(-1).x,gates[0].x)),y(mid(gates.at(-1).s,gates[0].s)));
  gates.forEach((gate,i)=>{
    const next=gates[(i+1)%gates.length];
    const mx=x(mid(gate.x,next.x)), my=y(mid(gate.s,next.s));
    route.quadraticCurveTo(x(gate.x),y(gate.s),mx,my);
    const dx=x(next.x)-x(gate.x), dy=y(next.s)-y(gate.s),length=Math.hypot(dx,dy);
    if(length<16)return;
    // Each long leg carries its own direction mark around the two turn buoys.
    const ux=dx/length, uy=dy/length;
    ticks.moveTo(mx-ux*2.3-uy*1.6,my-uy*2.3+ux*1.6);ticks.lineTo(mx,my);
    ticks.lineTo(mx-ux*2.3+uy*1.6,my-uy*2.3-ux*1.6);
  });
  route.closePath();
  // The bank marker shares the animal's long tail and splayed legs.
  const gator=new Path2D('M-9 -3 Q-6 0 -3 -1.4 L-4 -3.6 L-2.5 -3.6 L-.7 -2 L1 -2 L2.2 -4 L3.7 -4 L3 -1.2 L7.8 -.8 L8.5 .1 L7.5 .9 L3 1.3 L3.8 3.5 L2.3 3.8 L1 2 L-1 2 L-3 3.6 L-4.2 3.2 L-3 1.4 Q-7.2 1 -9 -3 Z');
  canvas.width=width*2;canvas.height=height*2;
  const ctx=canvas.getContext('2d');ctx.scale(2,2);
  function dot(px,py,r,color){
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(px,py,r,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#122b2f';ctx.lineWidth=1;ctx.stroke();
  }
  return st=>{
    ctx.clearRect(0,0,width,height);
    ctx.fillStyle='#20595a';ctx.fill(outline);ctx.strokeStyle='#89baab';ctx.lineWidth=1;ctx.stroke(outline);
    ctx.lineJoin='round';ctx.lineCap='round';
    ctx.strokeStyle='#83ad9c';ctx.lineWidth=1.15;ctx.stroke(route);
    ctx.strokeStyle='#d5dfbe';ctx.lineWidth=1.35;ctx.stroke(ticks);
    const g=st.loop.next;
    ctx.beginPath();ctx.strokeStyle='#f6cf68';ctx.lineWidth=2;
    ctx.moveTo(x(g.x-g.ns*g.width/2),y(g.s+g.nx*g.width/2));
    ctx.lineTo(x(g.x+g.ns*g.width/2),y(g.s-g.nx*g.width/2));ctx.stroke();
    let wildlife=false;
    for(const o of st.objects){
      const pose=o.gatorMotion;
      if(!o.active || !pose || pose.dive>=.98 || Math.max(pose.warning,pose.push,pose.release)<=.01)continue;
      const station=-pose.z;
      if(station<south || station>north)continue;
      const px=x(pose.x),py=y(station);
      ctx.save();ctx.translate(px,py);
      ctx.strokeStyle='#122b2f';ctx.lineWidth=1.4;ctx.stroke(gator);
      ctx.fillStyle='#fb7d65';ctx.fill(gator);ctx.restore();
      wildlife=true;
    }
    for(const r of st.rivals??[st.rival])dot(x(r.x),y(r.s),3.3,'#f79070');
    dot(x(st.x),y(st.s),3.5,'#f7f4c9');
    return wildlife;
  };
}
export function raceInstruments(course){
  const badges=document.querySelector('#race-standing'),place=badges.querySelector('.place-number');
  const purse=badges.querySelector('.purse'),map=document.querySelector('#canal-map');
  const wildlife=document.querySelector('#map-wildlife'),gap=document.querySelector('#race-gap');
  mountedCourses.set(map,course);
  const mapDraw=course.atlas?atlasMap(map,course):course.circuit&&circuitMap(map,course);
  const control=k=>document.querySelector('[data-action="'+k+'"]');
  const item=control('item'),strike=control('strike'),kick=control('kick');
  let history,cursor=0,lastMap=-Infinity,lastPlace,flashActive=false;
  function pulse(node,reduced){
    if(!reduced)node.animate([{transform:'scale(1.12)'},{transform:'scale(1)'}],{duration:290,easing:'ease-out'});
  }
  return (st,phase,paused,reduced)=>{
    const live=phase==='racing'&&!paused;
    badges.hidden=!live;map.hidden=!live||!mapDraw;
    if(history!==st.events){history=st.events;cursor=0;lastPlace=null;lastMap=-Infinity;}
    if(flashActive){item.removeAttribute('data-collected');flashActive=false;}
    if(!live){wildlife.hidden=true;cursor=history.length;return;}
    const lead=raceLead(st,course.circuit);
    if(gap)writeRaceGap(gap,st,lead);
    const rank=showPosition(place,st,course.circuit);
    if(lastPlace!==rank){
      if(lastPlace!==null)pulse(place,reduced);
      lastPlace=rank;
    }
    const count=String(st.doubloons??0);
    if(purse.textContent!==count){purse.textContent=count;purse.setAttribute('aria-label',count+' doubloons');}
    if(mapDraw && st.time-lastMap>=.05){wildlife.hidden=!mapDraw(st);lastMap=st.time;}
    for(;cursor<history.length;cursor++){
      const e=history[cursor];
      if(e.actor!=='player') continue;
      if(e.kind==='pickup'){
        item.dataset.collected=e.item;flashActive=true;pulse(item,reduced);
      }else if(e.hit&&(e.kind==='bash'||e.kind==='kick')){
        const button=e.kind==='bash'?strike:kick;
        button.animate([{boxShadow:'inset 0 0 0 3px #ffe8a3'},{boxShadow:'inset 0 0 0 0 transparent'}],{duration:240});
      }else if(e.kind==='doubloon-spill')pulse(purse,reduced);
    }
  };
}
