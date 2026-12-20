// Run inside the same-origin dock-proof.html harness before openDock.
// Navigate by clicking the real PLAY and, on a phone, the actual Yes/No button.
window.onRide=(win,device)=>{
  const doc=win.document,$=s=>doc.querySelector(s);
  const gl=$('#water').getContext('webgl2'),clock=()=>win.performance.now();
  const info=gl.getExtension('WEBGL_debug_renderer_info');
  const receipt=window.receipt={device,course:win.rideTelemetry().course,viewport:[win.innerWidth,win.innerHeight],
    gpu:info&&gl.getParameter(info.UNMASKED_RENDERER_WEBGL),adaptive:$('#adaptive-resolution').checked,
    orientation:win.screen.orientation?.angle,buffers:[],lowEffects:win.rideTelemetry().lowEffects,lessons:[],gates:[],events:[],inputs:[]};
  let start,first,last=-Infinity,previous='',maxRange=0,missed=false;
  const times=[],events=new Set(),held=new Set();
  const tokens={throttle:['ArrowUp',7],left:['ArrowLeft',14],right:['ArrowRight',15],
    carve:['ShiftLeft',5],bash:['KeyZ',2],item:['KeyE',0],jump:['KeyJ',3],brake:['ArrowDown',6]};
  const pointer=(selector,type,x,y,id=1)=>{
    const target=$(selector);
    target.dispatchEvent(new win.PointerEvent('pointer'+type,{bubbles:true,cancelable:true,pointerType:'touch',pointerId:id,clientX:x,clientY:y}));
  };
  const orient=(beta,gamma)=>win.dispatchEvent(new win.DeviceOrientationEvent('deviceorientation',{beta,gamma}));
  let anchored=false,carveX;
  function drive(next){
    for(const [action,[code,index]] of Object.entries(tokens)){
      const down=!!next[action];
      if(held.has(action)===down)continue;
      if(down)held.add(action);else held.delete(action);
      if(device==='keys'&&action==='bash'&&window.useMouse){
        receipt.mouse=true;
        $('#water').dispatchEvent(new win.MouseEvent(down?'mousedown':'mouseup',{button:0,bubbles:true,cancelable:true}));
      }
      else if(device==='keys')win.dispatchEvent(new win.KeyboardEvent(down?'keydown':'keyup',{code,key:code,bubbles:true,cancelable:true}));
      else if(device==='pad')Object.assign(pad.buttons[index],{pressed:down,value:+down});
      else if(device==='touch' && ['jump','item','bash'].includes(action)){
        const sel='[data-input="'+action+'"]',b=$(sel).getBoundingClientRect();
        pointer(sel,down?'down':'up',b.left+b.width/2,b.top+b.height/2,index+4);
      }else if(device==='tilt' && ['bash','item','carve'].includes(action)){
        if(action==='carve' && down)carveX=win.innerWidth*(next.left ? .1 : .9);
        const x=action==='carve' ? carveX : win.innerWidth*(action==='bash' ? .65 : .5);
        pointer('#water',down?'down':'up',x,win.innerHeight/2,index+4);
      }
    }
    const steer=next.left?-1:next.right?1:0;
    if(device==='touch'){
      const y=win.innerHeight-102;
      if(!anchored){pointer('#touch','down',91,y);anchored=true;}
      pointer('#touch','move',91+steer*(next.carve?51:43),y+(next.brake?61:next.throttle?next.carve?-38:-46:0));
    }
    if(device==='pad'){
      // Stick for cruising, D-pad for the hard turn.
      pad.axes[0]=next.carve?0:steer;
      for(const i of [14,15]){const v=!!next.carve&&steer===(i===14?-1:1);Object.assign(pad.buttons[i],{pressed:v,value:+v});}
    }
    if(device==='tilt'){
      const pitch=next.brake?45:next.throttle?15:30,roll=steer*(next.carve?17:13);
      const aim=p=>win.screen.orientation.angle===90?orient(roll,-p):orient(p,roll);
      aim(pitch);
      if(next.jump){
        win.setTimeout(()=>aim(pitch+14),20);
        win.setTimeout(()=>aim(pitch),45);
      }
    }
  }
  function frame(){
    const s=win.rideTelemetry(),t=s.time,now=clock();
    if(s.phase==='idle'){if(device==='tilt')drive({});return win.requestAnimationFrame(frame);}
    if(s.phase==='countdown'){
      start??=now+s.countdown*1000;
      drive({throttle:s.countdown<.55});
      return win.requestAnimationFrame(frame);
    }
    if(!start||s.paused&&!s.finished)throw Error('Missing countdown or paused');
    if(receipt.buffers.at(-1)?.[1]!==gl.drawingBufferWidth)receipt.buffers.push([t,gl.drawingBufferWidth,gl.drawingBufferHeight]);
    if(doc.body.dataset.scheme!==device.toUpperCase())throw Error('Input scheme changed during '+device+' replay');
    if(!s.finished && !receipt.targets && (device==='touch'||device==='tilt')){
      receipt.targets={};
      const tilt=device==='tilt';
      if(tilt && [...doc.querySelectorAll('[data-input]')].some(b=>b.getClientRects().length))
        throw Error('Gameplay button visible in tilt');
      for(const a of tilt?['recenter']:['bash','item','super','jump']){
        const b=tilt?$('#ride-recenter'):$('[data-input="'+a+'"]'),r=b.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
        if(r.width<44||r.height<44||!b.contains(doc.elementFromPoint(x,y)))throw Error('Unreachable '+a);
        if(tilt && (Math.abs(x-win.innerWidth/2)>1 || doc.elementFromPoint(x,r.top-1)!==$('#water')))
          throw Error('RE-CENTRE must sit at bottom center with water just above it');
        receipt.targets[a]=[x,y,r.width,r.height];
      }
      const stick=$('#touch').clientWidth;
      if(Boolean(stick)!==(device==='touch'))throw Error('Stick visibility');
      receipt.stickWidth=stick;
    }
    first??=s.frames;
    times.push(now-start);
    const d=win.rideTelemetry('demo'),m=d.routeM;
    missed||=!!s.missedGate||d.duel.missed;
    maxRange=Math.max(maxRange,d.duel.rangeM);
    if(s.gatesPassed!==receipt.gates.at(-1)?.[1])receipt.gates.push([t,s.gatesPassed,m]);
    for(const e of s.events){
      if(e.actor!=='player'||!['demo-decision','jump','carve-hop','hop-clear','launch','landing','showboat','demo-turn-sling','off-course','bash','kick','item','recovery','strike-windup'].includes(e.kind))continue;
      const key=[e.time,e.kind,e.objectId].join('/');
      if(events.has(key))continue;
      events.add(key);receipt.events.push([e.time,e.kind,e.objectId||null,e.hit??e.bonus??null]);
    }
    const lesson=$('#demo-player-pin').dataset.hint||($('#lesson').hidden?'':$('#lesson').textContent);
    if(lesson&&lesson!==receipt.lessons.at(-1)?.[1])receipt.lessons.push([t,lesson]);
    if(!s.finished && now-start<300000){
      if(now-last>=100){
        const arrow=$('#demo-line'),title=$('#demo-guidance strong').textContent,detail=$('#demo-guidance span').textContent;
        const angle=arrow.hidden?0:Number(arrow.style.transform.match(/rotate\((-?[\d.]+)deg\)/)?.[1]||0);
        const carve=title.startsWith('Carve') && parseInt(detail.match(/\d+/)?.[0])<=20;
        const steer=carve?(title.endsWith('left')?-1:1):angle;
        const next={throttle:true,left:steer<0,right:steer>0,carve};
        if(lesson.includes('Strike')&&!receipt.attempt){next.bash=true;receipt.attempt=t;}
        // Optional mechanic probe knows the two stations. Timed readings never use it.
        if(window.probe){
          if(m>49 && m<100){
            const target=win.rideTelemetry('atlas').player.lateralM;
            const correction=-.34-target-14*Math.sin(s.heading);
            next.left=correction<-.7;next.right=correction>.7;
          }
          if(m>104-s.speed*.44704*.48 && m<104 && !receipt.dockTap){next.jump=true;receipt.dockTap=t;}
          const firstLip=1805.195; // Frontier, before any other landing event
          if(m>firstLip-8 && m<firstLip && !receipt.lipTap){next.jump=true;receipt.lipTap=t;}
          if(window.probe==='sloppy'&&m>firstLip+20&&!receipt.events.some(e=>e[1]==='landing')){next.brake=true;next.throttle=false;}
        }
        drive(next);
        const mask=[...held].sort().join(',');
        if(previous!==mask)receipt.inputs.push([t,previous=mask]);
        last=now;
      }
      win.requestAnimationFrame(frame);return;
    }
    const wall=(now-start)/1000,game=s.finishTime??t;
    const intervals=times.slice(1).map((ms,i)=>ms-times[i]);
    const slow=intervals.slice().sort((a,b)=>b-a).slice(0,Math.ceil(intervals.length*.01));
    const low1=1000*slow.length/slow.reduce((a,b)=>a+b,0);
    const windows=Array.from({length:Math.floor(wall)},(_,i)=>times.filter(ms=>ms>=1000*i&&ms<1000*(i+1)).length);
    const beats=[0,...receipt.events.filter(e=>['demo-decision','demo-turn-sling','jump','landing'].includes(e[1])).map(e=>e[0]),game];
    const gaps=a=>Math.max(...a.slice(1).map((v,i)=>v-a[i]));
    Object.assign(receipt,{finished:s.finished,frames:times.length,renderCount:s.frames-first+1,missed:missed||receipt.events.some(e=>e[1]==='off-course'),
      wall,game,firstCallbackMs:times[0],fps:times.length/wall,low1,intervals,driftPct:100*(game/wall-1),windows,minSecond:Math.min(...windows),
      minFive:Math.min(...windows.slice(4).map((_,i)=>windows.slice(i,i+5).reduce((a,b)=>a+b)/5)),
      longestGap:gaps(beats),unchanged:gaps([0,...receipt.inputs.map(i=>i[0]),game]),maxRange,longestAlone:d.duel.longestAlone});
  }
  win.requestAnimationFrame(frame);
};
