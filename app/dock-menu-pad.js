import {createBindings,padValues} from './ride-controls.js';
import {navigateMenu} from './ride-control-panel.js';

// A held A that launched the previous page must be released before it can
// confirm the next grid. Use the same physical bindings as the racing Pit.
export function dockMenuPad(store){
  const binding=createBindings(store),previous=new Map();
  let frame=0;
  const actions=['upMenu','downMenu','leftMenu','rightMenu','accept','back'];
  function pads(){
    try{return Array.from(navigator.getGamepads?.()??[]).filter(p=>p?.connected);}
    catch{return [];}
  }
  function scan(){
    frame=0;if(document.hidden)return;
    const connected=pads();
    for(const pad of connected){
      const values=padValues(pad),last=previous.get(pad.index);
      previous.set(pad.index,values);
      if(!last)continue;
      for(const action of actions){
        if(!binding.map.PAD[action].some(token=>(values[token]??0)>=.55 && (last[token]??0)<.55))continue;
        const dialog=document.querySelector('dialog[open]');
        if(action==='back'){
          if(dialog)dialog.close();
          else if(document.body.querySelector('header a[href="index.html"]'))location.assign('index.html');
        }else navigateMenu(action,dialog??document.body);
        break;
      }
    }
    for(const index of previous.keys())if(!connected.some(p=>p.index===index))previous.delete(index);
    if(connected.length)frame=requestAnimationFrame(scan);
  }
  function wake(){if(!frame && !document.hidden)frame=requestAnimationFrame(scan);}
  window.addEventListener('gamepadconnected',wake);
  window.addEventListener('pageshow',wake);
  document.addEventListener('visibilitychange',()=>{
    previous.clear();if(document.hidden){cancelAnimationFrame(frame);frame=0;}else wake();
  });
  wake();
}
