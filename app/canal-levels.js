// Metres in the game's still-water frame. Natural banks retain their surveyed slope.
export const stillWaterY = 0;
export const seawallCapY = stillWaterY + 1.20;
export const boardingDeckY = stillWaterY + .80;

// Follow the actual bank in plan. The apron returns to the local grade behind
// the coping; an unsurveyed dock never turns an entire canal into a bulkhead.
export function drawSeawall(model, stations) {
  const profile = ({x,z,nx,nz,grade}) => [
    [0,stillWaterY-.42],[0,stillWaterY+.22],[0,seawallCapY-.15],
    [-.055,seawallCapY-.15],[-.055,seawallCapY],[.52,seawallCapY],
    [2.1,grade+.012],
  ].map(([d,y])=>[x+nx*d,y,z+nz*d]);
  const shades=[0x60715e,0xaeaa96,0x887f6d,0xd4c6a9,0xe5d8bf,0x889168];
  let previous=profile(stations[0]);
  for(let i=1;i<stations.length;i++){
    const row=profile(stations[i]), {x,z,nx,nz}=stations[i], last=stations[i-1];
    const reverse=(z-last.z)*nx-(x-last.x)*nz<0;
    for(let k=0;k<shades.length;k++){
      const face=[previous[k],row[k],row[k+1],previous[k+1]];
      model.face(reverse?face.reverse():face,shades[k]);
    }
    // Return the wall into the bank at the two ends of a built frontage.
    for(const [end,first] of [[previous,i===1],[row,i===stations.length-1]]){
      if(!first)continue;
      const back=end.at(-1);
      const heel=[back[0],stillWaterY-.42,back[2]];
      for(let k=0;k<end.length-1;k++){
        const tri=[heel,end[k],end[k+1]];
        model.face((end===row)!==reverse?tri.reverse():tri,0xa39f87);
      }
    }
    previous=row;
  }
}
