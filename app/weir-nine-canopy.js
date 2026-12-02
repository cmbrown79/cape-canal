import survey from '../data/atlas/weir-nine-crowns.json' with {type:'json'};

const tau=2*Math.PI;
// One crown group can include several adjoining trees. The nadir photograph
// records ground extent. Heights and the underside are a scenic reconstruction.
export function weirNineSurvey(course,shore,add,inOutline) {
  if(!course.atlas?.originWGS84 || !['gator-gulf','gator-endurance'].includes(course.id))return;
  const [lon,lat]=course.atlas.originWGS84, [west,south,east,north]=survey.bboxWGS84;
  const mx=99577.66839375417,ms=110797.7270831281;
  const x0=(west-lon)*mx,s0=(north-lat)*ms;
  const dx=(east-west)*mx/survey.size,ds=(north-south)*ms/survey.size;
  for(const [index,[u,v,pixels]] of survey.crowns.entries()){
    const x=x0+dx*u,s=s0-ds*v,radius=Math.min(dx,ds)*pixels;
    if(shore.wetAt(x,s) || shore.nearestWetBank(x,s,radius+.12))continue;
    add(x,s,{kind:'weirCanopy',index,radius,base:shore.dryHeight(x,s)});
  }
  return (x,s)=>{
    const u=(x-x0)/dx,v=(s0-s)/ds;
    if(u<0 || u>639 || v<0 || v>639)return false;
    if(inOutline(u,v,survey.southeastVerge))return true;
    const edge=survey.uplandEdge;
    const i=edge.findIndex(p=>p[0]>=u);
    if(i<=0)return v<=edge[0][1];
    const [a,b]=edge[i-1],[c,d]=edge[i];
    return v<=b+(u-a)*(d-b)/(c-a);
  };
}

export function weirCrown(Model,variant) {
  const m=new Model(),canopy=[0x69764a,0x657645,0x788050],sun=[0x8a905c,0x939462,0x9b995e];
  const phase=variant*2.13;
  // Forks emerge through a dark, low skirt, with narrower higher leaders.
  m.box(0,.19,0,.058,.4,.068,0x74684d);
  for(let j=0;j<8;j++){
    const angle=j*2.4+phase;
    const reach=j===0?0:.34+.11*Math.cos(angle*3);
    const x=Math.cos(angle)*reach,z=Math.sin(angle)*reach;
    const top=j===0?1:.75+.17*Math.sin(j*1.67+phase);
    const radius=j===0?.44:.42+.09*Math.sin(j+phase);
    const skirt=.18+.14*(1+Math.cos(angle*1.6));
    m.face([[-.035,.19,0],[.035,.18,0],[x+.035,skirt+.12,z],[x-.035,skirt+.12,z]],0x655f46,0x848266);
    const ring=(k,scale,y)=>{
      const a=k*tau/7+angle,h=.90+.09*Math.sin((k%7)*1.9+j);
      return [x+Math.cos(a)*h*radius*scale,y+.026*Math.sin(2*a),z+Math.sin(a)*h*radius*scale];
    };
    for(let k=0;k<7;k++){
      const n=k+1,body=canopy[(k+j+variant)%3],tip=sun[(j+variant)%3];
      const lower=ring(k,.40,skirt),side=ring(k,1,.59*top+.41*skirt);
      const lowerNext=ring(n,.40,skirt),sideNext=ring(n,1,.59*top+.41*skirt);
      const high=ring(k,.57,top-.07),highNext=ring(n,.57,top-.07);
      m.face([lower,side,sideNext,lowerNext],0x384b36,body);
      m.face([side,high,highNext,sideNext],body,tip);
      m.face([high,[x,top,z],highNext],tip);
    }
  }
  return m.geometry();
}
