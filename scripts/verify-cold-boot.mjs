// Validate the dock and ride evidence captured with ride-boot-proof.js.
// Only the instrumented Chromium profile is asserted here.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const dir=process.argv[2],prefix=process.argv[3]||'boot';
assert(dir,'Usage: node scripts/verify-cold-boot.mjs <round directory>');
const build=readFileSync('ride.html','utf8').match(/data-build="(\w+)"/)[1];
for(const profile of ['phone','desktop']){
  const r=JSON.parse(readFileSync(dir+'/'+prefix+'-'+profile+'.json'));
  const mobile=profile==='phone';
  assert.equal(r.build,build);
  assert.equal(r.fail,'');
  assert.deepEqual(r.errors,[]);
  assert.equal(r.lost,false);
  assert(r.frames>10);
  assert.equal(r.pages.length,2);
  const [dock,ride]=r.pages,url=new URL(ride.href);
  assert.equal(new URL(dock.href).pathname,'/');
  assert.equal(url.pathname,'/ride.html');
  assert.equal(url.searchParams.get('course'),'eureka-demo');
  assert.equal(url.searchParams.get('build'),build);
  assert.equal(r.picker[2],ride.href);
  assert.equal(ride.visibleGrid,'GRID OPEN');
  assert.equal(ride.ready,'ride');
  assert.equal(dock.ready,'dock');
  assert.equal(r.limitMiB,mobile?128:0);
  assert.equal(/iPhone.*Mobile.*Safari/.test(r.ua),mobile);
  for(const page of r.pages){
    assert.deepEqual(page.size,mobile?[390,844,3]:[1280,633,1]);
    assert(page.draws>0 && page.peak>0 && !page.loss);
    assert.equal(page.reads+page.canvasReads,0);
    if(mobile)assert(page.peak<=r.limitMiB*1048576);
  }
  const time=key=>ride.checkpoints.find(row=>row[0]===key)?.[1];
  assert(ride.lots>0 && ride.lots<time('first draw') && time('first draw')<=time('GRID OPEN') && time('GRID OPEN')<=time('ride'));
  if(mobile)assert(/Enable tilt\?[\s\S]*Yes[\s\S]*No/.test(r.text));
  console.log(profile,build,'GRID OPEN',time('GRID OPEN'),'ms, ride estimate',ride.peak,'bytes');
}
