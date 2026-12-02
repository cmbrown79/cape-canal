// Opt-in local ride evidence. Raw values come directly from the browser's
// connected Gamepad; the mapped actions and race state come from the running ride.
export function controllerCheck(read) {
  const panel=document.createElement('aside');
  panel.id='controller-check';
  const status=document.createElement('span'),save=document.createElement('button');
  save.type='button';save.textContent='Save pad ride';save.disabled=true;
  panel.append(status,save);document.querySelector('#track').append(panel);
  const report={date:new Date().toISOString(),origin:location.origin,devices:[],buttons:{},axisRanges:{},
    schemes:[],actions:{},rumbles:[],peakMPH:0,menusOpened:0,measuredFrames:0};
  const devices=new Set(),rumbles=new Set();
  let wasPaused=false,frame;
  function tick(){
    const d=read('controls'),s=read();
    let p,available=typeof navigator.getGamepads==='function';
    if(available) {
      try{p=Array.from(navigator.getGamepads()).find(v=>v?.connected && v.index===d.pad?.index);}
      catch{available=false;}
    }
    if(p){
      report.measuredFrames++;
      if(!devices.has(p.id)){report.devices.push({id:p.id,mapping:p.mapping,buttons:p.buttons.length,
        axes:p.axes.length,actuator:p.vibrationActuator?.type??null});devices.add(p.id);}
      p.buttons.forEach((b,i)=>{if(b.value>.10)report.buttons[i]=Math.max(report.buttons[i]??0,b.value);});
      p.axes.forEach((v,i)=>{const prev=report.axisRanges[i]??[v,v];report.axisRanges[i]=[Math.min(v,prev[0]),Math.max(v,prev[1])];});
      if(d.scheme==='PAD'){
        report.peakMPH=Math.max(report.peakMPH,s.speed);
        if(d.paused&&!wasPaused)report.menusOpened++;
        for(const [k,v] of Object.entries(d.input)) if(v) report.actions[k]=(report.actions[k]??0)+1;
      }
      if(d.lastRumble && d.lastRumble.status!=='requested'){
        const key=d.lastRumble.cue+' '+d.lastRumble.status;
        if(!rumbles.has(key)){rumbles.add(key);report.rumbles.push({...d.lastRumble});}
      }
      wasPaused=d.paused;
    }
    if(report.schemes.at(-1)!==d.scheme)report.schemes.push(d.scheme);
    const hasInput=Object.keys(report.buttons).length>0;
    const text=!available?'Gamepad API unavailable here':p?(hasInput?'Pad ride recorded':'Press a controller button'):'Press a controller button to connect';
    if(status.textContent!==text)status.textContent=text;
    save.disabled=!hasInput;
    frame=requestAnimationFrame(tick);
  }
  save.onclick=()=>{
    const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
    const link=document.createElement('a');link.href=url;link.download='cape-canal-pad-ride.json';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
  };
  tick();addEventListener('pagehide',()=>cancelAnimationFrame(frame),{once:true});
}
