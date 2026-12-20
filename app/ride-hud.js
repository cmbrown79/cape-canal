import {renderPowerGuide} from './power-guide.js';
import {power} from './power-rules.js';
import {reelFace,reelLock} from './item-reel.js';
import {markIcon} from './icon-badge.js';
import { roster, resolveRider, selectedRiderPortrait, turnRateLabel } from './roster.js';
import {oldWaterRules,tideReadout} from './old-water-race.js';
import { atlasGuide } from './atlas-instruments.js';
import {signatureContactAge} from './race-combat.js';
import {visibleRecoveryCup} from './race-pickups.js';
import { courseForMap, raceLead, showPosition, writeRaceGap } from './race-instruments.js';

export const byId = id => document.getElementById(id);
export function stamp(time) {
  const hundredths = Math.round(time * 100);
  return Math.floor(hundredths / 6000) + ':' + ((hundredths % 6000) / 100).toFixed(2).padStart(5, '0');
}

const trickNames={whip:'Whip','can-can':'Can-can','one-hander':'One-hander',superman:'Superman'};
const itemNames = { cafecito: 'Cafecito', doble: 'Cafecito doble', citrus: 'Citrus Cell', stink: 'Stink Bomb' };
const itemUses = { cafecito: 'surge', doble: 'surge longer', citrus: 'charge SUPER', stink: 'drop a cloud behind you' };
function write(element, text) {
  const value = String(text);
  if (element.textContent !== value) element.textContent = value;
}
function badge(element, text) {
  element.hidden = !text;
  write(element, text || '');
}
export function riderName({ person, variant }) {
  const driver = person.variants?.find(v => v.id === variant);
  return driver ? person.name + ' · ' + driver.name : person.name;
}

export function createRideHUD(binding, course=courseForMap(byId('canal-map')),destination=null) {
  const nodes = Object.fromEntries([
    'grid-rider', 'grid-ski', 'grid-title', 'guide', 'start-race', 'signal', 'countdown',
    'mph', 'speed-unit', 'elapsed', 'progress', 'hull', 'heat', 'percent', 'carve-status', 'trait-status',
    'reach-prompt', 'notice', 'strike-name', 'kick-name', 'item', 'tilt-item', 'super-label',
    'grid-tip', 'rev-panel', 'rev-target', 'launch-revs', 'rev-tip', 'drag-readout',
    'race-gap', 'wake-cue', 'draft-charge', 'starter-flag', 'lap-readout', 'lap-count', 'gate-name', 'gate-bearing'
  ].map(id => [id, byId(id)]));
  const duel=course && oldWaterRules(course);
  const atlas=course?.atlas && atlasGuide(course);
  const streetJump=course?.mode==='drag' && course.raceDressing?.objects.find(o=>o.required && o.guide && Number.isFinite(o.glideS));
  if(duel){
    for(const el of [byId('actions'),nodes.heat.parentElement,document.querySelector('#race-standing .purse')])if(el)el.hidden=true;
    for(const binding of ['item','super','bash','kick']) {
      const row=document.querySelector('.control-plate [data-bind="'+binding+'"]');
      if(row)row.parentElement.hidden=true;
    }
  }
  let routeStatus,lastNavTime=-Infinity,lastGate,lastBranch,lastEvents;
  if(atlas){
    const panel=nodes['lap-readout'];
    panel.classList.add('atlas-readout');
    routeStatus=document.createElement('span');
    routeStatus.className='atlas-route-status';
    panel.append(routeStatus);
  }
  const buttons = Array.from(document.querySelectorAll('[data-action]'), button => ({
    button, action: button.dataset.action, status: button.querySelector('small')
  }));
  const attackButtons = Object.fromEntries(buttons.map(({action, button}) => [action, button]));
  const itemControl=nodes.item.closest('button');
  const icon=itemControl.querySelector('.action-icon');
  let spin;
  function showCargo(st,rolling,empty,cue) {
    const age=st.time-st.heldAt;
    const face=reelFace(st.held,age,!rolling);
    const cycling=rolling && !!st.held && age>=0 && age<reelLock;
    const landed=!cycling && itemControl.hasAttribute('data-spinning');
    if(itemControl.dataset.item!==face || cycling!==itemControl.hasAttribute('data-spinning') || itemControl.dataset.cargo!==(st.held || 'empty')) {
      itemControl.dataset.cargo=st.held || 'empty';
      itemControl.dataset.item=face;
      itemControl.toggleAttribute('data-spinning',cycling);
      itemControl.toggleAttribute('data-won',!!st.held && !cycling);
      spin?.cancel();
      if(cycling){
        spin=icon.animate([{transform:'translateY(-80%)',opacity:.32},{transform:'translateY(0)',opacity:1}],
          {duration:Math.min(125,45+age*170),easing:'ease-out'});
      }else if(landed && rolling && st.held){
        spin=icon.animate([{transform:'translateY(-45%)'},{transform:'translateY(8%) scale(1.24)',offset:.38},
          {transform:'none'}],{duration:205,easing:'ease-out'});
      }
      itemControl.setAttribute('aria-label',st.held?'Use '+itemNames[st.held]:'Use item');
    }
    write(nodes.item,cycling?'Rolling…':cue || itemNames[st.held] || empty);
    if(nodes['tilt-item'])badge(nodes['tilt-item'],!duel && st.held && nodes.item.textContent);
  }
  function showHeat(st) {
    const heat = st.superTime > 0 ? st.superTime / power.super : st.charge;
    nodes.heat.value = heat;
    nodes.heat.style.setProperty('--heat', st.superTime > 0 || heat >= .99 ? '#ff678b' : heat > .55 ? '#ffa54f' : heat > .2 ? '#25dbc1' : '#66b7ff');
    write(nodes.percent, st.superTime > 0 ? st.superTime.toFixed(1) + ' s' : Math.round(heat * 100) + '%');
  }
  const tree = nodes.signal.querySelector('.start-tree');
  const driveButtons = Array.from(document.querySelectorAll('#touch [data-input]'));
  let lastCoach, roughSide, roughSince;
  // Highlight the control the rider can use now. Press state remains owned by input.
  function coach(input) {
    if (input === lastCoach) return;
    lastCoach = input;
    for (const btn of driveButtons) btn.toggleAttribute('data-coach', btn.dataset.input === input);
  }
  const taught = new Set();
  const boundNodes=Array.from(document.querySelectorAll('[data-bind]'));
  let gridDirty=true;
  let person, lesson, promptUntil, pickupCursor=0;
  const lens=byId('lens-spray');
  let nextSpray=0,lastWake='clear';

  function lensSpray(st,phase,quiet) {
    const drag=st.drag, wake=drag?.wake;
    const wet=phase==='racing' && !quiet && wake?.leader==='rival' && drag.gapM<33 &&
      wake.zone!=='clear' && st.speed>38 && wake.intensity>.48;
    if(!wet){lastWake='clear';return;}
    if(st.time<nextSpray || (lastWake===wake.zone && wake.zone!=='rough')) return;
    // The leader's plume lands on the side facing the crest. Keep the centre
    // of the rider's view clear; beads run down and out as the pump wash passes.
    const side=wake.side||1;
    const pressure=wake.intensity*(1-drag.gapM/49);
    nextSpray=st.time+1.3;
    lastWake=wake.zone;
    const seed=Math.floor(st.s*17);
    const variable=i=>{const n=Math.sin(seed+i*83.13)*43758.5453;return n-Math.floor(n);};
    for(let i=0;i<2+Math.floor(pressure*4);i++) {
      const drop=document.createElement('i'),size=3+(3+pressure*9)*variable(i+8);
      drop.style.left=(50-side*(20+25*variable(i)))+'%';
      drop.style.top=(18+48*variable(i+17))+'%';
      drop.style.width=size+'px';drop.style.height=size*(1.1+.42*variable(i+23))+'px';
      lens.append(drop);
      const fall=drop.animate([{opacity:0},{opacity:.72,offset:.09},
        {opacity:.42,offset:.60},{opacity:0,transform:'translate('+(-side*6)+'px,'+(9+size)+'px) scale(.64,1.33)'}],
        {duration:500+size*24,easing:'ease-in'});
      fall.onfinish=()=>drop.remove();
    }
  }

  let strikeName, windup;
  let approach, lastRange;
  function clearApproach() {
    approach = lastRange = undefined;
  }
  function combatCue(st, enabled, tap) {
    const rival = st.rival;
    if (!enabled || st.speed < 15 || person.id === 'coach-beard') {
      clearApproach();
      return null;
    }
    const dx = rival.x - st.x, ds = rival.s - st.s;
    const range = Math.hypot(dx, ds);
    const along = dx * Math.sin(st.heading) + ds * Math.cos(st.heading);
    const across = dx * Math.cos(st.heading) - ds * Math.sin(st.heading);
    // An advance cue describes observed closing on the same line. Range and
    // permission to attack still come from the motor on each HUD update.
    const approaching = !st.inReach && range <= 6 && along > 0 && Math.abs(across) <= 3.2 &&
      Math.cos(st.heading - rival.heading) > .8;
    if (approaching) {
      if (!approach || range > lastRange || st.time < approach.time) approach = {time:st.time, along, across};
      lastRange = range;
    } else clearApproach();
    if (windup && st.time < windup.contactAt) {
      if (range > 6) return null;
      return ['windup', (windup.action === 'kick' ? person.kick : strikeName) + ' · Winding up'];
    }
    const observed = approaching ? st.time - approach.time : 0;
    const gained = approaching ? approach.along - along : 0;
    const closing = observed >= .15 && gained >= .55 && gained / observed >= 1;
    if (!closing && !st.inReach) return null;
    for (const action of ['strike', 'kick']) {
      if (!closing && !st.actionReady[action]) continue;
      const key = binding(action === 'strike' ? 'bash' : 'kick', true);
      if (!key || key === 'Unbound') continue;
      if (attackButtons[action]?.dataset.held === 'true') {
        return ['release', 'Release ' + key + ' to rearm'];
      }
      if (closing) {
        // Read this rider's windup against the observed relative motion. A turn
        // or a change of side during the swing can still make the blow miss.
        const age = signatureContactAge(st.modelId ?? st.id, action === 'kick' ? 'kick' : 'bash');
        const forward = along + (along - approach.along) * age / observed;
        const lateral = across + (across - approach.across) * age / observed;
        if ((!windup || st.time - windup.time >= .75) && Math.abs(forward) < 1.85 &&
          Math.abs(lateral) < 2.1 && lateral * across > 0 && Math.abs(rival.y - st.y) < 1) {
          const start = action === 'strike' ? 'Start swing now' : 'Start kick now';
          return ['lead', start + ' · ' + (tap ? 'Tap ' : '') + key, action];
        }
        return ['closing', 'Closing · Prepare ' + key];
      }
      const verb = action === 'strike' ? 'Strike' : 'Kick';
      if(st.demoDuel)return ['live',tap?'Tap '+key+' · '+st.demoDuel.name:verb+' '+st.demoDuel.name+' · '+key,action];
      return ['live', tap ? 'Tap ' + key + ' now' : verb + ' now · ' + key];
    }
    return null;
  }
  function reset(choice) {
    strikeName=choice.strike??choice.person.strike;
    person = choice.person;
    if(duel){
      const royal=person.id==='king-carlos';
      byId('actions').hidden=!royal;
      nodes.heat.parentElement.hidden=!royal;
      itemControl.hidden=true;
      const row=document.querySelector('.control-plate [data-bind="super"]');
      if(row)row.parentElement.hidden=!royal;
    }
    taught.clear();
    pickupCursor=0;
    clearApproach(); windup=null;
    lens.replaceChildren();nextSpray=0;lastWake='clear';
    coach(null); roughSide=null;
    lesson = '';
    promptUntil = 0;
    document.body.style.setProperty('--rider-color', person.color);
    write(nodes['grid-rider'], riderName(choice));
    write(nodes['grid-ski'], person.ski + ' · ' + person.perk);
    write(nodes['strike-name'], strikeName);
    write(nodes['kick-name'], person.kick);
    bindingsChanged();
  }
  const powerPanel=byId('power-ups');
  function updatePowers(){
    if(powerPanel.open && person)renderPowerGuide(powerPanel,person.id,course,!!duel,binding);
  }
  powerPanel.addEventListener('toggle',updatePowers);
  function bindingsChanged() {
    updatePowers();
    gridDirty=true;
    for(const node of boundNodes) {
      write(node,binding(node.dataset.bind));
      const action=node.parentElement?.querySelector('.grid-action');
      if(action){
        action.hidden=action.textContent===node.textContent;
        if(['bash','kick','item'].includes(node.dataset.bind))node.parentElement.hidden=!!duel || person?.id==='king-carlos';
      }
    }
    const dual=binding('dual',true);
    badge(byId('dual-help'),!duel && dual && dual!=='Unbound' && (course?.id==='eureka-demo'?'Gold spray means SUPER is ready.':'Hold '+dual+' to carve. Tap with a full gauge for SUPER.'));
    if(!person) return;
    byId('pit').classList.toggle('no-combat',!!duel || person.id==='king-carlos');
    byId('pit').classList.toggle('no-super',!!duel);
  }
  function driveInstruction(action,verb) {
    const control=binding(action);
    return document.body.dataset.scheme==='TILT' ? control : verb+' '+control;
  }
  function launchCue() {
    return driveInstruction('throttle','Hold')+' just after 2';
  }
  function grid(phase, remaining, raceTime, frozenShot, drag, lap, crossing=false) {
    const idle = phase === 'idle', staging = phase === 'countdown';
    if (gridDirty || document.body.dataset.phase !== phase || tree.hidden !== !drag || nodes['starter-flag'].hidden !== !lap) {
      gridDirty=false;
      document.body.dataset.phase = phase;
      nodes.guide.hidden = !idle && !staging;
      nodes.guide.classList.toggle('staging-drag', !!drag && staging);
      nodes['start-race'].hidden = !idle;
      tree.hidden = !drag;
      nodes['starter-flag'].hidden = !lap;
      nodes.signal.classList.toggle('flag-start', !!lap);
      nodes.signal.classList.toggle('drag-tree', !!drag);
      nodes['rev-panel'].hidden = !drag || !staging;
      const gap = nodes['race-gap'];
      const gapPanel = nodes[lap ? 'lap-readout' : 'drag-readout'];
      for (const instrument of [gap,nodes['wake-cue'],nodes['draft-charge']]) {
        if (instrument.parentElement !== gapPanel) gapPanel.append(instrument);
      }
      gap.hidden = phase !== 'racing';
      write(nodes['grid-title'], duel ? 'King final · Old water' : atlas ? atlas.startTitle : lap ? 'Circuit start' : drag ? (idle && crossing ? 'Crossing drag' : 'Drag start') :
        idle && crossing ? 'Crossing start' : 'Starting grid');
      const gas=binding('throttle');
      nodes['grid-tip'].hidden=!!drag && staging;
      const demoTip=document.body.dataset.scheme==='TILT'?'Pitch forward on green. Hold a side edge to carve. Lift your finger to boost.':'Gas on green Ready. Tap Carve on green spray. Hold through turns, release to launch.';
      write(nodes['grid-tip'], course?.id==='eureka-demo'?demoTip:destination?'The H on the chart marks Haji’s berth. Start down the fairway and approach on the left.':duel ? (course.atlas?.shortcut?.kind==='wet'?'Forked posts mark '+course.atlas.shortcut.name+'. Follow the dashes to rejoin the fairway.':'Read the tide and cross the marked gates. Exposed roots cost time.') : atlas ? atlas.startTip+' Pass between the red and green marks. Gold on the map shows the next gate.'+
        (course.atlas.shortcut?' The dashed line marks the ramp shortcut.':'') : lap ? (idle ? lap.laps+' laps · Keep the north mark to port (left), the south mark to starboard (right). Select RIDE to start.' : 'Brake with '+binding('brake')+' into the turns. Cross the yellow flags in order.') : drag
        ? (idle ? 'Select RIDE to start the tree. '+launchCue()+'.' : '')
        : 'Hold '+gas+' for GO. Release '+binding('carve')+' after a turn for boost.');
      if (drag && staging) {
        const [low, high] = drag.window;
        nodes['rev-panel'].style.setProperty('--low', Math.round(low * 100) + '%');
        nodes['rev-panel'].style.setProperty('--high', Math.round(high * 100) + '%');
        write(nodes['rev-target'], '');
      }
    }
    const beat = staging ? String(Math.max(1, Math.ceil(remaining))) :
      phase === 'racing' && raceTime < .9 && !frozenShot ? 'GO' : '';
    const staged = idle && (drag || lap);
    const hideSignal = !beat && !staged;
    if(nodes.signal.hidden !== hideSignal)nodes.signal.hidden = hideSignal;
    if (nodes.signal.dataset.beat !== beat || staged) {
      nodes.signal.dataset.beat = beat;
      // Three-second starts hold READY for the extra beat. Audio and
      // launch timing still consume the original numeric beats.
      const word = beat === '3' || beat === '2' ? 'READY' : beat === '1' ? 'SET' : beat;
      write(nodes.countdown, staged ? (duel?'Old water':lap ? 'Grid open' : 'Staged') : word);
    }
    if(course?.id==='eureka-demo' && staging){
      const open=remaining<=2 && remaining>=1.47;
      const color=open?'#49ff84':'';
      if(nodes.countdown.dataset.launch!==String(open)){
        nodes.countdown.dataset.launch=String(open);
        nodes.countdown.style.color=color;
      }
    }
    return beat;
  }

  function streetJumpChoice(st) {
    if(!streetJump || st.airborne || st.extraction || st.reverseSpeed>0 || Math.cos(st.heading)<.8) return '';
    const approach=streetJump.guide.startS-st.s;
    if(approach>st.speed*.44704*2 || st.s>=streetJump.s) return '';
    const strip=st.objects?.find(o=>o.id==='glide-'+streetJump.id);
    if(!strip)return '';
    return 'Buoy for points · '+(strip.x<streetJump.x?'Left':'Right')+' for glide';
  }
  function raceInstruments(st,phase,wetSurface) {
    const {slipstream:stream,drag,time,held:heldItem}=st;
    const racing = phase === 'racing';
    if (!racing || stream?.wake.zone !== 'rough' || stream.wake.leader !== 'rival') roughSide=null;
    nodes['drag-readout'].hidden = !drag || !racing;
    if (!racing) {
      badge(nodes['wake-cue'], '');
      nodes['draft-charge'].hidden = true;
    }
    if(duel){
      badge(nodes['wake-cue'],racing?tideReadout(st):'');
      nodes['draft-charge'].hidden=true;coach(null);return;
    }
    if (drag && phase === 'countdown') {
      const zone=drag.stagedLaunch==='bog'?'high':drag.stagedLaunch==='clean'?'target':'low';
      nodes['launch-revs'].value = drag.rev;
      write(nodes['rev-target'],Math.round(drag.rev*100)+'%');
      nodes['rev-panel'].dataset.zone = zone;
      write(nodes['rev-tip'], zone === 'high' ? 'Early on 3 · Bogged if held' :
        zone === 'target' ? 'Clean launch · Maintain throttle' : launchCue());
      coach(zone === 'low' ? 'throttle' : null);
      return;
    }
    if (!stream || !racing) { coach(drag && phase === 'idle' ? 'throttle' : null); return; }
    let cue = '', input = null, charge = false;
    const {wake} = stream;
    const jumpChoice=drag && streetJumpChoice(st);
    // Stored replays from before the exit-window cue record the armed shoulder.
    const releaseSide = stream.releaseSide ??
      (stream.slingReady && wake.leader==='rival' && wake.zone==='shoulder' ? wake.side : 0);
    if (stream.slingTime > 0) cue = 'Slingshot';
    else if (drag && time > 0 && time < 1.75 && drag.launch !== 'neutral') {
      cue = drag.launch === 'bog' ? 'Bogged launch' : 'Clean launch';
    } else if (releaseSide) {
      input = releaseSide < 0 ? 'left' : 'right';
      cue = 'Slingshot ready · ' + driveInstruction(input,'Steer');
      charge = true;
    } else if (wake.leader === 'rival' && wake.zone !== 'clear') {
      if (wake.zone === 'rough') {
        cue = 'Rough wake · '+binding('left')+' / '+binding('right')+' to an edge';
        if (wetSurface) {
          cue = 'Rough wake';
          const across = Math.abs(wake.offsetM);
          const aligned = Math.cos(st.heading)*wake.normalX - Math.sin(st.heading)*wake.normalS;
          // Leave room for forward travel during the steering cue as well as the hull.
          const reach = Math.hypot(wake.shoulderM-across, st.speed*.44704*.25) + 1.8;
          const motion = st.velocityHeading ?? st.heading;
          const lateral = (Math.sin(motion)*wake.normalX + Math.cos(motion)*wake.normalS)*st.speed*.44704;
          // A rider crossing the wash needs time to read the cue. Avoid sending
          // them back to a shoulder they are already travelling away from.
          if (across > .4 && wake.side*lateral >= -.4 && aligned > .94 && !atlas?.approachingRamp(st) &&
              wetSurface.clearance(st.x,st.s) > reach) {
            const side = wake.side < 0 ? 'left' : 'right';
            if (side !== roughSide || time < roughSince) {
              roughSide=side;
              roughSince=time;
            }
            const key=binding(side);
            if (time-roughSince >= .20 && key && key !== 'Unbound') {
              input = side;
              cue += ' · '+driveInstruction(side,'Steer')+' to the white edge';
            }
          } else roughSide=null;
        }
      } else if (wake.zone === 'shoulder') {
        charge = true;
        input = 'throttle';
        cue = 'Wake shoulder · ' + driveInstruction(input,'Hold');
      }
    } else if (jumpChoice) {
      // The open approach has two rewards. A generic wake arrow would send both lines to the rival.
      cue=jumpChoice;
    } else if (!drag && stream.rivalAction==='wide' && stream.gapM>0 && stream.gapM<70) {
      cue='Rival wide · Take the inside';
    } else if (wake.leader==='rival' && wake.shoulderM>0 && wake.side) {
      input=wake.side<0?'right':'left';
      cue=driveInstruction(input,'Steer')+' toward the wake edge';
    } else if (stream.gapM>12 && (heldItem==='cafecito' || heldItem==='doble')) {
      cue='Cafecito · '+driveInstruction('item','Press')+' to close';
    } else if(atlas && stream.gapM>74 && person.id!=='king-carlos'){
      if(st.actionReady?.super){input='super';cue='Full gauge · '+driveInstruction(input,'Press')+' for SUPER';}
      else if(heldItem==='citrus'){input='item';cue='Citrus Cell · '+driveInstruction(input,'Press')+' to charge SUPER';}
      else if(!atlas.approachingRamp(st)){
        const pot=visibleRecoveryCup(st);
        if(pot){
          const dx=pot.x-st.x,ds=pot.s-st.s;
          const across=dx*Math.cos(st.heading)-ds*Math.sin(st.heading);
          const side=Math.abs(across)<2?'ahead':across<0?'on the left':'on the right';
          cue='Cafecito '+side+' · '+Math.round(Math.hypot(dx,ds))+' m';
        }
      }
    } else if (stream.gapM>74) {
      cue=person.id==='king-carlos'?'Beyond the wake · Hold the inside line':'Beyond the wake · Look for a cafecito';
    } else if (drag && drag.gapM > 1) {
      cue = drag.rivalAction === 'wide' ? 'Rival wide · Take the inside' :
        drag.rivalAction === 'showboat' ? 'Rival showboating · Close the gap' : 'Aim for the edge of the wake';
    }
    badge(nodes['wake-cue'], cue);
    nodes['draft-charge'].hidden = !charge;
    if (charge) nodes['draft-charge'].value = releaseSide ? 1 : stream.draft;
    coach(input);
  }
  function update(st, phase,quiet=false,wetSurface) {
    // Eureka carries the actual cargo on the stern. Keep its binding and
    // name legible even when the rider, spray or a passing ski occludes it.
    if(course?.id==='eureka-demo' && phase==='racing'){
      showPosition(byId('demo-rank'),st,course.circuit);
      const damage=byId('demo-damage');
      const severity=quiet?'':st.rings<=1?'critical':st.rings===2?'worn':'';
      if(damage.dataset.state!==severity)damage.dataset.state=severity;
      showCargo(st,!quiet,'Empty',st.demoDuel.itemCue);
      if(document.body.dataset.scheme==='TILT')showHeat(st);
      for(const {button,action} of buttons){
        const ready=String(!!st.actionReady[action]);
        if(button.dataset.ready!==ready)button.dataset.ready=ready;
        if(action==='strike' || action==='kick'){
          const hide=person.id==='king-carlos' && !st.trick;
          if(button.hidden!==hide)button.hidden=hide;
        }
      }
      return;
    }
    lensSpray(st,phase,quiet);
    raceInstruments(st,phase,wetSurface);
    if (phase === 'racing' && st.slipstream) {
      // Standalone HUDs can be mounted without the circuit needed to project loop metres.
      const lead=course ? raceLead(st,course.circuit) : -st.slipstream.gapM;
      writeRaceGap(nodes['race-gap'],st,lead);
    }
    const lap = st.loop;
    nodes['lap-readout'].hidden = !lap || (atlas ? phase !== 'racing' : phase === 'finished' || phase === 'pinned');
    if (atlas && lap && !nodes['lap-readout'].hidden) {
      if(st.time-lastNavTime>=.1 || st.time<lastNavTime || lastEvents!==st.events ||
        lastGate!==lap.next || lastBranch!==st.atlasCursor?.branch){
        const {count,name,bearing,detail}=atlas.readout(st,stamp,wetSurface);
        write(nodes['lap-count'],count);
        write(nodes['gate-name'],name);
        write(nodes['gate-bearing'],bearing);
        let navigation=detail;
        if(destination){
          const dx=destination.x-st.x,ds=destination.s-st.s,range=Math.hypot(dx,ds);
          if(range<=destination.berthRadiusM){
            const touch=['TOUCH','TILT'].includes(document.body.dataset.scheme),pit=binding('pause');
            navigation='At Haji Tattoos · '+(touch?'Tap Dock':pit && pit!=='Unbound'?pit+' for Pit':'Select Dock');
          }
          else if(range<190){
            const behind=dx*Math.sin(st.heading)+ds*Math.cos(st.heading)<0;
            navigation='Haji berth '+(behind?'astern':'ahead')+' · '+Math.round(range)+' m';
          }
        }
        write(routeStatus,navigation);
        lastNavTime=st.time;lastGate=lap.next;lastBranch=st.atlasCursor?.branch;lastEvents=st.events;
      }
    } else if (lap && !nodes['lap-readout'].hidden) {
      const g=lap.next, angle=Math.atan2(g.x-st.x,g.s-st.s)-st.heading;
      const bearing=Math.atan2(Math.sin(angle),Math.cos(angle));
      const direction=Math.abs(bearing)>2.28 ? 'Turn back' :
        bearing<-.25 ? 'Left' : bearing>.25 ? 'Right' : 'Gate ahead';
      write(nodes['lap-count'],'Lap '+lap.lap+' / '+lap.laps);
      write(nodes['gate-name'],g.name+' · '+(g.turn==='line' ? 'Cross the line' : g.turn==='port' ? 'Port turn' : 'Starboard turn'));
      const from=g.nx<0?'east':g.ns>0?'south':'north';
      write(nodes['gate-bearing'],lap.returning ? 'Outside circuit · Turn back to the flags' : lap.missed ? 'Missed · Re-enter from '+from :
        direction+' · '+Math.round(lap.distance)+' m');
    }
    const racing = phase === 'racing';
    showHeat(st);
    write(nodes.mph, Math.round(st.reverseSpeed || st.speed));
    const reversing=st.reverseSpeed>.05;
    nodes['speed-unit'].toggleAttribute('data-astern',reversing);
    write(nodes['speed-unit'], reversing ? 'REV MPH' : 'MPH');
    write(nodes.elapsed, stamp(st.time));
    nodes.progress.style.setProperty('--p', (100 * st.progress).toFixed(2) + '%');
    showCargo(st,racing && !quiet,'Empty hold');
    write(nodes['super-label'], person.id==='king-carlos'?'Water pulse':st.superTime > 0 ? 'Firing' : st.charge >= 1 ? 'Full charge' : 'Charge');
    const colors = ['#fc644f', '#ffca4f', '#7bc459'];
    for (const [i, ring] of ['inner', 'mid', 'outer'].entries()) {
      nodes.hull.style.setProperty('--' + ring, st.rings > i ? colors[i] : '#5a6170');
    }
    nodes.hull.setAttribute('aria-label', st.rings + ' hull rings');
    const tier = st.carveTier;
    nodes['carve-status'].dataset.tier = tier;
    const tilt=document.body.dataset.scheme==='TILT';
    badge(nodes['carve-status'], tier && 'Carve ' + ['','I','II','III'][tier] + ' · '+(tilt?'Lift finger':'Release '+binding('carve')));
    const trait = nodes['trait-status'];
    let traitText = '';
    if (st.cafeHeat > 0) {
      traitText = 'Cafecito surge · ' + st.cafeTime.toFixed(1) + ' s';
      trait.dataset.trait = 'cafecito';
    } else {
      trait.dataset.trait = person.id;
      if (st.shortcutHint) traitText = st.shortcutHint.text;
      else if (st.tauntTime > 0 && person.id === 'couple') traitText = 'Passenger taunt';
      else if (person.id === 'influencer' && racing) traitText = 'Live · ' + st.filmedWipeouts + ' wipeouts filmed';
    }
    badge(trait, traitText);
    const ready=st.actionReady;
    const aerial=st.airborne && st.trick;
    const approaching=!aerial && (!taught.has('lip') || lesson==='lip') &&
      (atlas?.approachingRamp(st) || ((!atlas || Math.cos(st.heading)>.8) &&
        st.objects?.some(o=>o.kind==='ramp' && o.active!==false && (o.required || Math.abs(o.x-st.x)<o.width/2+2) &&
          o.lipS>st.s && o.lipS-st.s<Math.max(22,st.speed*.44704*2.6))));
    const canFight = racing && !duel && !st.cleanDuel && person.id !== 'king-carlos' &&
      [st, st.rival].every(r => r && !r.finished && !r.airborne && !r.extraction && !r.rootRescue &&
        r.rings > 0 && r.surface !== 'tow' && r.surface !== 'ramp') &&
      !(st.wobbleUntil > st.time || st.rival.strikeImmuneUntil > st.time);
    const available={combat:canFight && st.inReach && (ready.strike || ready.kick),super:ready.super,item:ready.item,lip:approaching};
    if(!racing || !available[lesson] || st.time>=promptUntil) lesson='';
    while(pickupCursor<st.events.length) {
      const e=st.events[pickupCursor++];
      if(e.kind==='strike-windup' && e.actor==='player') windup=e;
      if(racing && e.kind==='pickup' && e.actor==='player' && e.first && available.item) {
        lesson='item';taught.add(st.held);promptUntil=st.time+3.5;
      }
    }
    if(racing && !lesson) {
      const lessonId=key=>key==='item'?st.held:key;
      lesson=['lip','combat','super','item'].find(key=>available[key] && !taught.has(lessonId(key))) || '';
      if(lesson) {taught.add(lessonId(lesson));promptUntil=st.time+3.5;}
    }
    const tap=document.body.dataset.scheme==='TOUCH';
    const verb=tilt?'':tap?'Tap ':'Press ';
    const lessonControls = [];
    if (lesson === 'combat') {
      for (const [action, control, name] of [['strike','bash',strikeName], ['kick','kick',person.kick]]) {
        const key = binding(control, true);
        if (ready[action] && key && key !== 'Unbound') lessonControls.push(tap && !(action === 'strike' && person.id === 'euro') ? key : key + ' ' + name);
      }
    }
    const hints={
      combat:lessonControls.length ? 'Rival alongside · '+(tap?'Tap ':'')+lessonControls.join(tap?' or ':' / ') : '',
      item:st.held && itemNames[st.held]+' · '+verb+binding('item')+' to '+itemUses[st.held],
      super:st.demoDuel && tap?'Tap SUPER':'Full gauge · '+verb+binding('super')+' for SUPER',
      lip:tilt?'Flick up to jump at the lip':'Ride up to jump · '+binding('carve')+' at the lip · '+binding('bash')+' + '+binding('kick')+' in big air'
    };
    const cue = combatCue(st, canFight && lesson !== 'lip' && lesson !== 'item', tap);
    const prompt = nodes['reach-prompt'];
    if (cue) prompt.dataset.combat = cue[0];
    else delete prompt.dataset.combat;
    const itemCue=st.demoDuel?.itemCue && (tap?'Tap Item':binding('item',true))+' · '+st.demoDuel.itemCue;
    badge(prompt, aerial?.armed ? null : cue?.[1] || itemCue || hints[lesson]);
    write(nodes.notice, aerial?.kind ? trickNames[aerial.kind] : !nodes['wake-cue'].hidden && st.message === nodes['wake-cue'].textContent ? '' : st.message || '');
    for (const {button, action, status} of buttons) {
      if(action==='strike' || action==='kick')button.hidden=person.id==='king-carlos' && !aerial;
      const airborneAction=aerial && (action==='strike' || action==='kick');
      const complement=(action==='strike' && aerial?.kind==='can-can') || (action==='kick' && aerial?.kind==='one-hander');
      const canCompleteChord=aerial?.tier==='big' && complement && st.time-aerial.started<=.085;
      const canTrick=!!aerial?.armed && (!aerial.kind || canCompleteChord);
      const ready = racing && (airborneAction ? canTrick : st.actionReady[action]);
      button.dataset.ready = String(ready);
      if(st.demoDuel){
        const prompted=cue?.[2] || (itemCue?'item':lesson);
        button.toggleAttribute('data-prompted',racing && !aerial && action===prompted);
      }
      let label = 'On the grid';
      if (racing) {
        if (airborneAction) label=canCompleteChord ? 'Superman' : aerial.armed ? (action==='strike'?'One-hander':'Can-can') : 'Hop at lip';
        else if (canFight && windup && st.time < windup.contactAt &&
          action === (windup.action === 'bash' ? 'strike' : 'kick')) label = 'Winding up';
        else if (cue?.[0] === 'lead' && cue[2] === action) label = tap || tilt ? 'Tap once' : 'Press once';
        else if (ready) label = 'Ready';
        else if (action === 'item') label = st.held ? 'Wait' : 'Find pickup';
        else if (action === 'super') label = st.superTime > 0 ? st.superTime.toFixed(1) + ' s' : Math.round(st.charge * 100) + '%';
        else label = st.inReach ? 'Wait' : 'Close gap';
      }
      write(status, label);
    }
  }
  return { reset, grid, update, bindingsChanged };
}

export function createRiderPicker(onConfirm, onCancel, allowed=()=>true) {
  const dialog = byId('rider-select'), rosterList = byId('rider-slots');
  const variants = byId('variants'), details = byId('rider-details');
  const photo = byId('pick-portrait');
  let choice;
  const slots = roster.filter(p => p.role === 'racer').map(person => {
    const button = document.createElement('button');
    button.dataset.rider = person.id;
    button.style.setProperty('--swatch', person.color);
    button.append(person.name);
    const ski = document.createElement('small');
    ski.textContent = person.ski;
    button.append(ski);
    markIcon(button, person);
    button.onclick = () => select(resolveRider(person.id, choice.variant));
    rosterList.append(button);
    return button;
  });
  function select(next) {
    const rebuildVariants = next.person.id !== choice?.person.id;
    choice = next;
    const { person, variant } = next;
    const portrait = selectedRiderPortrait(next);
    if (photo.getAttribute('src') !== portrait.src) {
      photo.src = portrait.src;
      photo.alt = portrait.alt;
    }
    markIcon(photo.parentElement, person);
    details.style.setProperty('--swatch', person.color);
    for (const slot of slots) slot.setAttribute('aria-pressed', String(slot.dataset.rider === person.id));
    for (const field of ['name','ski','story','strike','kick','perk']) write(byId('pick-' + field), field==='strike'?next.strike:person[field]);
    write(byId('pick-turn-rate'), turnRateLabel(person));
    if (rebuildVariants) {
      variants.replaceChildren();
      for (const style of person.variants || []) {
        const button = document.createElement('button');
        button.textContent = style.name;
        button.dataset.variant = style.id;
        button.onclick = () => select(resolveRider(person.id, style.id));
        variants.append(button);
      }
    }
    variants.hidden = !person.variants?.length;
    for (const btn of variants.children) btn.setAttribute('aria-pressed', String(btn.dataset.variant === variant));
    byId('confirm-rider').disabled=!allowed(person);
    write(byId('confirm-rider'), allowed(person)?'Race as ' + (person.variants?.find(v => v.id === variant)?.name || person.name):'Win every cup to race as the King');
  }
  byId('confirm-rider').onclick = () => { if(allowed(choice.person)){dialog.close();onConfirm(choice);} };
  byId('cancel-rider').onclick = () => { dialog.close(); onCancel(); };
  dialog.addEventListener('cancel', event => { event.preventDefault(); dialog.close(); onCancel(); });
  return {
    refresh(){if(dialog.open && choice)select(choice);},
    open(current) {
      select(current);
      dialog.showModal();
      const activeSlot = slots.find(slot => slot.dataset.rider === current.person.id);
      if (!activeSlot) return;
      activeSlot.focus({preventScroll: true});
      // Scroll the roster alone so the portrait and confirmation stay in place.
      const slot = activeSlot.getBoundingClientRect();
      const list = rosterList.getBoundingClientRect();
      if (slot.bottom > list.bottom) rosterList.scrollTop += slot.bottom - list.bottom;
      else if (slot.top < list.top) rosterList.scrollTop -= list.top - slot.top;
    }
  };
}
