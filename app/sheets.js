import * as T from '../vendor/three.module.js';
import { makeRider } from './cast.js';
import { attachSignature } from './signature.js';
import { resolveRider, roster, rosterPageURL } from './roster.js';

const query = new URLSearchParams(location.search);
const choice = resolveRider(query.get('id'), query.get('variant'));
const {person, variant, modelId, strike} = choice;
document.querySelector('#dock-return').href = rosterPageURL('dock', choice, location.href).href;
const variantName = person.variants?.find(option => option.id === variant)?.name;
const title = variantName ? person.name+' · '+variantName : person.name;
document.querySelector('h1').textContent = title;
document.title = title+' · Cape Canal';
document.querySelector('#strike').textContent = strike ?? 'Canal official';
const select = document.querySelector('#sheet-rider');
for (const member of roster) {
  for (const style of member.variants ?? [null]) {
    const params = new URLSearchParams({id: member.id});
    if (style) params.set('variant', style.id);
    const option = new Option(member.name+(style?' · '+style.name:''), params.toString());
    option.selected = member === person && (style?.id ?? null) === variant;
    select.append(option);
  }
}
select.onchange = () => {
  const params = new URLSearchParams(select.value);
  const next = resolveRider(params.get('id'), params.get('variant'));
  location.href = rosterPageURL('sheet', next, location.href).href;
};
const canvas = document.querySelector('canvas');
const renderer = new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.65));
const scene = new T.Scene();
scene.background = new T.Color('#cbdad5');
scene.add(new T.HemisphereLight(0xfff5dd,0x7b999a,1.65));
const key = new T.DirectionalLight(0xffe4bd,2.25);
key.position.set(-4,6,5);scene.add(key);
const rim = new T.DirectionalLight(0xcbf4ff,1.05);
rim.position.set(2,3,-4);scene.add(rim);
const figure = makeRider(modelId);
let accession;
if(person.id==='king-carlos'){
  const sources=document.querySelector('#open-regalia');
  sources.hidden=false;
  sources.onclick=()=>document.querySelector('#regalia').showModal();
  const sheetURL=rosterPageURL('sheet',choice,location.href);
  const studyURL=new URL(sheetURL);
  studyURL.searchParams.set('view','accession');
  document.querySelector('#accession-link a').href=studyURL.href;
  if(query.get('view')==='accession'){
    const {openAccession}=await import('./king-investiture.js');
    accession=openAccession(figure,render,renderer,scene,key);
    document.querySelector('#study a').href=sheetURL.href;
  }
}
const wardrobe = document.querySelector('#wardrobe');
if(person.id==='moretti'){
  document.querySelector('#wardrobe-field').hidden=false;
  const kit=query.get('wardrobe');
  if(Array.from(wardrobe.options).some(option=>option.value===kit))wardrobe.value=kit;
  figure.userData.setWardrobe(wardrobe.value);
  wardrobe.onchange=()=>{
    figure.userData.setWardrobe(wardrobe.value);
    const url=new URL(location.href);
    url.searchParams.set('wardrobe',wardrobe.value);
    history.replaceState(null,'',url);
    render();
  };
}
if (person.strike) attachSignature(figure,modelId,{riding:false});
scene.add(figure);
figure.userData.animate?.(0);
accession?.pose(2);
figure.updateMatrixWorld(true);
function ordinaryViews(){
  const full = new T.Box3().setFromObject(figure,true);
  const faces = new T.Box3();
  figure.traverse(node => {
    if (node.name === 'Neck') faces.expandByObject(node,true);
  });
  if (modelId === 'king-carlos') {
    // Frame the collar through the topknot in the face pane. The two full
    // views take in the entire fan and the audience seat.
    const neck = figure.getObjectByName('Neck');
    faces.set(new T.Vector3(-.33, -.15, -.22), new T.Vector3(.33, .69, .28));
    const portrait=neck.getObjectByName('Face, hair and headwear');
    portrait.updateWorldMatrix(true,false);
    faces.applyMatrix4(portrait.matrixWorld);
  }
  return [
    {direction:new T.Vector3(.03,.014,1),box:full,margin:1.13},
    {direction:new T.Vector3(1,.025,.06),box:full,margin:1.13},
    {direction:new T.Vector3(.15,.025,1),box:faces.isEmpty()?full:faces,margin:1.23}
  ];
}
const views=accession?null:ordinaryViews();
const viewportSize = new T.Vector2();
let selected = 0;
const buttons = accession ? [] : [...document.querySelectorAll('footer button')];
buttons.forEach((btn,i)=>btn.onclick=()=>{selected=i;render()});
function renderView({direction,box,margin},x,width,height) {
  const camera = new T.OrthographicCamera(-1,1,1,-1,.01,40);
  const center = box.getCenter(new T.Vector3());
  camera.position.copy(center).addScaledVector(direction,9);
  camera.lookAt(center);camera.updateMatrixWorld(true);
  const ext = box.clone().applyMatrix4(camera.matrixWorldInverse).getSize(new T.Vector3());
  const aspect = width/height, half = Math.max(ext.y,ext.x/aspect)*margin*.5;
  camera.left=-half*aspect;camera.right=-camera.left;camera.top=half;camera.bottom=-half;
  camera.updateProjectionMatrix();
  renderer.setViewport(x,0,width,height);renderer.setScissor(x,0,width,height);
  renderer.render(scene,camera);
}
function render() {
  const w=canvas.clientWidth,h=canvas.clientHeight,mobile=w<=650;
  renderer.getSize(viewportSize);
  if(w!==viewportSize.x || h!==viewportSize.y)renderer.setSize(w,h,false);
  renderer.setScissorTest(true);
  buttons.forEach((btn,i)=>{btn.disabled=!mobile;btn.setAttribute('aria-pressed',String(mobile && selected===i))});
  if(accession) accession.renderCourt(w,h);
  else if(mobile) renderView(views[selected],0,w,h);
  else views.forEach((view,i)=>{
    const x=Math.round(i*w/3),right=Math.round((i+1)*w/3);
    renderView(view,x,right-x,h);
  });
  document.documentElement.dataset.model=modelId;
  document.documentElement.dataset.ready='sheet';
}
render();addEventListener('resize',render);
