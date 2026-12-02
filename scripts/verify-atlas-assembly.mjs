// Audit the actual selectable course geometry, including spots between checkpoints.
import {readFileSync,writeFileSync} from 'node:fs';
import {rideCourses,selectCourse,courseURL} from '../app/commercial-courses.js';
import {createAtlasNavigation} from '../app/atlas-navigation.js';
import assert from 'node:assert/strict';
function occupiedPierSamples(st,nav){
  const pts=st.outline,xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
  let sampled=0,wet=0;
  for(let x=Math.min(...xs)+.37;x<Math.max(...xs);x++){
    for(let s=Math.min(...ys)+.37;s<Math.max(...ys);s++){
      let inside=false;
      for(let i=0,j=pts.length-1;i<pts.length;j=i++){
        const [a,b]=pts[i],[u,v]=pts[j];
        if((b>s)!==(v>s) && x<(u-a)*(s-b)/(v-b)+a)inside=!inside;
      }
      if(inside){sampled++;if(nav.wetAt(x,s))wet++;}
    }
  }
  return {name:st.name,sampled,wet};
}
const results=[];
for(const entry of rideCourses.filter(e=>e.atlas)){
  const url=courseURL('http://localhost/ride.html?shot=E4&rider=mick',entry.id,{person:{id:'euro'},variant:'greta'});
  assert.equal(selectCourse(url.searchParams.get('course')).id,entry.id);
  assert.equal(url.searchParams.get('variant'),'greta');
  assert.equal(url.searchParams.has('shot'),false);
  const course=JSON.parse(readFileSync(new URL('../data/'+entry.data+'.json',import.meta.url)));
  const atlas=course.atlas,nav=createAtlasNavigation(course);
  const faults=[];
  let open=null, tightSamples=0;
  for(let m=0;m<=atlas.distanceM;m+=1){
    const p=nav.sample(m),inAir=atlas.connectors.some(c=>{
      const dx=c.to[0]-c.from[0],ds=c.to[1]-c.from[1],span=Math.hypot(dx,ds);
      const x=p.x-c.from[0],s=p.s-c.from[1];
      const along=(x*dx+s*ds)/span,across=(x*ds-s*dx)/span;
      return along>=-4 && along<=span+4 && Math.abs(across)<=c.width/2+2;
    });
    const unsupported=!nav.wetAt(p.x,p.s) && !inAir;
    if(!inAir && !nav.fits(p.x,p.s,p.heading))tightSamples++;
    if(unsupported && open===null)open=m;
    if(!unsupported && open!==null){faults.push([open,m-1]);open=null;}
  }
  if(open!==null)faults.push([open,Math.floor(atlas.distanceM)]);
  const missingObjects=course.raceDressing.objects.filter(o=>!nav.wetAt(o.x,o.s)).map(o=>o.id);
  const occupiedBerths=atlas.structures.filter(s=>s.kind==='berth').map(s=>occupiedPierSamples(s,nav));
  const result={id:entry.id,occupiedBerths,distanceM:atlas.distanceM,unassignedDryMetres:faults,hullClearanceSamplesToReview:tightSamples,offWaterObjects:missingObjects};
  results.push(result);console.log(JSON.stringify(result));
}
if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(results,null,2)+'\n');
assert(results.every(r=>!r.unassignedDryMetres.length && !r.hullClearanceSamplesToReview && !r.offWaterObjects.length && r.occupiedBerths.every(b=>!b.wet)),'A ride has an unassigned dry line or pickup.');
