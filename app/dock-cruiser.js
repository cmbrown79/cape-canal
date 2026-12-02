// A Gulf cabin cruiser held fore and aft between two dolphins. Model coordinates
// are centimetres: the hardtop and raked glass give the hull its midsize profile.
import * as T from '../vendor/three.module.js';
import {Batch, v} from './cast-mesh.js';

export function makeCruiser() {
  const shell=new Batch(), trim=new Batch(), lamps=new Batch(), panes=new Batch();
  const cream='#f1edda', buff='#d5c8a9', blue='#355663', glass='#365966';
  const stations=[[-380,121,96],[-316,141,100],[-140,151,101],[36,147,106],[174,130,119],[278,85,137],[348,35,153],[383,4,159]];
  const colors=[cream,'#445f66',cream,blue,'#80928e','#4d676a','#4d676a','#80928e',blue,cream,'#445f66',cream,buff];
  shell.solid(stations.map(([z,w,h])=>[
    [-w*.91,h],[-w,h-3],[-w,h-9],[-w*.96,h-33],[-w*.88,19],[-w*.62,1],[0,-23],
    [w*.62,1],[w*.88,19],[w*.96,h-33],[w,h-9],[w,h-3],[w*.91,h]
  ].map(([x,y])=>v(x,y,z))),cream,(_,i)=>colors[i]);
  // Raked pilothouse with inset, individually divided panes. A deep overhang
  // shades the glass, leaving a thin ivory roofline against the trees.
  shell.loft([[101,121,188,-15],[145,112,172,-33],[165,99,147,-48]],cream,.19);
  shell.loft([[164,97,143,-50],[239,84,118,-70]],glass,.22,(j,i)=>i===1||i===7?'#688a91':glass);
  shell.loft([[237,100,143,-62],[247,109,150,-63],[253,102,145,-63]],cream,.22);
  shell.box(0,254,-95,95,4,51,'#697d80');
  shell.loft([[253,23,17,-38],[268,20,15,-38],[275,10,8,-38]],cream,.40);
  trim.rod([38,248,-118],[46,339,-135],2.6,2.6,'#c4cfcb');
  for (const side of [-1,1]) {
    for (const z of [-163,-72,18]) trim.rod([side*98,163,z],[side*85,239,z-10],4.5,4.5,'#c2ccbe');
    trim.rod([side*57,164,89],[side*48,238,46],5,5,cream);
    trim.rod([side*120,104,-233],[side*92,233,-191],5.6,5.6,'#ecdfc3');
    shell.box(side*104,125,-281,13,35,109,cream);
    for (const z of [-160,-104,-48,8]) {
      trim.box(side*147,83,z,4,15,34,'#b2c0b5');
      trim.box(side*149.5,83,z,2,9,25,'#334c59');
    }
    const rail=[[side*123,158,98],[side*115,168,165],[side*74,182,271],[side*29,192,346],[0,194,367]];
    trim.line(rail,3.3,3.3,'#e4e6d3');
    for(const [x,y,z] of rail.slice(0,4)) trim.rod([x,y-33,z],[x,y,z],2.9,2.9,'#b9c8bf');
    lamps.box(side*89,211,-142,3.7,12,28,'#ffdba1');
  }
  shell.box(0,104,-319,163,13,51,'#d0ad82');
  shell.box(0,121,-341,166,34,14,'#f0e2c6');
  shell.box(0,65,-399,216,9,45,'#a58161');
  trim.line([[-67,66,-414],[-67,12,-417],[-30,12,-417],[-30,66,-414]],4,4,'#b6c5bf');
  for (const y of [25,43]) trim.box(-48.5,y,-417,37,2.8,3,'#b6c5bf');
  for (const [x,z,bx,bz] of [[182,262,111,181],[196,-355,124,-302]]) {
    trim.box(x,50,z,16,200,16,'#796b50');trim.box(x,14,z,17,44,17,'#58685c');
    trim.box(x,148,z,19,6,19,'#ac9d7b');
    trim.line([[bx,108,bz],[(bx+x)*.5,97,(bz+z)*.5],[x,133,z]],3,3,'#c4b48c');
  }
  for (const z of [-212,-119]) {
    trim.line([[137,103,z],[151,84,z+5],[154,66,z+5]],1.8,1.8,'#c2ae87');
    trim.loft([[30,5,5,z+5,154],[37,9,9,z+5,154],[60,9,9,z+5,154],[67,4,4,z+5,154]],'#e3ded0',.35);
  }
  // The flybridge helm, raked enclosure and navy bimini leave daylight between
  // the two roofs. Side glass follows the pilothouse taper, below the drip edge.
  shell.loft([[251,75,105,-77],[272,69,90,-88]],cream,.24);
  shell.box(0,284,-132,97,17,40,'#d0ab86');
  shell.box(0,298,-148,104,35,10,cream);
  shell.box(5,288,-32,70,38,35,'#b9b7a9',-.14);
  trim.rod([0,309,-45],[0,318,-56],9,9,blue);
  for(const side of [-1,1]) {
    for(const z of [-157,-34]) trim.rod([side*69,267,z],[side*71,337,z+16],4.3,4.3,'#acbfc0');
    const z=-72;
    panes.face([v(side*97,172,z-52),v(side*97,172,z+46),
      v(side*86,229,z+34),v(side*86,229,z-56)],'#fff3d5');
    trim.line([[side*72,269,-160],[side*72,296,-153],[side*65,296,-90]],3.4,3.4,cream);
  }
  shell.loft([[335,78,89,-87],[342,83,98,-85],[347,78,92,-84]],'#325d69',.16);
  trim.rod([-66,341,-132],[-69,404,-144],2.3,2.3,'#a3b5b5');
  const root=new T.Group();
  const cabinLight=new T.MeshStandardMaterial({vertexColors:true,roughness:.55});
  root.add(shell.mesh('Ivory cruiser hull and pilothouse',new T.MeshStandardMaterial({vertexColors:true,roughness:.38})),
    trim.mesh('Bow rail, swim ladder and mooring dolphins',new T.MeshStandardMaterial({vertexColors:true,roughness:.57})),
    lamps.mesh('Cruiser reading lamps',cabinLight));
  const glazing = new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  root.add(panes.mesh('Cruiser cabin glazing',glazing));
  root.rotation.y=-1.02;
  root.traverse(m=>{if(m.isMesh)m.castShadow=false;});
  return {root,lamps:cabinLight,setNight(night) {
    glazing.color.setHex(night?0xeac88f:0x748f92);
  }};
}
