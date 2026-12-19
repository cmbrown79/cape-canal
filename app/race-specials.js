// A free ball inherits the launch ski's velocity. Lead a target inside the
// forward sight cone once, at release; steering after release can evade it.
const MPH=.44704;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export function launchBall(actor,target,kind,time,serial,side=0) {
  const kick=kind==='kick',speed=kick?32:25,h=actor.heading;
  const vx=actor.speed*MPH*Math.sin(h),vs=actor.speed*MPH*Math.cos(h);
  const x=actor.x+1.2*Math.sin(h),s=actor.s+1.2*Math.cos(h);
  const flight=clamp(Math.hypot(target.x-x,target.s-s)/speed,0,.88);
  const aim=Math.atan2(target.x-x+(target.speed*MPH*Math.sin(target.heading)-vx)*flight,
    target.s-s+(target.speed*MPH*Math.cos(target.heading)-vs)*flight);
  const delta=Math.atan2(Math.sin(aim-h),Math.cos(aim-h));
  const bearing=h+(side?side*clamp(Math.abs(delta),.1,.75):clamp(delta,-.75,.75));
  return {id:serial,kind,x,s,y:actor.y+(kick?.55:1.36),vx:vx+speed*Math.sin(bearing),
    vs:vs+speed*Math.cos(bearing),vy:kick?2.9:3.6,started:time};
}

export function stepBall(ball,target,dt) {
  ball.x+=ball.vx*dt;ball.s+=ball.vs*dt;ball.y+=ball.vy*dt-4.9*dt*dt;ball.vy-=9.8*dt;
  const dx=ball.x-target.x,ds=ball.s-target.s,cs=Math.cos(target.heading),sn=Math.sin(target.heading);
  return !target.finished && Math.abs(dx*cs-ds*sn)<.95 && Math.abs(dx*sn+ds*cs)<1.55 &&
    ball.y>target.y-.12 && ball.y<target.y+2.5;
}
