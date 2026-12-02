// Fixed-step approaches using only steer, throttle and brake from the production grid.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {createRace,FIXED_STEP} from '../app/race.js';
import {createAtlasNavigation} from '../app/atlas-navigation.js';
import {angleDifference} from '../app/loop.js';
import {wedgeHeight} from '../app/ramp-ride.js';
const root=s=>new URL('../'+s,import.meta.url),out=s=>root('cook/captures/r31/atlas/'+s);
const [stage='check',...requested]=process.argv.slice(2);
const scenarios={
  'bikini-late':{id:'bikini',late:true,finish:true},'garden-port':{id:'gator-endurance',side:-1},
  'garden-starboard':{id:'gator-endurance',side:1},'garden-edge':{id:'gator-endurance',edge:true},
  'garden-outside':{id:'gator-endurance',outside:true},'garden-crawl':{id:'gator-endurance',slow:true},
  'gator-retries':{id:'gator-endurance',slow:true,all:true},'bikini-crawl':{id:'bikini',slow:true},
  'gator-port':{id:'gator-endurance',side:-1,all:true},'gator-starboard':{id:'gator-endurance',side:1,all:true},
  'weir9-high-starboard':{id:'gator-endurance',side:1,all:true,high:true}
};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const round=v=>+v.toFixed(3)||0;
function run(name,settings){
  const bytes=readFileSync(root('data/rides/'+settings.id+'.json')),course=JSON.parse(bytes);
  const race=createRace(course,'cafecito'),r=race.state,nav=createAtlasNavigation(course);
  race.idle(3);
  let d=nav.connectors[0],i=0,attempts=0,index=0,lastNear,takeover=false,inputs={},lastKeys;
  let everOver=false,wasOver=false,blocked=0,lastSurface='',dry=0;
  const events=[],contacts=[],samples=[],edges=[];
  const completed=new Set();
  let rejoin=null,launchGates=0,sideHit=null;
  const limit=(settings.all||settings.finish?560:50)*120;
  for(let tick=1;tick<=limit;tick++){
    const loc=nav.local(d,r.x,r.s),m=r.atlasCursor.routeM,cut=course.atlas.shortcut;
    if(!takeover){
      if(cut)takeover=m>=(settings.late?196:cut.forkM-8);
      else takeover=m>d.entryM-96;
    }
    const near=!completed.has(d.id) && takeover && loc.along>=-125 && loc.along<d.span+60;
    if((tick-1)%8===0){
      let {steer,pace}=nav.pilot(r);
      if(near){
        const look=clamp(5+.13*r.speed,6,16);
        const ahead=loc.along+look;
        let offset=0;
        // A taller crossing has less low flank. Turn in earlier to meet its toe.
        const lead=settings.high?0:Math.max(0,d.profile.height-4)*.55;
        if(settings.side)offset=settings.side*clamp(d.width/2-2.9-lead-ahead*.30,-3,14);
        if(settings.edge)offset=d.width/2-.35;
        if(settings.outside)offset=d.width/2+4;
        const x=d.from[0]+d.ux*ahead+d.us*offset,s=d.from[1]+d.us*ahead-d.ux*offset;
        steer=clamp(angleDifference(Math.atan2(x-r.x,s-r.s),r.heading)*2.8,-1,1);
        pace=settings.slow && !attempts?14:72;
      }
      inputs={steer:Math.round(steer*20)/20,throttle:Number(r.speed<=pace+1),brake:round(clamp((r.speed-pace-1)/5,0,1))};
      if(settings.slow && attempts){inputs.throttle=1;inputs.brake=0;}
      const key=JSON.stringify(inputs);
      if(key!==lastKeys){edges.push([tick,inputs.steer,inputs.throttle,inputs.brake]);lastKeys=key;}
    }
    race.step(FIXED_STEP,inputs);
    const p=nav.local(d,r.x,r.s),over=p.along>=-d.deckLength && p.along<=0 && Math.abs(p.across)<=d.width/2;
    const data=()=>({tick,t:round(r.time),deck:d.id,branch:r.atlasCursor.branch,surface:r.surface,along:round(p.along),across:round(p.across),
      yawDeg:round(angleDifference(r.heading,d.heading)*180/Math.PI),mph:round(r.speed),y:round(r.y),gates:r.loop.passed});
    if(near && settings.high && d.id==='gator-crossing-4' && p.across>d.width/2 && p.along<0 && !sideHit){
      const yaw=r.heading-d.heading,sn=Math.sin(yaw),cs=Math.cos(yaw);
      const bow=-Math.sign(sn)*1.6,chine=-Math.sign(cs)*.72;
      const across=p.across+bow*sn+chine*cs,along=p.along+bow*cs-chine*sn;
      if(Math.abs(across-d.width/2)<.0001 && along>=-d.deckLength && along<=0){
        sideHit={...data(),cornerAlong:round(along),cornerAcross:round(across),toeToCornerM:round(along+d.deckLength),
          faceHeightM:round(wedgeHeight(d.profile,along,across)),mountLimitM:round(Math.max(0,r.y)+.72)};
      }
    }
    if(near){
      if(over && !wasOver)contacts.push({kind:'inside-footprint',...data()});
      if(r.surface==='ramp' && lastSurface!=='ramp')contacts.push({kind:'deck-support',...data()});
      if(over && r.surface!=='ramp' && r.speed<1)blocked++;
      if((tick%8===0 || r.surface!==lastSurface) && (everOver||p.along> -20))samples.push([tick,round(p.along),round(p.across),round(r.y),round(r.speed),r.surface,r.atlasCursor.branch,r.loop.passed]);
      if(over)everOver=true;
      if(!r.airborne && r.surface!=='ramp' && !nav.fits(r.x,r.s,r.heading))dry++;
      lastNear=data();
    }
    wasOver=over;lastSurface=r.surface;
    for(;index<r.events.length;index++){
      const e=r.events[index];if(e.actor!=='player')continue;
      if(['launch','recovery','landing'].includes(e.kind)){events.push({kind:e.kind,result:e.result,...data()});}
      if(e.kind==='launch')launchGates=r.loop.passed;
      if(e.kind==='landing' && e.result==='short'){
        attempts++;
        assert.equal(r.loop.passed,launchGates);assert.ok(!r.atlasCursor.clearedConnectors.includes(d.id));
      }
    }
    if(!rejoin && r.atlasCursor.usedShortcut)rejoin={tick,gates:r.loop.passed,station:r.atlasCursor.routeM};
    if(r.atlasCursor.clearedConnectors.includes(d.id) && !completed.has(d.id)){
      completed.add(d.id);
      if(settings.all && ++i<nav.connectors.length){
        d=nav.connectors[i];attempts=0;takeover=false;everOver=false;wasOver=false;
      }else if(!settings.finish)break;
    }
    if(settings.high && d.id==='gator-crossing-4' && near && p.along> -4 && r.speed<.01)break;
    if(blocked>3*120 || attempts>=5 || r.finished)break;
  }
  const result={course:course.id,sha:createHash('sha256').update(bytes).digest('hex'),name,
    contacts,events,lastNear,blockedSeconds:round(blocked/120),cleared:[...completed],dry,rejoin,
    finished:r.finished,finishTime:r.finishTime,gates:r.loop.passed,sideHit};
  if(stage!=='check'){
    writeFileSync(out(stage+'-'+name+'.json'),JSON.stringify(result,null,2)+'\n');
    writeFileSync(out(stage+'-'+name+'.trace.json.gz'),gzipSync(JSON.stringify({sampleColumns:['tick','along','across','height','mph','surface','branch','gates'],
      inputColumns:['tick','steer','throttle','brake'],samples,edges})));
  }
  console.log(name,JSON.stringify({inside:contacts[0],mount:contacts.find(c=>c.kind==='deck-support'),landings:events.filter(e=>e.kind==='landing').map(e=>[e.deck,e.result,e.mph]),end:lastNear,cleared:result.cleared.length}));
  if(stage!=='before'){
    assert.equal(dry,0);
    if(settings.high){
      assert.equal(d.id,'gator-crossing-4');assert.equal(completed.size,4);
      assert.ok(lastNear.along<0 && lastNear.across>d.width/2);
      assert.ok(sideHit && sideHit.faceHeightM>sideHit.mountLimitM,'first actual corner contact must be above boarding height');
      assert.ok(!events.some(e=>e.deck===d.id && e.kind==='launch'));
    }else if(settings.outside){assert.equal(events.filter(e=>e.kind==='launch').length,0);assert.equal(result.cleared.length,0);}
    else {
      assert.equal(result.cleared.length,settings.all?nav.connectors.length:1,name);
      for(const deck of completed){
        const outcomes=events.filter(e=>e.deck===deck && e.kind==='landing').map(e=>e.result);
        assert.deepEqual(outcomes,settings.slow?['short','clean']:['clean'],deck);
      }
    }
    if(settings.finish){assert.ok(rejoin);assert.ok(r.finished);assert.equal(r.loop.passed,course.circuit.gates.length*course.atlas.laps);}
  }
}
for(const name of requested.length?requested:Object.keys(scenarios))run(name,scenarios[name]);
