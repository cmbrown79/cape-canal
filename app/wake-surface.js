import * as T from '../vendor/three.module.js';
import {hullWake,wakeLifetime,wakeShoulder,wakeHeightAcross} from './race-wake.js';

// Each half of the atlas travels with one hull. Coordinates are in metres,
// independent of camera position, frame rate and which ski is leading.
const width=80, height=164, pixels=width*height;
const ceiling=.36, slopeLimit=.72;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export const wakeSurfaceGLSL=`
uniform sampler2D wakeSurface;
uniform vec4 wakeDomain[2];
uniform vec2 wakeAcross[2]; // unit transverse axes in world x/z
uniform vec4 royalPulse; // world x/z, motor radius, surface amplitude in metres
// The crest and its broader trailing trough tilt the same mirror as the hull wake.
// The compact bell and its analytic radial derivative both vanish at the edge.
vec2 pulseBell(float offset,float halfWidth) {
  float q=offset/halfWidth, lid=max(0.,1.-q*q);
  return vec2(lid*lid*lid,-6.*q*lid*lid/halfWidth);
}
vec4 pulseDisturbance(vec2 p) {
  vec2 delta=p-royalPulse.xy;
  float radius=royalPulse.z, distance2=dot(delta,delta);
  float outer=radius+2., inner=max(0.,radius-4.5);
  if(distance2>outer*outer || distance2<inner*inner)return vec4(0.);
  float dist=sqrt(distance2), edge=dist-radius;
  vec2 crest=pulseBell(edge,1.40+.018*radius);
  vec2 trough=pulseBell(edge+2.05,2.3);
  vec2 shape=royalPulse.w*(crest-.38*trough);
  return vec4(shape.x,shape.y*delta/max(.001,dist),royalPulse.w*crest.x*1.65);
}
vec2 wakeUV(vec2 p,vec4 domain,vec2 across) {
  vec2 d=p-domain.xy;
  return vec2(dot(d,across),dot(d,vec2(-across.y,across.x)))*domain.zw;
}
vec4 wakePart(vec2 p,vec4 domain,vec2 across,float layer) {
  vec2 uv=wakeUV(p,domain,across);
  if(domain.z==0. || any(lessThan(uv,vec2(.008))) || any(greaterThan(uv,vec2(.992)))) return vec4(0.);
  vec4 packedWake=texture2D(wakeSurface,vec2((uv.x+layer)*.5,uv.y));
  return vec4((packedWake.rgb*255.-128.)*vec3(.36,.72,.72)/127.,packedWake.a);
}
vec4 raceDisturbance(vec2 p) {
  vec4 wake=wakePart(p,wakeDomain[0],wakeAcross[0],0.)+wakePart(p,wakeDomain[1],wakeAcross[1],1.);
  if(royalPulse.w>0.)wake+=pulseDisturbance(p);
  return wake;
}
`;

export function createWakeSurface({interleave=false}={}) {
  const buffer=new Uint8Array(pixels*8).fill(128);
  for(let i=3;i<buffer.length;i+=4) buffer[i]=0;
  const texture=new T.DataTexture(buffer,width*2,height,T.RGBAFormat,T.UnsignedByteType);
  texture.magFilter=texture.minFilter=T.LinearFilter;
  texture.needsUpdate=true;
  const domains=[new T.Vector4(0,0,0,0),new T.Vector4(0,0,0,0)];
  const across=[new T.Vector2(1,0),new T.Vector2(1,0)];
  let trailU=new Float64Array(0),trailV=new Float64Array(0);
  const fields=[new Float32Array(pixels),new Float32Array(pixels)];
  const bubbles=[new Float32Array(pixels),new Float32Array(pixels)];
  const nearest=new Float32Array(pixels);
  const packed=new Uint32Array(buffer.buffer),calm=packed[0];
  const firstCol=new Int16Array(height),lastCol=new Int16Array(height);
  const sternLengths=[2,2];
  const rollCos=new Float64Array(width),rollSin=new Float64Array(width);
  const pitchCos=new Float64Array(width),pitchSin=new Float64Array(width);
  const pulse=new T.Vector4(0,0,0,0);
  const uniforms={wakeSurface:{value:texture},wakeDomain:{value:domains},wakeAcross:{value:across},royalPulse:{value:pulse}};
  let last=-Infinity,previous,nextLayer=0;
  function paint(rider,layer,t) {
    const domain=domains[layer],field=fields[layer],track=hullWake(rider);
    const aeration=bubbles[layer];
    field.fill(0);aeration.fill(0);domain.z=0;
    if(!track || track.size<2) return false;
    const points=track.points,at=i=>points[(track.head-i+points.length)%points.length];
    // Average successive, unwrapped travel bearings. A hairpin can turn through
    // 180 degrees without losing an axis when its end-to-end chord vanishes.
    let count=0,previousAngle,unwrapped=0,weightedAngle=0,total=0;
    for(;count<track.size;count++) {
      const p=at(count);
      if(t-p.t>wakeLifetime)break;
      if(!count || !p.wet)continue;
      const head=at(count-1);
      if(!head.wet)continue;
      const dx=head.x-p.x,ds=head.s-p.s,len=Math.hypot(dx,ds);
      if(len<.006 || len>4)continue;
      const angle=Math.atan2(dx,ds);
      if(previousAngle==null)unwrapped=angle;
      else {
        let delta=angle-previousAngle;
        if(delta>Math.PI)delta-=2*Math.PI;
        if(delta< -Math.PI)delta+=2*Math.PI;
        unwrapped+=delta;
      }
      previousAngle=angle;
      const age=t-(head.t+p.t)/2;
      const weight=len*Math.min(1,age/.2,(wakeLifetime-age)/.4);
      total+=weight;weightedAngle+=weight*unwrapped;
    }
    if(total<=0)return false;
    const angle=weightedAngle/total,c=Math.cos(angle),sn=Math.sin(angle);
    across[layer].set(c,sn);
    if(count>trailU.length){
      trailU=new Float64Array(track.points.length);trailV=new Float64Array(track.points.length);
    }
    let minU=Infinity,maxU=-Infinity,minV=Infinity,maxV=-Infinity;
    for(let i=0;i<count;i++){
      const p=at(i);
      if(!p.wet)continue;
      const x=p.x-rider.x,z=rider.s-p.s;
      const u=trailU[i]=c*x+sn*z,v=trailV[i]=-sn*x+c*z;
      minU=Math.min(minU,u);maxU=Math.max(maxU,u);
      minV=Math.min(minV,v);maxV=Math.max(maxV,v);
    }
    // Reserve the two breaking shoulders even as the fitted strip widens
    // through a bend. The transverse centre follows the hull on straight runs.
    // A 32 cm transverse sample resolves the narrowest 45 cm ridge.
    const stepU=Math.max(.32,(maxU-minU+23)/(width-1));
    const stepV=Math.max(.59,(maxV-minV+23)/(height-1));
    const u0=clamp(-Math.floor(width/2)*stepU,maxU+11.5-(width-1)*stepU,minU-11.5);
    const v0=(minV+maxV-(height-1)*stepV)/2;
    const worldX0=rider.x+c*u0-sn*v0,worldZ0=-rider.s+sn*u0+c*v0;
    domain.set(worldX0-.5*(c*stepU-sn*stepV),worldZ0-.5*(sn*stepU+c*stepV),1/(stepU*width),1/(stepV*height));
    const heading=(rider.heading||0)-angle;
    const bowU=Math.sin(heading),bowV=-Math.cos(heading);
    const sternU=-bowU*sternLengths[layer],sternV=-bowV*sternLengths[layer];
    nearest.fill(Infinity);firstCol.fill(width);lastCol.fill(-1);
    for(let i=1;i<count;i++) {
      const b=at(i-1),a=at(i);
      if(!a.wet || !b.wet) continue;
      const au=trailU[i],av=trailV[i],bu=trailU[i-1],bv=trailV[i-1];
      const du=bu-au,dv=bv-av,len=Math.hypot(du,dv);
      if(len<.006 || len>4)continue;
      const nu=-dv/len,nv=du/len;
      const distance=Math.hypot(au,av);
      const shoulder=wakeShoulder(distance),radius=shoulder+1.7;
      const halfU=radius*Math.abs(nu)+.38,halfV=radius*Math.abs(nv)+.38;
      const iu0=Math.max(1,Math.floor((Math.min(au,bu)-halfU-u0)/stepU));
      const iu1=Math.min(width-2,Math.ceil((Math.max(au,bu)+halfU-u0)/stepU));
      const iv0=Math.max(1,Math.floor((Math.min(av,bv)-halfV-v0)/stepV));
      const iv1=Math.min(height-2,Math.ceil((Math.max(av,bv)+halfV-v0)/stepV));
      const fade=Math.max(0,1-(t-(a.t+b.t)/2)/wakeLifetime);
      const scale=rider.wakeScale??1;
      const energy=scale*clamp((a.speed-1)/68,.06,1.3)*(1+.28*(a.heat||0));
      const strength=energy*fade;
      const wash=Math.exp(-distance*.11)*(.11+.045*Math.cos(distance*2.1));
      // Entrained air occupies more of the water than the pressure trough.
      // Pack the slower-decaying plume into alpha only; the height/slope
      // channels remain the displacement shared with the following hull.
      const propCloud=(a.steinFoam?2.8:1.48)*strength*Math.exp(-distance*.016);
      const coreWidth=(a.steinFoam?1.65:.85)+Math.min(a.steinFoam?3.6:2.2,distance*(a.steinFoam?.16:.085));
      const fold=Math.sin(a.t*13.7+.65*Math.sin(a.t*5.1));
      const plumeOffset=.29*fold*Math.min(1,distance/8);
      const near=at(0).wet?clamp(1-(distance-2)/5,0,1):0;
      // The physical receiver samples the nearest point along a recorded
      // segment. Interpolate its two cross-sections so a passing texel does
      // not inherit a whole new shoulder position at each recorded knot.
      const endDistance=Math.hypot(bu,bv),shoulderDelta=wakeShoulder(endDistance)-shoulder;
      const endWash=Math.exp(-endDistance*.11)*(.11+.045*Math.cos(endDistance*2.1));
      const startStrength=energy*(1-(t-a.t)/wakeLifetime);
      const endStrength=scale*clamp((b.speed-1)/68,.06,1.3)*(1+.28*(b.heat||0))*(1-(t-b.t)/wakeLifetime);
      const strengthDelta=endStrength-startStrength,washDelta=endWash-wash;
      const startLean=a.lean??0,leanDelta=(b.lean??0)-startLean;
      const startArm=.45+.30*(t-a.t)/wakeLifetime,armDelta=.30*(a.t-b.t)/wakeLifetime;
      const invLen=1/len;
      const lipWidth=.67+.017*distance;
      const leftLip=strength*(.91-.23*fold)*(1-.28*a.lean);
      const rightLip=strength*(.91+.23*fold)*(1+.28*a.lean);
      const tu=du*invLen,tv=dv*invLen,alongStep=stepU*tu;
      for(let j=iv0;j<=iv1;j++){
        const v=v0+j*stepV-av;
        let first=iu0,end=iu1;
        // A diagonal history segment occupies a thin slice of its box.
        // Retain the exact endpoint test below for either travel direction.
        if(Math.abs(alongStep)>.012){
          const atZero=(u0-au)*tu+v*tv;
          const low=(-.45-atZero)/alongStep,high=(len+.45-atZero)/alongStep;
          first=Math.max(first,Math.floor(Math.min(low,high)));
          end=Math.min(end,Math.ceil(Math.max(low,high)));
        }
        if(first>end)continue;
        firstCol[j]=Math.min(firstCol[j],first);
        lastCol[j]=Math.max(lastCol[j],end);
        for(let k=first;k<=end;k++){
          const u=u0+k*stepU-au;
          const along=u*tu+v*tv;
          if(along<-.45 || along>len+.45)continue;
          const lateral=u*nu+v*nv,abs=Math.abs(lateral);
          const dist=abs+.8*Math.max(0,-along,along-len);
          const index=j*width+k;
          if(dist>=nearest[index])continue;
          nearest[index]=dist;
          const f=clamp(along*invLen,0,1);
          field[index]=wakeHeightAcross(lateral,shoulder+f*shoulderDelta,startArm+f*armDelta,
            wash+f*washDelta,startStrength+f*strengthDelta,startLean+f*leanDelta);
          // Air entrained by the impeller lingers in a widening streak after
          // the depression has relaxed. The breaking chine adds a narrow rim.
          let offset=lateral-plumeOffset,root=1;
          if(near){
            const ru=au+u-sternU,rv=av+v-sternV;
            const aft=-(ru*bowU+rv*bowV),cross=-bowV*ru+bowU*rv;
            offset=lateral+near*(cross-lateral)-plumeOffset;
            root=1-near*(1-clamp((aft+.50)/.80,0,1));
          }
          const center=Math.max(0,1-Math.abs(offset)/coreWidth);
          const lip=Math.max(0,1-Math.abs(abs-shoulder)/lipWidth);
          const roll=.88+.12*fold*Math.sign(offset);
          aeration[index]=root*propCloud*center*roll+(lateral<0?leftLip:lateral>0?rightLip:strength*.91)*lip;
        }
      }
    }
    // Separate the two oblique wave phases along rows and columns. Each
    // texel gets the same normal without two trigonometric calls per texel.
    for(let k=0;k<width;k++){
      const u=k*stepU,roll=u*(.83*c+1.9*sn),pitch=u*(1.41*c-1.53*sn);
      rollCos[k]=Math.cos(roll);rollSin[k]=Math.sin(roll);
      pitchCos[k]=Math.cos(pitch);pitchSin[k]=Math.sin(pitch);
    }
    for(let j=0;j<height;j++){
      const row=j*width*2+layer*width;
      packed.fill(calm,row,row+width);
      // The central difference reads one cell beyond the occupied footprint.
      const above=Math.max(0,j-1),below=Math.min(height-1,j+1);
      const k0=Math.max(0,Math.min(firstCol[j]-1,firstCol[above],firstCol[below]));
      const k1=Math.min(width-1,Math.max(lastCol[j]+1,lastCol[above],lastCol[below]));
      if(k0>k1)continue;
      // Small alternating boils disturb the mirror inside the pump wash.
      // These optical normals are independent of the low-frequency hull lift.
      const x=worldX0-j*stepV*sn,z=worldZ0+j*stepV*c;
      const rz=x*.83+z*1.9+t*2.6,pz=x*1.41-z*1.53+t*3.1;
      const sr=Math.sin(rz),cr=Math.cos(rz),sp=Math.sin(pz),cp=Math.cos(pz);
      for(let k=k0;k<=k1;k++) {
        const i=j*width+k, out=4*(j*width*2+layer*width+k);
        const scatter=aeration[i]*.21;
        const roll=sr*rollCos[k]+cr*rollSin[k],pitch=cp*pitchCos[k]-sp*pitchSin[k];
        const gu=k===0||k===width-1?0:(field[i+1]-field[i-1])/(2*stepU);
        const gv=j===0||j===height-1?0:(field[i+width]-field[i-width])/(2*stepV);
        buffer[out]=128+Math.round(127*clamp(field[i]/ceiling,-1,1));
        buffer[out+1]=128+Math.round(127*clamp((c*gu-sn*gv+scatter*roll)/slopeLimit,-1,1));
        buffer[out+2]=128+Math.round(127*clamp((sn*gu+c*gv+scatter*pitch)/slopeLimit,-1,1));
        buffer[out+3]=Math.round(255*clamp(aeration[i],0,1));
      }
    }
    return true;
  }
  // Contact samples for spray, floating props and the physical mesh use the
  // same compact radial height as the optical surface.
  function pulseHeight(x,z) {
    if(!pulse.w)return 0;
    const edge=Math.hypot(x-pulse.x,z-pulse.y)-pulse.z;
    if(edge>2 || edge < -4.5)return 0;
    const crest=edge/(1.40+.018*pulse.z),trough=(edge+2.05)/2.3;
    return pulse.w*(Math.max(0,1-crest*crest)**3-.38*Math.max(0,1-trough*trough)**3);
  }
  function sample(x,z) {
    let sum=pulseHeight(x,z);
    for(let layer=0;layer<2;layer++) {
      const d=domains[layer],a=across[layer],dx=x-d.x,dz=z-d.y;
      const u=(dx*a.x+dz*a.y)*d.z*width-.5,v=(dz*a.x-dx*a.y)*d.w*height-.5;
      if(!d.z || u<0 || v<0 || u>=width-1 || v>=height-1) continue;
      const k=Math.floor(u),j=Math.floor(v),i=j*width+k,fx=u-k,fz=v-j,f=fields[layer];
      sum+=(f[i]*(1-fx)+f[i+1]*fx)*(1-fz)+(f[i+width]*(1-fx)+f[i+width+1]*fx)*fz;
    }
    return sum;
  }
  function airAt(layer,x,z) {
    const d=domains[layer],a=across[layer],dx=x-d.x,dz=z-d.y;
    const k=Math.floor((dx*a.x+dz*a.y)*d.z*width),j=Math.floor((dz*a.x-dx*a.y)*d.w*height);
    return d.z&&k>=0&&k<width&&j>=0&&j<height?bubbles[layer][j*width+k]:0;
  }
  return {uniforms,sample,airAt,texture,setStern(layer,metres){sternLengths[layer]=metres;},update(state,lowEffects=false){
    // The motor advances 32 m/s. Set its wavefront on every displayed frame,
    // including paused/replayed frames between the 32 Hz wake texture updates.
    const cast=state.waterPulse;
    if(cast){
      const r=cast.radius;
      const rising=T.MathUtils.smoothstep(r,0,1.35), dying=1-T.MathUtils.smoothstep(r,23.5,27);
      pulse.set(cast.x,-cast.s,r,rising*dying*(.39-.004*r)*(lowEffects?.56:1));
    }else pulse.w=0;
    const t=state.waveTime;
    // Through one missed 60 Hz refresh, keep the hulls on opposite frames.
    // The simulation uses 120 Hz steps, so four steps still fit 30 Hz.
    // Each layer holds
    // its own origin, slopes and samples until it is repainted. Refresh
    // both after a jump, a rewind, a slow frame or a rider reset.
    const elapsed=t-last;
    if(previous===state && elapsed>=0){
      if(elapsed<(interleave?1/64:1/32))return;
      if(interleave && elapsed<=4/120+1e-6){
        last=t;
        const layer=nextLayer;
        nextLayer=1-layer;
        if(paint(layer?state.rival:state,layer,t))texture.needsUpdate=true;
        return;
      }
    }
    previous=state;last=t;
    const player=paint(state,0,t),rival=paint(state.rival,1,t);
    if(player || rival) texture.needsUpdate=true;
  }};
}
