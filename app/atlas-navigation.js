import {createWakeFootprint} from './wake-footprint.js';
// Atlas lines, hulls, gates and water rings share one east/north metric frame.
// A path station is measured along that line; it is independent of either world axis.
import {angleDifference, checkGate} from './loop.js';
import {wedgeHeight} from './ramp-ride.js';
import {sweepHull} from './solid-contact.js';
import {courseDocks,liftMembers} from './atlas-docks.js';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const tile = 32;

function measuredPath(line) {
  const legs = [];
  let length = 0;
  for (let i = 1; i < line.length; i++) {
    const [x,s] = line[i-1], dx = line[i][0]-x, ds = line[i][1]-s;
    const size = Math.hypot(dx,ds);
    if (!size) continue;
    legs.push({x,s,ux:dx/size,us:ds/size,start:length,end:length+size});
    length += size;
  }
  if (!length) throw new Error('Atlas route has no traversable length');
  return {legs,length};
}

function legAt(path,m) {
  let a=0,b=path.legs.length-1;
  while (a<b) {
    const i=(a+b)>>1;
    if (path.legs[i].end<m) a=i+1; else b=i;
  }
  return a;
}

function project(path,x,s,lo=0,hi=path.length) {
  let best;
  for (let i=legAt(path,lo); i<path.legs.length; i++) {
    const leg=path.legs[i];
    if (leg.start>hi) break;
    const dx=x-leg.x,ds=s-leg.s;
    const m=clamp(leg.start+dx*leg.ux+ds*leg.us,Math.max(leg.start,lo),Math.min(leg.end,hi));
    const along=m-leg.start, dist=Math.hypot(dx-leg.ux*along,ds-leg.us*along);
    if (!best || dist<best.dist) best={i,m,dist,lateral:dx*leg.us-ds*leg.ux};
  }
  return best;
}

// Index original polygon edges in northing strips. Evaluate odd/even parity per
// polygon (including its holes), then union the polygons. Cache only whole cells
// proven free of shoreline; boundary cells always use the exact vector edges.
function waterIndex(water) {
  const rows=new Map(), cache=new Map(),edges=[];
  for (const poly of water) {
    const buckets=new Map();
    for (const ring of poly.rings) for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
      const [x,s]=ring[j],[ex,es]=ring[i];
      if (s===es && x===ex) continue;
      const edge={x,s,dx:ex-x,ds:es-s};
      edges.push(edge);
      for(let k=Math.floor(Math.min(s,es)/tile);k<=Math.floor(Math.max(s,es)/tile);k++){
        if(!buckets.has(k)) buckets.set(k,[]);
        buckets.get(k).push(edge);
      }
    }
    for (const [k,edges] of buckets) {
      if(!rows.has(k)) rows.set(k,[]);
      rows.get(k).push({edges,type:poly.type});
    }
  }
  function at(x,s) {
    const k=Math.floor(s/tile), ix=Math.floor(x/tile);
    let row=cache.get(k);
    if(!row) cache.set(k,row=new Map());
    if(row.has(ix) && row.get(ix)!==false) return row.get(ix);
    const first=!row.has(ix);
    let uniform=true, type=null;
    for(const poly of rows.get(k)??[]) {
      let inside=false;
      for(const e of poly.edges) {
        if(first && uniform) {
          const cut=t=>e.x+e.dx*clamp((t-e.s)/e.ds,0,1);
          const a=e.ds?cut(k*tile):e.x, b=e.ds?cut((k+1)*tile):e.x+e.dx;
          if(Math.min(a,b)<=(ix+1)*tile && Math.max(a,b)>=ix*tile)uniform=false;
        }
        if((e.s>s)!==(e.s+e.ds>s) && x<e.x+(s-e.s)*e.dx/e.ds) inside=!inside;
      }
      if(inside) type=poly.type;
    }
    if(first)row.set(ix,uniform?type:false);
    return type;
  }
  function spanAt(x,s,heading) {
    if(!at(x,s))return 0;
    const ux=Math.cos(heading),us=-Math.sin(heading),hits=[];
    for(const e of edges) {
      const det=ux*e.ds-us*e.dx;
      if(Math.abs(det)<1e-10)continue;
      const dx=e.x-x,ds=e.s-s,along=(dx*us-ds*ux)/det;
      if(along>=0 && along<=1)hits.push((dx*e.ds-ds*e.dx)/det);
    }
    hits.sort((a,b)=>Math.abs(a)-Math.abs(b));
    let left,right;
    for(const d of hits) {
      if(d<0?left!==undefined:right!==undefined)continue;
      const probe=d+Math.sign(d)*.025;
      if(at(x+ux*probe,s+us*probe))continue;
      if(d<0)left=d;else right=d;
      if(left!==undefined && right!==undefined)return right-left;
    }
    return 0;
  }
  // Corner samples alone can straddle a thin island or a concave bank.
  // Clip nearby shoreline segments against the actual hull rectangle, then
  // check which side of the edge is dry in the composited water footprint.
  const neighbours=new Map();
  function nearbyEdges(x,s) {
    const ix=Math.floor(x/tile),k=Math.floor(s/tile);
    let strip=neighbours.get(k);
    if(!strip)neighbours.set(k,strip=new Map());
    let nearby=strip.get(ix);
    if(!nearby) {
      const xmin=ix*tile-2,xmax=(ix+1)*tile+2;
      const smin=k*tile-2,smax=(k+1)*tile+2;
      const found=new Set();
      for(let row=k-1;row<=k+1;row++)for(const poly of rows.get(row)??[])for(const e of poly.edges){
        if(Math.max(e.x,e.x+e.dx)>=xmin && Math.min(e.x,e.x+e.dx)<=xmax &&
           Math.max(e.s,e.s+e.ds)>=smin && Math.min(e.s,e.s+e.ds)<=smax)found.add(e);
      }
      strip.set(ix,nearby=[...found]);
    }
    return nearby;
  }
  function cutsHull(x,s,sn,cs) {
    for(const e of nearbyEdges(x,s)) {
      const dx=e.x-x,ds=e.s-s;
      const along=dx*sn+ds*cs,across=dx*cs-ds*sn;
      const da=e.dx*sn+e.ds*cs,db=e.dx*cs-e.ds*sn;
      let lo=0,hi=1;
      for(const [pos,d,extent] of [[along,da,1.599],[across,db,.719]]) {
        if(Math.abs(d)<1e-12){if(Math.abs(pos)>extent){hi=-1;break;}continue;}
        const a=(-extent-pos)/d,b=(extent-pos)/d;
        lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));
      }
      if(hi<=lo)continue;
      const t=(lo+hi)/2,px=e.x+t*e.dx,ps=e.s+t*e.ds;
      const epsilon=.0001/Math.hypot(e.dx,e.ds);
      if(!at(px+epsilon*e.ds,ps-epsilon*e.dx) || !at(px-epsilon*e.ds,ps+epsilon*e.dx))return true;
    }
    return false;
  }
  function fits(x,s,heading) {
    if(!at(x,s))return false;
    const fx=Math.sin(heading)*1.6,fs=Math.cos(heading)*1.6;
    const rx=Math.cos(heading)*.72,rs=-Math.sin(heading)*.72;
    return !!(at(x+fx+rx,s+fs+rs) && at(x+fx-rx,s+fs-rs) &&
      at(x-fx+rx,s-fs+rs) && at(x-fx-rx,s-fs-rs)) && !cutsHull(x,s,Math.sin(heading),Math.cos(heading));
  }
  return {at,spanAt,nearbyEdges,fits};
}

// Short-stack outlines are separate surveyed water polygons in world X/Z.
export function shortStackWater(course) {
  const rings=course.polygons?.length ? course.polygons : course.polygon?.length ? [course.polygon] : [];
  return waterIndex(rings.map(ring=>({type:course.waterType,rings:[ring.map(([x,z])=>[x,-z])]})));
}

// Solve h + v*(h/L)*t - g*t²/2 = 0 for a stock wedge at 25 m/s.
// Its lip gradient is h/L. Leave five metres for the stern to clear land.
export function atlasRampGeometry(connector) {
  const length=connector.deckLength??12;
  const span=Math.hypot(connector.to[0]-connector.from[0],connector.to[1]-connector.from[1]);
  const range=span+5,time=range/25;
  return {length,height:connector.height??Math.max(2.2,6*time*time/(1+range/length))};
}

// Both the visible course poles and the scorer use these finite gate planes.
export function wetForkControls(course,main) {
  const {atlas}=course, cut=atlas.shortcut;
  if(cut?.kind!=='wet')return [];
  const checks=cut.checks??[];
  let last=cut.forkM;
  for(const g of checks){
    if(!(g.routeM>last && g.routeM<cut.rejoinM && g.width>1.44 &&
        Number.isFinite(g.x) && Number.isFinite(g.s) && Math.abs(Math.hypot(g.nx,g.ns)-1)<.001))
      throw Error('Invalid ordered wet fork control on '+course.id);
    last=g.routeM;
  }
  if(!checks.length)throw Error('Wet fork needs a physical control on '+course.id);
  main??=measuredPath(atlas.line);
  const station=cut.rejoinM*main.length/atlas.distanceM;
  const leg=main.legs[legAt(main,station)], offset=station-leg.start;
  const heading=Math.atan2(leg.ux,leg.us);
  return [...checks,{x:leg.x+leg.ux*offset,s:leg.s+leg.us*offset,nx:Math.sin(heading),ns:Math.cos(heading),
    routeM:cut.rejoinM,width:cut.rejoinWidthM??checks.at(-1).width}];
}

export function createAtlasNavigation(course) {
  const atlas=course.atlas, main=measuredPath(atlas.line), cut=atlas.shortcut;
  const shortcut=cut && measuredPath(cut.line);
  const distance=atlas.distanceM, laps=atlas.kind==='circuit'?atlas.laps:1;
  const paths={main,shortcut};
  function routeM(branch,m) {
    return branch==='main'?distance*m/main.length:cut.forkM+(cut.rejoinM-cut.forkM)*m/shortcut.length;
  }
  function pathM(branch,m) {
    return branch==='main'?m*main.length/distance:(m-cut.forkM)*shortcut.length/(cut.rejoinM-cut.forkM);
  }
  function sample(m,branch='main') {
    const path=paths[branch], along=clamp(pathM(branch,m),0,path.length);
    const leg=path.legs[legAt(path,along)];
    return {x:leg.x+leg.ux*(along-leg.start),s:leg.s+leg.us*(along-leg.start),heading:Math.atan2(leg.ux,leg.us)};
  }
  const wetCut=cut?.kind==='wet';
  const wetPlanes=wetForkControls(course,main);
  const connectors=(atlas.connectors??[]).map(c=>{
    const dx=c.to[0]-c.from[0],ds=c.to[1]-c.from[1],span=Math.hypot(dx,ds);
    if(!span || !(c.width>1.44))throw new Error('Invalid atlas connector '+c.id);
    const ux=dx/span,us=ds/span;
    const m=routeM(c.branch,project(paths[c.branch],...c.from).m);
    const {length,height}=atlasRampGeometry(c);
    return {...c,ux,us,span,entryM:m,heading:Math.atan2(ux,us),
      deckLength:length,profile:{x:0,s:-length,length,width:c.width,height}};
  });
  const decks=[...connectors];
  function setDressing(objects) {
    decks.length=connectors.length;
    for(const o of objects) {
      if(o.kind!=='ramp' || o.atlasConnector)continue;
      // makeRampModels places the wet toe at (x,s) and the lip due north.
      decks.push({id:o.id,placement:o,from:[o.x,o.s+o.length],ux:0,us:1,heading:0,
        width:o.width,deckLength:o.length,profile:{x:0,s:-o.length,length:o.length,width:o.width,height:o.height}});
    }
  }
  setDressing(course.raceDressing?.objects??[]);
  function local(deck,x,s) {
    const dx=x-deck.from[0],ds=s-deck.from[1];
    return {along:dx*deck.ux+ds*deck.us,across:dx*deck.us-ds*deck.ux};
  }
  // Unmounted skis can float across the submerged toe. Sweep the rest of
  // the wedge at hull height, including the high end and both rotated flanks.
  function rampWall(r,oldX,oldS,support) {
    for(const d of decks) {
      if(d===support || d.placement?.active===false)continue;
      const p=local(d,r.x,r.s),half=d.width/2;
      if(p.along < -d.deckLength-2 || p.along>2 || Math.abs(p.across)>half+2)continue;
      const old=local(d,oldX,oldS);
      if(old.along<=-d.deckLength && p.along>old.along && Math.abs(p.across)<=half &&
        Math.cos(r.heading-d.heading)>.35)continue;
      const level=Math.max(0,r.y)+.25;
      if(wedgeHeight(d.profile,0,half)<=level)continue;
      // The outside bevel is the lowest exposed flank at each station.
      let low=-d.deckLength,high=0;
      for(let i=0;i<12;i++){
        const mid=(low+high)/2;
        if(wedgeHeight(d.profile,mid,half)<=level)low=mid;else high=mid;
      }
      const solid={x:d.from[0]+high*.5*d.ux,s:d.from[1]+high*.5*d.us,
        yaw:d.heading,width:d.width,length:-high};
      const hit=sweepHull(solid,{x:oldX,s:oldS},r);
      if(hit) {
        // sweepHull leaves 2 mm between rigid bodies. Keep just a numerical
        // clearance here so sustained throttle against the wall stays loaded.
        return {x:hit.x-.0019999*hit.nx,s:hit.s-.0019999*hit.ns,objectId:d.id};
      }
    }
    return null;
  }
  function locateOnConnector(r,deck) {
    // A late approach or a retry can be outside the incremental projection
    // window. Measure the real position on this crossing's own stretch of path.
    const c=r.atlasCursor,path=paths[deck.branch],lip=pathM(deck.branch,deck.entryM);
    const p=project(path,r.x,r.s,Math.max(0,lip-110),Math.min(path.length,lip+deck.span));
    c.branch=deck.branch;c.segmentIndex=p.i;c.routeM=routeM(deck.branch,p.m);
    c.lateralM=p.lateral;
  }
  function retryPose(deck,retained,optional) {
    // A nearly stopped ski needs more wet approach to build launch speed.
    // Keep the rolling retry for ordinary misses and check the entire run-up.
    const normal=optional?38:26,rolling=optional?17:24;
    const slow=1-Math.min(1,retained/rolling)**2;
    const back=Math.round(normal+(68-normal)*slow);
    let pose=null;
    for(let m=deck.deckLength;m<=back;m++){
      const x=deck.from[0]-m*deck.ux,s=deck.from[1]-m*deck.us;
      if(!fits(x,s,deck.heading))break;
      pose={x,s,heading:deck.heading};
    }
    return pose;
  }
  const corridorMasks=connectors.map(c=>{
    const dx=c.us*c.width/2,ds=-c.ux*c.width/2;
    const [x,s]=c.from,[toX,toS]=c.to;
    return {type:null,rings:[[[x+dx,s+ds],[toX+dx,toS+ds],[toX-dx,toS-ds],[x-dx,s-ds]]]};
  });
  // Later polygons override earlier ones. Closed roads and weir crests remove
  // surface water across their surveyed footprint, including beside the deck.
  // A bridge with an open channel has no dry polygon across that opening.
  const obstructions=(atlas.obstructions??[]).map(({rings})=>({type:null,rings}));
  const docks=courseDocks(course);
  const fixtures=[...(atlas.structures??[]).filter(o=>o.kind==='berth'),...docks,...docks.flatMap(liftMembers)];
  const berths=fixtures.filter(o=>o.outline?.length>=3).map(o=>({type:null,rings:[o.outline]}));
  const {at:wetAt,spanAt,nearbyEdges,fits}=waterIndex([...atlas.water,...corridorMasks,...obstructions,...berths]);
  function init(r, rival, occupied=[]) {
    const start=course.circuit.start;
    const m=routeM('main',project(main,start.x,start.s,0,Math.min(main.length,100)).m);
    const h=start.heading??sample(m).heading, sn=Math.sin(h),cs=Math.cos(h);
    // Bow and beam are measured in the grid frame, even on an east-west reach.
    const slots=[[1.1,2.15],[1.1,-2.15],[1.1,4.3],[1.1,-4.3],[-3.6,0],[4.8,0],[-3.6,2.15],[-3.6,-2.15]];
    for(const [ahead,right] of rival?slots:[[0,0]]) {
      const x=start.x+ahead*sn+right*cs,s=start.s+ahead*cs-right*sn;
      if(occupied.some(o=>Math.hypot(o.x-x,o.s-s)<2) || !fits(x,s,h))continue;
      Object.assign(r,{x,s,heading:h});
      const p=project(main,x,s,0,Math.min(main.length,100));
      const station=routeM('main',p.m);
      r.atlasCursor={branch:'main',segmentIndex:p.i,routeM:station,raceM:station,lateralM:p.lateral,
        lap:1,waterType:wetAt(x,s),splitTimes:[],clearedConnectors:[],pendingGates:[],flightId:null,lastWet:{x,s,heading:h}};
      if(wetCut)Object.assign(r.atlasCursor,{wetCheckIndex:0,wetNext:null,wetMissed:false});
      r.loop.laps=laps;
      r.loop.lastGate=start;
      r.loop.distance=Math.hypot(r.x-r.loop.next.x,r.s-r.loop.next.s);
      r.loop.progress=r.atlasCursor.raceM/(distance*laps);
      return;
    }
    throw new Error('Atlas grid does not fit surveyed water: '+course.name);
  }
  function updatePosition(r) {
    const c=r.atlasCursor;
    let branch=c.branch,path=paths[branch],m=clamp(pathM(branch,c.routeM),0,path.length);
    const near=(p,at)=>project(p,r.x,r.s,Math.max(0,at-36),Math.min(p.length,at+36));
    let p=near(path,m);
    if(cut && branch==='main' && Math.abs(c.routeM-cut.forkM)<32) {
      const other=near(shortcut,0);
      // At a wet fork both routes initially occupy the same water. Keep the
      // main instrument target until the outside line is closer by a hull beam.
      if(other.m>1 && other.dist+(wetCut?1.44:.35)<p.dist) {
        branch='shortcut';p=other;
        if(wetCut)Object.assign(c,{wetCheckIndex:0,wetNext:wetPlanes[0],wetMissed:false});
      }
    } else if(branch==='shortcut' && m<24 && !c.clearedConnectors.length) {
      const other=near(main,pathM('main',cut.forkM));
      if(other.dist+.6<p.dist) {
        branch='main';p=other;
        if(wetCut)Object.assign(c,{wetCheckIndex:0,wetNext:null,wetMissed:false});
      }
    } else if(!wetCut && branch==='shortcut' && shortcut.length-m<32) {
      const other=near(main,pathM('main',cut.rejoinM));
      const passed=connectors.filter(d=>d.branch==='shortcut').every(d=>c.clearedConnectors.includes(d.id));
      if(passed && routeM('main',other.m)>=cut.rejoinM-.25 && other.dist<=p.dist+.15) {
        c.usedShortcut=true;branch='main';p=other;
      }
    }
    c.branch=branch;c.segmentIndex=p.i;c.routeM=routeM(branch,p.m);c.lateralM=p.lateral;
    c.raceM=(c.lap-1)*distance+c.routeM;
    const type=wetAt(r.x,r.s);
    if(type) c.waterType=type;
  }
  function contain(r,oldX,oldS,wetDeck) {
    const c=r.atlasCursor;
    c.rampWallId=null;
    if((r.airborne || r.surface==='ramp') && !wetDeck)return false;
    const wall=rampWall(r,oldX,oldS,wetDeck);
    if(wall){r.x=wall.x;r.s=wall.s;c.rampWallId=wall.objectId;}
    if(!fits(r.x,r.s,r.heading)) {
      const dx=r.x-oldX,ds=r.s-oldS,safe=c.lastWet;
      const travel=Math.hypot(dx,ds),sn=Math.sin(r.heading),cs=Math.cos(r.heading);
      let slide=null,leastLoss=Infinity;
      for(const e of nearbyEdges(r.x,r.s)) {
        const length=Math.hypot(e.dx,e.ds),tx=e.dx/length,ts=e.ds/length;
        const u=(r.x-e.x)*tx+(r.s-e.s)*ts;
        if(u < -1.8 || u>length+1.8)continue;
        const along=clamp(u,0,length),ex=e.x+along*tx,es=e.s+along*ts;
        if(Math.hypot(r.x-ex,r.s-es)>1.8)continue;
        const side=Math.sign((oldX-e.x)*ts-(oldS-e.s)*tx)||1;
        const nx=side*ts,ns=-side*tx;
        if(!wetAt(ex+nx*.01,es+ns*.01) || wetAt(ex-nx*.01,es-ns*.01))continue;
        // Slide the requested translation along the face. Turning changes the
        // hull's support distance, so give the bow room to rotate on the wet side.
        const tangent=dx*tx+ds*ts;
        const support=1.6*Math.abs(nx*sn+ns*cs)+.72*Math.abs(nx*cs-ns*sn);
        const clearance=(oldX-e.x)*nx+(oldS-e.s)*ns;
        const normal=Math.max(dx*nx+ds*ns,support+.0001-clearance);
        if(normal>travel+1.8*Math.abs(angleDifference(r.heading,safe.heading))+.004)continue;
        const x=oldX+tangent*tx+normal*nx,s=oldS+tangent*ts+normal*ns;
        const loss=Math.hypot(x-r.x,s-r.s);
        if(loss<leastLoss && fits(x,s,r.heading) &&
          !rampWall({x,s,heading:r.heading,y:r.y},oldX,oldS,wetDeck)){slide={x,s};leastLoss=loss;}
      }
      if(slide)Object.assign(r,slide);
      else if(fits(oldX,oldS,r.heading)) {r.x=oldX;r.s=oldS;}
      else Object.assign(r,safe);
      Object.assign(safe,{x:r.x,s:r.s,heading:r.heading});
      return true;
    }
    Object.assign(c.lastWet,{x:r.x,s:r.s,heading:r.heading});
    return !!wall;
  }
  const gates=course.circuit.gates;
  const gateM=gates.map((g,i)=>g.routeM??(i===gates.length-1?distance:routeM('main',project(main,g.x,g.s).m)));
  function crossWetControl(r,oldX,oldS,event) {
    const c=r.atlasCursor,g=c.wetNext;
    if(!g || r.airborne || r.rootRescue || r.surface!=='water' || (r.speed===0 && !r.reverseSpeed) ||
       gateM[r.loop.index]<=cut.forkM)return false;
    const a=(oldX-g.x)*g.nx+(oldS-g.s)*g.ns,b=(r.x-g.x)*g.nx+(r.s-g.s)*g.ns;
    if(!(a<=0 && b>=0 && b>a))return false;
    const f=-a/(b-a),x=oldX+(r.x-oldX)*f,s=oldS+(r.s-oldS)*f;
    const across=(x-g.x)*g.ns-(s-g.s)*g.nx;
    const angle=r.heading-Math.atan2(g.nx,g.ns);
    const beam=.72*Math.abs(Math.cos(angle))+1.6*Math.abs(Math.sin(angle));
    if(Math.abs(across)+beam>g.width/2 || !fits(x,s,r.heading)) {
      if(!c.wetMissed)event('wet-branch-miss',r,{index:c.wetCheckIndex,stationM:g.routeM});
      c.wetMissed=true;return false;
    }
    c.wetMissed=false;
    const index=c.wetCheckIndex++;
    c.wetNext=wetPlanes[c.wetCheckIndex]??null;
    event(c.wetNext?'wet-branch-check':'wet-branch-rejoin',r,{index,stationM:g.routeM,x,s});
    if(c.wetNext)return false;
    const end=pathM('main',cut.rejoinM),p=project(main,r.x,r.s,Math.max(0,end-32),Math.min(main.length,end+32));
    Object.assign(c,{usedShortcut:true,branch:'main',segmentIndex:p.i,routeM:routeM('main',p.m),lateralM:p.lateral});
    return true;
  }
  function score(r,oldX,oldS,time,dt,event) {
    const c=r.atlasCursor,previousRaceM=c.raceM,lap=r.loop;
    updatePosition(r);
    const rejoined=wetCut && c.branch==='shortcut' && crossWetControl(r,oldX,oldS,event);
    const station=c.routeM;
    // A finite finish plane may intersect distant legs. Only accept the plane
    // at its measured place in the ordered route, after its required launches.
    // A fast launch can cross the next gate while descending on the far
    // side. Keep its actual swept pose and time until that landing is known.
    if(!r.airborne && c.pendingGates.length) {
      for(const hit of c.pendingGates) if(c.clearedConnectors.includes(hit.id))
        checkGate(r,hit.oldX,hit.oldS,course.circuit,hit.time,dt,event,hit);
      c.pendingGates=[];
    }
    const cutComplete=rejoined || (!wetCut && c.branch==='shortcut' && connectors.every(d=>
      d.branch!=='shortcut' || c.clearedConnectors.includes(d.id)));
    if(cutComplete) while(lap.index<gates.length-1 && gateM[lap.index]>cut.forkM && gateM[lap.index]<(rejoined?cut.rejoinM:cut.rejoinM-.25)
        && (rejoined || station>=gateM[lap.index])) {
      lap.lastGate=lap.next;lap.passed++;lap.next=gates[++lap.index];
      if(rejoined)lap.missed=false;
      event('circuit-gate',r,{gate:lap.lastGate.name,lap:lap.lap,branch:'shortcut'});
    }
    const index=lap.index+c.pendingGates.length;
    if(index<gates.length && !r.finished && !(wetCut && c.branch==='shortcut' && gateM[index]>cut.forkM)) {
      const gm=gateM[index],g=gates[index];
      const needed=connectors.filter(d=>d.branch==='main' && d.required &&
        d.entryM<gm && !c.clearedConnectors.includes(d.id) &&
        !(c.usedShortcut && d.entryM>cut.forkM && d.entryM<cut.rejoinM));
      if(Math.abs(station-gm)<=Math.max(8,Math.min(65,g.width))) {
        if(!needed.length && index===lap.index) checkGate(r,oldX,oldS,course.circuit,time,dt,event);
        else if(r.airborne && needed.length===1 && needed[0].id===c.flightId) {
          const before=(oldX-g.x)*g.nx+(oldS-g.s)*g.ns,after=(r.x-g.x)*g.nx+(r.s-g.s)*g.ns;
          if(before<=0 && after>=0 && after>before) {
            const t=-before/(after-before);
            const across=(oldX+(r.x-oldX)*t-g.x)*g.ns-(oldS+(r.s-oldS)*t-g.s)*g.nx;
            if(Math.abs(across)<=g.width/2-.4)c.pendingGates.push({id:c.flightId,oldX,oldS,x:r.x,s:r.s,time});
          }
        }
      }
    }
    if(lap.lap!==c.lap) {
      c.lap=lap.lap;c.routeM=0;c.segmentIndex=0;c.branch='main';c.clearedConnectors=[];c.usedShortcut=false;
      if(wetCut)Object.assign(c,{wetCheckIndex:0,wetNext:null,wetMissed:false});
    }
    if(r.finished)c.routeM=distance;
    c.raceM=(c.lap-1)*distance+c.routeM;
    const limit=c.wetNext && gateM[lap.index]>cut.forkM ? c.wetNext.routeM : gateM[lap.index];
    const earned=c.branch==='shortcut' && !wetCut ? c.routeM : Math.min(c.routeM,limit);
    if(!r.finished)c.raceM=(c.lap-1)*distance+earned;
    lap.progress=r.finished?1:Math.min(.999999,c.raceM/(distance*laps));
    for(const split of atlas.splitM??[]) {
      const m=typeof split==='number'?split:split.m??split.stationM;
      const total=(c.lap-1)*distance+m;
      if(previousRaceM<total && c.raceM>=total && !c.splitTimes.some(v=>v.lap===c.lap && v.stationM===m)){
        const at=time-dt+dt*clamp((total-previousRaceM)/(c.raceM-previousRaceM),0,1);
        c.splitTimes.push({lap:c.lap,stationM:m,time:at});
        event('atlas-split',r,{stationM:m,split:at,lap:c.lap});
      }
    }
    lap.distance=r.finished?0:Math.hypot(lap.next.x-r.x,lap.next.s-r.s);
  }
  function pilot(r) {
    const c=r.atlasCursor;
    const look=clamp(5+r.speed*.13,6,17);
    let target=sample(c.routeM+look,c.branch);
    let far=sample(c.routeM+look+20,c.branch);
    if(c.wetNext && c.wetCheckIndex===wetPlanes.length-1){
      if(c.routeM+look>=cut.rejoinM)target=sample(c.routeM+look);
      if(c.routeM+look+20>=cut.rejoinM)far=sample(c.routeM+look+20);
    }
    if(c.routeM+look>=distance && c.branch==='main') {
      const end=sample(distance);
      target={x:end.x+6*Math.sin(end.heading),s:end.s+6*Math.cos(end.heading)};
    }
    for(const d of connectors) {
      if(d.branch!==c.branch || c.clearedConnectors.includes(d.id))continue;
      const q=local(d,r.x,r.s);
      if(q.along < -55 || q.along>d.span+5 || Math.abs(q.across)>24)continue;
      target={x:d.from[0]+(q.along+look)*d.ux,s:d.from[1]+(q.along+look)*d.us};
      far={...target,heading:d.heading};
      break;
    }
    if(!r.airborne && (c.wetMissed || (r.loop.missed && c.branch==='main'))) {
      const gate=c.wetMissed?c.wetNext:r.loop.next;
      const along=(r.x-gate.x)*gate.nx+(r.s-gate.s)*gate.ns;
      const across=(r.x-gate.x)*gate.ns-(r.s-gate.s)*gate.nx;
      const behind=along>0 || Math.abs(across)>gate.width*.39;
      const aim=behind?-9:5;
      target={x:gate.x+gate.nx*aim,s:gate.s+gate.ns*aim};
      far={heading:Math.atan2(gate.nx,gate.ns)};
    }
    const heading=Math.atan2(target.x-r.x,target.s-r.s);
    const delta=angleDifference(heading,r.heading);
    const bend=Math.max(Math.abs(delta),Math.abs(angleDifference(far.heading,heading)));
    return {steer:clamp(delta*2.8,-1,1),carve:Math.abs(delta)>.29,
      pace:clamp((c.waterType==='FRESH'?78:85)-40*bend,19,c.waterType==='FRESH'?78:85)};
  }
  return {wakeFootprint:createWakeFootprint(wetAt,nearbyEdges,tile),sample,wetAt,spanAt,fits,init,contain,score,pilot,connectors,decks,docks,setDressing,local,locateOnConnector,retryPose,rampWall};
}
