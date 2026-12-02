// Breaking water and the thin drift of spindrift above it share one wet-track
// mesh per ski. The middle strip is impeller wash; only the two crests charge.
import * as T from '../vendor/three.module.js';
import {hullWake,wakeLifetime,wakeShoulder} from './race-wake.js';
import {raceChannelAt} from './race.js';
import {waveHeight} from './waves.js';

const samples=72,columns=9,tau=2*Math.PI;
const clamp01=v=>Math.max(0,Math.min(1,v));

// Broken bubble walls are sampled in world metres. Turning cannot stretch a
// texel along an entire triangle. Mipmaps keep the distant whitecaps stable.
function foamTexture() {
  const width=128,height=128,data=new Uint8Array(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const u=(x+.5)*tau/width,v=(y+.5)*tau/height;
    const curl=Math.sin(2*u+v)+.54*Math.cos(u-2*v);
    const cross=Math.cos(3*v-u+1.4*curl),fold=Math.sin(4*u+2*v+1.7*cross);
    const eddy=Math.sin(7*v-4*u+1.8*fold);
    const wall=1-Math.min(1,Math.abs(eddy+.40*fold)*2.1);
    const patch=clamp01(.46+.36*cross+.40*fold+.27*wall);
    const value=Math.round(255*patch*(.38+.62*wall));
    const i=(y*width+x)*4;
    data[i]=data[i+1]=data[i+2]=value;data[i+3]=255;
  }
  const texture=new T.DataTexture(data,width,height);
  texture.wrapT=T.RepeatWrapping;texture.anisotropy=4;texture.generateMipmaps=true;
  texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

export function draftWind(parent,course,footprint) {
  const geometry=new T.BufferGeometry(),vertexCount=samples*columns;
  const positions=new T.Float32BufferAttribute(vertexCount*3,3).setUsage(T.DynamicDrawUsage);
  const rgba=new T.Float32BufferAttribute(vertexCount*4,4).setUsage(T.DynamicDrawUsage);
  const uv=new T.Float32BufferAttribute(vertexCount*2,2).setUsage(T.DynamicDrawUsage);
  const indices=new T.BufferAttribute(new Uint16Array((samples-1)*36),1).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position',positions);geometry.setAttribute('color',rgba);
  geometry.setAttribute('uv',uv);geometry.setIndex(indices);
  const texture=foamTexture();
  const material=new T.MeshBasicMaterial({vertexColors:true,alphaMap:texture,side:T.DoubleSide,forceSinglePass:true,
    transparent:true,depthWrite:false});
  const mesh=new T.Mesh(geometry,material);
  mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=2;mesh.name='Slipstream on the wake shoulders';
  parent.add(mesh);
  const swell=course?.source?.objectId===2113 || course?.name==='Eureka Canal';
  const gap=course?.crossing?.gapS;
  let drafting=false;
  const faces=new Uint16Array(samples);
  let lastTrack,lastHead,lastStamp,lastSize,lastStern,lastChine,lastCharge,lastSide,lastTime;
  // Shape at emission is immutable until a point's ring slot is reused.
  const packets=new WeakMap();
  function emission(p){
    let cache=packets.get(p);
    if(!cache){cache={t:NaN,fold:[],breaking:[],sway:0};packets.set(p,cache);}
    if(cache.t===p.t)return cache;
    cache.t=p.t;
    if(footprint)cache.clearance=footprint.clearance(p.x,p.s);
    for(let strip=0;strip<3;strip++){
      const center=strip===2,side=strip===0?-1:1;
      const beat=p.t*(center?13.6:8.1)+side*2.3+1.6*Math.sin(p.t*3.13+side);
      const fold=.5+.5*Math.sin(beat+.8*Math.cos(beat*.37+side));
      cache.fold[strip]=fold;
      cache.breaking[strip]=T.MathUtils.smoothstep(fold,center?.17:.14,center?.73:.78);
      if(center)cache.sway=.20*Math.sin(beat*.81);
    }
    return cache;
  }
  function update(rider,charge,light,enabled,hull,chargingSide=0,otherLayer) {
    const track=hullWake(rider);
    drafting=!!(enabled&&rider.speed>21&&!rider.airborne&&!rider.finished&&track?.size>4&&track.points[track.head].wet);
    mesh.visible=!!(enabled&&track?.size>2);
    if(!mesh.visible)return;
    const water=parent.parent?.userData.raceWakeSurface;
    // The draft shoulder sits on the same displaced water as the hull wake.
    // Its brightness still follows charge when the King's craft barely disturbs it.
    const wakeScale=rider.wakeScale??1;
    const stern=hull?.stern??2,chine=hull?.chine??.85;
    // Between emissions only heights, UVs and opacity advance. Expiry can
    // shorten the tail. A seek, new packet, remount or charge change repaints.
    const head=track.points[track.head];
    const sameLine=footprint && track===lastTrack && track.head===lastHead && head.t===lastStamp &&
      track.size===lastSize && track.now>=lastTime && stern===lastStern && chine===lastChine &&
      charge===lastCharge && chargingSide===lastSide;
    lastTrack=track;lastHead=track.head;lastStamp=head.t;lastSize=track.size;lastTime=track.now;
    lastStern=stern;lastChine=chine;lastCharge=charge;lastSide=chargingSide;
    let distance=0,used=0,previous=null,previousWet=0,previousRadius=0;
    for(let i=0;i<Math.min(samples,track.size);i++){
      const p=track.points[(track.head-i+track.points.length)%track.points.length];
      const age=track.now-p.t;
      if(age>=wakeLifetime)break;
      const step=previous?Math.hypot(previous.x-p.x,previous.s-p.s):0;
      distance+=step;
      if(distance>74)break;
      const connected=previous?.wet&&p.wet&&step<4;
      const nx=connected&&step>.01?(previous.s-p.s)/step:Math.cos(p.h);
      const nz=connected&&step>.01?(previous.x-p.x)/step:Math.sin(p.h);
      const join=T.MathUtils.smoothstep(distance,0,7);
      const root=stern*(1-join);
      const cx=p.x-Math.sin(p.h)*root,cz=-p.s+Math.cos(p.h)*root;
      const shoulder=T.MathUtils.lerp(chine*.84,wakeShoulder(distance),join);
      const spread=clamp01(distance/18),strength=clamp01((p.speed-2)/38);
      const fade=clamp01(1-age/wakeLifetime)*clamp01((74-distance)/12);
      const rootPower=clamp01(1-distance/12);
      const emitted=emission(p);
      // Every vertex on this row lies in this disk about its recorded packet.
      // A disk containing both rows also contains their connecting triangles.
      const radius=footprint ? Math.abs(root)+Math.max(.20*spread+.36+Math.min(2.15,distance*.15),
        Math.abs(shoulder)+.115*spread+(.36+.62*spread+.17*Math.abs(charge))*1.15) : 0;
      const openWater=footprint && emitted.clearance>Math.max(radius,step+previousRadius)+.001;
      let wet=0,accepted=0;
      for(let strip=0;strip<3;strip++){
        const center=strip===2,side=strip===0?-1:1;
        const charged=!center&&(!chargingSide||chargingSide===side)?charge:0;
        const fold=emitted.fold[strip],breaking=emitted.breaking[strip];
        const crest=center?emitted.sway*spread:side*(shoulder+.23*(fold-.5)*spread);
        const half=center?.36+Math.min(2.15,distance*.15):(.36+.62*spread+.17*charged)*(.74+.41*fold);
        const opacity=wakeScale*fade*strength*(center?.70+.28*rootPower:.31+.64*charged+.05*rootPower);
        const packet=center?.18+.82*breaking:.21+.79*breaking;
        const lift=wakeScale*(center?.055:.067+.065*breaking*spread+.105*charged);
        const lit=(.60+.40*light)*(center?.96:1);
        const scale=center?.29:.15;
        let legal=p.wet;
        for(let edge=0;edge<3;edge++){
          const across=edge-1,offset=crest+across*half;
          const x=cx+nx*offset,z=cz+nz*offset;
          if(course&&!footprint&&edge!==1){
            const section=raceChannelAt(course,-z);
            if(!section||x<section.left||x>section.right)legal=false;
          }
          const y=(swell?waveHeight(x,z,track.now):0)+(water?.sample(x,z)??0);
          const overlap=edge===1&&otherLayer!==undefined?water?.airAt(otherLayer,x,z)??0:0;
          const separate=1-.65*T.MathUtils.smoothstep(overlap,.18,.76)*join;
          const k=i*columns+strip*3+edge;
          positions.setXYZ(k,x,y+lift,z);
          rgba.setXYZW(k,.84*lit,.93*lit,.91*lit,edge===1?opacity*packet*separate:0);
          // An oblique cross-chop breaks the costly middle. The crests shed
          // coarser patches at different times on the two sides of the hull.
          uv.setXY(k,scale*(x*.87+z*.49)+strip*.37,scale*(z*.87-x*.49)-age*.09);
        }
        const bit=1<<strip;
        if(legal)wet|=bit;
        if(legal&&connected&&(previousWet&bit)&&!(gap&&Math.min(p.s,previous.s)<gap[0]&&Math.max(p.s,previous.s)>gap[1])){
          for(let edge=0;edge<2;edge++){
            const n=i*columns+strip*3+edge,a=n-columns;
            const first=1<<(strip*4+edge*2),second=first<<1;
            if(!footprint || openWater || (sameLine ? faces[i]&first : footprint.allows(positions.array,a,a+1,n))) {
              accepted|=first;
              indices.array[used++]=a;indices.array[used++]=a+1;indices.array[used++]=n;
            }
            if(!footprint || openWater || (sameLine ? faces[i]&second : footprint.allows(positions.array,a+1,n+1,n))) {
              accepted|=second;
              indices.array[used++]=a+1;indices.array[used++]=n+1;indices.array[used++]=n;
            }
          }
        }
      }
      faces[i]=accepted;
      previous=p;previousWet=wet;previousRadius=radius;
    }
    geometry.setDrawRange(0,used);mesh.visible=used>0;
    positions.needsUpdate=true;rgba.needsUpdate=true;uv.needsUpdate=true;indices.needsUpdate=true;
  }
  return {mesh,update,get active(){return drafting&&mesh.visible;},dispose(){mesh.removeFromParent();geometry.dispose();material.dispose();texture.dispose();}};
}
