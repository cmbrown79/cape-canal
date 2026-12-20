// Evaluate in /scripts/dock-proof.html on loopback, once per fresh profile.
// Load the existing race driver or boot probe before calling sessionProof.
window.sessionProof=async function(kind,view,probe='',fault=''){
  const mobile=view!=='desktop',device=mobile?'touch':'keys';
  const [width,height]=view==='phone'?[390,844]:mobile?[844,390]:[1280,633];
  const wait=async (test,ms=30000)=>{
    const stop=performance.now()+ms;
    while(!test()){
      if(performance.now()>stop||window.issue&&!fault)throw Error(window.issue||'Timed out: '+test+' '+w().document.body?.innerText.slice(0,200));
      await new Promise(resolve=>setTimeout(resolve,50));
    }
  };
  if(mobile!==/iPhone.*Mobile.*Safari/.test(navigator.userAgent))throw Error('Wrong profile');
  if(kind==='boot')bootProbe({width,height,mobile,limitMiB:mobile?128:0,fail:fault});
  else {
    window.useMouse=true;
    window.touchScale=3;
    openDock(width,height,device);
  }
  await wait(()=>w().document.documentElement?.dataset.ready==='dock');
  const picker=checkPicker(),play=w().document.querySelector('a.play');
  if(probe)play.pathname='/scripts/probe-'+probe+'/ride.html';
  if(kind==='boot')enterRide();else play.click();
  if(fault){
    await wait(()=>w().rideBoot?.failed);
    return {fault,message:w().document.body.innerText,retry:w().document.querySelector('#retry-ride').href};
  }
  await wait(()=>w().document.documentElement?.dataset.ready==='ride');
  const win=w(),doc=win.document,build=doc.documentElement.dataset.build;
  const entry={path:win.location.pathname,picker,build,dpr:win.devicePixelRatio,ua:navigator.userAgent};
  if(kind==='boot'){
    await wait(()=>win.rideTelemetry().frames>12);
    stopProbe();
    const s=win.rideTelemetry();
    return Object.assign(bootResult,{build,frames:s.frames,phase:s.phase,text:doc.body.innerText,
      lost:doc.querySelector('#water').getContext('webgl2').isContextLost()});
  }
  if(mobile)doc.querySelector('#tilt-no').click();
  if(kind==='still')return entry;
  await wait(()=>window.receipt?.intervals,320000);
  const route=await (await fetch('/data/rides/eureka-demo.json',{cache:'no-store'})).json();
  entry.gateCount=route.circuit.gates.length;
  receipt.entry=entry;
  if(probe){receipt.profile=win.raceProfile.summary();receipt.stamps=win.bootStamps;}
  return receipt;
};
