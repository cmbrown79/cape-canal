// In dock-proof with the standard driver armed, start at the mobile choice.
// A/B control changes only the bent arrow before layout. No GL instrumentation.
// Top document owns Long Animation Frame entries. Keep all times in its clock.
window.traceTurn=async function({substitute=false}={}){
  const game=w(),doc=game.document,symbol=doc.querySelector('#demo-guidance b');
  const now=()=>performance.now(),cues=[],frames=[],layouts=[];
  const observer=new PerformanceObserver(list=>{
    for(const e of list.getEntries())layouts.push({at:e.startTime,duration:e.duration,
      style:e.styleDuration,layout:e.layoutDuration,blocking:e.blockingDuration});
  });
  observer.observe({type:'long-animation-frame'});
  const changes=new MutationObserver(()=>{
    const text=symbol.textContent;
    cues.push([now(),symbol.querySelector('svg')?'bent arrow':text,symbol.nextElementSibling.textContent]);
    if(substitute && text==='↰')symbol.textContent='←';
  });
  changes.observe(symbol,{childList:true});
  try{
    if(!doc.querySelector('#tilt-choice').open)throw Error('Start at the mobile choice');
    doc.querySelector('#tilt-no').click();
    const start=now();
    let last;
    do {
      await new Promise(resolve=>game.requestAnimationFrame(resolve));
      const t=now(),s=game.rideTelemetry();
      if(s.phase!=='racing')continue;
      if(last)frames.push([t,s.time,t-last,game.rideTelemetry('demo').routeM]);
      last=t;
      if(s.time>5.35)return {build:doc.documentElement.dataset.build,substitute,cues,layouts,frames};
    }while(now()-start<15000);
    throw Error('No first bend');
  }finally{changes.disconnect();observer.disconnect();}
};
