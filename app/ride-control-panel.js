import {actions,bindingActions,tokenLabel} from './ride-controls.js';
import {installRidePhotoMode} from './sponsor-photo.js';

export function controlPanel(bindings,onChange) {
  const el=id=>document.getElementById(id);
  installRidePhotoMode(el('pit'));
  const device=el('mapping-device'), action=el('mapping-action'), slot=el('mapping-slot');
  const bind=el('mapping-bind'), remove=el('mapping-remove'), status=el('mapping-status');
  const editor=el('binding-editor'), sheet=el('settings');
  editor.open=matchMedia('(min-width: 760px)').matches;
  // Keep one set of inputs, listeners and selections in the visible guide.
  sheet.addEventListener('toggle',()=>{
    if(listening)stop();
    el(sheet.open?'settings-controls':'pause-controls').append(editor);
  });
  editor.addEventListener('toggle',()=>{if(!editor.open)stop();});
  // The two devices share the race verbs, including course-specific visibility.
  const guide=el('reminder'), settings=el('settings-guide');
  const names={...actions};
  for(const desktop of guide.querySelectorAll('[data-method="KEYS"]')){
    // Match the editor and its confirmation to the highlighted verb. Keep
    // separate names for left/right steering and the combined hold/tap action.
    for(const chip of desktop.querySelectorAll('[data-keys]')){
      if(chip.dataset.keys in names)names[chip.dataset.keys]=chip.previousElementSibling.textContent;
    }
    const pad=desktop.cloneNode(true);
    pad.dataset.method='PAD';
    pad.querySelector('h2').textContent='Controller';
    desktop.after(pad);
  }
  settings.replaceChildren(...Array.from(guide.children,section=>section.cloneNode(true)));
  const rows=[guide,settings].flatMap(root=>Array.from(root.querySelectorAll('[data-keys]'),chip=>({
    chip,scheme:chip.closest('[data-method]').dataset.method,verbs:chip.dataset.keys.split(' ')
  })));
  const keyLabel=a=>bindings.label('KEYS',a,true).replace('L Shift / R Shift','Shift')
    .replace('LMB','Left click').replace('RMB','Right click');
  function chipText(scheme,verbs) {
    const labels=verbs.map(a=>scheme==='KEYS'?keyLabel(a):bindings.label(scheme,a,true));
    // Only collapse matched directions. A remap can split either half of an axis.
    if(verbs[0]==='left' && labels[0].includes('←') && labels[0].replaceAll('←','→')===labels[1])
      return labels[0].replaceAll('←','↔');
    return labels.join('  ·  ');
  }
  function updateGuide() {
    for(const {chip,scheme,verbs} of rows){
      chip.textContent=chipText(scheme,verbs);
    }
  }
  updateGuide();
  function changed(){updateGuide();onChange();}
  let listening=false;
  function stop(message='') {
    listening=false;
    bind.setAttribute('aria-pressed','false');
    const pad=device.value==='PAD';
    bind.textContent=pad?'Change control':'Change key';
    const dual=bindings.map.KEYS.dual;
    const warn=action.value!=='dual' && dual.length===1 ?
      ' Moving '+tokenLabel(dual[0])+' here removes its carve and SUPER shortcuts.':'';
    status.textContent=message || (pad?'Select Change control, then press a button or move a stick.' :
      'Select Change key, then press a key.'+warn);
  }
  function slots(index=0) {
    const codes=bindings.map[device.value][action.value];
    slot.replaceChildren(...codes.map((t,i)=>new Option(tokenLabel(t),i)),new Option('Add binding',codes.length));
    slot.selectedIndex=Math.min(index,codes.length);
    remove.disabled=slot.selectedIndex===codes.length;
    for(const {chip,scheme,verbs} of rows){
      const selected=action.value==='dual' ? verbs.includes('carve') || verbs.includes('super') : verbs.includes(action.value);
      chip.toggleAttribute('data-selected',scheme===device.value && selected);
    }
  }
  function list(initial) {
    editor.dataset.device=device.value;
    const choices=bindingActions(device.value);
    action.replaceChildren(...choices.map(a=>new Option(names[a],a)));
    if(initial)action.selectedIndex=choices.indexOf(initial);
    slots();stop();
  }
  device.onchange=()=>list();
  action.onchange=()=>{slots();stop();};
  slot.onchange=()=>{slots(slot.selectedIndex);stop();};
  bind.onclick=()=>{
    if(listening) {stop();return;}
    listening=true;
    bind.setAttribute('aria-pressed','true');
    bind.textContent=device.value==='PAD'?'Listening…':'Press a key…';
    status.textContent=device.value==='PAD'?'Press a pad button or move one axis.':'Press a key or click a mouse button here.';
  };
  function capture(s,token) {
    if(!listening || s!==device.value) return false;
    const i=slot.selectedIndex, label=tokenLabel(token);
    const previous=bindingActions(s).filter(a=>bindings.map[s][a].includes(token));
    bindings.assign(s,action.value,i,token);
    const moved=previous.filter(a=>!bindings.map[s][a].includes(token));
    slots(i);
    const result=names[action.value]+' is now '+label+'.';
    const change=s==='KEYS' && moved.includes('dual')?
      ' Carve · '+keyLabel('carve')+'. SUPER · '+keyLabel('super')+'.':
      moved.length?' Removed from '+moved.map(a=>names[a]).join(', ')+'.':'';
    stop(result+change);
    changed();
    return true;
  }
  remove.onclick=()=>{bindings.assign(device.value,action.value,slot.selectedIndex,null);slots();stop('Binding removed.');changed();};
  el('mapping-reset').onclick=()=>{bindings.reset();list();stop('Default bindings restored.');changed();};
  el('control-settings').addEventListener('toggle',()=>{if(!el('control-settings').open) stop();});
  list('jump');
  return {capture,stop,get listening(){return listening;},get device(){return device.value;}};
}

export function navigateMenu(action,root) {
  const choices=Array.from(root.querySelectorAll('summary,button,a[href],select,input:not([type=hidden])'))
    .filter(el=>!el.disabled && el.getClientRects().length && el.checkVisibility?.()!==false &&
      (!el.closest('details:not([open])') || el.tagName==='SUMMARY'));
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
