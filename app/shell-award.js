// A radial, ribbed valve cut into facets at the brush edge. Both the race
// receipt and cup book draw the same object against their own backgrounds.
export function shellAward(canvas,earned,seed=0){
  const ctx=canvas.getContext('2d');
  canvas.width=160;canvas.height=144;
  ctx.clearRect(0,0,160,144);
  const left=-1.19,right=1.14, ribs=15;
  function point(a,r){
    const ridge=.5+.5*Math.cos((a-left)/(right-left)*Math.PI*2*ribs);
    const edge=1+(.036*ridge+.014*Math.sin(a*8+seed))*r*r;
    return [79+Math.sin(a)*r*73*edge,119-Math.cos(a)*r*(86+8*Math.cos(a))*edge];
  }
  const outline=new Path2D();outline.moveTo(77,120);
  for(let i=0;i<=120;i++)outline.lineTo(...point(left+(right-left)*i/120,1));
  outline.lineTo(83,121);outline.closePath();
  if(!earned){
    ctx.strokeStyle='#9db3a7';ctx.lineWidth=4;ctx.stroke(outline);
    return;
  }
  ctx.shadowColor='#09271b88';ctx.shadowBlur=3;ctx.shadowOffsetY=3;
  ctx.fillStyle='#d9a681';ctx.fill(outline);ctx.shadowBlur=0;ctx.shadowOffsetY=0;
  ctx.save();ctx.clip(outline);
  for(let i=0;i<ribs*2;i++){
    const a=left+(right-left)*i/(ribs*2),b=a+(right-left)/(ribs*2);
    for(let j=0;j<10;j++){
      const r0=j/10,r1=(j+1)/10,shade=(i%2?-.12:.08)+Math.sin(a+.8)*.05;
      const growth=.045*Math.cos(j*.8+Math.sin(a*4)+seed);
      const light=62+18*r1+shade*100+growth*100;
      ctx.fillStyle='hsl('+String(26+9*r1)+' 46% '+light+'%)';
      ctx.strokeStyle=ctx.fillStyle;ctx.lineWidth=1.2;
      ctx.beginPath();ctx.moveTo(...point(a,r0));ctx.lineTo(...point(b,r0));ctx.lineTo(...point(b,r1));ctx.lineTo(...point(a,r1));ctx.closePath();ctx.fill();ctx.stroke();
    }
  }
  ctx.restore();ctx.strokeStyle='#bc8c69';ctx.lineWidth=1.2;ctx.stroke(outline);
}
