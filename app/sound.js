import {effectSpeed} from './race-pace.js';
// One two-cylinder exhaust, intake, and broadband water jet. The continuous
// voices share a gain envelope so pause and sound-off never leave a motor running.
const strikes = {
  mick:[1250,390,.07,'triangle'], chains:[1840,790,.19,'square'],
  snowbird:[215,72,.085,'triangle'], gasparilla:[530,130,.065,'sawtooth'],
  cafecito:[1120,460,.15,'triangle'], couple:[148,61,.12,'sine'],
  influencer:[1550,470,.08,'triangle'], ipadkid:[352,114,.09,'sine'],
  pickleball:[724,310,.054,'square'], realtor:[470,180,.11,'triangle'],
  charter:[1430,275,.07,'sine'], euro:[695,265,.09,'sawtooth'],
  'euro-hans':[940,885,.096,'sine'], 'euro-greta':[495,230,.145,'triangle'],
  springbreaker:[255,66,.10,'triangle']
};
export function motor({quiet=false}={}) {
  const level=quiet?10**(-6/20):1;
  let ctx, bus, exhaust, intake, exhaustFilter, intakeGain, jet, jetFilter, jetGain;
  let staged, stagedGain, stageFilter, sprayBuffer, enabled=false, previousHeat=0, events, cursor=0;

  let lastState, heardArm=false, wakeVoice, wakeCursor=0;

  function init() {
    ctx=new AudioContext();
    bus=ctx.createGain();bus.gain.value=0;bus.connect(ctx.destination);
    exhaust=ctx.createOscillator();
    const real=new Float32Array(13),imag=new Float32Array(13);
    [0,1,.46,.20,.39,.14,.11,.15,.09,.06,.051,.043,.035].forEach((v,i)=>imag[i]=v);
    exhaust.setPeriodicWave(ctx.createPeriodicWave(real,imag));
    exhaustFilter=ctx.createBiquadFilter();exhaustFilter.type='lowpass';
    exhaustFilter.Q.value=.68;exhaust.connect(exhaustFilter).connect(bus);exhaust.start();
    intake=ctx.createOscillator();intake.type='triangle';intakeGain=ctx.createGain();
    intakeGain.gain.value=0;intake.connect(intakeGain).connect(bus);intake.start();
    staged=ctx.createOscillator();staged.type='sawtooth';
    stagedGain=ctx.createGain();stagedGain.gain.value=0;
    stageFilter=ctx.createBiquadFilter();stageFilter.type='lowpass';stageFilter.Q.value=.78;
    staged.connect(stageFilter).connect(stagedGain).connect(bus);staged.start();
    const buffer=ctx.createBuffer(1,Math.round(ctx.sampleRate*1.73),ctx.sampleRate);
    const channel=buffer.getChannelData(0);let seed=6209;
    for(let i=0;i<channel.length;i++){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;
      channel[i]=seed/2147483648-1;
    }
    sprayBuffer=buffer;
    jet=ctx.createBufferSource();jet.buffer=buffer;jet.loop=true;
    jetFilter=ctx.createBiquadFilter();jetFilter.type='bandpass';jetFilter.Q.value=.72;
    jetGain=ctx.createGain();jetGain.gain.value=0;
    jet.connect(jetFilter).connect(jetGain).connect(bus);jet.start();
  }
  function set(param,value,seconds=.052){param.setTargetAtTime(value,ctx.currentTime,seconds)}
  function accent(from,to,duration,volume,type='triangle',delay=0,output=bus){
    const osc=ctx.createOscillator(),envelope=ctx.createGain(),t=ctx.currentTime+delay;
    osc.type=type;osc.frequency.setValueAtTime(from,t);osc.frequency.exponentialRampToValueAtTime(to,t+duration);
    envelope.gain.setValueAtTime(.001,t);envelope.gain.linearRampToValueAtTime(volume,t+.009);
    envelope.gain.exponentialRampToValueAtTime(.001,t+duration);
    osc.connect(envelope).connect(output);osc.onended=()=>{osc.disconnect();envelope.disconnect()};
    osc.start(t);osc.stop(t+duration+.012);return osc;
  }
  function hiss(from,to,duration,volume,delay=0,output=bus){
    const source=ctx.createBufferSource(), filter=ctx.createBiquadFilter(), envelope=ctx.createGain();
    const t=ctx.currentTime+delay;
    source.buffer=sprayBuffer;
    filter.type='bandpass';filter.Q.value=.85;
    filter.frequency.setValueAtTime(from,t);filter.frequency.exponentialRampToValueAtTime(to,t+duration);
    envelope.gain.setValueAtTime(.001,t);envelope.gain.linearRampToValueAtTime(volume,t+.015);
    envelope.gain.exponentialRampToValueAtTime(.001,t+duration);
    source.connect(filter).connect(envelope).connect(output);
    source.onended=()=>{source.disconnect();filter.disconnect();envelope.disconnect();};
    source.start(t);source.stop(t+duration+.012);return source;
  }
  function stopWake(){
    if(wakeVoice && ctx.currentTime<wakeVoice.end)wakeVoice.source.stop(ctx.currentTime);
    wakeVoice=null;
  }
  function playWake(side,release){
    stopWake();
    // The two jet brushes sweep in opposite directions even on a mono output.
    const pan=!release && ctx.createStereoPanner && ctx.destination.channelCount!==1
      ? ctx.createStereoPanner() : null;
    if(pan){pan.pan.value=side*.62;pan.connect(bus);}
    const duration=release?.13:.16;
    const source=release ? accent(168,350,duration,.37,'triangle') :
      hiss(side<0?2750:1250,side<0?1250:2750,duration,.85,0,pan??bus);
    wakeVoice={source,end:ctx.currentTime+duration+.012,release};
    const clean=source.onended;
    source.onended=()=>{
      clean();
      pan?.disconnect();
      if(wakeVoice?.source===source)wakeVoice=null;
    };
  }
  function collect(item,volume){
    // Dry fracture, then two short inharmonic slivers over the cargo cue.
    hiss(6400,2100,.061,.48*volume);
    accent(3750,3120,.083,.19*volume,'sine',.012);
    accent(5180,4840,.105,.12*volume,'sine',.036);
    if(item==='cafecito' || item==='doble'){
      accent(1770,1620,.115,.56*volume,'sine');
      accent(2570,2360,.10,.28*volume,'sine',item==='doble'?.09:.023);
      hiss(3200,1450,.28,.53*volume,.045);
    }else if(item==='citrus'){
      accent(350,108,.065,.8*volume,'sine');hiss(1900,5200,.18,.69*volume,.028);
    }else if(item==='stink'){
      accent(142,48,.11,volume,'sine');accent(230,55,.22,.27*volume,'sawtooth',.047);
    }
  }
  function playImpact(kind,low,modelId,ball=false){
    if(!enabled)return false;
    const kick=kind==='kick';
    const id=modelId==='hans'||modelId==='greta'?'euro-'+modelId:modelId;
    const tableware=!kick && (id==='euro-hans' || id==='euro-greta');
    const sticks=!kick && id==='mr-o', clippers=!kick && id==='lokolou', liner=!kick && id==='haji';
    const material=sticks || clippers || liner || ball;
    const level=(low ? .57 : 1) * (material ? .77 : tableware ? .9 : 1);
    accent(kick?113:157,kick?33:42,kick?.18:.135,1.45*level,'sine');
    accent(kick?310:480,92,.044,.45*level,'triangle');
    // Leave the shared attack clear. Two wood taps, the low motor of a clipper,
    // the faster liner needle and the hollow rebound have different decays.
    if(sticks){
      accent(1480,910,.028,.21*level,'triangle',.029);
      accent(1090,760,.032,.23*level,'triangle',.083);
    }else if(clippers){
      accent(182,147,.13,.24*level,'sawtooth',.048);
    }else if(liner){
      accent(560,465,.071,.27*level,'square',.032);
      accent(520,436,.062,.19*level,'square',.105);
    }else if(ball){
      accent(315,141,.085,.30*level,'sine',.048);
      hiss(1350,580,.056,.34*level,.042);
    }
    const prop=strikes[id];
    if(!kick && prop){
      accent(prop[0],prop[1],prop[2],.38*level,prop[3]);
      if(id==='chains')accent(2310,1330,.13,.24*level,'sine',.036);
      if(id==='euro-hans')accent(1670,1540,.11,.22*level,'sine',.007);
      if(id==='euro-greta'){
        accent(1430,1010,.20,.26*level,'triangle',.014);
        // The two vessels chatter against the metal after the tray rebounds.
        accent(2290,2180,.062,.19*level,'sine',.064);
        accent(1820,1660,.069,.14*level,'sine',.116);
      }
    }
    return true;
  }
  function update(state,paused,staging=false,lowEffects=false) {
    const reset=events!==state.events||cursor>state.events.length;
    if(reset){events=state.events;cursor=0;}
    const start=cursor;cursor=events.length;
    const stream=state.slipstream;
    const live=!!(enabled && !paused && !staging && !state.finished && stream &&
      !state.cleanDuel && state.id!=='king-carlos' && state.rival?.id!=='king-carlos');
    const wakeStart=reset?cursor:Math.max(start,wakeCursor);
    wakeCursor=0;
    lastState=state;
    // The HUD's release window includes the short slide across the outer crest.
    const side=stream?.releaseSide ??
      (stream?.slingReady && stream.wake.leader==='rival' && stream.wake.zone==='shoulder' ? stream.wake.side : 0);
    if(!live || reset){
      stopWake();
      heardArm=!!stream?.slingReady;
    }else if(!stream.slingReady || !side){
      if(!stream.slingReady)heardArm=false;
      if(wakeVoice && !wakeVoice.release)stopWake();
    }else if(!heardArm && (side===-1 || side===1) && stream.wake.leader==='rival'){
      playWake(side,false);
      heardArm=true;
    }
    if(!enabled)return;
    const heat=state.cafeHeat||0,spin=Math.min(1.2,effectSpeed(state.speed)/(state.demoDuel?65:80));
    const rev=staging&&!paused?Math.max(0,Math.min(1,state.drag?.rev??0)):0;
    set(staged.frequency,38+105*rev+40*rev*rev,.032);
    set(stageFilter.frequency,160+1550*rev,.034);
    set(stagedGain.gain,rev*(.35+.55*rev),rev?.028:.013);
    if(paused){set(bus.gain,0,.025);previousHeat=heat;return}
    const burn=state.superTime>0?1:0,high=spin*spin;
    set(bus.gain,level*(.062+.028*spin),.035);
    const base=32+54*spin+94*high;
    set(exhaust.frequency,base*(1+.25*heat+.07*burn),heat>previousHeat?.018:.055);
    set(exhaustFilter.frequency,230+890*spin+1050*high+620*heat);
    set(intake.frequency,base*(2.02+.30*heat));set(intakeGain.gain,.055+.13*high+.22*heat);
    set(jetFilter.frequency,470+1250*spin+800*heat);set(jetGain.gain,.026+.37*high+.42*heat);
    if(heat>.55&&previousHeat<.08)accent(130,540,.20,.66,'sawtooth');
    previousHeat=heat;
    let ballHeard=false;
    for(let i=start;i<cursor;i++){
      const ev=events[i];
      if(ev.kind==='ball-hit'){
        if(!ballHeard && !reset && !staging && !state.finished && ev.hit===true &&
            ev.actor==='player' && state.id==='coach-beard' && (ev.action==='bash' || ev.action==='kick')){
          playImpact(ev.action,lowEffects,state.id,true);
          ballHeard=true;
        }
        continue;
      }
      if(ev.kind==='slingshot'){
        if(live && i>=wakeStart && ev.actor==='player' && stream.slingTime>0)playWake(ev.side,true);
        continue;
      }
      if(ev.kind==='pickup-respawn'){
        if(Math.hypot(state.x-ev.x,state.s-ev.s)<52)accent(750,1060,.13,.27,'sine');
        continue;
      }
      const nearby=ev.actor!=='rival' || Math.hypot(state.x-state.rival?.x,state.s-state.rival?.s)<33;
      if(!nearby) continue;
      const v=ev.actor==='rival'?.34:1;
      if(ev.kind==='pickup')collect(ev.held ?? ev.item,v);
      else if(ev.kind==='pickup-approach' && ev.actor!=='rival')accent(620,1130,.072,.29,'sine');
      else if(ev.kind==='demo-turn-sling'){
        accent(185,755,.31,.55*v);
        hiss(890,4100,.42,lowEffects?.20:.52);
      }
      else if(ev.kind==='demo-near-miss' && ev.actor==='player')hiss(3600,520,.22,lowEffects?.38:.91);
      else if(ev.kind==='doubloon')accent(1560,1190,.12,.39*v,'triangle');
      else if(ev.kind==='doubloon-spill'){
        accent(1040,610,.12,.48*v,'triangle');accent(820,410,.14,.35*v,'triangle',.075);
      }
      else if(ev.kind==="jump")hiss(580,2950,.19,.38*v);
      else if(ev.kind==="landing" && ev.showboat){accent(132,44,.13,.69);hiss(2800,ev.bonus?5200:340,ev.bonus?.24:.43,.62*v);}
      else if(ev.kind==='carve-hop')accent(140,48,.115,.88*v,'sine');
      else if(ev.kind==='carve-tier'){
        if(ev.tier===1)hiss(1000,1800,.23,.90*v);
        if(ev.tier===2)hiss(2200,3700,.28,v);
        if(ev.tier===3)for(const delay of [0,.038,.092,.155]) hiss(4850,2100,.043,.88*v,delay);
      }
      else if(ev.kind==='glide')accent(ev.glass?290:230,ev.glass?830:530,.15,.53*v);
      else if(ev.kind==='super')accent(240,590,.26,.85);
      else if(ev.kind==='landing'||ev.kind==='ram'||ev.kind==='post')accent(116,36,.15,.72);
      else if(ev.kind==='drag-launch'){
        const result=ev.result??state.drag?.launch;
        if(result==='clean')accent(104,265,.105,.78,'sawtooth');
        if(result==='bog'){
          accent(89,33,.145,.82,'triangle');
          for(const delay of [.05,.18,.30])hiss(390,110,.07,.84,delay);
        }
      }
    }
  }
  return {
    toggle(){
      if(!ctx)init();
      enabled=!enabled;
      stopWake();
      // Read the live race at the switch, even between display updates.
      heardArm=!!lastState?.slipstream?.slingReady;
      wakeCursor=lastState?.events.length??0;
      if(enabled)ctx.resume();else set(bus.gain,0,.022);
      return enabled;
    },
    update,
    impact:playImpact,
    countdown(value){
      if(!enabled)return;
      const note=[650,494,390,311][value]??390;
      set(bus.gain,level*.085,.01);accent(note,value?note:870,value?.09:.25,.54,'sine');
    }
  };
}
