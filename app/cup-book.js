import {dockMenuPad} from './dock-menu-pad.js';
import {shellAward} from './shell-award.js';
import {rideCourses,riderPageURL} from './commercial-courses.js';
import {cups, awards, availableCup, canSelectRider, cupRaceURL, withCupLock, cupStatus, cupItinerary, enterCup, progressStorage, onCupProgressChanged, shellRecipient} from './cups.js';
import {roster,resolveRider} from './roster.js';
import {requestRideTilt} from './tilt-entry.js';

const el=id=>document.getElementById(id), params=new URLSearchParams(location.search);
const store=progressStorage(), courseById=new Map(rideCourses.map(c=>[c.id,c]));
let cup=cups.find(c=>c.id===params.get('cup'))??cups.find(c=>availableCup(c,store)&&!awards(store).wins.includes(c.id))??cups[0];
const requested=resolveRider(params.get('rider'),params.get('variant'));
let kingListed;
function syncRiders(king){
  if(kingListed===king)return;
  const select=el('rider'),previous=select.value||requested.modelId;
  select.replaceChildren();
  for(const person of roster.filter(p=>canSelectRider(p,store))){
    for(const variant of person.variants??[null]){
      const option=new Option(variant?person.name+' / '+variant.name:person.name,variant?.modelId??person.id);
      option.dataset.rider=person.id;
      option.dataset.variant=variant?.id??'';
      select.add(option);
    }
  }
  if(Array.from(select.options).some(option=>option.value===previous))select.value=previous;
  kingListed=king;
}
function updateDockLink(){
  const option=el('rider').selectedOptions[0];
  if(option)el('book-dock').href=riderPageURL('index.html',location.href,resolveRider(option.dataset.rider,option.dataset.variant));
}
el('rider').addEventListener('change',updateDockLink);
const node=(tag,cls,txt)=>{const n=document.createElement(tag);n.className=cls;n.textContent=txt;return n;};
const tabs=cups.map(c=>{
  const button=node('button','',c.name);
  const shell=document.createElement('canvas');
  shell.setAttribute('aria-hidden','true');button.prepend(shell);
  button.onclick=()=>{cup=c;const url=new URL(location.href);url.searchParams.set('cup',c.id);history.replaceState(null,'',url);draw();};
  el('cups').append(button);return button;
});
let chartRequest=0,shownChart;
async function drawChart(final){
  if(shownChart===final.course)return;
  const request=++chartRequest;
  shownChart=final.course;
  const svg=el('chart'),figure=svg.parentElement;
  const record=courseById.get(final.course);
  figure.hidden=true;
  if(!record)return;
  svg.setAttribute('aria-busy','true');
  try{
    const response=await fetch('data/'+record.data+'.json');
    if(!response.ok)return;
    const {atlas}=await response.json();
    if(request!==chartRequest || !atlas?.line.length)return;
    const main=atlas.line,other=atlas.shortcut?.line??[];
    const all=main.concat(other),xs=all.map(p=>p[0]),ys=all.map(p=>p[1]);
    const x0=Math.min(...xs),top=Math.max(...ys);
    const width=Math.max(...xs)-x0,height=top-Math.min(...ys);
    const scale=Math.min(310/Math.max(width,1),135/Math.max(height,1));
    const project=([x,y])=>[(340-width*scale)/2+(x-x0)*scale,(162-height*scale)/2+(top-y)*scale];
    function trace(id,line){
      const path=line.map((point,i)=>{
        const [x,y]=project(point);
        return (i?'L':'M')+x.toFixed(2)+' '+y.toFixed(2);
      });
      el(id).setAttribute('d',path.join(' '));
    }
    trace('trace',main);
    trace('outer-passage',other);
    for(const [id,point] of [['start-pin',main[0]],['end-pin',main.at(-1)]]){
      const [x,y]=project(point);
      el(id).setAttribute('cx',x);el(id).setAttribute('cy',y);
    }
    const name=record.label??final.label;
    el('final-name').textContent='Final approach / '+name;
    el('chart-title').textContent=name+(other.length?' with '+atlas.shortcut.name+' drawn in gold dashes':' from start to finish');
    figure.hidden=false;
  }catch{
    // The heat list and entry form can still be used if this course file is offline.
  }finally{
    if(request===chartRequest){
      svg.setAttribute('aria-busy','false');
      if(figure.hidden)shownChart=undefined;
    }
  }
}
function draw(){
  const state=cupStatus(cup,store),prizes=awards(store),open=availableCup(cup,store);
  el('visit-podium').hidden=!prizes.shells.includes(cup.id);
  if(el('podium').open && el('visit-podium').hidden)el('podium').close();
  syncRiders(prizes.king);
  updateDockLink();
  const races=cupItinerary(cup,state.run,store);
  el('cup-title').textContent=cup.name;
  tabs.forEach((tab,i)=>{
    const collected=prizes.shells.includes(cups[i].id);
    tab.setAttribute('aria-pressed',String(cups[i]===cup));
    tab.setAttribute('aria-label',cups[i].name+(collected?', shell earned':', shell still to earn'));
    tab.title=collected?'Shell earned':'Shell still to earn';
    shellAward(tab.querySelector('canvas'),collected,i);
  });
  el('cabinet').textContent=prizes.shells.length+' / '+cups.length+' shells · '+(prizes.king?'King Carlos unlocked':'Win every cup to ride as King Carlos');
  el('heats').replaceChildren(...races.map((race,i)=>{
    const record=courseById.get(race.course),line=node('li','race',''),desc=node('div','description','');
    desc.append(node('b','',record?.label??race.label??race.course),node('small','',(i===4?'King Carlos Calusa · ':'')+[record?.format,race.light].filter(Boolean).join(' · ')));
    line.append(node('span','stage',String(i+1)),desc,node('strong','',state.places[i]?'P'+state.places[i]:''));
    return line;
  }));
  el('tally').textContent=state.places.length?'Your points '+state.points+' · Rival '+state.opponent:'Five races · Two riders';
  el('go').textContent=!open?'Cup locked':state.complete?'Race cup again ↗':state.run?'Continue race '+(state.next+1)+' ↗':'Enter cup ↗';
  const built=courseById.has((state.complete?cup.races:races)[state.complete?0:state.next].course);
  el('go').disabled=!open || !store || !built;
  el('message').textContent=!open?'Win the preceding cup to enter.':!store?'Allow local storage to save this cup.':!built?'This heat is still in course construction.':state.won?'Cup won. Your shell is in the cabinet.':state.complete?'Run complete. Start a new run for another attempt.':'';
  drawChart(races.at(-1));
}
el('enter').onsubmit=async event=>{
  event.preventDefault();
  if(el('go').disabled)return;
  const selected=el('rider').selectedOptions[0],choice=resolveRider(selected.dataset.rider,selected.dataset.variant);
  try{
    const permission=requestRideTilt();
    const entry=await withCupLock(cup.id,()=>enterCup(cup,store));
    if(!entry)return;
    el('go').disabled=true;
    const url=cupRaceURL(location.href,entry,choice,store);
    url.searchParams.set('tilt',await permission);
    location.assign(url);
  }catch{el('message').textContent='This browser could not save the cup entry. Check local storage and try again.';el('go').disabled=false;}
};
const podium=el('podium'),stage=el('podium-stage'),lift=el('lift-shell');
let presentation,visit=0;
function leavePodium(){
  visit++;
  presentation?.dispose();presentation=null;
  stage.replaceChildren();delete podium.dataset.ready;
}
async function visitPodium(){
  if(podium.open || !awards(store).shells.includes(cup.id))return;
  const opening=++visit,index=cups.indexOf(cup),recipient=shellRecipient(cup,store);
  const name=recipient?.person.variants?.find(style=>style.id===recipient.variant)?.name ?? recipient?.person.name;
  el('podium-title').textContent=cup.name+' shell'+(name?' · '+name:'');
  lift.textContent=name?'Present the shell':'Lift the shell';
  el('podium-status').textContent='Opening the awards dock…';
  podium.dataset.raised='false';
  lift.disabled=true;lift.hidden=false;
  const canvas=document.createElement('canvas');
  canvas.setAttribute('aria-label',name?'Moretti presents the shell to '+name:'Moretti at the awards dock');
  stage.replaceChildren(canvas);
  podium.showModal();
  try{
    const {openCupPodium}=await import('./cup-podium.js');
    if(opening!==visit || !podium.open)return;
    presentation=openCupPodium(canvas,index,()=>lift.click(),recipient);
    podium.dataset.ready='scene';lift.disabled=false;lift.focus();
    el('podium-status').textContent='';
  }catch{
    if(opening!==visit || !podium.open)return;
    const shell=document.createElement('canvas');shellAward(shell,true,index);
    shell.className='podium-shell';stage.replaceChildren(shell);
    podium.dataset.ready='shell';lift.hidden=true;
    el('podium-status').textContent='The 3D dock could not open. Your shell is in the cabinet.';
  }
}
lift.onclick=()=>{
  if(!presentation || !awards(store).shells.includes(cup.id))return;
  presentation.lift();podium.dataset.raised='true';lift.hidden=true;
  el('podium-status').textContent='Your shell is in the cabinet.';
  el('podium-return').focus();
};
el('visit-podium').onclick=visitPodium;
el('podium-return').onclick=()=>podium.close();
podium.addEventListener('close',()=>{
  if(podium.open)return;
  leavePodium();
  if(!el('visit-podium').hidden)el('visit-podium').focus();
});
window.addEventListener('pagehide',()=>{
  if(podium.open)podium.close();
  leavePodium();
});
draw();
onCupProgressChanged(draw);
// Only the original scoring result offers the immediate presentation. A
// practice finish or a visit from the Pit opens the ordinary standings.
const presentationRun=params.get('present-shell');
if(presentationRun){
  const cleanURL=new URL(location.href);
  cleanURL.searchParams.delete('present-shell');
  history.replaceState(history.state,'',cleanURL);
}
if(presentationRun && document.referrer && performance.getEntriesByType('navigation')[0]?.type==='navigate'){
  const previous=new URL(document.referrer),racePage=new URL('ride.html',location.href);
  const state=cupStatus(cup,store),entry=previous.searchParams;
  if(previous.origin===racePage.origin && previous.pathname===racePage.pathname &&
    state.complete && state.places.at(-1)===1 && entry.get('cup')===cup.id &&
    presentationRun===state.run && entry.get('run')===state.run &&
    entry.get('leg')===String(cup.races.length))visitPodium();
}

dockMenuPad(store);
