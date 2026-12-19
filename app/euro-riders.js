// Folk dress and tableware in cast centimetres. Positive Z is the front.
import {LOD,Euler,Quaternion} from '../vendor/three.module.js';
import {windUp,overshoot,followThrough} from './strike-motion.js';
import {drapeTo} from './dirndl-seat.js';
import {Batch,motif,v} from './cast-mesh.js';

const leather='#573523', binding='#b77e41', brass='#e6bd6b', linen='#fff1d7';
const bodice='#163e36', skirt='#9c2735', apron='#efa54c';
const flower=['..w.w..','w..w..w','.wwoww.','...g...','..ggg..'];
const thread={w:'#fff0d2',o:'#efbb4a',g:'#80a477'};

// Jacket-local centimetres. A pair of cut leather bands lies on the rear linen
// panels, rides over the shoulder and joins the existing front braces.
function rearBrace(batch, side) {
  const thickness = .32, halfWidth = 5.25;
  const across = [-1, -.93, 0, .93, 1];
  const rows = [];
  function addRow(section) {
    rows.push(across.map(u => {
      const [x,y,z,ny,nz,bridge=0] = section(u);
      const edge = Math.abs(u) === 1;
      const base = .035 + bridge, outer = base + thickness - (edge ? .10 : 0);
      return [v(side*x, y+ny*base, z+nz*base), v(side*x, y+ny*outer, z+nz*outer)];
    }));
  }
  // Back panel depths taken at the 4, 15, 29 and 38 cm shirt sections.
  const linenDepth = y => y<=15 ? 12+(y-4)/11 : y<=29 ? 13+(y-15)/14 : 14-(y-29)/30;
  function back(yAt, bridge=0) {
    addRow(u => {
      const y=yAt(u), width=halfWidth-1.30*Math.max(0,y-29)/9;
      return [-12+(y-5)*30/33+u*width, y, -linenDepth(y), 0, -1, bridge];
    });
  }
  back(()=>5); // Under the leather waistband, which ends at 10 cm.
  back(()=>10);
  if (side===1) {
    // These diagonal sections run parallel to the edges of the underlying
    // brace. Only their overlap carries a second thickness of leather.
    for (const [offset,rise] of [[-6.8,0],[-halfWidth,.40],[halfWidth,.40],[6.8,0]]) {
      back(u => 18.2+(offset-u*halfWidth)*.55, rise);
    }
  } else {
    back(()=>15);
  }
  back(()=>29);
  back(()=>38);

  // Upper linen slopes down towards the outer shoulder. Each row gives
  // inner, middle and outer shoulder heights, measured across the shirt.
  for (const [z,center,w,inner,mid,outer,ny,nz] of [
    [-12.5,17.75,3.75,40.4,40.4,39.48,.45,-.89],
    [-11.2,17,3.6,43,42.91,41.23,.65,-.76],
    [-10.3,16.7,3.5,44.04,43.38,42.55,.80,-.60],
    [-9,16.5,3.4,44.62,43.94,43.27,.91,-.41],
    [-6,16,3.4,45.19,44.41,43.63,1,0],
    [6,16,3.4,45.19,44.41,43.63,1,0],
    [8,16.5,3.4,44.69,44.05,43.41,.91,.41],
    [9.6,16.85,3.4,44.11,43.38,42.57,.80,.60],
    [10.5,17,3.4,43.15,43,41.29,.65,.76],
    [11.8,17.5,3.4,40.39,40.39,39.70,.45,.89],
    [13.7,18,3.4,39,39,39,0,0]
  ]) {
    addRow(u => [center+u*w, mid + .15*ny + Math.abs(u)*((u<0?inner:outer)-mid), z, ny, nz]);
  }

  const cutEdge = '#493023', bevel = '#70503a';
  function face(points,color) { batch.face(side===1 ? points : points.reverse(),color); }
  for (let i=1;i<rows.length;i++) {
    const a=rows[i-1], b=rows[i], last=across.length-1;
    for (let j=0;j<last;j++) {
      face([a[j][1],b[j][1],b[j+1][1],a[j+1][1]],j===0||j===last-1 ? bevel : leather);
      face([a[j][0],a[j+1][0],b[j+1][0],b[j][0]],leather);
    }
    face([a[0][0],b[0][0],b[0][1],a[0][1]],cutEdge);
    face([a[last][1],b[last][1],b[last][0],a[last][0]],cutEdge);
  }
  const hem=rows[0];
  for (let j=1;j<hem.length;j++) face([hem[j-1][0],hem[j-1][1],hem[j][1],hem[j][0]],cutEdge);
}

export function folkGarment(b,id,metal){
  const hans=id==='euro-hans';
  if(hans){
    for(const side of [-1,1]){
      // The forward braces retain their embroidered chest bar and hardware.
      for(const [y1,x1,z1,y2,x2,z2] of [[1,14,12.8,24,14,15],[24,14,15,39,18,13.7]]){
        const near=[v(side*x1-3.4,y1,z1),v(side*x1+3.4,y1,z1)],far=[v(side*x2+3.4,y2,z2),v(side*x2-3.4,y2,z2)];
        const strip=[...near,...far];b.face(strip,leather);b.face(strip.reverse(),leather);
      }
      rearBrace(b,side);
      metal.box(side*14,16,15.7,7.8,4.4,1.3,brass);
      b.box(side*14,16,16.4,4.3,1.6,.65,leather);
      b.rod([side*7,45,9],[side*2,36,14.8],5.5,1.8,linen);
    }
    b.box(0,26,15.2,31,8,2.3,leather);
    motif(b,flower,thread,0,26,16.6,1.4);
    b.loft([[-5,22,13],[4,22.5,13.3],[10,21.7,13.6]],leather);
    for(const side of [-1,1])b.line([[side*16,8,14],[side*13,1,14.4],[side*8,-3,14]],1.7,1,binding);
  }else{
    b.loft([[0,18,13],[12,17.1,13.7],[25,21,15],[30,22,14.8]],bodice);
    for(const side of [-1,1]){
      b.line([[side*14,28,13],[side*16,39,12],[side*13,44,6],[side*14,42,-9],[side*17,28,-14]],6.8,4,bodice);
      b.line([[side*17,28,14.9],[side*10,23,15.3],[0,22,15.4]],1.8,1.2,brass);
      for(const y of [8,15,22])metal.box(side*5.6,y,15.6,2.8,2.2,1.2,brass);
    }
    for(const y of [8,15])for(const side of [-1,1])b.rod([side*5.6,y,16.3],[-side*5.6,y+7,16.3],1.25,.85,'#d99c6b');
    b.loft([[-3,20,14],[5,19.6,14.3]],apron);
  }
}

export function dirndlSkirt(b,hip,z,riding){
  if(!riding)return dirndlPattern(b,hip,z,false);
  const pattern=new Batch();
  dirndlPattern(pattern,hip,z,true);
  drapeTo(b,pattern);
}
function dirndlPattern(b,hip,z,riding){
  const hem=hip-(riding?16:36),width=riding?34:30,depth=riding?24:19;
  b.loft([[hem,width,depth,z+1],[hem+4,width,depth,z+1],[hip-9,24,16,z],[hip+6,18.5,13,z]],skirt,.35,
    (_,i)=>i===1||i===5?'#84263a':undefined);
  b.loft([[hem+1,width+.35,depth+.35,z+1],[hem+3,width+.4,depth+.4,z+1]],'#e7a886',.35);
  const bottom=hem+5;
  b.face([v(-width*.65,bottom,z+depth+1.6),v(width*.65,bottom,z+depth+1.6),
    v(13,hip+4,z+13.7),v(-13,hip+4,z+13.7)],apron);
  // The apron ties meet at her waist and fall over the back quarter of the skirt.
  b.loft([[hip-.8,21,15.2,z],[hip+4.8,20,14.5,z]],apron);
  for(const side of [-1,1])b.rod([10,hip+2,z-15],[10+side*10,hip+5,z-15.8],7,3,'#ffcd72');
  b.line([[10,hip+2,z-16],[7,hip-6,z-20],[2,hem+2,z-depth-1]],7.6,2.8,apron);
  b.line([[12,hip+2,z-16],[15,hip-5,z-19],[20,hem+5,z-depth]],6.5,2,apron);
  for(const x of [-1,1])b.rod([x*12,hip+1,z+14.3],[x*(width*.60),bottom+1,z+depth+2],1.8,1,'#ffe1a0');
  for(const s of [-1,1])b.rod([12,hip+3,z+13],[12+s*6,hip+6,z+14],5.5,4,'#f8ca73');
  b.line([[12,hip+3,z+14],[17,hip-3,z+17],[16,hip-10,z+18]],3.7,2,'#ffcd72');
}

export function folkLeg(thigh,shin,knee,ankle,hans){
  if(hans){
    thigh.limb([0,0,0],knee,[[-.05,11.3,11.2],[.28,12.3,11.6],[.61,10.9,10.7],[.68,11,10.5]],leather);
    thigh.limb([0,0,0],knee,[[.61,11,10.8],[.68,11.15,10.8]],binding);
  }
  shin.limb(knee,ankle,[[.22,7.6,7.8],[.30,7.6,7.9],[.58,6.7,6.9],[1,5.1,5.4]],linen);
  if(hans)shin.limb(knee,ankle,[[.25,7.72,7.95],[.33,7.65,7.9]],'#47634b');
}

export function alpineHat(b){
  b.loft([[45,25,21,-1],[47,27,23,-1],[49,25,22,-2]],'#3e5a40',.40);
  b.loft([[48,20,18,-2],[54,19,16,-2],[62,15,12,-3],[65,10,7,-4]],'#53764c',.4);
  b.loft([[49,20.5,18.4,-2],[53,20,17.6,-2]],'#65412e',.4);
  const vane=[[16,51,-3],[18,61,-3],[25,71,-5],[27,74,-7],[26,66,-6],[22,58,-5]].map(p=>v(...p));
  b.face(vane,'#eeead5');b.face(vane.reverse(),'#c4bc9c');
  b.rod([17,52,-2.5],[26.5,72,-6.5],1.3,1.2,'#927353');
  b.rod([24,67,-5.3],[26.5,72.8,-6.7],2.1,1.2,'#50483d');
}
export function silverHair(b,c,w){
  const [mid,shadow,lit]=c.hair;
  b.loft([[28,w,13,-7],[40,w+1,17,-4],[50,w,18,-2],[56,16,14,-3],[58,9,8,-4]],mid,.43);
  for(const side of [-1,1]){
    for(let i=0;i<3;i++){
      const d=i*2;
      b.line([[side*(1+d),54,11],[side*(10+d),51,17],[side*(18+d),43,16],[side*(21+d*.35),33,7],[side*18,30,-10]],4.5,4.2,i===1?lit:mid);
    }
    b.rod([side*12,25.5,20.8],[side*18,24,19.9],1.55,1.2,c.skin[2]);
    b.rod([side*11,19.2,21],[side*14,14.3,20],1.25,1.2,c.skin[2]);
    b.rod([side*11,36,20],[side*4,34,20.8],3.4,2.4,shadow);
  }
  b.loft([[28,8,7,-23],[31,13,9,-26],[38,15,12,-26],[45,12,10,-25],[49,7,7,-24]],shadow,.45);
  for(let i=-2;i<=2;i++)b.line([[i*4,31,-31],[i*5+2,36,-36],[i*5,43,-34],[i*4-2,46,-28]],3.7,3.5,i%2?mid:lit);
}

function stein(b,x,y,z,scale,body){
  const rings=(sections,color)=>b.loft(sections.map(([h,w,d])=>[y+h*scale,w*scale,d*scale,z,x]),color,.42);
  rings([[-12,8,8],[-11,9.4,9.4],[-8,9,9],[9,9,9],[12,9.7,9.7]],body);
  rings([[-11,9.55,9.55],[-9.3,9.55,9.55]],'#887c65');
  rings([[8,9.15,9.15],[10.3,9.8,9.8]],'#e7ce92');
  rings([[10.6,9.4,9.4],[13.8,9.1,9.1],[15.1,6.7,6.8]],'#fff2c9');
  const handle=[[7,8],[13,10],[17,7],[17,-4],[13,-8],[7,-7]];
  b.line(handle.map(([dx,h])=>[x+dx*scale,y+h*scale,z]),4.6*scale,4.6*scale,'#eee2bf');
  for(const side of [-1,1])motif(b,flower,thread,x,y,z+side*9.15*scale,1.5*scale,side<0);
}
export function hansStein(b){stein(b,-17*1.12,0,0,1.12,'#365e87');}
export function carriedSteins(b){
  // Opposed handles sit between her fingers. Both rims remain distinct from the front.
  stein(b,-13,-2,-4,.84,'#477688');
  const start=b.positions.length;
  stein(b,-13,-1,-4,.84,'#52778e');
  for(let i=start;i<b.positions.length;i+=3){
    b.positions[i]=-b.positions[i];b.positions[i+2]=-b.positions[i+2];
  }
}
// Two cup feet share the same tray plane. Space the foam heads across the
// player's line of sight. The handle stays at the centre of the supporting palm.
export function servicePair(b){
  // Both loop handles meet at her fingers. The bodies fan forward beyond
  // the knuckles, leaving the forearm behind the two ceramic feet.
  for(const side of [-1,1]){
    const start=b.positions.length,angle=side<0?.78:Math.PI-.78;
    stein(b,-17*.87,0,0,.87,side<0?'#477688':'#52778e');
    for(let i=start;i<b.positions.length;i+=3){
      const x=b.positions[i],z=b.positions[i+2];
      b.positions[i]=x*Math.cos(angle)+z*Math.sin(angle);
      b.positions[i+2]=z*Math.cos(angle)-x*Math.sin(angle);
    }
  }
}
export function distantService(b){
  for(const side of [-1,1]){
    const x=side*15,z=10.4/1.36,body=side<0?'#47788a':'#7593a4';
    const rings=(rows,color)=>b.loft(rows.map(([y,r])=>[y,r,r,z,x]),color,.46);
    rings([[-12,9.8],[-9,11.2],[10,11.2],[14,11.6]],body);
    rings([[8,11.4],[11,11.8]],'#ecd6a3');
    rings([[13,11.5],[16,12.2],[19,9.1],[20,5]],'#fff2ce');
    b.line([[x-side*8,9,z],[side*3,12,z],[0,8,z],[0,-3,z],[side*4,-6,z],[x-side*8,-6,z]],3.7,3.7,'#efe2bd');
  }
}
// The mounted service is one rigid piece. Dimensions here are in real
// centimetres; the race hull scales its cast by 1.68.
export function loadedServiceTray(b){
  const scale=1/1.68;
  function spun(x,z,sections,color,shade){
    const rings=sections.map(([y,rx,rz])=>Array.from({length:20},(_,i)=>{
      const a=-i*Math.PI/10;
      return v((x+rx*Math.cos(a))*scale,y*scale,(z+rz*Math.sin(a))*scale);
    }));
    b.solid(rings,color,shade);
  }
  function handle(points,width,depth,color){
    b.line(points.map(p=>p.map(n=>n*scale)),width*scale,depth*scale,color);
  }
  const finish=['#234446','#483b2c','#e2b76b','#f0d8a1','#cfaa6b','#486a67'];
  spun(-28,0,[[0,21.7,18.8],[.6,23.3,19.8],[1.55,24.15,20.7],[1.95,24.4,20.9],
    [2.13,24.35,20.85],[2.05,23.2,19.7],[.7,21.5,18.7]],'#234b4f',j=>finish[j]);
  for(const side of [-1,1]){
    const sx=k=>-28+side*k;
    handle([[sx(22.3),1.3,-5.2],[sx(26),3.1,-5.7],[sx(29),3.4,-3.9],
      [sx(29),3.4,3.9],[sx(26),3.1,5.7],[sx(22.3),1.3,5.2]],1.4,1.45,'#d4aa60');
  }
  for(const [x,z] of [[-17,-2.5],[-35,1.5]]){
    // The foot seats on the well. A shallow keeper captures its flared
    // base so the mugs travel with the tray during the horizontal swing.
    spun(x,z,[[.7,4.8,4.65],[1.7,5.35,5.25]],'#a7b0a6');
    spun(x,z,[[1.7,4.95,4.85],[12.85,5.35,5.2],[14.3,5.45,5.3]],'#be6517',(_,i)=>i%7===1?'#efaf45':'#a95612');
    spun(x,z,[[13.6,5.4,5.3],[15,5.65,5.45],[16.4,5.1,5],[17.1,4.2,4.1]],'#fff2d2');
    handle([[x+4.6,12,z],[x+7.2,12.1,z],[x+8.3,10.5,z],
      [x+8.3,5.3,z],[x+7.1,4.1,z],[x+4.7,4.4,z]],1.25,1.4,'#d8d5b8');
    // Leave the centre open; a solid cap here would pass through the glass.
    const bands=[[.7,5.7,5.6],[2.15,5.55,5.45],[2.15,5.04,4.95],[1.75,5.04,4.95]];
    const rings=bands.map(([y,rx,rz])=>Array.from({length:20},(_,i)=>{
      const a=-i*Math.PI/10;return v((x+rx*Math.cos(a))*scale,y*scale,(z+rz*Math.sin(a))*scale);
    }));
    for(let j=1;j<rings.length;j++)for(let i=0;i<20;i++){
      const k=(i+1)%20;
      b.face([rings[j-1][i],rings[j-1][k],rings[j][k],rings[j][i]],j===2?'#b8aa85':'#475d56');
    }
  }
}

export function servingTray(b){
  // Shallow spun tray, held by the rolled lip. Both faces share the same round silhouette.
  const sections=[[0,2],[.6,21],[1.1,25],[3.1,27],[4.1,27],[4.3,26],[2.4,24],[1.7,20]];
  const rings=sections.map(([y,r])=>Array.from({length:28},(_,i)=>{const a=-i*2*Math.PI/28;return v(-23+r*Math.cos(a),y,r*Math.sin(a));}));
  b.solid(rings,'#a1adab',(j)=>j===3||j===4?'#f9e5ad':j===2?'#c0b491':undefined);
  for(const x of [-14,0,14])b.box(-23+x,1.78,0,.40,.22,Math.sqrt(19**2-x**2)*2,'#c9d0c5');
}

// The long shots retain the carrying hand and trade relief for the large
// colour fields and open handle that survive the native race-camera projection.
export function distantStein(b){
  const x=-36;
  b.loft([[-21,13,12,0,x],[-18,16,14,0,x],[-13,15,13,0,x],[15,15,13,0,x],[19,16,14,0,x]],'#547b99',.40);
  b.loft([[-20,15.4,14.5,0,x],[-16,16.4,14.7,0,x]],'#e0c180',.40);
  b.loft([[10,15.2,13.4,0,x],[15,15.8,13.9,0,x]],'#e9d6a8',.40);
  b.line([[-22,14,0],[-10,18,0],[0,12,0],[0,-8,0],[-10,-14,0],[-23,-10,0]],6,6,'#fff0cf');
  b.loft([[17,16,14,0,x],[21,17.3,14.9,0,x],[26,14,12,0,x-2],[28,8,9,0,x-4]],'#fff6d9',.44);
  b.loft([[15,4,5,-8,x+10],[24,6,6,-8,x+10],[26,4,4,-8,x+10]],'#fff4d2',.45);
}
export function distantTray(b){
  // Rolled lip and recessed well on both faces of the same serving tray.
  const rings=[[0,27],[1,32],[4,37],[7.5,37],[7.5,32],[3.5,28]].map(([y,r])=>
    Array.from({length:20},(_,i)=>{const a=-i*Math.PI/10;return v(-33+r*Math.cos(a),y,r*Math.sin(a));}));
  b.solid(rings,'#d6dbd0',j=>['#809290','#748885','#f4ddb2','#ffedc7','#7d8d8b'][j]);
}

function mountedTableware(prop,far){
  const lod=new LOD();
  lod.name='Held tableware';
  lod.addLevel(prop,0);
  // Present the high side of the well and the open loop to a following ski.
  // The wrist remains at the edge of the tray or at the handle throughout.
  if(far.name==='Rolled tray rim')far.rotation.set(-2.05,0,-.18);
  else far.rotation.set(0,-.26,-.22);
  const middle=far.clone();
  middle.visible=false;
  lod.addLevel(middle,34,.12);
  far.visible=false;
  far.scale.setScalar(1.48);
  lod.addLevel(far,58,.10);
  return lod;
}

// The tray and stein stay in the gripping hand throughout the stroke.
// A backhand across the bow turns the working edge toward the opposite ski.
export function euroCarry(rider,id,riding,prop,right,left,pair,far){
  const hans=id==='euro-hans', point=v();
  const waist=rider.getObjectByName('Waist'),grip=v();
  const across=new Quaternion().setFromEuler(new Euler(.62,1.39,.01,'ZXY'));
  const loaded=riding&&!hans;
  const carry=riding&&!loaded?mountedTableware(prop,far):prop;
  right.palm.add(carry);
  if(pair){left.palm.add(pair);pair.rotation.y=Math.PI;}
  const curve=x=>{const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t);};
  return (t,phase,side,cruising=false)=>{
    const breath=Math.sin(t*1.65);
    const wind=curve(phase/.27)*(1-curve((phase-.27)/.23));
    const sweep=curve((phase-.27)/.23)*(1-curve((phase-.58)/.42));
    const follow=curve((phase-.50)/.13)*(1-curve((phase-.64)/.36));
    if(riding){
      const load=windUp(phase),past=overshoot(phase),through=followThrough(phase);
      if(loaded){
        // The outboard presentation is also the start and end of the bash.
        // Swing the handle around the bow, keeping the cup bases down.
        const reach=curve(phase*2)*(1-curve((phase-.5)*2));
        const gather=curve(phase/.12)*(1-curve((phase-.12)/.38));
        point.set(-.75-.05*gather+(side<0?-.16:1.10)*reach,
          1.13+.06*gather+.035*reach,.30+.28*gather+.39*reach+.035*follow);
        point.x+=side*(.48*past+.82*through);
        point.y+=.24*load-.21*through;
        point.z+=.23*through;
        right.reach(point);
        prop.rotation.set(.06+.018*breath,-.10+(side>0?3.0:-.25)*reach,-.035+side*.045*reach);
        return;
      }
      if(hans&&cruising){
        const cycle=(t+.7)%5.4;
        const lift=curve((cycle-.35)/.95)*(1-curve((cycle-2.8)/1.05));
        point.set(-.48-.32*lift,.98+.86*lift+.013*breath,.36-.10*lift);
        right.reach(point);
        carry.rotation.set(-.08-.14*lift,.35-.32*lift,.09-.38*lift);
        carry.levels[1].distance=34;
        carry.levels[2].distance=58;
        return;
      }
      // Sweep in front of the handlebars and above the throttle hand. The
      // shoulder-to-palm solve naturally limits the far-side backhand.
      point.set(-.48-.04*wind+(side<0?-.19:.80)*sweep,
        .98+.02*breath+.15*wind+.18*sweep,
        .36+.12*wind+.24*sweep+.08*follow);
      if(side>0){
        // Turn across the bow on the backhand. Keep the idle palm braced
        // on the throttle and swing the stein outside the lifted elbow.
        const coil=curve((phase-.32)/.17)*(1-curve((phase-.69)/.17));
        if(coil){
          rider.worldToLocal(left.palm.getWorldPosition(grip));
          waist.quaternion.slerp(across,coil);
          left.reach(grip);
        }
        point.x+=1.20*coil-.55*load;
        const cross=curve((phase-.33)/.08)*(1-curve((phase-.45)/.05));
        point.y+=.63*load-.22*through-.29*cross+.36*curve((phase-.695)/.055)*(1-curve((phase-.77)/.095));
        point.z+=.66*load-.21*coil+.42*cross-.93*load*(1-curve((phase-.31)/.075));
      }else{
        point.x-=.85*past+1.32*through+.61*load;
        point.y+=.80*load-.19*through;
        point.z-=.21*through+.37*load;
      }
      right.reach(point);
      // A strike always uses the detailed piece whose edge scores contact.
      carry.levels[1].distance=phase?Infinity:34;
      carry.levels[2].distance=phase?Infinity:58;
      carry.rotation.set(hans?-.08-.25*wind+.18*sweep:1.18-.32*wind,
        .35+(side>0?2.25:-.26)*sweep,hans?.09+side*.48*sweep:-.27+side*.35*sweep);
      if(side<0)carry.rotation.z+=.64*load+.97*past+1.22*through;
      return;
    }
    point.set(hans?-.39:-.43,(hans?1.11:1.23)+.016*breath,hans?.36:.38);
    right.reach(point);
    prop.rotation.set(hans?-.10:.75,hans?0:.35,hans?.05:-.31);
    if(pair)left.reach(point.set(.42,1.06+.013*breath,.19));
  };
}
