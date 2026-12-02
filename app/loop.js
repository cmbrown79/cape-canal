// Gates live in the same (world X, station = -world Z) frame as the GIS banks.
// Their normals point down the racing line. A lap ends at the timing gate only
// after a directed crossing of each preceding finite gate.
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
export const angleDifference=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));

const paths=new WeakMap();
// Project onto the current directed leg. A hairpin and a 113 m straight
// cover different distances, and canal stations decrease on the return leg.
export function raceMeters(rider,circuit) {
  if (rider.atlasCursor) return rider.atlasCursor.raceM;
  const lap=rider.loop;
  if(!lap || !circuit)return rider.s;
  let path=paths.get(circuit);
  if(!path) {
    let total=0;
    const legs=circuit.gates.map((b,i,gates)=>{
      const a=gates[(i+gates.length-1)%gates.length],dx=b.x-a.x,ds=b.s-a.s;
      const length=Math.hypot(dx,ds),start=total;
      total+=length;
      return {a,start,length,ux:dx/length,us:ds/length};
    });
    path={legs,total};paths.set(circuit,path);
  }
  if(rider.finished)return circuit.laps*path.total;
  const leg=path.legs[lap.index];
  const along=(rider.x-leg.a.x)*leg.ux+(rider.s-leg.a.s)*leg.us;
  return Math.floor(lap.passed/path.legs.length)*path.total+leg.start+clamp(along,0,leg.length);
}

export function gatePins(gate) {
  return [-1,1].map(side=>({
    x:gate.x+side*gate.ns*gate.width/2, s:gate.s-side*gate.nx*gate.width/2,
    id:gate.name+' '+side, kind:'turn-mark', width:.93,length:.93,topY:1.72
  }));
}

export function circuitCourse(course, circuit) {
  if(course.source?.objectId!==circuit.sourceId) throw new Error('Circuit requires its surveyed reach');
  return {...course,mode:'loop',name:circuit.name,canalName:course.name,circuit,
    circuitSolids:circuit.gates.flatMap(gatePins),
    raceDressing:{...course.raceDressing,objects:circuit.objects}};
}

export function newLap(circuit) {
  return {lap:1,laps:circuit.laps,passed:0,index:0,next:circuit.gates[0],
    lastGate:circuit.gates.at(-1),lapStart:0,lastLap:null,bestLap:null,
    progress:0,distance:0,missed:false,returning:false};
}

export function checkGate(rider, oldX, oldS, circuit, time, dt, event, point=rider) {
  const lap=rider.loop;
  if(rider.finished) return;
  const g=lap.next, dx=point.x-g.x, ds=point.s-g.s;
  const before=(oldX-g.x)*g.nx+(oldS-g.s)*g.ns, after=dx*g.nx+ds*g.ns;
  if(before<=0 && after>=0 && after>before) {
    const f=-before/(after-before);
    const x=oldX+(point.x-oldX)*f-g.x,s=oldS+(point.s-oldS)*f-g.s;
    if(Math.abs(x*g.ns-s*g.nx)<=g.width/2-.40) {
      const at=time-dt+dt*f;
      lap.passed++;lap.missed=false;
      event('circuit-gate',rider,{gate:g.name,lap:lap.lap});
      lap.lastGate=g;lap.index=(lap.index+1)%circuit.gates.length;
      if(lap.index===0) {
        lap.lastLap=at-lap.lapStart;
        lap.bestLap=Math.min(lap.bestLap??Infinity,lap.lastLap);
        event('lap',rider,{lap:lap.lap,split:lap.lastLap});
        lap.lapStart=at;
        if(lap.lap===lap.laps) {
          rider.finishTime=at;rider.finished=true;lap.progress=1;lap.distance=0;return;
        }
        lap.lap++;
      }
      lap.next=circuit.gates[lap.index];
    } else lap.missed=true;
  }
  const a=lap.lastGate,b=lap.next;
  lap.distance=Math.hypot(rider.x-b.x,rider.s-b.s);
  const ax=b.x-a.x,as=b.s-a.s;
  const part=clamp(((rider.x-a.x)*ax+(rider.s-a.s)*as)/(ax*ax+as*as),0,.99);
  lap.progress=(lap.passed+part)/(lap.laps*circuit.gates.length);
}

// Thrust and brake still come from the common motor. Steering integrates a
// heading instead of returning to the northbound tangent when the bars centre.
export function turnHull(rider,steer,carve,dt,turnRateMultiplier=1) {
  const turning=clamp(rider.speed/11,0,1);
  const rate=(1.18+1.38/(1+rider.speed*.036))*(carve?1.48:1)*turning*turnRateMultiplier;
  rider.heading=angleDifference(rider.heading+steer*rate*dt,0);
  return rider.heading;
}

export function circuitPilot(rider) {
  const g=rider.loop.next,dx=g.x-rider.x,ds=g.s-rider.s;
  const d=Math.hypot(dx,ds), behind=dx*g.nx+ds*g.ns;
  const offset=rider.loop.missed && behind<2 ? -10 : 2.4;
  const bearing=Math.atan2(dx+g.nx*offset,ds+g.ns*offset);
  const steer=clamp(angleDifference(bearing,rider.heading)*1.9,-1,1);
  // Shed speed into each hairpin; accelerate along the crossing straights.
  const pace=g.turn==='line'?64:g.entry?clamp(19+(d-4)*1.0,19,64):21;
  return {steer,carve:Math.abs(steer)>.24,pace};
}

// Outside the racing area the ski sheds speed before turning. The bow can pivot
// at idle. Its position still advances only through the usual swept hull solver.
export function returnBow(rider,input,dt) {
  const gate=rider.loop.next;
  const bearing=Math.atan2(gate.x-rider.x,gate.s-rider.s);
  const error=angleDifference(bearing,rider.heading);
  const turn=Math.abs(error)>.38 ? clamp(error*1.65,-1.9,1.9) : (input.steer||0)*.85;
  rider.heading=angleDifference(rider.heading+turn*dt,0);
  const limit=Math.abs(error)>1.0?2:22;
  if(rider.speed>limit) rider.speed=Math.max(limit,rider.speed-95*dt);
  return rider.heading;
}
