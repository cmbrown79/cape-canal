import * as T from '../vendor/three.module.js';
export const query = new URLSearchParams(location.search);
export const readData = name => fetch('data/'+name+'.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error(name+' unavailable');return r.json()});
export function view(canvas,maxRatio=1.65) {
 const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
 // Shader diagnostics force a synchronous GPU readback on a program’s first draw.
 renderer.debug.checkShaderErrors=query.has('shader-check');
 renderer.setPixelRatio(Math.min(devicePixelRatio,maxRatio));renderer.outputColorSpace=T.SRGBColorSpace;
 const camera=new T.PerspectiveCamera(55,1,.08,1250),scene=new T.Scene();
 function size(){const w=canvas.clientWidth,h=canvas.clientHeight;if(w&&h){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}}
 new ResizeObserver(size).observe(canvas);size();return {renderer,camera,scene};
}
export {localClock,resolveLightState} from './cape-time.js';
export function box(parent,color,x,y,z,w,h,d){
 const m=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color,roughness:.82}));m.position.set(x,y,z);parent.add(m);return m;
}
export function channelAt(course,s){
 const a=course.sections;let l=0,r=a.length-1;while(r-l>1){let m=(l+r)>>1;if(a[m].s<=s)l=m;else r=m}
 const t=T.MathUtils.clamp((s-a[l].s)/(a[r].s-a[l].s),0,1);
 const left=T.MathUtils.lerp(a[l].left,a[r].left,t),right=T.MathUtils.lerp(a[l].right,a[r].right,t);
 return {left,right,center:(left+right)/2};
}
export function fail(err){console.error(err);const box=document.querySelector('#render-status');if(box)box.textContent='The 3D scene could not open. Use a browser with WebGL enabled, then reload.'}
