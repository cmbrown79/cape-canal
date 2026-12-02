// Geometry in the native cast's centimetres. The courtly materials, inheritance
// accounts and Key Marco wood precedents are distinguished in the R44 history plate.
import {Batch,v} from './cast-mesh.js';
import {Color} from '../vendor/three.module.js';

const ink='#28251e',soot='#39382e',gold='#dfab42',edgeGold='#ffe09a';
const pearl='#eae4ca',shell='#d1c3a0',wood='#77492d';
const featherColors={
  egret:['#f1f6f9','#cdd9e1'],heron:['#9b9f95','#6f756b'],
  spoonbill:['#ce9588','#ac7064'],ibis:['#b54c39','#943e2e'],osprey:['#665947','#392f27']
};
export const royalHull={bow:147,stern:-119,beam:51,deck:'#795337',keel:'#35342b',lip:'#bc9967',hood:'#9e744d',seat:'#4a382b',trim:'#d4be90'};

function bead(b,x,y,z,r,color){
  const rings=[[-1,.32],[-.45,.90],[.35,1],[.95,.48]].map(([a,w])=>[y+a*r,r*w,r*w,z,x]);
  b.loft(rings,color,.46);
}

// Narrow inner and broad outer vanes separate into swept groups of barbs.
// A thin shaft continues past the tip of the vane. Both surfaces are batched.
function feather(b,angle,len,width,base,back,kind,phase){
  const [main,shade]=featherColors[kind],s=Math.sin(angle),c=Math.cos(angle);
  const white=kind==='egret',shaft=white?'#c8d7df':'#9a8668';
  function at(t,w,h=0){
    const bow=Math.sin(Math.PI*t)*Math.sin(phase+.6)*3.3+t*t*Math.sin(phase*2)*2.7;
    return v(base[0]+s*len*t+c*(w+bow),base[1]+c*len*t-s*(w+bow),
      base[2]-back*t*t+2.6*Math.sin(Math.PI*t)+w*(.76*Math.sin(angle)+.22*Math.sin(phase))+h);
  }
  function blade(points,color,reverse){
    if(reverse)points.reverse();
    b.face(points,color);b.face(points.slice().reverse(),color);
  }
  const stations=[.09,.164,.259,.355,.410,.511,.60,.673,.752,.835,.900,.936];
  for(let j=0;j<stations.length-1;j++){
    const t=stations[j],n=stations[j+1];
    const plumeWidth=t=>Math.sin(Math.PI*Math.min(1,(t-.025)/.975))**.7;
    for(const side of [-1,1]){
      const wide=side<0?1.05:.66;
      const split=(j+Math.floor(phase))%4===0?.040:-.013;
      const tip=Math.min(.99,n+.091+.018*Math.sin(j+phase));
      const trailing=Math.min(tip-.014,t+.082+split);
      const edge=width*wide*(.9+.1*Math.sin(j*2.1+phase));
      const land=(u,span)=>at(u,side*span,0);
      const tint=white?(side>0?'#edf7ff':(j%4===1?'#cbdfe9':'#dceaf0')):(side>0?main:shade);
      const start=at(t,0,.43),end=at(n,0,.43);
      const shoulder=land(t+.055,plumeWidth(t)*edge*.58);
      const nextShoulder=land(n+.055,plumeWidth(n)*edge*.58);
      blade([start,shoulder,nextShoulder,end],tint,side<0);
      blade([shoulder,land(trailing,plumeWidth(t)*edge),
        land(tip,plumeWidth(n)*edge),nextShoulder],tint,side<0);
    }
  }
  // Bare quill at root and tapered rachis spanning the real vane gaps.
  for(let j=0;j<8;j++){
    const t=j/8,u=(j+1)/8,w=.55*(1-.87*t),next=.55*(1-.87*u);
    blade([at(t,-w,.49),at(t,w,.49),at(u,next,.49),at(u,-next,.49)],shaft,false);
  }
}

// Color the surface of the original octagonal body loft itself. Each section
// varies the two boundaries of the stain along the cheek or ribcage; return
// faces retain the same underlying anatomical section as the unpainted skin.
// Rogel records the use of black stain. Its extent and application here are
// studio interpretation. These are the original skin planes and bone profiles.
const charcoal=new Color('#272626'),thinCharcoal=new Color('#4b4038');
function skinTint(out,base,load,dry){
  return out.copy(charcoal).lerp(thinCharcoal,dry).lerp(base,1-load);
}
function stainedSkin(b,sections,skin,cut,borders){
  const skinColor=new Color(skin),colour=new Color(),last=borders.at(-1)[0];
  function sample(rows,t){
    if(t<=rows[0][0])return rows[0].slice(1);
    if(t>=rows.at(-1)[0])return rows.at(-1).slice(1);
    const i=rows.findIndex(row=>row[0]>=t),a=rows[i-1],z=rows[i],f=(t-a[0])/(z[0]-a[0]);
    return a.slice(1).map((n,k)=>n+(z[k+1]-n)*f);
  }
  const rows=sections.map(([y,w,d,z=0])=>[y,w,d,z]);
  const yMin=rows[0][0],yMax=rows.at(-1)[0];
  const angles=[...new Set([0,1,2,3,4,5,...borders.map(row=>row[0])])].sort((a,c)=>a-c);
  function surface(y,u,side){
    const [w,d,z]=sample(rows,y),edge=[[0,d],[w*(1-cut),d],[w,d*(1-cut)],[w,-d*(1-cut)],[w*(1-cut),-d],[0,-d]];
    const i=Math.min(4,Math.floor(u)),f=u-i;
    return v(side*(edge[i][0]+f*(edge[i+1][0]-edge[i][0])),y,z+edge[i][1]+f*(edge[i+1][1]-edge[i][1]));
  }
  for(const side of [-1,1])for(let j=1;j<angles.length;j++){
    const u0=angles[j-1],u1=angles[j],bounds=u=>sample(borders,u).slice(side<0?0:2,side<0?2:4);
    const edges=[bounds(u0),bounds(u1)];
    const levels=edges.map(([lo,hi])=>[yMin,lo-.24,lo+.23,lo+.71,lo+(hi-lo)*.28,(hi+lo)/2,hi-.67,hi-.16,hi+.29,yMax]
      .map(y=>Math.max(yMin,Math.min(yMax,y))).sort((a,c)=>a-c));
    const deposit=(y,u)=>{
      const [lo,hi]=bounds(u);
      const fade=Math.max(0,Math.min(1,(y-lo+.24)/.47,(hi-y+.29)/.45,(hi-lo)/1.8));
      const wear=.135*Math.exp(-((y-lo-(hi-lo)*.28)**2)/1.7)*Math.max(0,1-Math.abs(u-.75));
      return u<=last?fade*(.985-wear):0;
    };
    for(let k=1;k<rows.length;k++)for(let band=1;band<levels[0].length;band++){
      const clip=y=>Math.max(rows[k-1][0],Math.min(rows[k][0],y));
      const coords=[[u0,clip(levels[0][band-1])],[u1,clip(levels[1][band-1])],
        [u1,clip(levels[1][band])],[u0,clip(levels[0][band])]];
      if(coords[2][1]-coords[1][1]+coords[3][1]-coords[0][1]<1e-6)continue;
      if(side<0)coords.reverse();
      const first=b.colors.length;
      b.face(coords.map(([u,y])=>surface(y,u,side)),skin);
      coords.forEach(([u,y],i)=>{
        const dry=.16+.20*(1+Math.sin(y*.61+u*4.1+side*.42))*.5;
        skinTint(colour,skinColor,deposit(y,u),dry).toArray(b.colors,first+3*i);
      });
    }
  }
  for(const [y,top] of [[yMin,false],[yMax,true]]){
    const ring=[...Array.from({length:5},(_,i)=>surface(y,i,1)),...Array.from({length:5},(_,i)=>surface(y,5-i,-1))];
    b.face(top?ring:ring.reverse(),skin);
  }
}
function stainLimb(b,from,to,sections,skin,forearm){
  const src=v(...from),axis=v(...to).sub(src),length=axis.length(),p=v(),cross=v(),colour=new Color(),base=new Color(skin);
  axis.normalize();const first=b.positions.length;
  b.limb(from,to,sections,skin);
  for(let i=first;i<b.positions.length;i+=3){
    p.fromArray(b.positions,i).multiplyScalar(100).sub(src);
    const along=p.dot(axis),t=along/length;
    cross.copy(p).addScaledVector(axis,-along).normalize();
    const front=cross.z+.25*Math.sign(to[0]||1)*cross.x;
    const end=forearm?.30:.75;
    const load=Math.max(0,Math.min(1,(front+.28)*1.7,(end-t)*6,forearm?1:(t+.04)*6));
    skinTint(colour,base,load*(forearm?.65:.97),.18+.11*Math.cos(t*9+cross.x)).toArray(b.colors,i);
  }
}



// Shared vertices across the curved face keep the reflection continuous. The
// back follows the convex front 1.4 mm beneath it; the perimeter turns under.
function hammeredPlate(metal){
  const count=40,baseColor='#f0c568',lipColor='#e6b95b';
  function vertex(p,color){const i=metal.positions.length/3;metal.face([p],color);return i;}
  function surface(r,a){
    const edge=1+.022*Math.sin(3*a+.48)+.016*Math.sin(5*a-.6)+.009*Math.sin(9*a);
    const x=7.88*r*edge*Math.cos(a),y=7.51*r*edge*Math.sin(a)*(1+.043*Math.cos(a+.43));
    const dents=.041*Math.sin(2.15*x+.62*y)*Math.sin(1.17*y-.61*x)
      +.032*Math.sin(1.19*x-1.42*y)+.027*Math.cos(.72*x+1.13*y);
    // The outer fifth of the hammered sheet turns toward the temple. The steep
    // shoulder catches light at a grazing angle while the field stays broad.
    const lip=Math.max(0,r-.54);
    const turn=lip-.075*(1-Math.exp(-lip/.075));
    return v(x,43.8+y,21.25+1.68*(1-r*r)+.15*x-.19*y-.48*(x/7.88)**2
      -4.35*turn+.075*Math.sin(a*3)*r*r+dents);
  }
  function ring(r,depth,color){
    return Array.from({length:count},(_,i)=>{
      const p=surface(r,i*2*Math.PI/count);p.z+=depth;return vertex(p,color);
    });
  }
  function join(a,b,reverse=false){
    for(let i=0;i<count;i++){
      const n=(i+1)%count,ix=[a[i],b[i],b[n],a[i],b[n],a[n]];
      metal.indices.push(...(reverse?ix.reverse():ix));
    }
  }
  function field(depth,back){
    const p=surface(0,0);p.z+=depth;
    const center=vertex(p,baseColor);let prev=ring(.12,depth,baseColor);
    for(let i=0;i<count;i++){
      const n=(i+1)%count;metal.indices.push(center,prev[back?n:i],prev[back?i:n]);
    }
    for(const r of [.25,.39,.52,.65,.78,.88,.954]){
      const next=ring(r,depth,baseColor);join(prev,next,back);prev=next;
    }
    return prev;
  }
  let outer=field(0,false);
  for(const [r,z] of [[.973,.13],[.991,.14],[1,0],[.995,-.16],[.977,-.22]]){
    const next=ring(r,z,lipColor);join(outer,next);outer=next;
  }
  join(outer,field(-.14,true));
}
// A character sculpt for the game. The historical accounts describe the
// insignia and audience, and supply no facial measurements for this portrait.
export function royalPortrait(b,c,plate){
  const [skin,light,shade]=c.skin;
  // The chin grows out of the jaw. In profile its forward plane returns under
  // the lower lip, then meets the throat well behind the point of the chin.
  stainedSkin(b,[[-2.8,10,9.8,5.8],[.9,15.7,14.2,4.4],[5.4,19.4,17.4,3.6],
    [12,21.5,18.2,2.2],[22,22.5,18.9,1],[31,22.3,18.3,.5],
    [42,21.8,18.4,-.3],[50,19,16.4,-1],[53,15,12.3,-1.5]],skin,.36,[
      [0,18.7,18.7,18.6,18.6],[.24,18.7,18.7,18.8,18.8],
      [.37,17.5,19.4,18.1,20.0],[.48,14.6,18.8,17.7,21.3],
      [.64,12.4,21.8,17.0,22.9],[.77,12.8,22.6,15.2,23.6],
      [.94,13.8,26.1,14.9,25.2],[1.10,15.8,28.0,16.1,26.1],
      [1.29,16.6,31.8,16.7,28.6],[1.55,18.1,32.5,17.9,29.7],
      [1.82,19.2,34.3,18.4,30.2],[1.99,21.8,35.4,19.1,30.7],
      [2.12,23.2,34.8,22.2,31.6],[2.25,27.5,34.1,24.8,31.0],
      [2.39,29.7,32.3,27.4,29.5],[2.47,31.7,31.7,28.5,28.5]
    ]);
  // A recessed, tapering eye opening under a continuous supraorbital ridge.
  // The iris sits behind the overhang. The orbital fold shares the skin tones.
  for(const side of [-1,1]){
    const face=(points,tint)=>{
      const ps=points.map(([x,y,z])=>v(side*x,y,z));
      b.face(side<0?ps.reverse():ps,tint);
    };
    b.loft([[19,2.1,3.3,1,side*22],[22,3.3,4.6,1,side*22.4],
      [30.6,3.6,4.1,-.2,side*22.6],[33.1,2.4,2.8,-.3,side*22.1]],skin);
    b.rod([side*25,27,-.6],[side*24.9,23.5,1.1],1.15,1.1,shade);
    face([[3.6,29.7,20.3],[8.5,28.3,20.6],[14.7,29.05,20.1],[17,30.1,18.8],
      [12.5,32.0,20.2],[7.1,32.1,20.5]],shade);
    face([[4.9,30.25,20.7],[8.5,29.45,20.97],[12.8,29.7,20.95],[15.25,30.36,20.55],
      [12.4,31.36,20.96],[8.5,31.57,21.05]],'#c4b7a0');
    b.box(side*9.9,30.48,21.12,3.7,1.94,.38,'#332a21');
    face([[2.6,32.25,21.15],[7.2,31.25,21.8],[12.6,31.25,21.65],[17.7,32.45,19.55],
      [14.7,35.35,21.0],[7.8,35.6,22.15],[3.6,34.7,21.95]],skin);
    face([[3.6,34.7,21.95],[7.8,35.6,22.15],[14.7,35.35,21.0],[17.7,32.45,19.55],
      [18,34.4,18.4],[15.5,37.0,19.55],[7.7,37.25,20.0],[3,36.1,20.1]],'#856143');
    b.rod([side*4.9,35.2,22.15],[side*12.9,35.7,21.75],1.45,1.08,c.hair[0]);
    b.rod([side*12.9,35.7,21.75],[side*16.5,34.45,20.45],1.08,1.0,c.hair[0]);
  }
  b.loft([[18.4,3.9,2.4,22.3],[20.5,5.1,3.1,23.4],[23.3,4.3,3.45,23.3],
    [31.8,2.55,2.6,21.0],[35,2.7,2.2,19.5]],skin,.36);
  b.line([[-8.8,12.5,20.45],[-4.3,12.8,21.08],[0,12.4,21.45],[4.9,12.7,21.0],[8.8,12.45,20.45]],1.45,1.2,'#604235');
  b.rod([-4.6,10.9,21.2],[4.6,10.85,21.25],1.25,1.05,light);
  royalHead(b,c,22,plate);
}
export function royalHead(b,c,w,metal=b){
  b.loft([[8,11,7,-13],[22,16,7,-14],[41,19,10,-11]],c.hair[1]);
  b.loft([[34,w-1,12,-7],[44,w,18,-1],[52,w-3,17,-1],[55,w-8,13,-2]],c.hair[0]);
  b.loft([[51,7,7,-6],[55,10.5,9.5,-7],[62,10.8,10,-8],[65,7,6,-9]],c.hair[0]);
  const outer=['heron','osprey','egret','heron','egret','osprey','egret','heron','egret','osprey','egret','heron','egret'];
  outer.forEach((kind,i)=>{
    const a=(i-6)*.197+.023*Math.sin(i*4),len=51+7*Math.cos(a)+4*Math.sin(i*2.5);
    feather(b,a,len,3.9+(i%3)*.44,[8*Math.sin(a),56-Math.abs(a)*1.8,-9-2*Math.cos(a)],24+10*Math.cos(i*1.93),kind,i);
  });
  const middle=['osprey','egret','spoonbill','ibis','egret','ibis','spoonbill','egret','osprey'];
  middle.forEach((kind,i)=>{
    const a=(i-4)*.253+.055;
    feather(b,a,32+4*Math.cos(a)+2*Math.sin(i*2.1),4.3,[10*Math.sin(a),54.5,1.8],4+5*Math.cos(i),kind,i+.8);
  });
  for(const side of [-1,1]){
    // Two separate strands pass over the head and return behind the ears.
    for(let strand=0;strand<2;strand++){
      const thread=[];
      for(let i=0;i<=9;i++){
        const t=i/9,a=.12+t*2.36,y=43.4+5.8*Math.sin(a)-.6*strand;
        const q=[side*(5+16*Math.sin(a)+strand*1.25),y+strand*2.6,20.3*Math.cos(a)-1.4*strand];
        thread.push(q);if(i%2===0||strand===0)bead(b,...q,strand?1.07:1.26,i%4===0?'#b28a4f':shell);
      }
      b.line(thread,1.1,1.1,ink);
    }
  }
  for(const side of [-1,1]){
    const z=21.25+side*.79-.19*4.7;
    const cord=[[side*11,47.4,18.1],[side*8.95,47.9,19.45],[side*7.0,48.2,z-.35],
      [side*5.84,48.64,z+.20],[side*5.28,48.48,z+.45],[side*5.1,49.15,z-.3]];

    b.line(cord,.66,.65,'#766347');
    for(const [i,r,tint] of [[0,.77,shell],[1,.83,'#ae8a4c'],[2,.74,pearl]])
      bead(b,...cord[i],r,tint);
  }
  hammeredPlate(metal);
}
export function royalGarment(b,c,metal){
  // Flesh and black stain under open hide shoulders continue into the neck.
  stainedSkin(b,[[1,23.6,12.6],[10,26.6,14.4],[23,32.9,16.1],[34,36.8,16.1],[40,36,13.5],[45,26,11.8],[51,11.8,9.65]],c.skin[0],.32,[
    [0,24.0,30.1,24.0,30.1],[.25,21.0,34.1,24.4,32.1],
    [.58,20.2,37.9,26.7,32.9],[.80,23.7,41.5,29.0,34.3],
    [1.07,27.4,45.0,31.1,35.7],[1.34,29.3,45.6,31.0,36.6],
    [1.69,31.1,44.4,31.6,36.6],[2.00,32.7,43.6,32.0,36.1],
    [2.31,34.2,41.6,33.9,35.6],[2.60,36.2,39.3,34.1,34.1],
    [2.72,37.2,37.2,34.1,34.1]
  ]);
  b.loft([[44,15.2,10.3],[51,11.2,9.3],[61,10.5,9.1,.55]],c.skin[0],.32);
  // Separate catenaries, with the suspended shell fitted on the moving spine.
  for(const [y,z,drop,count,r,color] of [[45,9.7,7,14,1.34,pearl],[43,11.4,9.5,12,1.02,'#b99453'],[41.2,12.4,13,12,1.48,'#c9c3ae']]){
    const strand=[];
    for(let i=0;i<=count;i++){
      const t=i/count*2-1,q=[18.3*t,y-drop*(1-t*t),z+4.0+(1-t*t)*3.65];
      strand.push(q);bead(b,...q,r,i%4===1&&color===pearl?'#a69c75':color);
    }
    b.line(strand,1.1,1.0,'#7d7158');
  }
  b.loft([[-3,24.3,13.25],[2.4,24.6,13.7],[5,24,13.45]],'#6a4833');
  metal.box(0,2.4,14,4.2,3.1,1.05,'#a69062');
}
// The painted hide is gathered on the standard shoulder. Four contour rows
// carry its weight around the flanks, exposing the pulse arm and the chest.
export function royalMantle(b,mounted,folded=false){
  // Neckline, over-shoulder fold, hip fold, and irregular hem, in model cm.
  const panels=[
    [[8,44,13],[14,35,16.7],[17,5,17.8],[19,-46,16]],
    [[12,45,12.6],[18,37,19.4],[22,5,22],[28,-43,22]],
    [[18,46.5,11],[26,38.5,20.2],[32,6,18.8],[40,-51,18.5]],
    [[22,47,7],[34,37,17],[40,5,17.4],[49,-46,15.8]],
    [[24,48,4],[39,35,13.5],[43,7,12],[53,-48,11]],
    [[25,47,0],[40,36,5.2],[45,3,3.9],[57,-41,1.5]],
    [[24,47,-4],[37,34,-1],[43,2,-4.2],[53,-44,-6]],
    [[22,46,-8],[37,34,-10.4],[44,0,-14],[52,-39,-19]],
    [[17,45,-11],[29,33,-16],[35,-1,-25],[45,-36,-35]],
    [[12,44,-11],[23,31,-15],[27,-2,-22],[34,-41,-30]],
    [[4,43,-11],[11,32,-19],[14,-1,-30],[22,-44,-40]],
    [[-4,43,-11],[-2,31,-16],[0,-2,-23],[2,-40,-32]],
    [[-11,42,-10],[-11,31,-18],[-16,-1,-27],[-23,-35,-36]],
    [[-18,41,-7],[-22,30,-14],[-29,-1,-21],[-36,-29,-30]],
    [[-23,40,-4],[-30,29,-9],[-35,0,-14],[-43,-20,-20]],
    [[-25,39,-.5],[-31,29,-2],[-33,6,-5],[-37,-9,-9]]
  ];
  const rows=[0,.16,.54,1];
  // The front edge turns behind the supported forearm. The side fold
  // falls outside the seat, then climbs over the two stern uprights.
  const hems=[
    [34,19,11],[39,16,12],[44,8,9],[49,-8,5],
    [52,-23,0],[54,-29,-4],[53,-24,-8],[50,-16,-12],
    [46,-6,-15],[41,3,-16],[28,12,-15],[4,15,-16],
    [-22,18,-17],[-33,21,-16],[-39,24,-12],[-38,30,-7]
  ];
  // When the hull throws the weight or a leg lifts, gather the same
  // panels beside the ribs. Both forms share every vertex and pigment.
  const tucked=[
    [22,41,12],[27,40,13],[30,39,11],[34,38,6],
    [36,37,1],[36,36,-5],[32,35,-11],[29,34,-14],
    [25,32,-16],[21,28,-17],[14,24,-18],[3,22,-18],
    [-19,19,-18],[-28,23,-16],[-34,25,-13],[-36,30,-7]
  ];
  function at(i,t,gathered=folded){
    if(gathered==='sleeve'){
      // Lifting the forearm gathers only the front panel. The back hem hangs.
      const u=Math.min(1,Math.max(0,(i-4)/4));
      return at(i,t,false).lerp(at(i,t,true),1-u*u*(3-2*u));
    }
    const q=panels[i];
    const j=t<=rows[1]?0:t<=rows[2]?1:2,part=(t-rows[j])/(rows[j+1]-rows[j]);
    const p=v(...q[j]).lerp(v(...q[j+1]),part);
    // Open the yoke over the outer clavicle. Gravity closes the lower folds;
    // their alternating deep returns give the hide thickness in side light.
    const weight=Math.sin(t*Math.PI*.72),fold=Math.sin(i*2.38+.45);
    p.x*=1.15-.08*t;
    p.y+=2.7*(1-t)-3.8*weight;
    p.z+=Math.sign(p.z||1)*(1.6+weight*(2.4+3.6*fold));
    if(!mounted){
      if(i<5){p.z+=7.5*t*t;p.y-=4*t;}
      // The seated forearm emerges between the shoulder fold and the hem.
      if(i<8)p.x-=7.8*Math.sin(Math.PI*t)**2;
    }
    // On the saddle the hide is gathered back, off the boards, knees and bars.
    if(mounted){
      // Gather the hem on the outer hip. The wood rails sweep forward behind
      // the rider, so the back bight folds up toward the ribs.
      const gather=Math.max(0,(t-.23)/.77);
      p.y+=48*gather;
      if(p.z<0)p.z*=1-.59*gather;
      p.x*=1-.075*gather;
      const seated=(gathered?tucked:hems)[i];
      const settle=gathered?t:Math.min(1,Math.max(0,(t-.24)/.76));
      const q=gathered?Math.sqrt(settle):settle*settle*(3-2*settle);
      p.x+=(seated[0]-p.x)*q;
      p.y+=(seated[1]-p.y)*q;
      p.z+=(seated[2]-p.z)*q;
    }
    return p;
  }
  const twoSided=(points,tint,lining)=>{b.face(points,tint);b.face(points.slice().reverse(),lining);};
  // Bias-cut hide hangs in longitudinal folds. Two broad areas of earth
  // pigment turn down individual folds; each tapers before reaching the hem.
  function fall(i,u,t){
    const p=at(i,t).lerp(at(i+1,t),u);
    const ridge=Math.sin(Math.PI*u)*Math.sin(t*Math.PI*.82)*((i%3===0)?-3.7:3.1);
    const radial=v(p.x,0,p.z*1.6).normalize();
    return p.addScaledVector(radial,ridge*(mounted?.55:1));
  }
  const hide=['#d9c6a2','#decca7','#dcc9a3','#d7c39e'];
  const tanned=['#bc8c54','#bd905a','#c79c66','#c6985f'];
  const heights=[0,.10,.16,.29,.43,.54,.68,.81,.92,1];
  for(let i=0;i<panels.length-1;i++){
    for(let row=1;row<heights.length;row++){
      const lo=heights[row-1],hi=heights[row];
      function stops(t){
        const sweep=i===1||i===7?.84*Math.sin(Math.PI*Math.min(1,t*1.09))**.70:
          i===2||i===8?.43*Math.sin(Math.PI*Math.min(1,(t+.03)*1.025))**1.3:0;
        const center=.43+.14*Math.sin(2.9*t+i*.77);
        return [0,center-sweep*.50,center-sweep*.38,center+sweep*.50,1];
      }
      const low=stops(lo),high=stops(hi);
      for(let n=1;n<low.length;n++){
        if((low[n]-low[n-1])+(high[n]-high[n-1])<.0001)continue;
        const base=hide[i%4];
        const tint=n===3?tanned[i%4]:n===2?'#cbad82':base;
        const a=fall(i,low[n-1],lo),b0=fall(i,high[n-1],hi),c=fall(i,high[n],hi),d=fall(i,low[n],lo);
        twoSided([a,b0,c,d],tint,'#a48763');
        if(hi===1){
          const inner=q=>v(q.x*.995,q.y+.28,q.z*.985);
          twoSided([b0,inner(b0),inner(c),c],'#aa8d64','#977a58');
        }
      }
    }
  }
  // A second thickness folds out over this shoulder. Its lower edge stands
  // off the hanging curtain, so the overlap casts a real side silhouette.
  const yoke=[[8,44.6,14.1],[13,48,11.1],[21,50,7.7],[26,49.4,3],[28,48,-2],[25,47,-8],[18,46,-11],[11,45,-12.1]];
  const end=[[13.8,35,18.1],[20.1,34.3,21.9],[30,32.1,22.2],[38,29.5,16.7],[42,30,6.2],[39,29,-4],[33,31,-13],[25,32,-16.5]];
  for(let i=1;i<yoke.length;i++){
    const p=(j,t)=>{
      const q=v(...yoke[j]).lerp(v(...end[j]),t);
      return v(q.x*1.15,q.y+2.8-t*2.3+(folded?10*t:0),q.z+Math.sign(q.z||1)*(3+t*2.6)-(folded?4*t:0));
    };
    for(const [lo,hi,color] of [[0,.51,'#e5d5b5'],[.51,.95,'#e4d3b1'],[.95,1,'#d8c6a6']])
      twoSided([p(i-1,lo),p(i-1,hi),p(i,hi),p(i,lo)],color,'#b4986e');
  }
  b.rod([9.5,42,15.3],[15.6,45.4,14.0],1.8,1.75,'#bba27b');
}
export function royalLeg(b,k,a){
  // The bare shin stays visible between two spaced bead strings.
  const start=v(...k),end=v(...a),axis=end.clone().sub(start).normalize();
  const front=v(1,0,0).cross(axis).normalize(),side=axis.clone().cross(front);
  for(const [t,r] of [[.45,8.35],[.72,6.65]]){
    b.limb(k,a,[[t-.022,r,r],[t+.028,r,r]],'#6e5740');
    const middle=start.clone().lerp(end,t);
    for(let i=0;i<10;i++){
      const turn=2*Math.PI*i/10;
      const p=middle.clone().addScaledVector(side,r*Math.cos(turn)).addScaledVector(front,r*Math.sin(turn));
      bead(b,p.x,p.y,p.z,1.07,i%3?pearl:'#9c8051');
    }
  }
}
// Partition each occupied deltoid facet at the edge of the stain. The outer
// shoulder and front of the biceps catch light in the riding and seated poses.
function stainedShoulder(b,elbow,sections,skin){
  const axis=v(...elbow).normalize(),across=v(1,0,0);
  const depth=across.clone().cross(axis).normalize();
  across.crossVectors(axis,depth);
  const edge=[[-.7,1],[.7,1],[1,.7],[1,-.7],[.7,-1],[-.7,-1],[-1,-.7],[-1,.7]];
  const base=new Color(skin),colour=new Color();
  const outer=Math.sign(elbow[0]);
  function rim(u){
    const i=Math.floor(u)%8,f=u-Math.floor(u);
    const [x,z]=edge[i],[nextX,nextZ]=edge[(i+1)%8];
    return [x+(nextX-x)*f,z+(nextZ-z)*f];
  }
  function section(t){
    const index=sections.findIndex(row=>row[0]>=t);
    if(index<1)return (index===0?sections[0]:sections.at(-1)).slice(1);
    const a=sections[index-1],z=sections[index],f=(t-a[0])/(z[0]-a[0]);
    return [a[1]+f*(z[1]-a[1]),a[2]+f*(z[2]-a[2])];
  }
  function point(t,u){
    const [w,d]=section(t),[x,z]=rim(u);
    return v(...elbow).multiplyScalar(t).addScaledVector(across,x*w).addScaledVector(depth,z*d);
  }
  function edges(u){
    const [x,z]=rim(u),normal=across.clone().multiplyScalar(x).addScaledVector(depth,z);
    const a=Math.atan2(outer*normal.x,normal.z);
    // A loaded sweep over the cap thins toward the front and rear skin.
    const coverage=Math.max(0,Math.min(1,(a+.80)/.78,(2.79-a)/.60));
    const middle=.32+.15*Math.sin(a-.4);
    const spread=.175*coverage*(1+.22*Math.sin(a*4.8+outer));
    return [middle-spread,middle+spread+.014*Math.sin(9*a)];
  }
  const start=sections[0][0],end=sections.at(-1)[0];
  const cuts=u=>{
    const [a,c]=edges(u);
    return [start,a-.008,a+.006,a+.035,(a+c)/2,c-.020,c-.003,c+.006,end]
      .map(t=>Math.max(start,Math.min(end,t))).sort((x,y)=>x-y);
  };
  for(let j=0;j<24;j++){
    const us=[j/3,(j+1)/3],left=cuts(us[0]),right=cuts(us[1]);
    for(let i=1;i<sections.length;i++)for(let k=1;k<left.length;k++){
      const clip=t=>Math.min(sections[i][0],Math.max(sections[i-1][0],t));
      const coords=[[us[0],clip(left[k-1])],[us[1],clip(right[k-1])],[us[1],clip(right[k])],[us[0],clip(left[k])]];
      if(coords[2][1]-coords[1][1]+coords[3][1]-coords[0][1]<1e-8)continue;
      const index=b.colors.length;
      b.face(coords.map(([u,t])=>point(t,u)),skin);
      for(const [h,[u,t]] of coords.entries()){
        const [lo,hi]=edges(u);
        const load=Math.max(0,Math.min(1,(t-lo+.008)/.014,(hi-t+.006)/.009,(hi-lo-.015)/.09));
        skinTint(colour,base,load*.99,.20+.2*Math.sin(u*1.1+t*15)**2).toArray(b.colors,index+h*3);
      }
    }
  }
  for(const t of [start,end]){
    const ring=edge.map((_,u)=>point(t,u));
    b.face(t===start?ring.reverse():ring,skin);
  }
}

export function royalArm(b,fore,elbow,wrist,c){
  // A continuous deltoid and triceps carry the bare upper arm into the ribs.
  const upper=[[-.10,6.9,7.4],[.08,9.4,9.7],[.28,10.0,9.5],[.60,8.6,8.8],[.83,7.25,7.5],[1.03,6.2,6.45]];
  const lower=[[-.07,6.25,6.25],[.12,7.45,7.7],[.29,7.6,7.35],[.55,6.1,6.35],[.83,4.85,5.0],[1.02,4.05,4.2]];
  stainedShoulder(b,elbow,upper,c.skin[0]);
  stainLimb(fore,elbow,wrist,lower,c.skin[0],true);
}
export function carvedStandard(b,x=0,base=-15,z=0){
  // A painted relief bird in side profile on a carved upright. Outline and
  // gouged planes refer to the plaques and figureheads, not a replica regalia.
  const q=(dx,y,dz)=>[x+dx,base+y,z+dz];
  b.limb(q(0,0,0),q(0,73,0),[[0,1.95,1.75],[.11,2.35,2.0],[.83,1.8,1.7],[1,3.8,2.55]],wood);
  b.loft([[base+66,3.1,2.05,z,x],[base+70,5.5,3.65,z,x],[base+75,5.4,3.70,z,x]],'#513c2c');
  const outline=[[-9,76],[-13,85],[-7,83],[-3,82],[1,87],[1,94],[4,99],[8.5,99],[11,96],[19,93],[10.2,92],[8.4,85],[7.5,79],[4,75],[-3,72]];
  for(const s of [-1,1]){
    const pts=outline.map(([dx,dy])=>v(...q(dx,dy,1.6*s)));
    // Relief is concave; use small convex facets for the body and neck.
    const facet=(p,col)=>{const f=p.map(([dx,dy])=>v(...q(dx,dy,s*1.85)));b.face(f,col);b.face(f.reverse(),col);};
    facet([[-13,85],[-4,82],[1,86],[7.8,85],[7.5,79],[3,75],[-3,72],[-9,76]],'#916340');
    facet([[1,86],[1,94],[4,99],[8.5,99],[11,96],[10.2,92],[8.4,85]],wood);
    facet([[10,96],[19,93],[10.2,92]],'#382f24');
    for(let i=0;i<pts.length;i++)if(s===1){
      const a=pts[i],c=pts[(i+1)%pts.length];b.face([a,c,v(c.x,c.y,z-1.6),v(a.x,a.y,z-1.6)],'#61442e');
    }
    b.line([q(-8,81,s*2.01),q(-3,77,s*2.01),q(3,79,s*2.01),q(6,83,s*2.01)],1.35,1.15,ink);
    b.box(x+6.9,base+95.2,z+s*2.04,2.6,1.2,.65,ink,0,0,.1);
  }
}
// Edge-on bird heads and incised eyes form the termini of the rails. The long
// upper surface is the bearing surface of an armrest, continuous into its neck.
function birdRail(b,x,y,z,length,width){
  const end=z+length,half=width*.5;
  const profile=[[z,y-8],[z,y],[end-9,y],[end-8,y+4.6],[end-5,y+6],[end-1,y+5.3],
    [end+1,y+3],[end+8,y+.5],[end+1,y+.5],[end-1,y-3.8],[end-7,y-7.4],[z+7,y-8.8]];
  const side=(yz,s)=>v(x+half*s,yz[1],yz[0]);
  for(const s of [-1,1]){
    const facet=(points,c)=>{
      const ps=points.map(q=>side(q,s));b.face(ps,c);b.face(ps.reverse(),c);
    };
    facet([[z,y-8],[z,y],[end-9,y],[end-7,y-7.4],[z+7,y-8.8]],'#8f623d');
    facet([[end-9,y],[end-8,y+4.6],[end-5,y+6],[end-1,y+5.3],[end+1,y+3],[end+1,y+.5],[end-1,y-3.8],[end-7,y-7.4]],wood);
    facet([[end+1,y+3],[end+8,y+.5],[end+1,y+.5]],ink);
    b.box(x+s*(half+.21),y+2.3,end-3.7,.63,1.45,2.2,ink);
    b.line([[x+s*(half+.18),y-3,z+3],[x+s*(half+.18),y-4.7,end-12],[x+s*(half+.18),y-2,end-6]],.82,.72,'#c49b65');
  }
  for(let i=0;i<profile.length;i++){
    const a=profile[i],c=profile[(i+1)%profile.length];
    const pts=[side(a,-1),side(c,-1),side(c,1),side(a,1)];
    b.face(pts,'#a0784e');b.face(pts.reverse(),'#a0784e');
  }
}
function panel(b,profile,z,thickness,color){
  // Horizontal runs keep the concave openwork out of the cross rails.
  for(let i=1;i<profile.length;i++){
    const [left,lo,hi]=profile[i-1],[right,bottom,top]=profile[i];
    const points=[[left,lo],[right,bottom],[right,top],[left,hi]];
    for(const side of [-1,1]){
      const ps=points.map(([x,y])=>v(x,y,z+side*thickness/2));
      b.face(side===1?ps:ps.reverse(),color);
    }
    for(const [a,c] of [[points[3],points[2]],[points[1],points[0]]]){
      const ps=[v(...a,z-thickness/2),v(...c,z-thickness/2),v(...c,z+thickness/2),v(...a,z+thickness/2)];
      b.face(ps,'#b28b61');b.face(ps.reverse(),'#b28b61');
    }
  }
}
let courtFurniture,sternFurniture;
export function royalAudienceSeat(){
  if(courtFurniture)return courtFurniture.clone();
  const b=new Batch(),timber='#745038',edge='#a97d50',dark='#4b3829';
  // Steps and four legs carry the chair platform; the middle remains open so
  // daylight separates the furniture legs, bare shins and ankle strings.
  b.loft([[0,66,52,10],[4,66,52,10],[11,65,51,10]],timber,.11);
  b.loft([[10.5,62,45.5,5],[15,62,45.5,5]],edge,.11);
  for(const side of [-1,1]){
    b.loft([[14,5.8,6,-23,side*44],[23,4.6,5,-23,side*44],[78,4.3,4.6,-23,side*43],
      [95,5,5,-23,side*43]],timber);
    b.loft([[14,5.9,6.6,17,side*45],[24,4.4,5,17,side*45],[83,4,4.6,17,side*45],
      [103,4.8,5.3,17,side*47]],timber);
    b.limb([side*45,51,20],[side*44,79,-19],[[0,2.6,2.2],[1,2.7,2.2]],edge);
    b.box(side*30,26.8,37,6,25.5,16,dark);
  }
  b.loft([[36,39.5,18,37],[40,40.5,19,37],[42,40.5,19,37]],edge,.10);
  b.box(0,83.2,-1,94,5.5,55,dark);b.loft([[85,49,28,-1],[88,49,28,-1]],edge,.095);
  // Raised back: a broad carved yoke and two swept uprights stay below the
  // feather fan. Cut-through windows let the head remain a separate silhouette.
  for(const side of [-1,1]){
    b.loft([[80,5.9,5.4,-25,side*44],[112,5.0,5.4,-30,side*46],[139,6.0,5.4,-34,side*49],
      [157,6.3,6.2,-37,side*52],[178,5.7,5.3,-39,side*54],[187,3.2,4.3,-40,side*54]],timber);
    for(const y of [122,126,151])b.box(side*(y<140?47:51),y,-28-(y-122)*.13,10,.92,1.2,edge);
    b.rod([side*46,102,-28],[side*47,109,23],7,6.5,dark);
    birdRail(b,side*47.5,111.5,-27,59,9.5);
  }
  // A painted relief panel in the back field and a higher crest rail frame the
  // body. The contour comes from the commissioned furniture design.
  panel(b,[[-47,94,143],[-28,97,146],[0,96,143],[28,97,146],[47,94,143]],-31,5.4,'#826043');
  for(const side of [-1,1]){
    b.line([[side*39,137,-27.9],[side*32,130,-27.9],[side*17,125,-27.9]],2.2,1.4,'#bc9667');
    b.line([[side*39,134,-27.85],[side*32,127,-27.85],[side*17,122,-27.85]],1.15,1.15,dark);
    b.rod([side*30,141,-32],[side*34,166,-35],5.5,4.8,wood);
  }
  const yoke=[[-56,168,180],[-49,167,183],[-38,164,178],[-21,162,174],[0,161,175],[21,162,174],[38,164,178],[49,167,183],[56,168,180]];
  panel(b,yoke,-37,6.3,wood);
  b.line(yoke.map(([x,lo])=>[x,lo+3.0,-33.5]),2.0,1.25,'#d0ae76');
  carvedStandard(b,-53,97,-40);
  courtFurniture=b.mesh('Raised audience seat with carved armrests');
  return courtFurniture.clone();
}
export function royalSkiFurniture(){
  if(sternFurniture)return sternFurniture.clone();
  const b=new Batch();
  // Two separate hull-mounted uprights carry an open transom. The centre of
  // the upper rail stays below the mounted shoulders and clear of both grips.
  for(const s of [-1,1]){
    b.loft([[27,5,8,-77,s*30],[43,4.8,7.4,-76,s*30],[63,4.6,5.8,-70,s*32],
      [86,4.8,4.5,-67,s*33],[92,3.5,4,-66,s*33]],wood);
    b.line([[s*31,37,-84],[s*31,58,-81],[s*33,79,-74]],2.4,1.8,'#b18c5a');
    birdRail(b,s*32,83,-72,36,6.7);
  }
  b.loft([[34,22,5.0,-74],[47,25,5.0,-73],[58,23,4.2,-69]],'#76533a');
  panel(b,[[-34,74,83],[-26,72.5,83],[-12,69,78],[0,67,77],[12,69,78],[26,72.5,83],[34,74,83]],-72,6.8,'#906b46');
  for(const s of [-1,1]){
    b.line([[s*31,80,-75.7],[s*23,78,-75.7],[s*12,75,-75.7],[0,71,-75.7]],1.6,1.2,'#cfb283');
    carvedStandard(b,s*33,s<0?40:31,-83);
    b.loft([[28,5.0,5.6,-83,s*33],[43,4.6,5.1,-83,s*33]],'#5e422d');
  }
  sternFurniture=b.mesh('Carved bird standards and royal transom');
  return sternFurniture.clone();
}

// The world and sheet use a hemisphere light without a reflection texture.
// Treat its sky/ground irradiances as a diffuse environment distribution.
// Only the gold BRDF receives this indirect specular term. A supplied envMap
// takes precedence; light direction, color and intensity track the live scene.
export function fitGoldReflection(material){
  material.onBeforeCompile=shader=>{
    const anchor='#include <lights_fragment_end>';
    shader.fragmentShader=shader.fragmentShader.replace(anchor,anchor+`
#if NUM_HEMI_LIGHTS > 0 && !defined(USE_ENVMAP)
  vec3 goldReflection = reflect(-geometryViewDir, geometryNormal);
  vec3 goldIncident = vec3(0.0);
  for (int i = 0; i < NUM_HEMI_LIGHTS; ++i) {
    float sky = 0.5 + 0.5 * dot(goldReflection, hemisphereLights[i].direction)
        * (1.0 - material.roughness * material.roughness);
    goldIncident += mix(hemisphereLights[i].groundColor, hemisphereLights[i].skyColor, sky) * RECIPROCAL_PI;
  }
  reflectedLight.indirectSpecular += goldIncident * EnvironmentBRDF(geometryNormal, geometryViewDir,
      material.specularColor, material.specularF90, material.roughness);
#endif`);
  };
  return material;
}
