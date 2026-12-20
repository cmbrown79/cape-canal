export const streamSeconds=1.28;

// A surface line is independent of the wake draft and item slot. A mark is
// always open to the whole field, once per ski per lap. Cross its centre
// plane going forward. Reversing or hopping over it can't bank another use.
export function crossStream(marks,rider,hull,x,s,time,event){
  if(rider.finished || rider.airborne || rider.carveHopHeight>.16 || rider.reverseSpeed ||
    hull.launch || hull.deck || hull.tow || hull.recover || hull.relocatedAt===time || rider.rootRescue)return;
  const lap=rider.loop?.lap??1;
  for(const q of marks){
    if(Math.abs(q.x-x)>4 || Math.abs(q.s-s)>4 || hull.streams.get(q)===lap)continue;
    const sn=Math.sin(q.heading),cs=Math.cos(q.heading);
    const before=(x-q.x)*sn+(s-q.s)*cs,after=(rider.x-q.x)*sn+(rider.s-q.s)*cs;
    if(before>0 || after<=0 || Math.cos(rider.heading-q.heading)<=0)continue;
    const f=-before/(after-before);
    const across=(x-q.x+f*(rider.x-x))*cs-(s-q.s+f*(rider.s-s))*sn;
    if(Math.abs(across)>2.2)continue;
    hull.streams.set(q,lap);
    const link=hull.lastMark?.chain===q.chain && hull.lastMark.index+1===q.index && time-hull.hitAt<2;
    rider.streamChain=link?rider.streamChain+1:1;
    rider.streamCount++;
    hull.lastMark=q;
    hull.hitAt=time;
    rider.streamTime=streamSeconds;
    rider.streamPower=.36+.055*Math.min(2,rider.streamChain-1);
    event('boost-line',rider,{objectId:q.id,station:q.m,lane:q.lane,chain:rider.streamChain,
      entryMPH:rider.speed,power:rider.streamPower});
    return true;
  }
}

// Preferred approaches, in route metres, by grid slot. The rest of the
// time these pilots fight over cases and doubloons. Never inspect rank.
const attacks=[
  [1995,3455,5520],
  [248,916,1225,2270,2700,2970,3750,4200,4470,5332],
  [430,1900,2185,2340,2580,2880,3350,4100,4380,4868,5125,5236]
];
export function attackLines(marks,slot){
  return marks.filter(q=>attacks[slot].includes(q.firstM) &&
    (slot===0 || Math.sign(q.lane)===(slot===1?-1:1)));
}
