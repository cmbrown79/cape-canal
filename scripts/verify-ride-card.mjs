// Exercise the actual entry document, without loading the external game.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const html=readFileSync('ride.html','utf8');
const shell=html.slice(0,html.indexOf('<link rel="stylesheet"'));
assert.match(shell,/id="studio-mark"/,'Missing first-paint lockup');
assert.match(shell,/data:font\/otf;base64,/);
assert.match(shell,/data:font\/ttf;base64,/);
assert.match(shell,/data:image\/png;base64,/);
assert.doesNotMatch(shell,/<(?:img|script)[^>]*\ssrc="(?!data:)/);
assert.doesNotMatch(shell,/<canvas|requestAnimationFrame/);
const script=shell.match(/<script>\s*\/\/ This must run[\s\S]*?<\/script>/)[0].slice(8,-9);
function start(){
  const title={},status={},retry={focus(){this.focused=true}},panel={
    dataset:{fill:shell.match(/id="ride-boot" data-fill="(\d+)"/)?.[1]},querySelector:()=>title,setAttribute(name,value){this[name]=value}
  };
  let alarm;
  const nodes={'ride-boot':panel,'retry-ride':retry,'return-dock':{},'render-status':status};
  const document={documentElement:{dataset:{build:'test'}},getElementById:id=>nodes[id],
    querySelectorAll:()=>[],addEventListener(){}};
  const window={addEventListener(){}};
  runInNewContext(script,{document,window,location:{href:'http://localhost/ride.html?course=eureka-demo'},
    setTimeout:fn=>{alarm=fn},clearTimeout(){alarm=null},URL,console});
  return {boot:window.rideBoot,panel,title,status,retry,expire:()=>alarm?.()};
}
const {boot,panel,expire}=start();
let prior=Number(panel.dataset.fill);
assert.equal(prior,0);
for(const name of ['course data','lots','graphics','water and banks','riders','first frame']){
  boot.step(name,name);
  const next=Number(panel.dataset.fill);
  assert(next>=prior && next<100 && (name==='graphics'||next>prior),name);
  prior=next;
}
boot.grid();
assert.equal(panel.dataset.fill,'100');
boot.ready();
expire();
assert(panel.hidden && !boot.failed);
const stall=start();
stall.boot.step('course data','Opening Eureka Run…');
const frozen=stall.panel.dataset.fill;
stall.expire();
stall.boot.step('first frame','Drawing');
stall.boot.grid();
stall.boot.ready();
assert.equal(stall.panel.dataset.fill,frozen);
assert.equal(stall.title.textContent,'The ride stopped');
assert(stall.retry.focused && !stall.panel.hidden && stall.retry.href.searchParams.get('course')==='eureka-demo');
assert(stall.retry.href.searchParams.has('retry'));
console.log('Inline card, monotone milestones, handoff and stalled retry passed');
