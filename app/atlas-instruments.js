// All chart positions are world metres east / north. Stations follow the surveyed line.
import {angleDifference} from './loop.js';
import {customShop} from './haji-shop.js';

const compass=['N','NE','E','SE','S','SW','W','NW'];
const bearingName=angle=>compass[(Math.round(angle/(Math.PI/4))+8)%8];
const km=m=>(m/1000).toFixed(1)+' km';
const range=m=>m<1000?Math.round(m)+' m':km(m);
const clamp=(v,low,high)=>Math.max(low,Math.min(v,high));
const guides=new WeakMap();

function headingThroughGate(st, gate, look, water) {
  if (!water || gate.turn !== 'line' || st.surface !== 'water' || st.airborne || st.rootRescue ||
      st.reverseSpeed > 0 || st.speed < 3 || !Number.isFinite(st.velocityHeading)) return null;
  const heading = st.velocityHeading;
  // When the bow and velocity diverge, steering advice still follows the route.
  const yaw = Math.abs(angleDifference(heading, st.heading));
  if (yaw > .08) return null;
  const ux = Math.sin(heading), us = Math.cos(heading);
  const approach = ux * gate.nx + us * gate.ns;
  if (approach < .94) return null;
  const dx = gate.x - st.x, ds = gate.s - st.s;
  const distance = (dx * gate.nx + ds * gate.ns) / approach;
  if (distance <= 0 || distance > look) return null;
  const across = (distance * ux - dx) * gate.ns - (distance * us - ds) * gate.nx;
  const bowX = Math.sin(st.heading), bowS = Math.cos(st.heading);
  const bowDistance = (dx * gate.nx + ds * gate.ns) / (bowX * gate.nx + bowS * gate.ns);
  const bowAcross = (bowDistance * bowX - dx) * gate.ns - (bowDistance * bowS - ds) * gate.nx;
  if (Math.max(Math.abs(across), Math.abs(bowAcross)) > gate.width / 2 - .40) return null;
  // Sweep the whole hull to the gate. Islands and dry connector strips still veto a shortcut.
  const halfBeam = .72 * Math.cos(yaw) + 1.6 * Math.sin(yaw);
  const halfLength = 1.6 * Math.cos(yaw) + .72 * Math.sin(yaw);
  const backX = st.x - ux * halfLength, backS = st.s - us * halfLength;
  const frontX = st.x + ux * (distance + halfLength), frontS = st.s + us * (distance + halfLength);
  const bx = us * halfBeam, bs = -ux * halfBeam;
  const corners = [backX-bx,0,-(backS-bs), backX+bx,0,-(backS+bs),
    frontX+bx,0,-(frontS+bs), frontX-bx,0,-(frontS-bs)];
  if (!water.allows(corners,0,1,2) || !water.allows(corners,0,2,3)) return null;
  return {heading, distance};
}

function measuredLine(line,from,to) {
  const metres=[0];
  for(let i=1;i<line.length;i++){
    const [x,s]=line[i-1];
    metres.push(metres[i-1]+Math.hypot(line[i][0]-x,line[i][1]-s));
  }
  const pointAt=station=>{
    const at=clamp((station-from)/(to-from),0,1)*metres.at(-1);
    let low=1,high=line.length-1;
    while(low<high){
      const mid=(low+high)>>1;
      if(metres[mid]<at)low=mid+1;else high=mid;
    }
    const [x,s]=line[low-1], end=line[low];
    const t=(at-metres[low-1])/(metres[low]-metres[low-1]||1);
    return [x+t*(end[0]-x),s+t*(end[1]-s)];
  };
  pointAt.metresPerStation=metres.at(-1)/(to-from);
  return pointAt;
}

export function atlasGuide(course) {
  if(guides.has(course))return guides.get(course);
  const {atlas,circuit}=course, {distanceM,kind,shortcut}=atlas;
  const mixedPoint=kind==='point' && atlas.freshUntilM>0 && atlas.freshUntilM<distanceM;
  const gates=circuit.gates,mainAt=measuredLine(atlas.line,0,distanceM);
  const cutAt=shortcut && measuredLine(shortcut.line,shortcut.forkM,shortcut.rejoinM);
  const wetFork=shortcut?.kind==='wet';
  let forkCue='';
  if(wetFork){
    const [x,s]=mainAt(shortcut.forkM);
    const ahead=Math.min(shortcut.rejoinM,shortcut.forkM+35);
    const [mx,ms]=mainAt(ahead),[cx,cs]=cutAt(ahead);
    const side=(cx-x)*(ms-s)-(cs-s)*(mx-x);
    forkCue=(side<0?'Left':'Right')+' for '+shortcut.name;
  }
  const splitNames=new Map();
  for(const line of atlas.splitM??[]){
    const m=typeof line==='number'?line:line.m??line.stationM;
    if(m>0 && m<distanceM)splitNames.set(m,line.name??atlas.bankRuns?.find(run=>Math.abs(run.fromM-m)<1)?.name);
  }
  const splits=[...splitNames.keys()].sort((a,b)=>a-b);
  const splitName=m=>splitNames.get(m)??'Intermediate';
  // Parcel boundaries can split a single named reach many times.
  const waterways=[];
  if(circuit.opposedLanes)for(const run of atlas.bankRuns){
    const last=waterways.at(-1);
    if(last?.name===run.name)last.toM=run.toM;
    else waterways.push({fromM:run.fromM,toM:run.toM,name:run.name});
  }
  const reaches=waterways.map((run,i)=>{
    const at=run.fromM;
    const [ax,as]=mainAt(at-55),[bx,bs]=mainAt(at),[cx,cs]=mainAt(at+55);
    const angle=angleDifference(Math.atan2(cx-bx,cs-bs),Math.atan2(bx-ax,bs-as));
    const turn=i && Math.abs(angle)>.5?(angle>0?'Right into ':'Left into '):'Enter ';
    return {...run,cue:turn+run.name};
  });
  function firstThrough(lap,stationM,field){
    let other;
    for(const rival of Array.isArray(field)?field:[field]){
      const time=rival?.atlasCursor?.splitTimes?.find(v=>v.lap===lap && v.stationM===stationM);
      if(time && (!other || time.time<other.time))other=time;
    }
    return other;
  }
  function relativeSplit(split,field){
    const other=firstThrough(split.lap,split.stationM,field);
    if(!other)return 'First through';
    const gap=split.time-other.time;
    if(Math.abs(gap)<.005)return 'Level';
    return Math.abs(gap).toFixed(2)+' s '+(gap<0?'ahead':'behind');
  }
  const cutEnd=shortcut?.line.at(-1);
  const decks=(atlas.connectors??[]).map(deck=>{
    const dx=deck.to[0]-deck.from[0],ds=deck.to[1]-deck.from[1];
    const length=Math.hypot(dx,ds);
    return {...deck,ux:dx/length,us:ds/length};
  });
  // A skipped main-line gate is credited by the motor at its route station.
  // Its physical flags would lead the player off the legal shortcut.
  function target(st) {
    if(wetFork && st.atlasCursor?.branch==='shortcut' && st.atlasCursor.wetNext) {
      return st.atlasCursor.wetNext;
    }
    const g=st.loop.next;
    if(st.atlasCursor?.branch==='shortcut' && cutEnd && g.routeM>shortcut.forkM &&
        (g.routeM<=shortcut.rejoinM+.1 || st.atlasCursor.routeM<shortcut.rejoinM-1)){
      return {x:cutEnd[0],s:cutEnd[1],rejoin:true};
    }
    return g;
  }
  function approachingRamp(st) {
    const cursor=st.atlasCursor;
    if(!cursor || st.airborne)return false;
    return decks.some(d=>{
      if(cursor.clearedConnectors?.includes(d.id))return false;
      const dx=d.from[0]-st.x,ds=d.from[1]-st.s;
      const ahead=dx*d.ux+ds*d.us,lateral=dx*d.us-ds*d.ux;
      return ahead>=0 && ahead<Math.max(22,st.speed*.44704*2.6) && Math.abs(lateral)<d.width/2 &&
        Math.abs(angleDifference(Math.atan2(d.ux,d.us),st.heading))<.65;
    });
  }
  function readout(st,stamp,wetSurface) {
    const lap=st.loop, cursor=st.atlasCursor, gate=target(st);
    const station=clamp(cursor?.routeM??(lap.index?gates[lap.index-1].routeM:0),0,distanceM);
    const water=cursor?.waterType??(station<atlas.freshUntilM?'FRESH':'SALT');
    const scored=Number.isFinite(cursor?.raceM)?clamp(cursor.raceM-(lap.lap-1)*distanceM,0,distanceM):station;
    const cut=cursor?.branch==='shortcut' && shortcut;
    const finalGate=lap.index===gates.length-1;
    const finish=finalGate && lap.lap===lap.laps;
    const wetControl=wetFork && cut && cursor.wetNext;
    const name=wetControl?(wetControl.routeM>=shortcut.rejoinM-.1?'Channels rejoin':shortcut.name):
      gate.rejoin?'Shortcut rejoin':finish?'Finish':finalGate?'Timing line':lap.next.name;
    let count,detail;
    if(kind==='circuit'){
      count='Lap '+lap.lap+' / '+lap.laps;
      detail=cut && !wetFork?'Ramp shortcut':('Gate '+(lap.index+1)+' / '+gates.length);
      if(shortcut && !wetFork && !cut && station<=shortcut.forkM && shortcut.forkM-station<110)detail+=' · Optional ramp ahead';
    }else if(kind==='point'){
      count='Checkpoint '+(lap.index+1)+' / '+gates.length;
      detail=range(distanceM-scored)+' to finish';
      if(mixedPoint)detail=(water==='FRESH'?'Freshwater':'Saltwater')+' · '+detail;
    }else{
      const times=cursor?.splitTimes??[];
      const next=splits.find(m=>!times.some(v=>v.lap===lap.lap && v.stationM===m));
      count=(water==='FRESH'?'Fresh':'Salt')+' · Gate '+(lap.index+1);
      const destination=next===undefined?'finish':splitName(next)+' split';
      detail=range(Math.max(0,(next??distanceM)-scored))+' to '+destination;
      const last=times.at(-1),field=st.rivals??st.rival;
      if(last?.lap===lap.lap && (st.time-last.time<6 ||
          st.time-firstThrough(lap.lap,last.stationM,field)?.time<6)){
        detail=splitName(last.stationM)+' · '+stamp(last.time)+' · '+relativeSplit(last,field);
      }else if(next!==undefined && st.time-firstThrough(lap.lap,next,field)?.time<6){
        detail='Rival through '+splitName(next)+' · '+range(Math.max(0,next-scored))+' to split';
      }
    }
    if(reaches.length && cursor && !lap.missed && !lap.returning){
      const currentIndex=reaches.findIndex(reach=>station<reach.toM);
      const current=reaches[currentIndex],next=current && reaches[currentIndex+1];
      const distance=next && next.fromM-station;
      if(next && distance>=0 && distance<=clamp(st.speed*.44704*3.0,35,120)){
        detail=next.cue+' · '+range(distance);
      }else if(current)detail=current.name+' · Gate '+(lap.index+1)+' / '+gates.length;
    }
    if(wetFork){
      const toFork=shortcut.forkM-station;
      if(cut)detail=shortcut.name+' · '+range(Math.max(0,shortcut.rejoinM-station)*cutAt.metresPerStation)+' to rejoin';
      else if(toFork>=0 && toFork<=Math.min(110,Math.max(35,st.speed*.44704*3.2)))detail+=' · '+forkCue;
    }
    const dx=gate.x-st.x,ds=gate.s-st.s,angle=Math.atan2(dx,ds);
    // The compass bearing is to the flags. The helm cue follows the canal around bends.
    const look=clamp(st.speed*.44704*1.1,15,46);
    let courseAngle=angle;
    const missed=wetControl?cursor.wetMissed:lap.missed;
    if(cursor && !missed && !lap.returning){
      const end=wetControl?gate.routeM:cut?shortcut.rejoinM:lap.next.routeM;
      if(end>station){
        const ahead=Math.min(end,station+look);
        const [x,s]=(cut?cutAt:mainAt)(ahead);
        courseAngle=Math.atan2(x-st.x,s-st.s);
      }
    }
    const error=angleDifference(courseAngle,st.heading);
    const helm=Math.abs(error)>2.35?'Turn back':error<-.27?'Bear left':error>.27?'Bear right':'Ahead';
    // An approaching rider can keep any wet line that already passes between the flags.
    // Misses, wet-branch controls and ramp approaches retain their course directions.
    const remaining=gate.routeM-station;
    const opening=wetSurface && cursor && !cut && !missed && !lap.returning && remaining>=-.5 && remaining<=look+1 &&
      !approachingRamp(st) && !decks.some(d=>d.required && d.branch==='main' && d.stationM<gate.routeM &&
        !cursor.clearedConnectors?.includes(d.id)) && headingThroughGate(st,gate,look,wetSurface);
    const aim=(gate.rejoin?'Rejoin ':'Gate ')+bearingName(opening?opening.heading:angle)+' '+range(opening?opening.distance:Math.hypot(dx,ds));
    const bearing=missed?'Re-enter from '+bearingName(Math.atan2(-gate.nx,-gate.ns))+' · '+aim:
      (lap.returning?'Return to course':opening?'Lined up':helm)+' · '+aim;
    return {count,name,detail,bearing};
  }
  const startTitle={circuit:'Circuit start',point:'Point-to-point start',endurance:'Endurance start'}[kind];
  const distance=km(distanceM);
  const startTip=kind==='circuit'?(circuit.laps===1?'One lap · '+distance+'.':circuit.laps+' laps · '+distance+' each.')+
    (circuit.opposedLanes?' Gold pennants mark your opening on the shared stretches.':'') : distance+' to the finish.';
  const guide={target,readout,approachingRamp,mainAt,splits,splitName,relativeSplit,startTitle,startTip};
  guides.set(course,guide);
  return guide;
}

// North-up detail chart with a fixed whole-course locator. Clip the local chart to
// nearby line segments so the 55 km course costs roughly the same as the circuit.
const width=152,height=88,localWidth=91;
const colors={main:'#8fcebf',cut:'#cdeef0',ramp:'#ed9e69',gate:'#ffce65',rider:'#fff7ce',rival:'#f68f79',ink:'#102a30'};
function strokes(ctx,line,view,color,weight,dash=[]) {
  ctx.beginPath();
  let joined=false;
  for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i];
    if(Math.max(a[0],b[0])<view.west || Math.min(a[0],b[0])>view.east ||
       Math.max(a[1],b[1])<view.south || Math.min(a[1],b[1])>view.north){joined=false;continue;}
    if(!joined)ctx.moveTo(view.x(a[0]),view.y(a[1]));
    ctx.lineTo(view.x(b[0]),view.y(b[1]));joined=true;
  }
  ctx.strokeStyle=color;ctx.lineWidth=weight;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([]);
}
function viewAt(x,s,cx,cy,scale,w,h) {
  return {x:v=>cx+(v-x)*scale,y:v=>cy-(v-s)*scale,scale,
    west:x-w/(2*scale),east:x+w/(2*scale),south:s-h/(2*scale),north:s+h/(2*scale)};
}
function dot(ctx,x,y,r,color){
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
  ctx.fillStyle=color;ctx.fill();ctx.lineWidth=1;ctx.strokeStyle=colors.ink;ctx.stroke();
}
export function atlasMap(canvas,course){
  const a=course.atlas,guide=atlasGuide(course);
  const all=[...a.line,...(a.shortcut?.line??[])];
  for(const c of a.connectors??[])all.push(c.from,c.to);
  let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity;
  for(const [x,s] of all){west=Math.min(west,x);east=Math.max(east,x);south=Math.min(south,s);north=Math.max(north,s);}
  const overviewWidth=width-localWidth;
  const scale=Math.min((overviewWidth-10)/(east-west||1),(height-12)/(north-south||1));
  const overview=viewAt((west+east)/2,(north+south)/2,localWidth+overviewWidth/2,height/2,scale,overviewWidth,height);
  const chunks=[];
  for(let i=0;i<a.line.length-1;i+=20){
    const line=a.line.slice(i,i+21),xs=line.map(p=>p[0]),ss=line.map(p=>p[1]);
    chunks.push({line,west:Math.min(...xs),east:Math.max(...xs),south:Math.min(...ss),north:Math.max(...ss)});
  }
  const marks=guide.splits.map(m=>guide.mainAt(m));
  const end=a.line.at(-1),start=a.line[0];
  function chart(ctx,v,local){
    ctx.lineJoin='round';ctx.lineCap='round';
    if(local){
      for(const c of chunks){
        if(c.east>=v.west && c.west<=v.east && c.north>=v.south && c.south<=v.north)strokes(ctx,c.line,v,colors.main,2.3);
      }
    }else strokes(ctx,a.line,v,colors.main,1.25);
    if(a.shortcut)strokes(ctx,a.shortcut.line,v,colors.cut,local?2:1.3,local?[3,3]:[2,2]);
    for(const c of a.connectors??[])strokes(ctx,[c.from,c.to],v,colors.ramp,local?3.6:1.8);
    if(local && course.id===customShop.courseId){
      const x=v.x(customShop.x),y=v.y(customShop.s);
      ctx.fillStyle='#192e31';ctx.fillRect(x-4.5,y-5,9,10);
      ctx.fillStyle='#ffdb9c';ctx.font='bold 9px system-ui';ctx.fillText('H',x-3.5,y+3);
    }
    ctx.strokeStyle='#eff3da';ctx.lineWidth=1.2;
    for(const [x,s] of marks)ctx.strokeRect(v.x(x)-1.6,v.y(s)-1.6,3.2,3.2);
    if(a.kind!=='circuit')dot(ctx,v.x(start[0]),v.y(start[1]),1.8,colors.main);
    const ex=v.x(end[0]),ey=v.y(end[1]);
    ctx.beginPath();ctx.arc(ex,ey,local?3.2:2.2,0,Math.PI*2);ctx.strokeStyle='#eff3da';ctx.stroke();
  }
  canvas.width=width*2;canvas.height=height*2;
  document.body.classList.add('atlas-ride');
  canvas.parentElement.classList.add('atlas-navigation');
  canvas.setAttribute('aria-label','North-up local chart on the left and whole course on the right. Ivory shows your heading, coral the opposition, gold the next target and a ring the finish.'+
    (a.shortcut?.kind==='wet'?' Dashes mark '+a.shortcut.name+'.':a.shortcut?' Dashes mark the shortcut.':'')+
    (a.connectors?.length?' Orange marks a ramp.':'')+(marks.length?' A square marks a timed split.':'')+
    (course.id===customShop.courseId?' H marks the berth at Haji Tattoos.':''));
  const ctx=canvas.getContext('2d');ctx.scale(2,2);
  const base=document.createElement('canvas');base.width=canvas.width;base.height=canvas.height;
  const bg=base.getContext('2d');bg.scale(2,2);
  bg.fillStyle='#17363c';bg.fillRect(localWidth,0,overviewWidth,height);
  chart(bg,overview,false);
  return st=>{
    ctx.clearRect(0,0,width,height);ctx.drawImage(base,0,0,width,height);
    const g=guide.target(st),dx=g.x-st.x,ds=g.s-st.s;
    // Frame both the ski and its next flags while retaining a readable close scale.
    const v=viewAt(st.x+dx/2,st.s+ds/2,localWidth/2,height/2,
      Math.min(.31,(localWidth-16)/Math.max(1,Math.abs(dx)),(height-16)/Math.max(1,Math.abs(ds))),localWidth,height);
    ctx.save();ctx.beginPath();ctx.rect(0,0,localWidth,height);ctx.clip();
    chart(ctx,v,true);
    const gx=v.x(g.x),gy=v.y(g.s);
    ctx.strokeStyle=colors.gate;ctx.lineWidth=2;
    ctx.beginPath();
    if(g.rejoin)ctx.arc(gx,gy,3.2,0,Math.PI*2);
    else{
      const span=clamp(g.width*v.scale/2,3,10);
      ctx.moveTo(gx-g.ns*span,gy-g.nx*span);ctx.lineTo(gx+g.ns*span,gy+g.nx*span);
    }
    ctx.stroke();
    const field=st.rivals??[st.rival];
    for(const r of field)dot(ctx,v.x(r.x),v.y(r.s),3,colors.rival);
    ctx.translate(v.x(st.x),v.y(st.s));ctx.rotate(st.heading);
    ctx.beginPath();ctx.moveTo(0,-4.8);ctx.lineTo(3.3,3.4);ctx.lineTo(0,2);ctx.lineTo(-3.3,3.4);ctx.closePath();
    ctx.fillStyle=colors.rider;ctx.fill();ctx.strokeStyle=colors.ink;ctx.lineWidth=1;ctx.stroke();
    ctx.restore();
    for(const r of field)dot(ctx,overview.x(r.x),overview.y(r.s),2,colors.rival);
    dot(ctx,overview.x(st.x),overview.y(st.s),2.4,colors.rider);
    ctx.fillStyle='#d6e9dc';ctx.font='bold 9px system-ui';ctx.fillText('N',4,11);
    return false;
  };
}
