// Keep the instrument panel at the device's native resolution. Only the
// WebGL drawing buffer changes, and only after repeated late ride frames.
export function rideResolution(canvas,renderer,fastStart=false) {
  const native=renderer.getPixelRatio();
  let elapsed=0,frames=0,slow=0,steady=0,cooldown=0;
  return function sample(seconds) {
    if(seconds<=0)return;
    if(seconds>.5) {elapsed=frames=slow=steady=0;return;}
    const dt=Math.min(seconds,.12);
    elapsed+=dt;
    frames++;
    if(seconds>1/29)slow++;
    cooldown=Math.max(0,cooldown-dt);
    if(elapsed<(fastStart?.55:1) || frames<8)return;
    if(!canvas.clientWidth || !canvas.clientHeight)return;
    const overloaded=slow>=(fastStart?2:3) && (slow/frames>=.13 || elapsed/frames>1/32);
    const smooth=slow/frames<.025 && elapsed/frames<1/53;
    steady=smooth?steady+elapsed:0;
    const scale=renderer.getPixelRatio();
    // Keep the portrait rider legible and avoid rendering millions of extra
    // fragments on a large monitor when the GPU already misses turn inputs.
    const area=canvas.clientWidth*canvas.clientHeight;
    const floor=Math.min(native,Math.max(Math.min(.80,Math.sqrt(1000000/area)),
                                          Math.min(fastStart?1:1.35,(fastStart?390:520)/canvas.clientWidth)));
    let next=scale;
    if(!cooldown && overloaded)next=Math.max(floor,scale*.78);
    else if(steady>=12 && !cooldown)next=Math.min(native,scale*1.10);
    if(Math.abs(next-scale)>.025){
      renderer.setPixelRatio(next);
      cooldown=fastStart?1:2;
      steady=0;
    }
    elapsed=frames=slow=0;
  };
}
