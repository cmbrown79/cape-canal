import * as T from '../vendor/three.module.js';
import {localClock,query,channelAt} from './common.js';
import {makeRider,makeSki} from './cast.js';
import {morettiJobs} from './moretti-wardrobe.js';
import {attachSignature} from './signature.js';
import {dockBootPass} from './dock-boot.js';
import {firstDockDraw, warmDock} from './dock-warmup.js';
import {charter} from './charter.js';
import {makeDockPassage} from './dock-passage.js';
import {makeDeck, makeWorkingPainter, workTie} from './deck.js';
import {berthAt, dressMooredSki, frameDock, groundFeet, upperLandingHeight, makePainter, pierLighting, portraitYaw, tieFor} from './dock-art.js';
const $=s=>document.querySelector(s);
const yieldDock = () => globalThis.scheduler?.yield?.() ?? new Promise(resolve => setTimeout(resolve, 0));
const mark = (name, options) => performance.mark('dock:'+name, options);

function makeDockCast(scene, camera, canvas, lineup, landing, floor, reception) {
  const cache = new Map();
  const pins = new Map();
  let active = [];
  let figures = [];
  let portrait, ringLight;
  // The Influencer brings a point light onto the night dock. Keep the same
  // light count on the other slips so their first visit can reuse the shaders.
  const unlitRing = new T.PointLight(0, 0);
  scene.add(unlitRing);

  function pinFor(person) {
    if (pins.has(person.id)) return pins.get(person.id);
    const pin = document.createElement('button');
    pin.type = 'button';
    pin.className = 'pin';
    pin.dataset.rider = person.id;
    pin.title = person.name;
    pin.setAttribute('aria-label', 'Meet ' + person.name);
    pin.setAttribute('aria-haspopup', 'dialog');
    pin.setAttribute('aria-controls', 'card');
    const plus = document.createElement('span');
    plus.textContent = '+';
    plus.setAttribute('aria-hidden', 'true');
    pin.append(plus);
    pin.addEventListener('click', () => lineup.openCard(person.id, pin));
    $('#scene-labels').append(pin);
    pins.set(person.id, pin);
    return pin;
  }

  function actorFor({person, modelId}) {
    if (cache.has(modelId)) return cache.get(modelId);
    const figure = person.id==='moretti' ? makeRider(modelId,{wardrobe:morettiJobs['dock-greeting']}) : makeRider(modelId);
    const racer = person.role === 'racer';
    let hook;
    if (racer) {
      const {prop} = attachSignature(figure, modelId);
      // Preserve the grip pivot, the cane tip and the Charter Captain's line.
      if (!['snowbird','charter'].includes(modelId)) prop.scale.multiplyScalar(1.10);
      if (modelId === 'mick') hook = prop;
    }
    figure.traverse(mesh => {
      if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = true; }
    });
    groundFeet(figure);
    const stand = new T.Group();
    stand.add(figure);
    const ski = racer ? makeSki(modelId) : null;
    if (ski) dressMooredSki(ski, modelId);
    const head = figure.getObjectByName('Face, hair and headwear');
    head.geometry.computeBoundingBox();
    const painter = hook ? makeWorkingPainter(figure,ski,hook) : ski && makePainter(ski);
    const actor = {person, stand, figure, head, ski, painter, pin: pinFor(person)};
    cache.set(modelId, actor);
    return actor;
  }

  function positionActors(phone) {
    portrait = phone;
    for (const actor of active) {
      const {stand, figure, person, berth, ski} = actor;
      const x = phone ? berth.phoneX : berth.x, dz = phone ? berth.phoneZ : berth.z;
      const level = phone && dz < 0 ? upperLandingHeight : 0;
      stand.position.set(x, floor + level, dz);
      const portraitScale = person.role !== 'racer' ? 1.08 : dz < 0 ? 1.19 : 1.07;
      stand.scale.setScalar(phone ? portraitScale : 1.16);
      figure.rotation.y = person.id === 'couple' ? -.69 : berth.yaw;
      if (person.id === 'moretti') {
        // Present the citation on its own side of the silhouette.
        const hand = figure.getObjectByName('Hand -1');
        const presenting = phone && active[0]?.person.id === 'mick';
        hand.scale.setScalar(presenting ? 1.50 : 1);
        hand.rotation.set(presenting ? -.12 : 0, presenting ? .39 : 0, presenting ? -.18 : 0);
      }
      // Bring the founding crew into a closer two-row portrait on Slip A.
      // Offsets run along the boards so their feet stay on the two landings.
      if (phone && active[0]?.person.id === 'mick') {
        const rear = dz < 0;
        stand.scale.setScalar(rear ? 1.67 : 1.15);
        if (person.id === 'moretti') figure.rotation.y += .12;
        const across = person.id === 'snowbird' ? .26 : person.id === 'moretti' ? -.32 :
          person.id === 'gasparilla' ? .16 : 0;
        stand.position.x += across * Math.cos(portraitYaw);
        stand.position.z -= across * Math.sin(portraitYaw);
      }
      if (person.id === 'mick') {
        // Give the line a free path across the front of the apron.
        if (phone) {
          stand.position.x+=.12*Math.cos(portraitYaw)-.31*Math.sin(portraitYaw);
          stand.position.z-=.12*Math.sin(portraitYaw)+.31*Math.cos(portraitYaw);
        } else stand.position.z+=.16;
        figure.rotation.y+=phone ? .50 : .19;
      }
      if (ski) {
        const tie = person.id === 'mick' && !phone ? workTie : tieFor(berth.slot, phone);
        ski.position.set(tie.x, 0, tie.z);
        ski.rotation.y = tie.yaw;
        actor.tie = tie;
      }
    }
    reception?.arrange(active);
  }

  lineup.onLineupChange(choices => {
    const next = choices.map(actorFor);
    for (const actor of active) {
      if (next.includes(actor)) continue;
      landing.remove(actor.stand);
      if (actor.ski) { landing.remove(actor.ski); scene.remove(actor.painter.rope); }
      actor.pin.hidden = true;
    }
    next.forEach((actor, index) => {
      actor.berth = berthAt(index, next.length - 1, actor.person.id);
      actor.pin.hidden = false;
      if (!actor.stand.parent) landing.add(actor.stand);
      if (actor.ski && !actor.ski.parent) { landing.add(actor.ski); scene.add(actor.painter.rope); }
    });
    active = next;
    ringLight = next.find(actor => actor.person.id === 'influencer')?.figure.getObjectByName('Ring light spill');
    figures = active.map(actor => actor.figure);
    positionActors(!reception && camera.aspect < .84);
  });

  const ray = new T.Raycaster(), cursor = new T.Vector2();
  canvas.addEventListener('click', event => {
    const rect = canvas.getBoundingClientRect();
    cursor.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    ray.setFromCamera(cursor, camera);
    let object = ray.intersectObjects(figures, true)[0]?.object;
    while (object && !figures.includes(object)) object = object.parent;
    if (object) {
      const actor = active[figures.indexOf(object)];
      lineup.openCard(actor.person.id, actor.pin);
    }
  });

  const point = new T.Vector3(), screenRight = new T.Vector3();
  return {
    animate(t, phone, night) {
      if (portrait !== phone) positionActors(phone);
      active.forEach(({figure, ski, berth, painter, tie}, i) => {
        const localTime = t + i * 1.7;
        figure.userData.animate?.(localTime);
        reception?.pose(figure,figure.name);
        if (ski) {
          const m = berth.slot;
          ski.position.y = .045 + .032 * Math.sin(t * 1.65 + m);
          ski.rotation.z = .025 * Math.sin(t + m);
          ski.rotation.x = .018 * Math.sin(t * 1.36 + m);
          landing.localToWorld(point.set(tie.cleatX,floor+.105+tie.height,tie.cleatZ));
          painter.update(point.x,point.y,point.z,localTime,landing.rotation.y+(phone ? portraitYaw : 0));
        }
      });
      unlitRing.visible = night && !ringLight?.visible;
    },
    projectPins(phone) {
      screenRight.setFromMatrixColumn(camera.matrixWorld, 0);
      for (const {head, berth, person, pin} of active) {
        point.set(0, head.geometry.boundingBox.max.y, 0);
        head.localToWorld(point);
        if (phone && active[0]?.person.id === 'mick' && berth.phoneZ < 0) {
          // Set the pin beside the rear hat so it clears the masthead and the face.
          point.addScaledVector(screenRight, person.id === 'moretti' ? .68 : -.68);
          point.y -= .27;
        } else if (phone && berth.phoneZ > 0) {
          point.addScaledVector(screenRight, berth.phoneX < -.5 ? -.60 : .60);
        } else point.y += person.id === 'couple' ? .18 : .15;
        point.project(camera);
        pin.style.left = 'clamp(20px, ' + (50 + point.x * 50) + '%, calc(100% - 20px))';
        pin.style.top = (50 - point.y * 50) + '%';
      }
    }
  };
}

export async function openDock(prepared, lineup){
 const {surface:{scene,renderer,camera},canvas,course,pinnedState,buildDockWorld} = prepared;
 let {state,world} = prepared;
 // Preload can finish well before the module runs. Use the browser's request
 // timestamps so parsing, module evaluation and transfers can be distinguished.
 for (const path of ['vendor/three.module.js', ...['site','roster','gator'].map(name=>'data/'+name+'.json')]){
   const resource = performance.getEntriesByName(new URL(path,document.baseURI).href)[0];
   if(resource?.responseEnd){
     mark(path+'-fetch-start',{startTime:resource.startTime});
     mark(path+'-fetch-end',{startTime:resource.responseEnd});
   }
 }
 await yieldDock();
 const origin=channelAt(course,30).left+17.5;
 const floor=.81,z=-30;
 const updateCharter=charter(scene,origin);
 let updatePassage;
 mark('deck-start');
 const platform=makeDeck(scene,origin,floor,z,state==='night');
 mark('deck-end');
 await yieldDock();
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
 const workLights=new T.Group();
 scene.add(workLights);
 const setWorkLights=pierLighting(workLights,origin,floor,z);
 const lightPier=phase=>{
   setWorkLights(phase);
   if(phase==='night') for(const light of workLights.children) {
     if(light.isLight) light.intensity*=light.isSpotLight ? .89 : .73;
   }
 };
 lightPier(state);
 mark('cast-start');
 const landing=platform.userData.landing;
 const angle=query.get('audience');
 const reception=query.get('rider')==='king-carlos'&&['landing','quay'].includes(angle)
   ?(await import('./king-audience.js')).setupKingAudience(landing,floor,angle):null;
 const cast=makeDockCast(scene,camera,canvas,lineup,landing,floor,reception);
 mark('cast-end');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 let clockAt=-100,frameCount=0;
 let boot, portrait, releaseWarmup, compiled=false, full=false;
 let previousFrame, longestBootGap=0;
 function render(ms){
  // rAF after submission is a presentation opportunity. Only an external
  // compositor capture can establish exactly which pixels reached the screen.
  if (!full && previousFrame !== undefined) longestBootGap=Math.max(longestBootGap,ms-previousFrame);
  previousFrame=ms;
  if(frameCount===1){
    const first = mark('first-frame-raf');
    document.documentElement.dataset.firstFrame=first.startTime.toFixed(1);
  } else if(frameCount===2){
    mark('second-frame-raf');
  }
  const t=query.has('t')?Number(query.get('t')):reduced?0:ms/1000;
  const phone = reception?reception.camera(camera,camera.aspect<.84):frameDock(camera, 0, floor, 0, t);
  const portraitDeck = phone && !reception;
  if (portraitDeck !== portrait) { platform.userData.arrange(portraitDeck); portrait = portraitDeck; }
  landing.updateWorldMatrix(true,false);
  camera.applyMatrix4(landing.matrixWorld);
  updateCharter(t);
  // The occupied pier and charter draw immediately. Build the delivery ski,
  // its route and its wake after the roster has had two animation frames.
  if(frameCount===2)updatePassage=makeDockPassage(scene,course);
  if(updatePassage)platform.userData.animate(t,updatePassage(t,state));
  cast.animate(t,portraitDeck,state==='night');
  if(!frameCount){
    mark('chunks-start');
    world.update(t,camera);
    mark('chunks-end');
    boot=dockBootPass(scene,state);
  }
  if(boot && !compiled){
    if(!frameCount)mark('boot-draw-start');
    boot.render(renderer,camera,t);
    if(!frameCount)mark('boot-draw-end',{detail:{
      programs:renderer.info.programs.length,
      calls:renderer.info.render.calls,
      triangles:renderer.info.render.triangles
    }});
  } else {
    if(boot){boot.dispose();boot=null;mark('full-draw-start')}
    world.update(t,camera);
    if(!full || frameCount%10===0)renderer.shadowMap.needsUpdate=true;
    if (full) renderer.render(scene,camera);
    else {
      mark('full-world-ready');
      firstDockDraw(renderer,scene,camera,mark);
      mark('full-draw-end');
      full=true;
      releaseWarmup?.();
    }
  }
  if (!reception) cast.projectPins(phone);
  if(ms-clockAt>1000||!frameCount){const live=localClock();($('#clock-value') || $('#clock')).textContent=live.clock;clockAt=ms;
    if(full&&!pinnedState&&live.state!==state){state=live.state;world.dispose?.();world=buildDockWorld(state);platform.userData.setNight(state==='night');lightPier(state)}
  }
  if(!frameCount)$('#render-status').textContent='';
  if(frameCount===2){
    mark('shaders-start');
    const warmup = query.get('dock-warmup') === 'legacy'
      ? renderer.compileAsync(scene,camera).then(()=>undefined)
      : warmDock(renderer,scene,camera,mark);
    warmup.then(release=>{
      releaseWarmup=release;
      mark('shaders-end');
      compiled=true;
    },error=>{
      console.warn('Dock shader warmup failed. Compiling on draw.',error);
      compiled=true;
    });
  }
  if(full && !document.documentElement.dataset.ready) {
    requestAnimationFrame(()=>{
      mark('full-frame-raf',{detail:{longestStartupFrameMs:Math.max(longestBootGap,performance.now()-ms)}});
      document.documentElement.dataset.ready='dock';
    });
  }
  frameCount++;
  requestAnimationFrame(render);
 }
 render(performance.now());
}
