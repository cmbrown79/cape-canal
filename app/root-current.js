import * as T from '../vendor/three.module.js';

// A short train of water folds travels down the surveyed bend from the
// casting hull. The returning current turns the trapped ski out of the shelf.
export function createRootCurrent(parent,course) {
  const geometry=new T.PlaneGeometry(1,1,80,10);
  const positions=geometry.attributes.position,uv=geometry.attributes.uv;
  const uniforms={
    age:{value:0}, reach:{value:1}, duration:{value:2.6}, mirrorMap:{value:null}, mirrorMatrix:{value:new T.Matrix4()}, horizon:{value:new T.Color(.2,.27,.25)}, mirrorReady:{value:0}, quiet:{value:0}, release:{value:1},
    drift:{value:new T.Vector2()}, sourceDrift:{value:new T.Vector2()}
  };
  // Let the last boat-lengths cross the camera at a readable rate however
  // far Carlos has raced ahead. Both fronts still start or end at his hand.
  const waveShape=`
    uniform float age,reach,quiet,duration;
    vec3 rescueWater(float left,float a){
      float nearM=min(13.,reach*.45);
      float incoming=mix(reach,nearM,smoothstep(0.,.18,age))*(1.-smoothstep(.18,.92,age));
      float returning=nearM*smoothstep(.88,1.66,age)+(reach-nearM)*smoothstep(1.55,duration+.08,age);
      float first=left-incoming+1.25*a*a;
      float back=left-returning-1.18*a*a;
      float into=(1.-smoothstep(.83,1.18,age))*exp(-.74*first*first);
      float outflow=smoothstep(.88,1.16,age)*exp(-.58*back*back);
      float rim=max(into,outflow);
      float wash=max(exp(-.066*first*first)*(1.-smoothstep(.85,1.18,age)),
                     exp(-.064*back*back)*smoothstep(.88,1.16,age));
      float width=1.-smoothstep(.47,1.,abs(a));
      return vec3(.31*rim*width*(1.-.67*quiet),rim, wash*width);
    }`;
  const material=new T.ShaderMaterial({
    uniforms,side:T.DoubleSide,transparent:true,depthWrite:false,
    vertexShader:`${waveShape}
      uniform vec2 drift,sourceDrift;
      varying vec2 waterUV;
      varying vec3 waterPoint;
      void main(){
        float m=uv.x*reach, across=uv.y*2.-1.;
        vec3 p=position;
        p.xz+=drift*smoothstep(.65,1.,uv.x)+sourceDrift*(1.-smoothstep(0.,.48,uv.x));
        p.y+=rescueWater(reach-m,across).x;
        waterUV=vec2(m,across);waterPoint=p;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`${waveShape}
      uniform float release,mirrorReady;
      uniform mat4 mirrorMatrix;
      uniform sampler2D mirrorMap;
      uniform vec3 horizon;
      varying vec2 waterUV;
      varying vec3 waterPoint;
      void main(){
        float m=waterUV.x, a=waterUV.y, left=reach-m;
        vec3 fold=rescueWater(left,a);
        float fleck=smoothstep(-.72,.83,sin(left*3.4+a*6.)+.62*cos(m*5.3-a*9.));
        float lip=(1.-smoothstep(.10,.75,abs(a)))*fold.y;
        float spread=abs(a+.046*sin(m*1.4))-.49;
        float rim=(1.-smoothstep(.025,.13,abs(spread)))*fleck;
        float filled=1.-smoothstep(0.,5.,left-13.);
        float trail=filled*smoothstep(.4,.87,age)*(1.-smoothstep(1.5,2.23,age));
        float strength=max(fold.z,trail*rim*.70);
        float opacity=release*strength*(1.-smoothstep(.76,1.,abs(a)))*(1.-.36*quiet);
        if(opacity<.02)discard;
        vec3 normal=normalize(cross(dFdx(waterPoint),dFdy(waterPoint)));
        if(normal.y<0.)normal=-normal;
        vec3 view=normalize(cameraPosition-waterPoint);
        vec3 offset=(reflect(-view,normal)-vec3(-view.x,view.y,-view.z))*min(48.,distance(waterPoint,cameraPosition));
        vec4 clip=mirrorMatrix*vec4(waterPoint+offset,1.);
        vec2 refUV=clamp(clip.xy/max(.0001,clip.w)*.5+.5,.002,.998);
        vec3 reflected=mix(horizon,texture2D(mirrorMap,refUV).rgb,mirrorReady);
        vec3 color=mix(vec3(.022,.055,.048),reflected,.68);
        float air=clamp(lip*(.3+.69*fleck)+rim*trail*.55,0.,1.);
        color=mix(color,vec3(.52,.56,.48),air);
        gl_FragColor=vec4(color,opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Carlos draws water from the roots';mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=2;parent.add(mesh);
  let cast,sourceX,sourceS,kingX,kingS,water;
  function layChannel(king,rider,palm) {
    if(!water){
      let scene=parent;
      while(scene.parent)scene=scene.parent;
      water=scene.getObjectByName('Atlas SALT')?.material.uniforms;
      if(water)for(const key of ['mirrorMap','mirrorMatrix','mirrorReady','horizon'])uniforms[key]=water[key];
    }
    kingX=king.x;kingS=king.s;
    sourceX=palm?.x??king.x;sourceS=palm?-palm.z:king.s;
    const source=new T.Vector3(sourceX,0,-sourceS);
    const end=new T.Vector3(rider.rootRescue.fromX,0,-rider.rootRescue.fromS);
    const points=[source], a=king.atlasCursor,b=rider.atlasCursor;
    if(a?.branch==='main' && b?.branch==='main'){
      const line=course?.atlas?.line,step=Math.sign(b.segmentIndex-a.segmentIndex);
      if(line && step)for(let i=a.segmentIndex+(step>0?1:0);step*i<=step*(b.segmentIndex+(step<0?1:0));i+=step){
        const [x,s]=line[i],p=new T.Vector3(x,0,-s);
        if(p.distanceTo(points.at(-1))>3 && p.distanceTo(end)>5)points.push(p);
      }
    }
    // Approach the root shelf through the water the motor will pull the hull into.
    const rescue=rider.rootRescue,exit=new T.Vector3(rescue.toX,0,-rescue.toS);
    if(exit.distanceTo(end)>1 && exit.distanceTo(points.at(-1))>2)points.push(exit);
    const sternward=end.clone().sub(points.at(-1)).normalize();
    points.push(end,end.clone().addScaledVector(sternward,1.65));
    const path=new T.CatmullRomCurve3(points),length=Math.max(.1,path.getLength());
    uniforms.reach.value=length;
    const centre=new T.Vector3(),forward=new T.Vector3();
    const columns=geometry.parameters.widthSegments+1;
    for(let col=0;col<columns;col++){
      const u=col/(columns-1);
      // Retain short folds near the ski even when Carlos leads by many gates.
      const along=1-(1-u)*(1-u);
      path.getPointAt(along,centre);
      path.getTangentAt(along,forward);
      const width=Math.min(3.4,length*.24)*(.61+.39*Math.cos(along*Math.PI*2));
      for(let row=0;row<=geometry.parameters.heightSegments;row++){
        const i=row*columns+col,cross=(uv.getY(i)*2-1)*width;
        positions.setXYZ(i,centre.x+forward.z*cross,.095,centre.z-forward.x*cross);
        uv.setX(i,along);
      }
    }
    positions.needsUpdate=true;uv.needsUpdate=true;geometry.computeBoundingSphere();
  }
  return {
    update(king,rider,time,lowEffects,palm){
      const event=rider?.rootRescue;
      if(event && king?.id==='king-carlos' && king.id!==rider.id && cast!==event){
        layChannel(king,rider,palm);cast=event;
      }
      const age=cast ? time-cast.started : -1;
      mesh.visible=!!cast && king?.id==='king-carlos' && age>=0 && age<cast.duration+.30;
      if(!mesh.visible){cast=null;return;}
      uniforms.age.value=age;uniforms.duration.value=cast.duration;uniforms.quiet.value=Number(!!lowEffects);
      uniforms.release.value=T.MathUtils.smoothstep(age,0,.12)*(1-T.MathUtils.smoothstep(age,cast.duration+.12,cast.duration+.30));
      // Keep the channel at its casting end while the spectral hand travels.
      uniforms.sourceDrift.value.set(king.x-kingX,kingS-king.s);
      if(event)uniforms.drift.value.set(rider.x-event.fromX,event.fromS-rider.s);
    },
    dispose(){mesh.removeFromParent();geometry.dispose();material.dispose();}
  };
}
