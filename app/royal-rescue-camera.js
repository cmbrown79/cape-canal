import {PerspectiveCamera, Vector2, Vector3, Vector4} from '../vendor/three.module.js';

// The saddle keeps the ski and water readable. The inset follows the actual
// spectral hand during its journey and includes Carlos while the two are close.
export function royalRescueCamera(renderer,scene){
  const portrait=new PerspectiveCamera(42,1,.12,1400);
  const size=new Vector2(),viewport=new Vector4(),scissor=new Vector4();
  const head=new Vector3(),hand=new Vector3(),human=new Vector3(),centre=new Vector3();
  const screen=new Vector3();
  function clearInSaddle(point,camera){
    screen.copy(point).project(camera);
    return screen.z>-1 && screen.z<1 && Math.abs(screen.x)<.84 && screen.y>-.62 && screen.y<.72;
  }
  let prior,physicalNeck,spiritNeck;
  return (state,visual,camera)=>{
    const rescue=state.rootRescue??state.rival.rootRescue,spirit=visual.royalSpirit;
    if(!rescue || !spirit?.group.visible)return;
    const age=state.time-rescue.started;
    if(age<.12 || age>rescue.duration-.15)return;
    const playerCasts=state.id==='king-carlos',caster=playerCasts?state:state.rival;
    if(prior!==spirit){
      prior=spirit;
      physicalNeck=(playerCasts?visual.player:visual.rival).getObjectByName('king-carlos').getObjectByName('Neck');
      spiritNeck=spirit.figure.getObjectByName('Neck');
    }
    physicalNeck.getWorldPosition(human);spiritNeck.getWorldPosition(head);spirit.getPalmWorldPosition(hand);
    // Once the spectral hand meets a visibly stranded player, let the
    // main camera carry that gesture without repeating it in a second view.
    if(state.rootRescue && age>=.65 && clearInSaddle(head,camera) && clearInSaddle(hand,camera))return;
    centre.copy(head).lerp(hand,.38);centre.y+=.35;
    const close=human.distanceTo(head)<7;
    if(close)centre.lerp(human,.27);
    const radius=Math.max(1.7,head.distanceTo(centre)+1.4,hand.distanceTo(centre)+.25,close?human.distanceTo(centre)+.6:0);
    const range=radius/Math.sin(portrait.fov*Math.PI/360);
    const sn=Math.sin(caster.heading),cs=Math.cos(caster.heading);
    portrait.position.set(centre.x+range*(sn*.93-cs*.36),centre.y+.16*range,centre.z-range*(cs*.93+sn*.36));
    portrait.lookAt(centre);
    renderer.getSize(size);
    const width=Math.round(Math.min(size.x*.33,size.y*.40,356)),height=Math.round(width*.68);
    const x=size.x-width-Math.max(8,Math.round(size.x*.023)),y=Math.round(size.y*.46);
    portrait.aspect=width/height;portrait.updateProjectionMatrix();
    renderer.getViewport(viewport);renderer.getScissor(scissor);
    const priorTest=renderer.getScissorTest();
    try{
      renderer.setViewport(x,y,width,height);renderer.setScissor(x,y,width,height);renderer.setScissorTest(true);
      renderer.render(scene,portrait);
    }finally{
      renderer.setViewport(viewport);renderer.setScissor(scissor);renderer.setScissorTest(priorTest);
    }
  };
}
