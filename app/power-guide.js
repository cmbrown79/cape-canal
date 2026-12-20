import {streamSeconds} from './boost-lines.js';
import {power as p,cupSeconds,barGain} from './power-rules.js';

const n=value=>String(+value.toFixed(3));
const sec=value=>n(value)+' s';

export function powerGuide(id,demo,duel,mobile=false,hop=mobile?'Tap the chevrons':'Press Jump') {
  const rows=[];
  const add=(id,name,value,use)=>rows.push({id,name,value,use});
  add('stream','Slipstream',sec(streamSeconds),'Ride across the bright arrows on the water. Hold the line through the next set for a stronger push. Every ski can use them.');
  if(id==='king-carlos'){
    add('pulse','Water pulse',n(p.pulse)+' m','Use a full SUPER bar to send out a wave. It slows and pushes nearby skis.');
    return rows;
  }
  if(!duel){
    const cup=cupSeconds(id);
    add('cafecito','Cafecito',sec(cup),'Use it for a quick surge. The extra speed fades as you ride.');
    add('doble','Cafecito doble',sec(cup*p.doble),'Collect another coffee while holding one for a stronger, longer surge.');
    add('citrus','Citrus Cell','+'+n(100*barGain(id,p.citrus))+'%','Adds to your SUPER bar instantly. Save it while the bar is full or SUPER is running.');
    add('stink','Stink Bomb','Cloud up to '+sec(p.stink),'Leave a cloud behind you. A hit costs a hull ring and shoves your rival aside.'+
      (demo?' With a rival ahead inside '+n(p.aim)+' m, watch for “Aim stink”. Use it then to auto-aim the throw.':''));
    add('super','SUPER',sec(p.super),'Fill the bar by clearing gates or using Citrus. Fire it for sustained speed.'+
      (demo?' Gold spray means ready.':''));
  }
  add('carve','Carve burst',p.carve.slice(1).map(sec).join(' / '),'Carve through a turn, then release. Higher charge tiers give longer bursts.');
  if(!duel){
    add('sling','Wake slingshot',sec(p.sling),'Stay on the white edge of a rival’s wake under power. When charged, steer out.');
    add('shoulder','Shoulder boost',sec(p.shoulder),'Brush hulls side by side at speed. Separate before trying again.');
  }
  add('glide','Glide strip',sec(p.glide)+' / '+sec(p.glass),'Cross the strip for a push. Let off the gas within '+sec(p.release)+' before crossing for the longer glide.');
  if(demo){
    add('exit','Turn exit',sec(p.exit),'Carve into a marked bend at speed and release as you straighten.');
    add('skim','Pontoon gap',sec(p.skim),'Skim the fender cleanly on the coin line between the markers.');
    add('trim','Straight trim',sec(p.trim),mobile?
      'On a straight, keep accelerating. When spray turns green, steer slightly and tap the chevrons to hop.':
      'Accelerate straight. When spray turns green, press Carve. Use a dedicated key or bumper for a quick tap.');
    add('showboat','Showboat',sec(p.showboat),hop+' at the ramp lip. Finish the trick and land straight in the water. Each crossing pays once.');
  }else{
    add('landing','Clean landing',sec(p.landing),'Land cleanly for a push. Each completed trick adds '+sec(p.trick)+'.');
  }
  return rows;
}

// Both pit views use the same disclosure. Build it only when opened or
// when the active bindings or rider change with the disclosure open.
export function renderPowerGuide(panel,id,course,duel,binding) {
  const demo=course?.id==='eureka-demo',royal=id==='king-carlos';
  const scheme=document.body.dataset.scheme;
  const mobile=['TILT','TOUCH'].includes(scheme);
  const make=(tag,text)=>{
    const el=document.createElement(tag);
    if(text)el.textContent=text;
    return el;
  };
  const key=action=>scheme==='TOUCH'?{item:'Tap the item icon',super:'Tap the bolt',carve:'Full turn'}[action]:binding(action,true).replace('L Shift / R Shift','Shift');
  const deck=make('div'),cargo=make('div'),extra=make('details'),list=make('div');
  cargo.className=list.className='power-list';
  deck.className='power-deck';
  if(!duel&&!royal){
    const intro=make('p');
    intro.append(make('b','Ride through the gold diamond to smash the glass case. '),'Watch the roulette in your item slot. Gold marks your prize. It replaces your item unless two coffees combine.');
    deck.append(intro);
  }
  const controls=make('div');
  controls.className='power-keys';
  for(const [action,title] of [['item','Use item'],['super',royal?'Water pulse':'SUPER'],['carve','Carve']]){
    if(action==='item'&&(duel||royal) || action==='super'&&duel&&!royal || action==='carve'&&royal)continue;
    const label=make('span',title);
    label.append(make('kbd',key(action)));
    controls.append(label);
  }
  deck.append(controls,cargo);
  extra.append(make('summary','Earn speed bursts'),list);
  for(const row of powerGuide(id,demo,duel,mobile,scheme==='TILT'?binding('jump'):undefined)){
    const card=make('div'),title=make('h3',row.name);
    card.dataset.power=row.id;
    title.append(make('span',row.value));
    card.append(title,make('p',row.use));
    if(['cafecito','doble','stink','citrus','super','pulse'].includes(row.id))cargo.append(card);
    else list.append(card);
  }
  if(list.childElementCount){
    if(duel)deck.append(list);
    else deck.append(extra);
    // The main Resume button scrolls away on a long guide.
    const back=make('button','Resume ride');
    back.type='button';
    back.className='primary';
    back.addEventListener('click',()=>document.getElementById('resume').click());
    (duel?deck:extra).append(back);
  }
  const old=panel.querySelector('.power-deck');
  if(old){
    extra.open=!!old.querySelector('details')?.open;
    old.replaceWith(deck);
  }else panel.append(deck);
}
