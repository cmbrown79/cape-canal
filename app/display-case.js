import * as T from '../vendor/three.module.js';

// One batch, including the feather beyond the acrylic. Panels are emitted
// back to front so the transparent model needs neither sorting nor a prepass.
export function displayCase() {
  const xyz=[],uv=[],panels=[];
  function quad(id,a,b,c,d) {
    for(const p of [a,b,d,b,c,d]){
      xyz.push(...p.slice(0,3));
      uv.push(p[3],p[4]);
      panels.push(id);
    }
  }
  const plane=(id,w,z)=>quad(id,[-w,1-w,z,-w,-w],[w,1-w,z,w,-w],
    [w,1+w,z,w,w],[-w,1+w,z,-w,w]);
  plane(0,1.43,0); // soft edge only
  plane(1,1,-.56);
  for(const side of [-1,1]){
    const x=side;
    quad(2,[x,0,-.56,-1,-1],[x,0,.56,1,-1],[x,2,.56,1,1],[x,2,-.56,-1,1]);
    const y=1+side;
    quad(2,[-1,y,-.56,-1,-1],[1,y,-.56,1,-1],[1,y,.56,1,1],[-1,y,.56,-1,1]);
  }
  plane(3,1,.56);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setAttribute('panel',new T.Float32BufferAttribute(panels,1));
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,toneMapped:false,
    uniforms:{clock:{value:0}},
    vertexShader:`
      attribute float panel;
      uniform float clock;
      varying vec2 p;
      varying vec4 film;
      varying float visibility;
      void main(){
        mat4 pose=modelViewMatrix*instanceMatrix;
        // A missed neighbour can otherwise fill the screen on the way past.
        // Fade the whole case together, then clip it before rasterization.
        visibility=smoothstep(3.8,7.5,-pose[3].z);
        if(visibility<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
        vec4 eye=pose*vec4(position,1.);
        p=uv;
        float t=clock*.58+instanceMatrix[3].x*.47;
        film=vec4(panel,t,sin(t),cos(t*.83));
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec2 p;
      varying vec4 film;
      varying float visibility;
      void main(){
        vec2 a=abs(p);
        float r=max(a.x,a.y);
        float face=film.x;
        if(face<.5 && r<.88)discard;
        // Same moving pools and pearl highlights as the Icon foil.
        vec2 q=p+film.zw*vec2(.48,.39);
        float fold=dot(q*vec2(.83,.53),q)+.39*sin(3.*q.y+q.x+film.y);
        float phase=4.3*fold+film.y+2.6*(r-1.);
        vec3 cold=mix(vec3(.29,.25,1.),vec3(.15,1.,.99),.5+.5*cos(phase));
        vec3 warm=mix(vec3(1.,.20,.68),vec3(1.,.92,.50),.5+.5*sin(phase));
        vec3 ink=mix(cold,warm,smoothstep(.28,.92,sin(2.5*q.x-1.6*q.y+film.y)));
        vec3 pearl=vec3(.94,.99,1.);
        ink=mix(ink,pearl,smoothstep(.52,1.,cos(phase+1.2))*.73);
        if(face<.5){
          float edge=(1.-smoothstep(.94,1.42,r))*smoothstep(.88,1.,r);
          gl_FragColor=vec4(ink,visibility*edge*(.26+.22*abs(q.y)));
          return;
        }
        float rim=smoothstep(.78,.86,r);
        float facet=smoothstep(.92,.97,r);
        vec3 glass=vec3(.045,.20,.28);
        vec3 paint=mix(glass,ink,rim);
        paint=mix(paint,pearl,facet*.87);
        float opacity=mix(face<1.5?.24:face<2.5?.48:.11,.96,rim);
        if(face>1.5){
          // A cut jewel embossed on the lid and the two returns. Keep the
          // top facets bright and the lower facets amber against the canal.
          float d=max(max(a.x-.63,p.y-.47),max(a.x+.73*p.y-.67,a.x-.83*p.y-.56));
          float aa=min(.11,fwidth(d)*.55);
          float cut=1.-smoothstep(.05-aa,.05+aa,d);
          float gold=1.-smoothstep(-aa,aa,d);
          vec3 crest=mix(vec3(.02,.10,.15),mix(vec3(1.,.59,.065),vec3(1.,.97,.66),p.y>.12?1.:a.x+.45*p.y<.26?.78:.24),gold);
          paint=mix(paint,crest,cut);
          opacity=mix(opacity,1.,cut);
          float sheen=1.-smoothstep(.02,.17,abs(p.x-.52*p.y+.46+.13*film.z));
          paint=mix(paint,pearl,.4*sheen);
          opacity+=.25*sheen;
        }
        gl_FragColor=vec4(paint,visibility*min(1.,opacity));
      }`
  });
  return {geometry,material};
}
