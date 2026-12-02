import {actions,bindingActions,tokenLabel} from './ride-controls.js';
import {installRidePhotoMode} from './sponsor-photo.js';

export function controlPanel(bindings,onChange) {
  const el=id=>document.getElementById(id);
  installRidePhotoMode(el('pit'));
  const device=el('mapping-device'), action=el('mapping-action'), slot=el('mapping-slot');
  const bind=el('mapping-bind'), remove=el('mapping-remove'), status=el('mapping-status');
  let listening=false;
  function stop(message='') {
    listening=false;
    bind.setAttribute('aria-pressed','false');
    status.textContent=message;
  }
  function slots(index=0) {
    const codes=bindings.map[device.value][action.value];
    slot.replaceChildren(...codes.map((t,i)=>new Option(tokenLabel(t),i)),new Option('Add binding',codes.length));
    slot.selectedIndex=Math.min(index,codes.length);
    remove.disabled=slot.selectedIndex===codes.length;
  }
  function list() {
    action.replaceChildren(...bindingActions(device.value).map(a=>new Option(actions[a],a)));
    slots();stop();
  }
  device.onchange=list;
  action.onchange=()=>{slots();stop();};
  slot.onchange=()=>{slots(slot.selectedIndex);stop();};
  bind.onclick=()=>{
    if(listening) {stop();return;}
    listening=true;
    bind.setAttribute('aria-pressed','true');
    status.textContent=device.value==='PAD'?'Press a pad button or move one axis.':'Press a key or click a mouse button here.';
  };
  function capture(s,token) {
    if(!listening || s!==device.value) return false;
    const i=slot.selectedIndex;
    bindings.assign(s,action.value,i,token);
    slots(i);stop(actions[action.value]+' bound to '+tokenLabel(token)+'.');onChange();
    return true;
  }
  remove.onclick=()=>{bindings.assign(device.value,action.value,slot.selectedIndex,null);slots();stop('Binding removed.');onChange();};
  el('mapping-reset').onclick=()=>{bindings.reset();list();stop('Default bindings restored.');onChange();};
  el('control-settings').addEventListener('toggle',()=>{if(!el('control-settings').open) stop();});
  list();
  return {capture,stop,get listening(){return listening;},get device(){return device.value;}};
}

export function navigateMenu(action,root) {
  const choices=Array.from(root.querySelectorAll('summary,button,a[href],select,input:not([type=hidden])'))
    .filter(el=>!el.disabled && el.getClientRects().length && (!el.closest('details:not([open])') || el.tagName==='SUMMARY'));
  const active=root.ownerDocument.activeElement, index=choices.indexOf(active);
  if(action==='accept') {if(active?.tagName!=='SELECT') (choices[index]||choices[0])?.click();return;}
  const backward=action==='leftMenu'||action==='upMenu';
  if(active?.tagName==='SELECT' && (action==='rightMenu'||action==='leftMenu')) {
    let next=active.selectedIndex+(backward?-1:1);
    while(next>=0 && next<active.length && (active.options[next].disabled || active.options[next].parentElement?.disabled))next+=backward?-1:1;
    if(next<0 || next>=active.length)return;
    active.selectedIndex=next;
    active.dispatchEvent(new Event('change',{bubbles:true}));return;
  }
  if(!choices.length) return;
  choices[index<0?0:(index+(backward?-1:1)+choices.length)%choices.length].focus();
}
