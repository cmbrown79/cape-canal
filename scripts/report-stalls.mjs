// Intervals are times between visible callbacks. The instrumented breakdown
// is a separate ride. Do not match individual frames across those two paths.
import {readFileSync} from 'node:fs';
import {basename} from 'node:path';
for(const file of process.argv.slice(2)){
  const r=JSON.parse(readFileSync(file)),profile=r.profile;
  if(profile){
    const late=profile.late;
    if(!late?.length)continue;
    console.log('### '+basename(file)+' · render callback times, diagnostic only\n');
    console.log('Window 43.5–47 s from first racing render. Times in ms. Polling is separate from body. Wake is included in actors.\n');
    console.log('| Frame | Start | Before callback | Query polling | Body | Simulation | Actors | Wake | World | Main | HUD and prep |');
    console.log('|---|---|---|---|---|---|---|---|---|---|---|');
    const duration=r=>r.gap+r.body.poll+r.body.total;
    for(const {frame,ms,gap,body:b} of late.sort((a,b)=>duration(b)-duration(a)).slice(0,5)){
      console.log('| '+[frame,ms,gap,b.poll,b.total,b.simulation,b.actors,b.wake,b.world,b.main,b.HUDandPrep].join(' | ')+' |');
    }
  }else{
    let start=r.firstCallbackMs??0,late=0,all=0,peak=0,peakAt=0;
    for(const ms of r.intervals){
      if(ms>peak){peak=ms;peakAt=start;}
      if(ms>=50){all++;if(start<46500&&start+ms>=44000)late++;}
      start+=ms;
    }
    console.log('* '+basename(file)+' had '+all+' intervals ≥50 ms, '+late+' overlapping 44–46.5 s. Peak '+peak+' ms at '+peakAt/1000+' s.');
  }
}
