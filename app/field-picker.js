import {fieldClasses} from './race-field.js';
import {resolveFieldClass} from './cups.js';

// A native select shares the dock and pit's keyboard, pad and touch handling.
export function fillFieldPicker(select,value,store){
  const locked=resolveFieldClass(200,store)!==200;
  select.replaceChildren(...fieldClasses.map(cc=>{
    const disabled=cc===200 && locked;
    const option=new Option('Field · '+cc+'cc'+(disabled?' · Locked':''),String(cc));
    option.disabled=disabled;
    return option;
  }));
  select.value=String(resolveFieldClass(value,store));
  document.getElementById(select.id+'-note').textContent=locked
    ?'Win at 150cc to unlock 200cc':'200cc unlocked';
}
