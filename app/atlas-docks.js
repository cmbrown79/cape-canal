import palaco from '../data/atlas/palaco-mouth.json' with {type:'json'};

export function courseDocks(course){
  const docks=course.atlas?.shoreDocks;
  if(!docks)return [];
  return course.id===palaco.course?docks.concat(palaco.shoreDocks??[]):docks;
}

// Deck plans and rail corners use the same east/north metre grid as the water.
// Only the four measured members occupy the boat lift's open bay.
export function liftMembers(dock){
  const frame=dock.liftFrame;
  if(!frame)return [];
  const members=[];
  function add(lines,width,bottom,top,tint){
    for(const [a,b] of lines){
      const dx=b[0]-a[0],ds=b[1]-a[1],length=Math.hypot(dx,ds);
      if(!length)continue;
      const ox=-ds*width/(2*length),os=dx*width/(2*length);
      const outline=[[a,-1],[b,-1],[b,1],[a,1]].map(([p,k])=>[p[0]+k*ox,p[1]+k*os]);
      members.push({outline,bottom,top,tint});
    }
  }
  add(frame.crossMembers,.17,.14,.29,0x909997);
  add(frame.runners,.20,.29,.43,0x7f8883);
  return members;
}
