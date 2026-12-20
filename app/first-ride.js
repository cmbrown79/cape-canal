// The countdown teaches the device. One-time lessons belong to the event.
export function firstRide(course,storage,label) {
  const card=document.getElementById('device-card'),hint=document.getElementById('lesson');
  const pin=document.getElementById('demo-player-pin');
  const key='cape-canal.taught.v2';
  let seen=new Set(),signature='',lesson='',until=0,previous=0;
  try{seen=new Set(JSON.parse(storage?.getItem(key)||'[]'));}catch{}
  const names={bash:'Strike',kick:'Kick',dock:'Hop',jump:'Hop',item:'Item',carve:'Carve',super:'SUPER'};
  function teach(action,time){
    if(lesson || seen.has(action))return;
    lesson=action;until=time+1.45;
    seen.add(action);
    try{storage?.setItem(key,JSON.stringify([...seen]));}catch{}
  }
  const reading=document.createElement('span');
  reading.id='tilt-reading';
  return function update(st,phase,remaining,scheme,paused,sensor){
    const touch=scheme==='TOUCH',tilt=scheme==='TILT',mobile=touch||tilt;
    const live=tilt && !!sensor;
    if(phase==='countdown' && (remaining>1 || live) && !paused){
      const drive=touch?'Stick ↑':tilt?'Pitch ↓':label('throttle');
      const steer=touch?'↔':tilt?'Lean':label('left')+' '+label('right');
      const rows=[[drive+' · '+steer,'Gas · Steer'],[label('bash'),'Strike'],
        tilt?[label('carve'),'Carve']:[touch?'Swipe ↑':label('kick'),'Kick'],
        [touch?'Cube':label('item'),'Item'],[touch?'⌃⌃':label('jump'),'Hop']];
      const next=JSON.stringify([rows,live]);
      if(next!==signature){
        signature=next;
        const cells=rows.map(([glyph,verb])=>{
          const row=document.createElement('span'),icon=document.createElement('b');
          icon.textContent=glyph;row.append(icon,verb);return row;
        });
        if(live)cells.push(reading);
        card.replaceChildren(...cells);
      }
      if(live){
        const beta='β '+sensor.beta.toFixed(1)+'°',gamma='γ '+sensor.gamma.toFixed(1)+'°';
        const text=sensor.angle?beta+'   ·   '+gamma:'Pitch '+beta+'   ·   Lean '+gamma;
        if(reading.textContent!==text)reading.textContent=text;
      }
      card.hidden=false;
    }else if(!card.hidden)card.hidden=true;
    if(!st.demoDuel)return;
    if(st.time<previous || st.time>until)lesson='';
    previous=st.time;
    if(phase!=='racing'||paused){
      if(pin.dataset.gesture)delete pin.dataset.gesture;
      if(!hint.hidden)hint.hidden=true;
      if(pin.dataset.hint)delete pin.dataset.hint;
      return;
    }
    const m=st.atlasCursor.routeM;
    if(st.speed>=18 && st.inReach && st.actionReady.strike)teach('bash',st.time);
    if(st.held)teach('item',st.time);
    const float=course.demoEncounters.find(b=>b.kind==='dock');
    if(float && float.m>m+5 && float.m-m<43)teach('dock',st.time);
    const lip=course.atlas.connectors.find(c=>c.stationM>m)?.stationM-m;
    if(lip>0 && lip<62)teach('jump',st.time);
    if(course.atlas.turns.some(t=>t.m>m && t.m-m<58))teach('carve',st.time);
    if(st.actionReady.super)teach('super',st.time);
    if(tilt && lesson==='kick')lesson='';
    if(!tilt && st.inReach && st.actionReady.kick && st.time>4)teach('kick',st.time);
    const rival=lesson==='bash'||lesson==='kick';
    if(rival){
      if(pin.dataset.gesture!==lesson)pin.dataset.gesture=lesson;
    }else if(pin.dataset.gesture)delete pin.dataset.gesture;
    const action=lesson==='dock'?'jump':lesson;
    const glyph=touch && ({jump:'⌃⌃',item:'Tap cube',super:'Tap bolt',carve:'Full turn'})[action];
    const input=glyph || (action?label(action,action==='carve' && !mobile && scheme!=='KEYS'):'');
    const text=lesson?input+' · '+names[lesson]+(lesson==='jump'?' at the lip':''):'';
    if(rival && !pin.hidden){
      if(pin.dataset.hint!==text)pin.dataset.hint=text;
      if(!hint.hidden)hint.hidden=true;
    }else{
      if(pin.dataset.hint)delete pin.dataset.hint;
      if(hint.textContent!==text)hint.textContent=text;
      if(hint.hidden!==!text)hint.hidden=!text;
    }
  };
}
