import {readFileSync} from 'node:fs';
import {createAtlasNavigation} from '../app/atlas-navigation.js';
import assert from 'node:assert/strict';
import {decorateEurekaDemo} from '../app/eureka-encounters.js';
import demo from '../data/rides/eureka-demo.json' with {type:'json'};
import {drawLots,frontageIndex,patchAt,keepPlant} from '../app/lot-fronts.js';
import {residentialFront} from '../app/residential-front.js';
const {demoLots:{lots,buildings},residentialSolids,raceDressing}=decorateEurekaDemo(demo);
assert.equal(lots.length,1211);
const ids=new Set(buildings.map(h=>h.parcel));
assert.equal(ids.size,649);
assert.equal(new Set(lots.map(l=>l.id)).size,lots.length);

// Replay the county join independently. Check both directions: every house
// has its source outline and every matching outline on a surveyed lot appears.
const root=new URL('../gis/shore-surveys/demo/',import.meta.url);
const round=n=>Math.round(n*100)/100;
const {origin,projection:p}=demo;
function project([lon,lat]){
  const e=(lon-origin.lon)*p.metresPerDegreeLon,n=(lat-origin.lat)*p.metresPerDegreeLat;
  return [round(e*p.rightEN[0]+n*p.rightEN[1]),round(-e*p.forwardEN[0]-n*p.forwardEN[1])];
}
function* polygons(layer){
  const seen=new Map();
  for(const tile of ['','cap/','link/','north/','south/']){
    const data=JSON.parse(readFileSync(new URL(tile+layer+'.geojson',root)));
    assert(!data.exceededTransferLimit&&!data.properties?.exceededTransferLimit);
    for(const f of data.features){
      if(seen.has(f.id)){
        assert.deepEqual(f,seen.get(f.id));
        continue;
      }
      seen.set(f.id,f);
      const {coordinates,type}=f.geometry;
      for(const rings of type==='Polygon'?[coordinates]:coordinates){
        yield [f.id,rings.map(r=>r.map(project)),f.properties];
      }
    }
  }
}
function inside(x,z,ring){
  let odd=false;
  for(let i=1;i<ring.length;i++){
    const [a,b]=ring[i-1],[c,d]=ring[i];
    if((b>z)!==(d>z)&&x<a+(c-a)*(z-b)/(d-b))odd=!odd;
  }
  return odd;
}
const parcels=new Map([...polygons('parcels')].map(([id,rings,props])=>[id,{rings,props}]));
const matched=[];
for(const lot of lots){
  const {props}=parcels.get(lot.id);
  assert.ok(props.LANDUSEDES.includes('RESIDENTIAL'));
  assert.equal(lot.wall,props.SEAWALL==='Y');
  assert.equal(lot.recordedDock,props.BOATDOCK==='Y');
  assert.equal(lot.stories,props.MAXSTORIES||1);
}
for(const [, [outer]] of polygons('footprints')){
  const ring=outer.slice(0,-1);
  const [x,z]=[0,1].map(axis=>round(ring.reduce((s,q)=>s+q[axis],0)/ring.length));
  for(const {id,bounds:[w,n,e,b]} of lots){
    if(x<w||x>e||z<n||z>b)continue;
    const [shell,...holes]=parcels.get(id).rings;
    if(inside(x,z,shell)&&!holes.some(h=>inside(x,z,h)))matched.push(JSON.stringify([id,ring]));
  }
}
assert.deepEqual(matched.sort(),buildings.map(h=>JSON.stringify([h.parcel,h.footprint])).sort());
const ties=JSON.parse(readFileSync(new URL('bank-ties.json',root))).ties;
for(const [id,tie] of Object.entries(ties)){
  const lot=lots.find(l=>l.id===+id);
  assert.ok(lot?.front);
  assert.deepEqual([...lot.toe,lot.edge],tie);
}

for(const lot of lots){
  assert.equal(ids.has(lot.id),lot.state==='built');
  if(lot.deck)assert.ok(lot.front&&ids.has(lot.id));
}
const blocks=[];
drawLots((...args)=>blocks.push(args),lots,()=>true,()=>1);
for(const [kind,x,y,z,w,h,d,yaw,color] of blocks){
  assert([x,y,z,w,h,d,yaw].every(Number.isFinite));
  if(kind==='block')assert(Math.abs(yaw)<=Math.PI*2 && Number.isInteger(color),
    'Missing tint or invalid block rotation at '+[x,z]);
}
const nav=createAtlasNavigation(demo),docks=new Set(residentialSolids.map(o=>o.fixtureId));
assert.equal(docks.size,19);
assert.equal(residentialSolids.length,20);
for(const id of [548617,548693,549575,88603])assert(docks.has('lot-'+id));
for(const o of residentialSolids)assert.ok(nav.wetAt(o.x,o.s),o.id+' dry');
const {deck,head}=lots.find(l=>l.id===548617);
assert(head.width>deck.width && Math.abs(head.s-head.length/2-deck.s-deck.length/2)<1e-7);
for(const o of residentialSolids)
  assert.ok(blocks.some(([key,x,y,z,w,h,l])=>key==='block'&&x===o.x&&z===-o.s&&w===o.width&&l===o.length));
assert.ok(!raceDressing.objects.some(o=>['lift','skiff'].includes(o.feature)));
const first=lots.filter(l=>l.front);
const index=frontageIndex(lots);
let wallSegments=0;
for(const l of first){
  assert.equal(index.at(l.x,-l.s),l);
  assert.match(l.surface,/^[bgts]{36}$/);
  assert.match(l.fringe,/^[0123]{12}$/);
  assert.match(patchAt(l,l.x,-l.s),/^[bgts]$/);
  if(l.wall){
    const [x,s,nx,ns]=l.toe;
    assert(!keepPlant(l,'oak',x+l.edge*nx,-s-l.edge*ns));
    if(!ties[l.id]){
      assert.ok(l.wallEdges?.length,'No surveyed edge for '+l.id);
      const [outer]=parcels.get(l.id).rings;
      for(const [a,b,c,d] of l.wallEdges){
        assert(outer.some(([x,z],i)=>x===a&&z===-b&&outer[i+1]?.[0]===c&&outer[i+1][1]===-d));
        const h=Math.hypot(c-a,d-b),u=(a+c)/2,v=(b+d)/2,dx=(b-d)/h,ds=(c-a)/h;
        assert.notEqual(!!nav.wetAt(u+dx,v+ds),!!nav.wetAt(u-dx,v-ds),'Wall off bank '+l.id);
        wallSegments++;
      }
    }
  }
}
assert.equal(wallSegments,174);
assert.deepEqual(['built','vacant','construction'].map(s=>first.filter(l=>l.state===s).length),[133,331,18]);
assert.equal(first.filter(l=>l.wall).length,135);
assert(!first.find(l=>l.id===273032).deck,'Do not assume a pier under canopy');
let arms=0;
for(const house of buildings.filter(h=>h.front)){
  assert([0,1,2,3].includes(house.roofTone));
  const lot=first.find(l=>l.id===house.parcel);
  const [, ,nx,ns]=lot.toe;
  const facade=[];
  if(Math.abs(ns)>.7)arms++;
  residentialFront((...a)=>facade.push(a),house,0,false,()=>2.4,[],lot);
  const glass=facade.find(a=>a[8]===0x413e3b);
  // The Jasper mouth's curved screen is surveyed in sub-metre chords.
  // No straight pane fits those edges. Do not straighten its footprint.
  if(!glass&&lot.id===541294){
    assert(house.footprint.length>60);
    continue;
  }
  assert(glass,'Missing waterfront opening '+lot.id);
  const yaw=glass[7];
  assert(-nx*Math.sin(yaw)+ns*Math.cos(yaw)>.64,'Wrong water-facing wall '+lot.id);
}
assert.equal(arms,75);
console.log(ids.size,'footprint-matched lots of',lots.length,'residential parcels,',first.length,'waterfront,',docks.size,'docks with',residentialSolids.length,'matching solids.');
