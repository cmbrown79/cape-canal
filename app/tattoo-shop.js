import {riderPageURL} from './commercial-courses.js';
import {dockMenuPad} from './dock-menu-pad.js';
import {customShop} from './haji-shop.js';
import {openCounter} from './tattoo-counter.js';
import {canSelectRider,progressStorage} from './cups.js';
import {roster,resolveRider} from './roster.js';
import {dockRideTap} from './tilt-entry.js';

const store=progressStorage(),select=document.querySelector('#shop-rider'),back=document.querySelector('#back');
const params=new URLSearchParams(location.search),models=new Map();
for(const person of roster.filter(p=>canSelectRider(p,store))){
  for(const variant of person.variants??[null]){
    const choice=resolveRider(person.id,variant?.id);models.set(choice.modelId,choice);
    select.add(new Option(variant?person.name+' / '+variant.name:person.name,choice.modelId));
  }
}
const requested=resolveRider(params.get('rider'),params.get('variant'));
if(models.has(requested.modelId))select.value=requested.modelId;
let dispose;
function mount(){
  dispose?.();
  const choice=models.get(select.value),url=riderPageURL('ride.html',location.href,choice);
  document.getElementById('shop-dock').href=riderPageURL('index.html',location.href,choice);
  url.searchParams.set('course',customShop.courseId);
  url.searchParams.set('berth',customShop.id);
  back.href=url.href;back.className='ride-as';
  dispose=openCounter(document.querySelector('#counter'),choice,store);
}
select.onchange=mount;document.addEventListener('click',dockRideTap);mount();

dockMenuPad(store);
