// All distances are CSS pixels. The ring follows the finger beyond one throw.
export function floatingStick(zone,change) {
  const ring=zone.firstElementChild;
  let owner=null,x,y;
  function reset(){
    owner=null;
    if(ring)ring.removeAttribute('style');
    zone.dataset.down='false';
  }
  zone.addEventListener('pointerdown',e=>{
    if(owner!==null || e.button!==0)return;
    e.preventDefault();
    owner=e.pointerId;
    if(e.isTrusted)zone.setPointerCapture(owner);
    x=e.clientX;y=e.clientY;
    zone.dataset.down='true';
    move(e);
  });
  function move(e){
    if(owner!==e.pointerId)return;
    const dx=e.clientX-x,dy=e.clientY-y;
    const distance=Math.hypot(dx,dy),r=64;
    const scale=r/Math.max(distance,r);
    x=e.clientX-dx*scale;y=e.clientY-dy*scale;
    ring.style.setProperty("--length",Math.min(1,distance/r));
    ring.style.setProperty("--angle",Math.atan2(dy,dx)+"rad");
    ring.style.left=x+'px';ring.style.top=y+'px';
    ring.style.setProperty('--dx',dx*scale+'px');
    ring.style.setProperty('--dy',dy*scale+'px');
    // Leave vertical travel alone. Steering shares the lean response in ride-controls.
    const horizontal=dx*scale/r,vertical=-dy*scale/r;
    const steer=Math.sign(horizontal)*Math.min(1,Math.max(0,(Math.abs(horizontal)-.18)/.70));
    const gas=Math.sign(vertical)*Math.min(1,Math.max(0,(Math.abs(vertical)-.14)/.66))**1.55;
    change(steer,gas,Math.abs(horizontal)>.77);
  }
  zone.addEventListener('pointermove',move);
  for(const type of ['pointerup','pointercancel','lostpointercapture'])zone.addEventListener(type,e=>{
    if(e.pointerId!==owner)return;
    reset();change(0,0,false);
  });
  return reset;
}
