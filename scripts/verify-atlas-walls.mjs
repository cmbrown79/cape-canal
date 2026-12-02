// Separate grid rides (production inputs) from geometric sweeps of the inaccessible aft face.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createAtlasNavigation} from '../app/atlas-navigation.js';
import {createRace,FIXED_STEP} from '../app/race.js';
import {wedgeHeight} from '../app/ramp-ride.js';

const root=new URL('../',import.meta.url),archive='data/replays/atlas/';
const json=p=>JSON.parse(readFileSync(new URL(p,root)));
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const wrapped=a=>Math.atan2(Math.sin(a),Math.cos(a));
const world=(d,along,across)=>({x:d.from[0]+d.ux*along+d.us*across,s:d.from[1]+d.us*along-d.ux*across});
// Independent static four-axis overlap, in the frame of the visible deck.
function hullPenetration(d,l,heading){
  const yaw=heading-d.heading,c=Math.cos(yaw),s=Math.sin(yaw);
  const along=l.along+d.deckLength/2,across=l.across;
  return Math.max(0,Math.min(...[[1,0],[0,1],[c,s],[-s,c]].map(([a,b])=>
    d.deckLength/2*Math.abs(a)+d.width/2*Math.abs(b)+1.6*Math.abs(a*c+b*s)+.72*Math.abs(b*c-a*s)-Math.abs(a*along+b*across))));
}
const report={rides:[],sweeps:[]};
for(const id of ['bikini','gator-endurance']){
  const course=json('data/rides/'+id+'.json'),nav=createAtlasNavigation(course),first=nav.connectors[0];
  const file=id==='bikini'?'bikini-cut':'gator-endurance-main';
  const source=archive+file+'.trace.json.gz';
  const tape=JSON.parse(gunzipSync(readFileSync(new URL(source,root))));
  for(const style of ['square','glancing']){
    const race=createRace(course,tape.rider),p=race.state,d=first,side=d.width/2+5;
    race.idle(tape.preGridIdle);
    let phase='archive',input={},edge=0,hit=null,release=null,end=null,secondHit=null,tangentM=0;
    let penetrationTicks=0,maxHullPenetrationM=0,launches=0,wallEvents=0,lastEvent=0;
    const path=[];
    for(let tick=1;tick<=4500;tick++){
      const q=nav.local(d,p.x,p.s);
      if(phase==='archive' && q.along> -83)phase='stage';
      if(phase==='archive'){
        if(tape.inputs[edge]?.[0]===tick){
          const row=tape.inputs[edge++];input=Object.fromEntries(tape.inputColumns.slice(1).map((k,i)=>[k,row[i+1]]));
        }
      } else {
        const stage=phase==='stage'||phase==='brake';
        // The diagonal line intersects the upper half, with room to slide toward the high end.
        const target=stage?world(d,-6,side):world(d,style==='square'?-6:1,-side);
        const error=wrapped(Math.atan2(target.x-p.x,target.s-p.s)-p.heading);
        const range=Math.hypot(target.x-p.x,target.s-p.s);
        if(phase==='stage'&&range<1.1)phase='brake';
        const pace=Math.min(19,4+range*.6);
        input={throttle:p.speed<pace,brake:p.speed>pace+1?.78:0,steer:clamp(error*2.7,-.93,.93)};
        if(phase==='brake'){input={brake:1};if(p.speed<.02)phase='pivot';}
        else if(phase==='pivot'){
          input={brake:1,throttle:1,steer:Math.sign(error)};
          if(Math.abs(error)<.035)phase='cross';
        }
        if(phase==='cross' && hit && tick-hit.tick>=(style==='square'?90:150)){
          phase='reverse';release={tick,...q};
        }
        if(phase==='reverse')input={brake:1,reverse:1};
        input.reverse=input.brake||0;
      }
      race.step(FIXED_STEP,input);
      const l=nav.local(d,p.x,p.s);
      if(phase==='cross'||phase==='reverse'||phase==='reapproach'){
        assert.ok(nav.fits(p.x,p.s,p.heading));
        if(l.along> -8)maxHullPenetrationM=Math.max(maxHullPenetrationM,hullPenetration(d,l,p.heading));
        if(tick%6===0)path.push([tick,l.along,l.across,p.y,p.speed,p.reverseSpeed,p.heading]);
        const inside=l.along>-d.deckLength && l.along<0 && Math.abs(l.across)<d.width/2;
        if(inside && !p.airborne && p.surface!=='ramp' && wedgeHeight(d.profile,l.along,l.across)-p.y>.3)penetrationTicks++;
        for(;lastEvent<p.events.length;lastEvent++){
          const e=p.events[lastEvent];
          if(e.actor!=='player')continue;
          if(e.kind==='launch')launches++;
          if(e.kind==='glance'&&e.obstacle==='ramp'&&e.time>=(p.time-FIXED_STEP-.00001)){
            assert.equal(e.objectId,d.id);
            wallEvents++;
            hit??={tick,...l,obstacle:e.obstacle,objectId:e.objectId,mph:p.speed,yawDeg:wrapped(p.heading-d.heading)*180/Math.PI,gates:p.loop.passed};
            if(phase==='reapproach')secondHit??=tick;
          }
        }
        if(hit&&!release)tangentM=Math.max(tangentM,Math.abs(l.along-hit.along));
        if(secondHit && tick-secondHit>=60)break;
        if(!end && release && tick-release.tick>=3*120){
          end={tick,...l,mph:p.speed,reverseMph:p.reverseSpeed,gates:p.loop.passed};
          if(style!=='square')break;
          assert.equal(wallEvents,1,'sustained pressure must emit one ramp glance');
          phase='reapproach';
        }
      }
    }
    const backingM=end&&release?end.across-release.across:0;
    report.rides.push({id,source,style,hit,release,end,secondHit,tangentM,backingM,wallEvents,penetrationTicks,maxHullPenetrationM,launches,
      sampleColumns:['tick','along','across','hullHeight','mph','reverseMph','heading'],path});
    console.log(id,style,{hit,release,end,tangentM,backingM,wallEvents,penetrationTicks,launches});
    assert.ok(hit && end && backingM>1,'reverse failed to release '+id+' '+style);
    if(style==='square'){assert.ok(secondHit>end.tick);assert.equal(wallEvents,2,'one new glance after backing away and returning');}
    assert.equal(end.gates,hit.gates);assert.equal(launches,0);assert.equal(penetrationTicks,0);
    assert.ok(maxHullPenetrationM<.00001,'hull corner crossed the tall face');
    if(style==='glancing')assert.ok(tangentM>.5,'no tangential slide');
  }
  for(const d of nav.connectors){
    // The surveyed strip immediately aft of the lip is dry. Exercise its solid
    // back directly with the same navigation sweep used on every grounded tick.
    for(const face of ['port','starboard','back']){
      const back=face==='back',sign=face==='port'?-1:1,half=d.width/2;
      const start=back?world(d,1.8,0):world(d,-3,sign*(half+1.8));
      const into=back?world(d,1.4,.12):world(d,-2.88,sign*(half+1.4));
      const heading=d.heading+(back?Math.PI:-sign*Math.PI/2);
      const pose={...into,heading,y:0};
      const contact=nav.rampWall(pose,start.x,start.s);
      assert.ok(contact,face+' '+d.id);
      assert.equal(contact.objectId,d.id);
      const loc=nav.local(d,contact.x,contact.s);
      assert.ok(Math.abs((back?loc.along:sign*loc.across-half)-1.6)<.00001);
      assert.ok(Math.abs((back?loc.across:loc.along+3)-.12)<.00001);
      assert.equal(nav.rampWall({...start,heading,y:0},contact.x,contact.s),null);
      report.sweeps.push({course:id,deck:d.id,face,hullClearance:back?loc.along:sign*loc.across-half,
        slideM:back?loc.across:loc.along+3,wetAtStart:nav.fits(start.x,start.s,heading)});
    }
  }
}
const capture=process.argv.indexOf('--capture');
if(capture>=0){
  const path=process.argv[capture+1]??'cook/captures/r31/atlas/wall-release.json';
  const destination=new URL(path,root);
  mkdirSync(new URL('.',destination),{recursive:true});
  writeFileSync(destination,JSON.stringify(report)+'\n');
}
