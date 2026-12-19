// Generate instrumented copies for local profiling only. Leave normal entry,
// simulation, renderer, adaptive resolution and effects settings untouched.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
const name=process.argv[2];
if(name && !/^r\d+(-[a-z]+)?$/.test(name))throw Error('Expected round name, e.g. r173-before');
const dir=name?'scripts/probe-'+name:'scripts';
if(name)mkdirSync(dir);
const read=path=>readFileSync(path,'utf8');
const write=(file,src)=>writeFileSync(dir+'/'+file,src,{flag:'wx'});
const relative=src=>src.replaceAll('../data/','/data/').replace(/(from\s*|import\(\s*)(['"])\.\.\//g,'$1$2/')
  .replace(/(from\s*|import\(\s*)(['"])\.\//g,'$1$2/app/');
const world=relative(read('app/world.js')).replace('function advanceChunk(chunk,deadline) {',
  'function advanceChunk(chunk,deadline) { const at=performance.now();try{')
  .replace('} while(performance.now()<deadline);','} while(performance.now()<deadline); }finally{window.raceProfile?.stream(performance.now()-at)}');
if(!world.includes('window.raceProfile?.stream('))throw Error('Missing stream interval');
write('profile-world.js',world);
let entry=relative(read('app/ride.js')).replace('from \'/app/world.js\'','from \'./profile-world.js\'');
if(!entry.includes("from './profile-world.js'"))throw Error('Missing world probe');
// Keep boot and wake work visible independently of frame averages.
entry=entry.replace("const boot=window.rideBoot;", `const boot=window.rideBoot;
const stamps=window.bootStamps=[];
const stampBoot=name=>stamps.push([name,performance.now()]);
const step=boot.step;
boot.step=(name,message)=>{stampBoot(name);step(name,message)};
`);
for(const anchor of ['const updateDemoMarks=', 'const official = createRaceOfficial','render(performance.now());','if(live)boot.grid()']){
  entry=entry.replace(anchor,'stampBoot('+JSON.stringify(anchor)+');'+anchor);
}
for(const [anchor,insert] of [
  ["    scene.userData.raceWakeSurface?.update(st,options.lowEffects);", "    const began=performance.now();\n    scene.userData.raceWakeSurface?.update(st,options.lowEffects);\n    probe.wake(performance.now()-began);"],
  ['  function render(ms) {','  const probe=window.raceProfile=profile(renderer,scene);\n  function render(ms) {\n    probe.begin(phase);'],
  ['    if(updateDemoMarks)',"    probe.split('simulation');\n    if(updateDemoMarks)"],
  ['      world.update(st.waveTime',"      probe.split('actors');\n      world.update(st.waveTime"],
  ['    renderer.render(scene, finishPhoto',"    probe.split('world');\n    renderer.render(scene, finishPhoto"],
  ['    if(pointLane)',"    probe.split('main');\n    if(pointLane)"],
  ['    frames++;',"    probe.end();\n    frames++;"]
]){
  if(!entry.includes(anchor))throw Error(anchor);
  entry=entry.replace(anchor,insert);
}
write('profile-entry.js',"import {profile} from '/scripts/profile-frame.js';\n"+entry);
write('ride.html',read('ride.html').replace('<head>','<head><base href="/">')
  .replace(/src="app\/ride.js[^"]*"/,'src="'+dir+'/profile-entry.js"'));
