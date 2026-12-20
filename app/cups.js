import {fieldClasses,standardClass} from './race-field.js';
import catalog from '../data/cups.json' with {type:'json'};
import {resolveRider} from './roster.js';

export const cups=catalog;
const prefix='cape-canal.cups.v1.';
export function onCupProgressChanged(refresh){
  window.addEventListener('storage',event=>{
    if(event.key===null || (event.key.startsWith(prefix) && event.key!==prefix+'check'))refresh();
  });
  window.addEventListener('pageshow',event=>{if(event.persisted)refresh();});
}
export function progressStorage(){
  for(const name of ['localStorage','sessionStorage']){
    try {const store=globalThis[name];if(store){store.setItem(prefix+'check','1');store.removeItem(prefix+'check');return store;}}catch {}
  }
  return null;
}
const cupById=id=>cups.find(c=>c.id===id);
const validRun=id=>typeof id==='string' && /^[a-zA-Z0-9-]{1,80}$/.test(id);
const entryKey=(cup,run,leg)=>prefix+cup.id+'.'+run+'.'+leg;
function get(store,key,onError=null){try{return store?.getItem(key)??null;}catch{return onError;}}
// Bank a class result alongside the existing .won records. Neither a
// personal best nor an older cup result records which field the rider beat.
const fieldKey=cc=>prefix+'field-'+cc+'.won';
export function resolveFieldClass(value,store){
  const cc=fieldClasses.find(n=>String(n)===String(value));
  if(cc===200 && get(store,fieldKey(150))!=='1')return standardClass;
  return cc??standardClass;
}
export function recordFieldWin(result,store){
  const cc=result.fieldClass;
  if(!store || !result.finished || result.place!==1 || !fieldClasses.includes(cc) ||
      resolveFieldClass(cc,store)!==cc)return false;
  try{
    store.setItem(fieldKey(cc),'1');
    return get(store,fieldKey(cc))==='1';
  }catch{return false;}
}
function racingChoice(id,variant){
  const choice=resolveRider(id,variant);
  return choice.person.id===id && choice.person.role==='racer' && choice.variant===variant ? choice : null;
}
function finalRecipient(cup,run,store){
  if(!validRun(run))return null;
  try{
    const receipt=JSON.parse(get(store,entryKey(cup,run,'recipient')));
    if(receipt?.cup===cup.id && receipt.run===run)return racingChoice(receipt.id,receipt.variant);
  }catch{}
  return null;
}
// Finals retain the royal tide rules and score the same four places.
function validPlace(cup,leg,place){
  return leg>=0 && leg<cup.races.length && Number.isInteger(place) && place>=1 && place<=4;
}
function hasOpeningPlaces(cup,run,store){
  return cup.races.slice(0,-1).every((_,leg)=>recordedCupPlace(cup,run,leg,store)!==null);
}
// Early Round 33 grids saved finish receipts before they saved a route card.
const openingSlates={
  seawall:[['eureka','day'],['eureka-loop','day'],['harbour','day'],['bikini','sunset']],
  spreader:[['highlander','day'],['bikini','night'],['weir-run','day'],['gator-endurance','sunset']],
  gulf:[['mast','day'],['harbour','dawn'],['weir-run','sunset'],['gator-gulf','day']]
};
// R35–R42 books could start Seawall before receiving a Gulf card. Even an
// active grid with zero places is a started book. Awards also survive re-entry.
function hasBook(store){
  return cups.some(c=>validRun(get(store,prefix+c.id+'.active')) ||
    ['won','shell'].some(prize=>get(store,prefix+c.id+'.'+prize)==='1'));
}
function nextItinerary(cup,store){
  if(cup.id==='gulf' && !validRun(get(store,prefix+'gulf.active')) && hasBook(store)){
    return cup.races.map(heat=>heat.course==='east-cape-reaches'?{course:'yacht-club',light:'sunset'}:heat);
  }
  return cup.races;
}
// An issued card takes precedence over either tab's loaded catalogue.
export function cupItinerary(cup,run,store){
  if(validRun(run)){
    try{
      const raw=get(store,entryKey(cup,run,'schedule'));
      if(raw===null && openingSlates[cup.id] && (get(store,prefix+cup.id+'.active')===run || get(store,entryKey(cup,run,0))!==null)){
        return [...openingSlates[cup.id].map(([course,light])=>({course,light})),cup.races.at(-1)];
      }
      const saved=JSON.parse(raw);
      if(Array.isArray(saved) && saved.length===cup.races.length && saved.every(h=>h && typeof h.course==='string' && typeof h.light==='string'))return saved;
    }catch{}
  }
  return nextItinerary(cup,store);
}
export function awards(store) {
  const wins=[],shells=[];
  for(const cup of cups){
    const state=cupStatus(cup,store);
    if(state.won || get(store,prefix+cup.id+'.won')==='1')wins.push(cup.id);
    if((state.complete && state.places.at(-1)===1) || get(store,prefix+cup.id+'.shell')==='1')shells.push(cup.id);
  }
  return {wins,shells,king:wins.length===cups.length};
}
export function availableCup(cup,store){
  const index=cups.indexOf(cup),won=awards(store).wins;
  return index>=0 && cups.slice(0,index).every(c=>won.includes(c.id));
}
function bankCup(cup,state,store){
  if(state.complete && state.places.at(-1)===1){
    // A named finish commits in one write. Restore its numeric mirror if the
    // page stopped before legacy readers received the fifth place.
    const final=entryKey(cup,state.run,cup.races.length-1);
    if(store.getItem(final)===null)store.setItem(final,'1');
    store.setItem(prefix+cup.id+'.shell','1');
  }
  if(state.won)store.setItem(prefix+cup.id+'.won','1');
}
export async function withCupLock(id,fn,store){
  if(globalThis.navigator?.locks?.request)return navigator.locks.request(prefix+id,fn);
  // An HTTP LAN origin can have shared localStorage and IndexedDB without Web
  // Locks. A readwrite transaction serializes the synchronous book mutations.
  let db;
  try{
    db=await new Promise((resolve,reject)=>{
      const open=globalThis.indexedDB.open(prefix+'locks',1);
      open.onupgradeneeded=()=>open.result.createObjectStore('cups');
      open.onsuccess=()=>resolve(open.result);
      open.onerror=()=>reject(open.error);
    });
  }catch{
    // A tab-private session store does not need cross-tab coordination.
    let privateStore=false;
    try{privateStore=!!store && store===globalThis.sessionStorage;}catch{}
    return fn(privateStore);
  }
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('cups','readwrite');
      let result;
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>reject(tx.error??new Error('Cup storage lock aborted'));
      tx.objectStore('cups').get(id).onsuccess=()=>{
        try{result=fn(true);}catch(error){tx.abort();reject(error);}
      };
    });
  }finally{db.close();}
}
export function canFreeRideCourse(id,store){
  const final=cups.at(-1);
  return id!==final.races.at(-1).course || awards(store).wins.includes(final.id);
}
export function canSelectRider(person,store){
  return person.role==='racer' && (person.id!=='king-carlos' || awards(store).king);
}
export function recordedCupPlace(cup,run,leg,store){
  const raw=get(store,entryKey(cup,run,leg),'');
  // The named finale receipt can reach disk before its numeric mirror.
  if(raw===null && leg===cup.races.length-1 && finalRecipient(cup,run,store) && hasOpeningPlaces(cup,run,store))return 1;
  const place=Number(raw);
  return validPlace(cup,leg,place) ? place : null;
}
export function cupStatus(cup,store){
  const run=get(store,prefix+cup.id+'.active');
  const places=[];
  if(validRun(run))for(let i=0;i<cup.races.length;i++){
    const place=recordedCupPlace(cup,run,i,store);
    if(place===null)break;
    places.push(place);
  }
  // Each heat scores three for a win, one for a loss, against the field.
  const points=places.reduce((n,p)=>n+(p===1?3:1),0);
  const opponent=places.length*4-points;
  return {run:validRun(run)?run:null,places,points,opponent,next:places.length,
    complete:places.length===cup.races.length,won:places.length===cup.races.length && places.at(-1)===1 && points>=opponent};
}
function latestShellRun(cup,state,store){
  if(!state.run)return null;
  if(state.complete && state.places.at(-1)===1)return state.run;
  return get(store,entryKey(cup,state.run,'previous-shell'));
}
export function shellRecipient(cup,store){
  cup=cupById(typeof cup==='string'?cup:cup?.id);
  if(!cup || !store)return null;
  const state=cupStatus(cup,store),run=latestShellRun(cup,state,store);
  const choice=finalRecipient(cup,run,store);
  if(!choice || !canSelectRider(choice.person,store) || !hasOpeningPlaces(cup,run,store))return null;
  // Archived pointers require all five numeric results. The active run alone
  // can still be between the named finish commit and its numeric mirror.
  const place=get(store,entryKey(cup,run,cup.races.length-1),'');
  return place==='1' || (place===null && run===state.run && state.complete) ? choice : null;
}
function issueCard(cup,races,store,previousShell=null){
  const uuid=globalThis.crypto?.randomUUID?.()??Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  store.setItem(entryKey(cup,uuid,'schedule'),JSON.stringify(races));
  if(previousShell)store.setItem(entryKey(cup,uuid,'previous-shell'),previousShell);
  store.setItem(prefix+cup.id+'.active',uuid);
}
export function enterCup(cup,store){
  if(!availableCup(cup,store) || !store)return null;
  let state=cupStatus(cup,store);
  if(!state.run || state.complete){
    bankCup(cup,state,store);
    // Reserve Gulf in the existing per-run format when a fresh book opens.
    // An older tab can then issue the same East Cape grid. Cup locks still
    // depend solely on earned wins, and no place or award is written here.
    if(cup.id===cups[0].id && !hasBook(store)){
      const gulf=cupById('gulf');
      issueCard(gulf,gulf.races,store);
    }
    const previousShell=shellRecipient(cup,store) && latestShellRun(cup,state,store);
    issueCard(cup,nextItinerary(cup,store),store,previousShell);
    state=cupStatus(cup,store);
  }
  return {cup:cup.id,run:state.run,leg:state.next};
}
export function cupEntry(query,courseId,store,{allowPractice=false}={}){
  const cup=cupById(query.get('cup')),run=query.get('run'),part=query.get('leg');
  if(!cup || !validRun(run) || !/^[1-5]$/.test(part??'') || !availableCup(cup,store))return null;
  const leg=Number(part)-1,state=cupStatus(cup,store);
  if(state.run!==run || (state.next!==leg && !(allowPractice && leg<state.next)) ||
      cupItinerary(cup,run,store)[leg].course!==courseId)return null;
  if(['shot','action','start','atlas-review','at','age'].some(k=>query.has(k)))return null;
  return {cup:cup.id,run,leg};
}
export function cupRaceURL(base,entry,choice,store){
  const cup=cupById(entry.cup),heat=cupItinerary(cup,entry.run,store)[entry.leg],url=new URL('ride.html',base);
  for(const [key,val] of Object.entries({course:heat.course,state:heat.light,cup:cup.id,run:entry.run,leg:entry.leg+1,
    rider:choice?.person?.id,variant:choice?.variant,cc:new URL(base).searchParams.get('cc'),mix:new URL(base).searchParams.get('mix')})){
    if(val!=null)url.searchParams.set(key,val);
  }
  return url;
}
export function classifyCup(entry,place,store,rider){
  if(!entry || !store)return null;
  const cup=cupById(entry.cup);
  if(!cup || !Number.isInteger(entry.leg) || entry.leg<0 || !validPlace(cup,entry.leg,place) || !availableCup(cup,store))return null;
  const before=cupStatus(cup,store);
  if(!before.run || before.run!==entry.run || before.next<entry.leg || !cup.races[entry.leg])return null;
  if(before.next===entry.leg){
    const key=entryKey(cup,entry.run,entry.leg);
    // A malformed or unreadable stored result is not a new classification.
    if(store.getItem(key)!==null)return null;
    if(place===1 && entry.leg===cup.races.length-1 && rider && hasOpeningPlaces(cup,entry.run,store)){
      const choice=racingChoice(rider.id,rider.variant??null);
      if(choice && canSelectRider(choice.person,store) && (rider.modelId===undefined || rider.modelId===choice.modelId)){
        const receipt={cup:cup.id,run:entry.run,id:choice.person.id,variant:choice.variant};
        store.setItem(entryKey(cup,entry.run,'recipient'),JSON.stringify(receipt));
      }
    }
    store.setItem(key,String(place));
  }
  const state=cupStatus(cup,store);
  bankCup(cup,state,store);
  return state;
}
