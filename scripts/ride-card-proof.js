// Untimed stills only, in dock-proof.html. Park one real course response
// and the first post-grid callback. Never write progress or advance a timer.
window.cardProof=async (view,stall=false)=>{
  const mobile=view!=='desktop',width=mobile?390:1280,height=mobile?844:633;
  const until=async test=>{
    const end=performance.now()+45000;
    while(!test()){
      if(performance.now()>end)throw Error('Wait expired '+test);
      await new Promise(resolve=>setTimeout(resolve,35));
    }
  };
  window.touchScale=3;
  openDock(width,height,mobile?'touch':'keys');
  await until(()=>w().document.documentElement?.dataset.ready==='dock');
  const picker=checkPicker();
  const poll=setInterval(()=>{
    const win=w();
    if(!win.location.pathname.endsWith('ride.html') || win.document.readyState==='complete' && !win.rideBoot)return;
    clearInterval(poll);
    const fetch=win.fetch,raf=win.requestAnimationFrame;
    let hold=true;
    const queue=[];
    win.fetch=async function(url,...args){
      const response=await fetch.call(this,url,...args);
      if(String(url).includes('site.json'))await new Promise(resolve=>window.releaseCourse=resolve);
      return response;
    };
    win.requestAnimationFrame=function(fn){
      if(hold && win.document.querySelector('#ride-boot[data-grid]')){
        queue.push(fn);
        window.releaseGrid=()=>{hold=false;for(const next of queue)raf.call(win,next)};
        return 0;
      }
      return raf.call(win,fn);
    };
  },1);
  w().document.querySelector('a.play').click();
  await until(()=>window.releaseCourse && w().document.querySelector('#ride-boot[data-mark][data-fill="34"]'));
  window.cardState=()=>{
    const win=w(),doc=win.document,p=doc.querySelector('#ride-boot');
    return {build:doc.documentElement.dataset.build,picker,view,ua:navigator.userAgent,
      fill:p.dataset.fill,visible:!p.hidden,failed:win.rideBoot.failed,
      heading:p.querySelector('h1').textContent,retry:doc.querySelector('#retry-ride').href,
      active:p.getAnimations({subtree:true}).filter(a=>a.playState==='running').length,
      art:!!doc.querySelector('#studio-mark'),fonts:doc.fonts.check('198px GoldenGirdle')&&doc.fonts.check('44px SoftwareTester7'),
      width:win.innerWidth,overflow:p.scrollWidth-win.innerWidth};
  };
  window.partial=cardState();
  if(stall){
    await until(()=>w().rideBoot.failed);
    return cardState();
  }
  window.finishCard=async()=>{
    releaseCourse();
    await until(()=>window.releaseGrid);
    return cardState();
  };
  window.enterGrid=async()=>{
    releaseGrid();
    await until(()=>w().document.documentElement.dataset.ready==='ride');
    return cardState();
  };
  return partial;
};
