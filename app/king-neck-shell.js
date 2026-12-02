// Game fitting based on the registered Key Marco A-4419 contour. Model units are centimetres.
import * as T from '../vendor/three.module.js';
import fitting from '../data/authoring/king-neck-shell.json' with {type:'json'};

const {surface,rings}=fitting;

const finish=new T.MeshStandardMaterial({vertexColors:true,roughness:.72,metalness:0});
finish.onBeforeCompile=shader=>{
  shader.vertexShader='attribute vec3 shellCm; varying vec3 vShellCm;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\n vShellCm=shellCm;');
  shader.fragmentShader='varying vec3 vShellCm;\n'+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    if(vShellCm.z>.01){
      vec2 p=vShellCm.xy;
      float axis=length(vec2(p.x*.88,p.y+.8));
      float grain=axis*17.0+1.1*sin(p.x*.74+p.y*.22)+.30*sin(p.x*2.05);
      float aa=1.0-smoothstep(.65,3.1,fwidth(grain));
      float growth=.5+.5*cos(grain);
      float warm=.5+.5*sin(p.x*1.14-p.y*.57+.3*cos(p.y*1.4));
      diffuseColor.rgb*=mix(vec3(1.),vec3(.98,.95,.90),warm*.56*vShellCm.z);
      float fan=atan(p.x+.18,max(.8,p.y+1.5));
      float rib=.5+.5*cos(21.*fan+.24*sin(p.y*.74));
      float interior=smoothstep(.3,3.7,p.y)*(1.-smoothstep(8.,11.5,p.y));
      diffuseColor.rgb*=1.-vShellCm.z*(aa*.058*pow(growth,3.)+.105*interior*pow(1.-rib,2.));
    }`);
};
finish.customProgramCacheKey=()=> 'carved-whelk-shell-v1';

function front(x,y){
  const body=Math.max(0,1-(x/5.65)**2-((y-5.45)/6.40)**2);
  const bowl=.82*body*(.90+.10*Math.cos(x*.83));
  const a=Math.atan2(x+.18,Math.max(.8,y+1.50));
  const rib=.16*body*Math.cos(a*21+.24*Math.sin(y*.74));
  return 16.72+.041*x+.04*y+bowl+rib;
}
const cache=[];
export function neckShell(mounted){
  if(cache[Number(mounted)])return cache[Number(mounted)].clone();
  const position=[],colors=[],uvCm=[],indices=[],tint=new T.Color();

  const stretch=mounted?1.065:1,centerX=-19.6,holeY=36.55*stretch,anchorY=52.7*stretch;
  const wallThickness=(x,y)=>.30+.09*Math.max(0,1-(x/5.7)**2-((y-5.6)/6.3)**2);
  function vertex(x,y,z,color,u,v,mask){
    const i=position.length/3;
    position.push(x*.01,y*.01,z*.01);tint.set(color);colors.push(tint.r,tint.g,tint.b);
    uvCm.push(u,v,mask);return i;
  }
  function sample(x,y,back=false,edge=false){
    const z=front(x,y)-(back?wallThickness(x,y):0);
    return vertex(centerX+x,holeY-y,z,edge?'#b8aa95':back?'#c1ad94':'#d4c7b1',x,y,edge?.33:1);
  }
  const {points,triangles,loops}=surface,count=points.length;
  for(const point of points)sample(...point);
  for(const i of surface.backVertices)sample(...points[i],true);
  for(const [i,j,k] of triangles)indices.push(i,k,j);
  for(const [i,j,k] of surface.backTriangles)indices.push(count+i,count+j,count+k);
  for(const loop of loops){
    const wall=loop.map(i=>[sample(...points[i],false,true),sample(...points[i],true,true)]);
    for(let i=0;i<wall.length;i++){
      const [a,b]=wall[i],[c,d]=wall[(i+1)%wall.length];
      // Both registered loops are clockwise in photo coordinates. The bore
      // has the opposite set of material-facing normals from the outer rim.
      const outer=loop===loops[0];
      if(outer)indices.push(a,b,c,c,b,d);else indices.push(a,c,b,c,d,b);
    }
  }
  const shellIndexCount=indices.length;
  // The retained rings describe the fitted fibre on the original skin planes.
  // Coordinates and local radial axes are in ten-thousandths of a centimetre.
  const cord=mounted?rings.mounted:rings.seated,sides=5;
  const firstCordVertex=position.length/3;
  for(let i=0;i<cord.length;i++){
    const [x,y,z,nx,ny,nz,bx,by,bz]=cord[i];
    for(let j=0;j<sides;j++){
      const angle=j*Math.PI*2/sides,c=Math.cos(angle),s=Math.sin(angle);
      const ply=Math.cos(2*angle+rings.ids[i]*.37);
      vertex((x+c*nx+s*bx)/10000,(y+c*ny+s*by)/10000,(z+c*nz+s*bz)/10000,
        ply>.15?'#c3a986':'#ae9371',0,0,0);
    }
  }
  for(let i=0;i<cord.length-1;i++){
    for(let j=0;j<sides;j++){
      const a=firstCordVertex+i*sides+j,d=firstCordVertex+i*sides+(j+1)%sides;
      const b=a+sides,c=d+sides;
      indices.push(a,b,d,b,c,d);
    }
  }
  const geometry=new T.BufferGeometry();
  for(const [name,ar] of [['position',position],['color',colors],['shellCm',uvCm]])
    geometry.setAttribute(name,new T.Float32BufferAttribute(ar,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere();
  const mesh=new T.Mesh(geometry,finish);mesh.name='Perforated whelk neck ornament and fibre';
  mesh.castShadow=true;mesh.receiveShadow=true;
  mesh.userData={shellIndexCount,frontFaces:triangles.length,planeVertices:count,holeY,centerX,anchorY};
  cache[Number(mounted)]=mesh;
  return mesh.clone();
}
