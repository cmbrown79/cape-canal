// Design studies from the owner's descriptions. Face shapes, pigments, wardrobe and
// fictional graphics are art direction pending the owners' likeness review.
import {royalHead,royalGarment,royalHull} from './king-regalia.js';
import {motif,v} from './cast-mesh.js';

export const icons={
  'king-carlos':{skin:['#a46c48','#c68e62','#784b36'],hair:['#332d24','#26241e','#605342'],cloth:'#a46c48',pants:'#745139',shoulder:36,phase:.9},
  'mr-o':{skin:['#cc946b','#e6b28a','#a26b50'],hair:['#594a40','#473a34','#84786b'],cloth:'#3c4958',pants:'#485569',shoulder:32,phase:1.7},
  lokolou:{skin:['#a36f54','#c48f70','#794e3e'],hair:['#372e35','#26232b','#67545e'],cloth:'#775288',pants:'#353043',shoulder:23,phase:3},
  haji:{skin:['#bb8462','#d6a17e','#946249'],hair:['#4d3933','#302827','#765544'],cloth:'#49796f',pants:'#3f4448',shoulder:22,phase:1.2},
  'coach-beard':{skin:['#b98463','#d9a47f','#936145'],hair:['#533d31','#352c2a','#966d50'],cloth:'#b8c948',pants:'#254346',shoulder:25,phase:2.2}
};
export const iconFaces={
  'king-carlos':[22,20,14,30,5.3,.035,-.2],'mr-o':[26,24,18,29,5.8,.07,2.8],
  lokolou:[21,18,13,31,4.8,.2,1.8],haji:[20,17,11,30,4.4,.06,.6],'coach-beard':[22,20,15,30,5,-.10,.4]
};
export const iconPoses={
  'king-carlos':[[[-15,-25,10],[-16,-2,32]],[[15,-25,10],[17,-39,38]]],
  'mr-o':[[[-15,-13,5],[-8,0,31]],[[15,-13,2],[10,-6,28]]],
  lokolou:[[[-13,-16,8],[-14,-1,28]],[[16,-10,3],[5,8,27]]],
  haji:[[[-17,-13,4],[-21,5,24]],[[18,-14,0],[10,-8,25]]],
  'coach-beard':[[[-16,-17,5],[-19,-18,24]],[[11,-12,3],[-3,6,20]]]
};
const ivory='#fae8c7',dark='#2d3038',jade='#58b4a7',rust='#c96546',shell='#dcb878';
const rose=['...rrr...','..rccrr..','.rrcrcrr.','..rrrrr..','....g..g.','.gg.g.gg.','..gggg...','....g....'];
// Original sponsor emblem: a snail delivering an envelope, in citron and plum.
const snail=['..ppp......p.p.','.pcccp.....p.p.','pcpppcp....ppp.','pcpcpcp...pppp.','pcccccp..ppppp.','.pppppppppppp..','..pppppppppp...'];
const stamp=(b,art,inks,x,y,z,size)=>motif(b,art,inks,x,y,z,size);
// Mirror the cut from the centre of the chin to just under each ear.
// The lip opening and the ridge below the nose follow the existing smile.
function mrOBeard(b){
  const brown='#2b1c15',root='#170e0a',edge='#37241a',shade='#21140e';
  function strip(top,bottom,colors){
    for(let i=0;i<colors.length;i++){
      const panel=[top[i],bottom[i],bottom[i+1],top[i+1]];
      b.face(panel.map(p=>v(...p)),colors[i]);
      b.face(panel.reverse().map(([x,y,z])=>v(-x,y,z)),colors[i]);
    }
  }
  const cheek=[[0,9.6,17],[6.6,8.8,17],[9,13,17],[17,15.5,16],[24,18,11],[24,24.7,5.8]];
  const rim=[[0,9.4,20.4],[6.8,8,20.8],[9.3,13.2,21],[17,15.6,20],[25.6,18.6,13.6],[25.8,24.7,5.8]];
  const jaw=[[0,4.5,22],[6.5,4.8,21.5],[12.8,6.4,20],[18.8,9,18.6],[25.3,11.7,13],[25.1,12,1]];
  const chin=[[0,-2,18],[7,-.6,17.5],[13,.4,17],[18.2,2.5,16],[21.8,5.5,12.5],[21.8,6,1]];
  const under=[[0,-.7,6],[7,0,6],[13,.9,5],[17.5,3.3,4],[19.6,5.3,2],[20,7,-3]];
  strip(cheek,rim,[root,root,shade,brown,shade]);
  strip(rim,jaw,[brown,shade,brown,edge,brown]);
  strip(jaw,chin,[shade,root,shade,root,shade]);
  strip(chin,under,[root,root,root,shade,root]);
  const ridge=[[0,17.2,23],[6.2,16.4,22.4],[10.4,12.8,21.9]];
  strip([[0,18.8,19],[6.4,17.8,18],[12,13.9,21]],ridge,[brown,brown]);
  strip(ridge,[[0,14.7,21],[5.7,14.4,21],[6.8,8,20.8]],[root,shade]);
}
// Open acetate rims. The rear of each temple bends around the cheekbone.
// Keep every surface in the existing head batch, including the bridge.
function mrOFrames(b){
  const black='#100e10', edge='#201d1e';
  b.box(0,31,24.1,7.4,2.7,2,black);
  for(const s of [-1,1]){
    const panel=(points,color=black)=>{
      const face=points.map(([x,y,z])=>v(s*x,y,z));
      b.face(s<0?face.reverse():face,color);
    };
    const outer=[[4.5,22.8,24.6],[19.2,23.3,22.5],[21,34,22.5],[2.3,33.5,24.6]];
    const inner=[[5.9,24.6,24.5],[17.6,25,22.8],[18.8,32.1,22.8],[4.6,31.8,24.5]];
    const back=([x,y,z])=>[x,y,z-1.6];
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      panel([outer[i],outer[j],inner[j],inner[i]]);
      panel([outer[i],back(outer[i]),back(outer[j]),outer[j]],edge);
      panel([inner[i],inner[j],back(inner[j]),back(inner[i])],edge);
    }
    const arm=[[19.6,33.2,22.3],[26.9,32.4,14],[27.5,30.4,-1]];
    for(let i=0;i<2;i++){
      const a=arm[i],d=arm[i+1];
      const low=([x,y,z])=>[x,y-2.6,z],inset=([x,y,z])=>[x-1.6,y,z-.5];
      panel([a,low(a),low(d),d]);
      panel([a,d,inset(d),inset(a)],edge);
      panel([low(a),low(inset(a)),low(inset(d)),low(d)]);
    }
  }
}
// Eight close-set braids, each with two alternating shoulders. Keep
// the partings dark, with a crease on the outer edge of each strand.
function hajiCornrows(b){
  const arch=[[45.6,17.3],[52.7,14],[55.85,4],[55.3,-7.4],[52,-15.3],[45.4,-19.2]];
  const dark='#0d090b',warm='#59443b',brown='#392923';
  function vertex(p,color){
    const index=b.positions.length/3;
    b.face([p],color);
    return index;
  }
  for(let n=-3.5;n<=3.5;n++){
    let prev,previousTop;
    for(const [i,[height,depth]] of arch.entries()){
      const end=i===0 || i===arch.length-1;
      function strand(offset,rise){
        const x=n*4.9+offset,side=(Math.abs(x)/19.6)**2.3;
        const drop=end ? 0 : Math.min(8.1*side,height-46.3);
        const y=Math.abs(x)>19.5 ? 46 : height-drop+rise*(1+.48*side);
        const z=depth*(1-.27*side)+rise*(i===1 ? .5 : i===4 ? -.5 : 0);
        return v(x,y,z);
      }
      const weave=(i+Math.floor(n))%2===0;
      const a=strand(end ? 0 : -1.09,end ? .35 : (weave?1.6:1.29));
      const d=end ? a : strand(1.09,weave?1.29:1.6);
      const top=end ? [a] : [a,d];
      const left=vertex(a,weave?brown:'#201414');
      const right=end ? left : vertex(d,weave?'#201414':brown);
      const row=[vertex(strand(-2.45,0),dark),left,right,vertex(strand(2.45,0),dark)];
      if(prev){
        for(const k of [0,2])b.indices.push(prev[k],prev[k+1],row[k+1],prev[k],row[k+1],row[k]);
        // The diagonal switches at each crossing. Keep a bright ridge
        // and a dark shoulder even on the shaded side of the grid.
        if(previousTop.length===2 && top.length===2){
          const [l,r]=previousTop;
          if(weave){
            b.face([l,r,d],warm);
            b.face([l,d,a],'#44312b');
          }else{
            b.face([l,r,a],'#44312b');
            b.face([r,d,a],warm);
          }
        }else b.face([...previousTop,...top.slice().reverse()],'#48342c');
      }
      prev=row;
      previousTop=top;
    }
    // Follow each row out from under the band and converge at the nape.
    const root=[],tip=[];
    for(const edge of [-1,0,1]){
      const offset=n+edge*.5,depth=edge===0?1.6:0;
      root.push(vertex(v(offset*3.7,38.15,-19.2-depth*.52),edge===0?warm:dark));
      tip.push(vertex(v(offset*2.45,13+offset*offset*.5,-18.6-depth),edge===0?brown:dark));
    }
    for(let k=0;k<2;k++)b.indices.push(root[k],root[k+1],tip[k+1],root[k],tip[k+1],tip[k]);
  }
  for(const side of [-1,1]){
    // A tight return over each ear disappears under the knot.
    const path=[[20.2,34.8,13.1],[21,38.8,6.7],[21,38.3,-6],[19,32,-14.5]];
    const panel=(points,color)=>b.face((side>0?points.reverse():points).map(([x,y,z])=>v(side*x,y,z)),color);
    for(let i=1;i<path.length;i++){
      const [x,y,z]=path[i-1],[u,h,t]=path[i];
      panel([[x,y,z],[u,h,t],[u,h-4.5,t],[x,y-4.5,z]],dark);
      if(i<3)panel([[x+.15,y-.8,z],[u+.15,h-.8,t],[u+.15,h-2.9,t],[x+.15,y-2.9,z]],i===1?brown:warm);
    }
  }
}
export function iconHead(b,id,c,w,hardware){
  const [hair,shade,light]=c.hair;
  if(id==='mr-o'){
    mrOFrames(b);
    mrOBeard(b);
  }else if(id==='king-carlos'){
    royalHead(b,c,w);
  }else if(id==='lokolou'){
    b.loft([[36,w,16,-2],[42,w+1,18,-1],[46,w,18,-1]],shade);
    b.loft([[39,w+2,19.8,-1],[43,w+3,20,0],[50,w+2,19,-3],[55,w-3,17,-5],[56,w-10,10,-8]],'#424052');
    b.loft([[39,w+1,15,3],[40,w+4,17,9],[42,w+2,16,9]],'#a783ad');
    b.box(-2,47,17,10,6,1.5,'#eddcba',0,0,.06);
    for(const s of [-1,1])b.rod([s*7,17.5,22],[s*1.6,18.5,22.6],2.6,2.2,hair);
    b.loft([[4,4,2,17],[7,6,2.5,18]],hair);
  }else if(id==='haji'){
    hajiCornrows(b);
    b.loft([[38,w+1,19,-1],[42,w+2,19.6,-1],[47,w+1,18.7,-1]],'#be674c');
    for(let n=-2;n<=2;n++){
      const x=n*6.8;
      b.face([v(x-.2,41.2,19),v(x+1.6,42.2,19),v(x+.2,44.8,19),v(x-1.6,43.8,19)],ivory);
    }
    b.box(w-1,37,-13,7,16,4,'#b86047',-.22,0,-.38);
  }else{
    b.loft([[38,w,17.4,-1],[43,w+1,18.5,-.4],[49,w-1,17,-.7],[54,w-6,13,-1],[55,w-11,8,-1]],light,.32);
    for(let i=-3;i<=3;i++)b.rod([i*4.6,51,10],[i*4.6,53.6,2],1.35,1.3,hair);
    // Beard wraps the jaw and tapers below the chin, independent of the glasses.
    b.loft([[-16,4,3,13],[-10,10,6,13],[0,16,9,10],[10,20,9,10],[17,19,7.3,12]],hair,.38);
    for(const s of [-1,1]){
      b.line([[s*19,29,10],[s*18,19,16],[s*13,8,19],[s*5,-10,18]],3.3,2.7,light);
      b.rod([s*2,18.3,23],[s*10,16.8,22.8],3,2.7,shade);
      hardware.box(s*10.5,30.4,21.6,19,9.4,2.4,dark,0,s*.16,s*.05);
      hardware.box(s*10.5,31,23,16,6.1,1.4,'#365e60',0,s*.16,s*.05);
      hardware.rod([s*4,32.5,24.4],[s*15,33,22.4],1.25,1.2,'#b4d6ab');
      hardware.line([[s*19,31,20],[s*(w+2),31,13],[s*(w+2),29,-1]],2.5,2.3,dark);
    }
    hardware.box(0,32,23,5,2.8,1.8,dark);
  }
}
export function iconGarment(b,id,c,h){
  const w=c.shoulder;
  if(id==='king-carlos'){
    royalGarment(b,c,h);
  }else if(id==='mr-o'){
    b.loft([[-4,24,13,1],[3,27,15,1],[15,29,17,1],[31,29,16],[39,30,13]],c.cloth,.31);
    b.loft([[39,24,11.3],[44,16,10],[46,10,9]],'#29333d');
    b.box(0,23,17.1,30,18,1.4,'#29333d');
    for(let i=-3;i<=3;i++){
      const a=5+9*Math.abs(Math.sin(i*1.65+.4));b.box(i*3.1,23,18.2,1.9,a,1.05,i%2?ivory:'#d89360');
    }
    for(const s of [-1,1])b.line([[s*26,38,11],[s*24,31,13.5],[s*23,21,13.8]],1.3,1.3,'#6b7781');
  }else if(id==='lokolou'){
    for(const s of [-1,1])b.line([[s*13,42,10.5],[s*5,33,14],[s*2,30,15]],3.1,2.4,ivory);
    b.line([[-1,30,15],[5,15,14.5],[8,1,12.7]],2.1,1.4,'#bb9ebc');
    b.box(-12,21,14,11,9,1.8,'#44384f');b.box(-12,27,14,9.3,2.5,1.5,jade);
    for(let i=0;i<5;i++)h.box(-15+i*1.45,29.3,14,1,3.4,1.2,jade);
    for(let i=0;i<3;i++)b.box(11,3+i*3,13,8,1.4,.9,ivory);
  }else if(id==='haji'){
    b.loft([[-12,15,1.5,11],[-4,18,1.8,12],[16,14,1.8,13.5],[33,12,1.5,14]],'#353b40');
    for(const s of [-1,1])b.line([[s*10,32,15],[s*13,43,8],[s*11,45,-4],[s*14,24,-13]],3,2,rust);
    stamp(b,rose,{r:rust,c:ivory,g:jade},0,23,16.2,1.65);
    b.box(0,4,15,19,6,1.4,'#5c4c42');h.box(6,8,15.1,2.4,7,1.5,ivory,0,0,-.2);
  }else{
    const plum='#43314b';
    for(const s of [-1,1]){
      b.line([[s*(w-1),39,9],[s*18,33,14],[s*13,32,14.6]],3,2,plum);
      b.line([[s*10,43,10],[s*6,34,14.7],[0,26,16]],1.6,1.4,dark);
    }
    h.box(0,25,17,4.7,5.4,3.9,'#dce0d2');h.box(0,26,19.15,3.1,1.25,1,dark);
    b.box(0,12.7,14,28,13,1.4,'#e7e7bf');
    stamp(b,snail,{p:plum,c:c.cloth},0,12.7,15.2,1.49);
    const letters={S:['.xx','x..','.x.','..x','xx.'],N:['x..x','xx.x','x.xx','x..x','x..x'],
      A:['.x.','x.x','xxx','x.x','x.x'],I:['xxx','.x.','.x.','.x.','xxx'],L:['x..','x..','x..','x..','xxx'],
      P:['xx.','x.x','xx.','x..','x..'],O:['.x.','x.x','x.x','x.x','.x.'],T:['xxx','.x.','.x.','.x.','.x.']};
    for(const [word,y] of [['SNAIL',30],['POST',20]]){
      const rows=Array.from({length:5},(_,j)=>[...word].map(ch=>letters[ch][j]).join('.'));
      motif(b,rows,{x:plum},0,y,-14.6,1.38,true);
    }
  }
}
export function iconEmote(id,t,strength,arms,elbows,wrists,head,spine){
  if(!strength)return;
  const beat=Math.sin(t*(id==='mr-o'?7.5:4.2)), a=(beat+1)*.5*strength;
  if(id==='king-carlos'){
    spine.rotation.x-=.065*strength;head.rotation.x-=.07*strength;
    arms[0].rotation.x-=.19*strength;wrists[0].rotation.y-=.17*strength;
  }else if(id==='mr-o'){
    for(let i=0;i<2;i++)elbows[i].rotation.x-=strength*(.23+(i?1:-1)*beat*.31);
    head.rotation.x+=beat*.07*strength;
  }else if(id==='lokolou'){
    elbows[1].rotation.x-=.28*strength;wrists[1].rotation.z+=.20*beat*strength;
    arms[0].rotation.z-=.20*a;head.rotation.z+=.13*beat*strength;spine.rotation.y+=.14*a;
  }else if(id==='haji'){
    head.rotation.x+=.20*strength;head.rotation.y-=.19*strength;
    wrists[0].rotation.z+=.22*beat*strength;elbows[0].rotation.y+=.18*a;
  }else if(id==='coach-beard'){
    head.rotation.y+=.24*beat*strength;elbows[1].rotation.x-=.45*a;
    arms[1].rotation.z+=.24*a;spine.rotation.y-=.12*a;
  }
}

function drumstick(b){
  b.limb([0,-9,0],[0,32,0],[[0,1.25,1.25],[.12,1.4,1.4],[.66,1.3,1.3],[.93,.7,.7],[.97,1.45,1.45],[1,.9,.9]],'#e6b67d');
  b.loft([[-5,1.5,1.5],[2,1.5,1.5]],'#95533e');
}
function clippers(b){
  // The guard rakes past the cutting blade. The taller centre teeth and
  // exposed lever give the tool an outline from both sides of the ski.
  b.loft([[-8,2.7,2.2],[-5,3.7,3],[5,4.1,3],[10,3.5,2.6]],'#433a53');
  b.box(0,4.1,2.8,6.8,9,1.6,jade);
  b.line([[3.2,7,-.4],[5.1,4,-.4],[5.1,1,.1]],1.5,2,ivory);
  b.box(0,10.4,.55,12.1,3.7,6.4,'#a8b6b6');
  b.box(0,12.2,1,12.7,1.6,6.8,dark);
  for(let i=-2;i<=2;i++){
    const x=i*2.67,h=5.3-.58*Math.abs(i);
    b.limb([x,12.7,1.0],[x,12.7+h,4.1],[[0,1.03,1.9],[.65,1.02,1.35],[1,.60,.72]],ivory);
  }
}
function pen(b){
  // The short, pale cartridge and ferrule project from the working end.
  // An offset C-frame carries both windings clear of the knurled grip.
  b.loft([[-13.4,.55,.55],[-9.4,1.55,1.55],[-6.2,2.05,2.05]],'#d6e2d7');
  b.loft([[-7.5,2.25,2.25],[-5.8,3.2,3.0],[3.3,3.2,3.0],[5.0,2.3,2.2]],'#304e51');
  for(const y of [-5.9,-2.9,.6])b.loft([[y,3.32,3.12],[y+.82,3.32,3.12]],jade);
  b.line([[-1.9,3.7,0],[-3.5,6.4,0],[6.6,6.4,0],[9,9.1,0],[9,14.6,0]],2.4,3.5,'#d6b57b');
  for(const x of [-1.3,4.55]){
    b.loft([[7.4,2.15,2.6,0,x],[8.2,2.4,2.75,0,x],[12.1,2.4,2.75,0,x],[12.7,2.1,2.5,0,x]],'#ba6440');
    b.box(x,7.45,0,4.8,.95,5.75,dark);
    b.box(x,10.1,0,4.85,.7,5.64,'#834734');
    b.box(x,12.65,0,4.8,.95,5.75,dark);
  }
  b.line([[9,14,0],[6.2,16,0],[-2.7,16,0]],1.4,3.2,'#cad7cc');
  b.box(-3.3,15.85,0,2.2,2.8,2.5,'#f4d49b');
}
export function soccerBall(b){
  const levels=[[-10,4],[-7,8.6],[0,10.8],[7,8.6],[10,4]].map(([y,r])=>[y+12,r,r,0]);
  b.loft(levels,'#efe6d1',.58,(row,i)=>(i+row*3)%5===0?dark:'#efe6d1');
  b.loft([[22,4,4],[22.4,3.5,3.5]],dark,.58);
}
export const iconProps={
  'king-carlos':['Shell wristlet',b=>{b.loft([[-4,4.7,3.8],[-1,4.8,3.9]],shell);b.box(0,-2.5,3.9,3.5,2.6,1.4,ivory);}],
  'mr-o':['Maple drumstick',drumstick],lokolou:['Fade clippers',clippers],haji:['Liner tattoo machine',pen],'coach-beard':['Match ball',soccerBall]
};
export const iconSkis={
  'king-carlos':royalHull,
  'mr-o':{bow:135,stern:-113,beam:57,deck:'#476783',keel:'#393f4c',lip:'#e6b883',hood:'#728a98',seat:'#41434a',trim:'#b56a49'},
  lokolou:{bow:138,stern:-110,beam:48,deck:'#94659e',keel:'#473852',lip:'#71d0bc',hood:'#b998bf',seat:'#4b4058',trim:'#f0d7a4'},
  haji:{bow:131,stern:-110,beam:51,deck:'#477a71',keel:'#373c46',lip:'#daa77b',hood:'#76a995',seat:'#61463f',trim:'#c35e49'},
  'coach-beard':{bow:142,stern:-112,beam:52,deck:'#879848',keel:'#314c4b',lip:'#e6db8b',hood:'#c2ca69',seat:'#413941',trim:'#665277'}
};
