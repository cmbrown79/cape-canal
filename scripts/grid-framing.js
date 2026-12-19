// Evaluate after dock PLAY in the same-origin proof frame. Exercise the
// actual dialog and project a conservative shoulder / head box for each rider.
window.checkGrid=async()=>{
  const T=await import('/vendor/three.module.js');
  const win=w(),doc=win.document,s=win.rideTelemetry(),lens=win.rideTelemetry('saddle');
  const {innerWidth:width,innerHeight:height}=win;
  const dialog=doc.querySelector('#tilt-choice'),rect=dialog.getBoundingClientRect();
  const clip=new T.Matrix4().fromArray(lens.projection).multiply(new T.Matrix4().fromArray(lens.view));
  const box=(x,y,station)=>{
    const bounds=new T.Box2();
    for(const side of [-.56,.56])for(const h of [.85,2.72]){
      const point=new T.Vector3(x+side*Math.cos(s.heading),y+h,-station+side*Math.sin(s.heading)).applyMatrix4(clip);
      bounds.expandByPoint(new T.Vector2((1+point.x)*width/2,(1-point.y)*height/2));
    }
    const {min,max}=bounds;
    const margin=Math.max(rect.left-max.x,min.x-rect.right,rect.top-max.y,min.y-rect.bottom);
    return {min:min.toArray(),max:max.toArray(),margin,clear:margin>=4 && min.x>=0 && max.x<=width && min.y>=0 && max.y<=height};
  };
  const player=box(s.x,s.y,s.s),rival=box(s.rivalX,s.rivalY,s.rivalS);
  const centered=Math.abs(rect.left+rect.right-width)<=1 && Math.abs(rect.top+rect.bottom-height)<=1;
  const choices=['yes','no'].every(name=>{
    const button=doc.querySelector('#tilt-'+name),r=button.getBoundingClientRect();
    return r.width>=44 && r.height>=44 && button.contains(doc.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  });
  return {width,height,player,rival,centered,choices,dialog:rect.toJSON(),
    pass:dialog.open && s.phase==='idle' && centered && choices && player.clear && rival.clear};
};
