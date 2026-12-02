import * as T from '../vendor/three.module.js';

export const liveries={
  stock:{name:'Factory finish'},
  estuary:{name:'Mangrove green',deck:'#315e57',hull:'#233f3c',rail:'#edc987',trim:'#aa793c',hood:'#749483'},
  hibiscus:{name:'Hibiscus',deck:'#a74362',hull:'#672d48',rail:'#f8aa82',trim:'#f4cea3',hood:'#d47585'},
  offshore:{name:'Offshore blue',deck:'#285e91',hull:'#233c64',rail:'#aadbd9',trim:'#f1ebce',hood:'#8cb4ce'}
};
export const inks={
  bare:{name:'Bare arm'},
  wake:{name:'Twin wake',rows:['#.....#','##...##','.##.##.','..###..','...#...','#.....#','.##.##.','..###..','...#...']},
  heron:{name:'Night heron',rows:['...###.','....###','...##..','..##...','.###...','####...','..#.#..','..#..#.','..#..#.']},
  tide:{name:'High tide',rows:['....##.','...#.##','..#...#','.##....','##...#.','##..##.','.####..']}
};
const regularFinishes={livery:liveries,ink:inks};
const kingFinishes={
  livery:{stock:{name:'Royal craft'},estuary:liveries.estuary},
  ink:{bare:{name:'Royal body paint'}}
};
export const finishesForRider=id=>id==='king-carlos'?kingFinishes:regularFinishes;
function issuedFinish(id,raw){
  const options=finishesForRider(id);
  return {livery:Object.hasOwn(options.livery,raw?.livery)?raw.livery:'stock',ink:Object.hasOwn(options.ink,raw?.ink)?raw.ink:'bare'};
}
export function readFinish(store,id){
  let raw;try{raw=JSON.parse(store?.getItem('cape-canal.haji.'+id));}catch{}
  return issuedFinish(id,raw);
}
export function saveFinish(store,id,finish){
  if(!store)throw Error('Local storage unavailable');
  const options=finishesForRider(id);
  if(!Object.hasOwn(options.livery,finish.livery)||!Object.hasOwn(options.ink,finish.ink))throw Error('Unknown finish for this rider');
  store.setItem('cape-canal.haji.'+id,JSON.stringify(finish));
}

// Project each filled square onto the posed forearm. The decal follows the
// elbow through strikes and steering, independent of rider scale and sleeve cut.
function skinMark(rider,rows){
  const elbow=rider.getObjectByName('Elbow 1'),wrist=elbow?.getObjectByName('Wrist 1');
  const skin=elbow?.children.find(p=>p.isMesh);
  if(!skin||!wrist)return;
  const mesh=new T.Mesh(skin.geometry,skin.material),ray=new T.Raycaster();
  const along=wrist.position.clone().normalize(),out=new T.Vector3(1,0,0);
  out.addScaledVector(along,-out.dot(along)).normalize();
  const across=new T.Vector3().crossVectors(along,out).normalize();
  const mid=wrist.position.clone().multiplyScalar(.49),direction=out.clone().negate(),positions=[];
  const unit=Math.min(.011,wrist.position.length()*.56/rows.length);
  function project(x,y){
    const origin=mid.clone().addScaledVector(across,(x-rows[0].length/2)*unit).addScaledVector(along,(y-rows.length/2)*unit).addScaledVector(out,.22);
    ray.set(origin,direction);
    const hit=ray.intersectObject(mesh,false)[0];
    return hit?.point.addScaledVector(out,.0018);
  }
  rows.forEach((row,y)=>[...row].forEach((cell,x)=>{
    if(cell!== '#')return;
    const p=[project(x,y),project(x+1,y),project(x+1,y+1),project(x,y+1)];
    if(p.every(Boolean))for(const i of [0,1,2,0,2,3])positions.push(...p[i].toArray());
  }));
  if(!positions.length)return;
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  const mat=new T.MeshBasicMaterial({color:'#182c32',side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  const mark=new T.Mesh(geo,mat);mark.name='Haji forearm ink';elbow.add(mark);
  return ()=>{mark.removeFromParent();geo.dispose();mat.dispose();};
}
export function applyFinish(ski,rider,requested){
  const finish=issuedFinish(rider.name,requested);
  const paint=ski.userData.paint,shell=paint&&ski.getObjectByName(paint.mesh),palette=liveries[finish.livery];
  let restorePaint;
  if(shell && palette && finish.livery!=='stock'){
    const original=shell.geometry,geometry=original.clone(),colors=geometry.attributes.color;
    const replacements=new Map();
    for(const part of ['hull','deck','hood','rail','trim']){
      if(paint[part] && palette[part])replacements.set(new T.Color(paint[part]).getHex(),new T.Color(palette[part]));
    }
    const from=new T.Color();
    for(let i=0;i<colors.count;i++){
      const to=replacements.get(from.fromBufferAttribute(colors,i).getHex());
      if(to)colors.setXYZ(i,to.r,to.g,to.b);
    }
    shell.geometry=geometry;restorePaint=()=>{shell.geometry=original;geometry.dispose();};
  }
  const rows=inks[finish.ink]?.rows,removeInk=rows&&skinMark(rider,rows);
  return ()=>{restorePaint?.();removeInk?.();};
}
