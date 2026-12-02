// Independent oracle: project the four corners of each rectangle on each edge
// normal. Negative separation is penetration in metres. No solver code here.
function corners(x,s,width,length,yaw=0) {
  const cos=Math.cos(yaw),sin=Math.sin(yaw);
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>[
    x+cos*u*width/2+sin*v*length/2,s-sin*u*width/2+cos*v*length/2]);
}
export function separation(a,b) {
  let largest=-Infinity;
  for(const shape of [a,b]) for(let i=0;i<2;i++) {
    const [x,s]=shape[i],[nx,ns]=shape[i+1],norm=Math.hypot(nx-x,ns-s);
    const project=([px,ps])=>(px*(s-ns)+ps*(nx-x))/norm;
    const p=a.map(project),q=b.map(project);
    largest=Math.max(largest,Math.min(...p)-Math.max(...q),Math.min(...q)-Math.max(...p));
  }
  return largest;
}
export const hull=r=>corners(r.x,r.s,1.44,3.2,r.heading);
export const polygon=o=>corners(o.x,o.s,o.width,o.length,o.yaw);
