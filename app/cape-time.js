const capeTime=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
export function localClock(now=new Date()){
 const clock=capeTime.format(now);
 // Sun altitude at the Cape Coral waterfront, from solar declination and equation of time.
 const ordinal=1+Math.floor((Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate())-Date.UTC(now.getUTCFullYear(),0,1))/86400000);
 const g=2*Math.PI*(ordinal-1)/365,dec=.006918-.399912*Math.cos(g)+.070257*Math.sin(g)-.006758*Math.cos(2*g)+.000907*Math.sin(2*g)-.002697*Math.cos(3*g)+.00148*Math.sin(3*g);
 const eq=229.18*(.000075+.001868*Math.cos(g)-.032077*Math.sin(g)-.014615*Math.cos(2*g)-.040849*Math.sin(2*g));
 const angle=(now.getUTCHours()*60+now.getUTCMinutes()+eq-81.96*4-720)*Math.PI/720,lat=26.7*Math.PI/180;
 const altitude=Math.asin(Math.sin(lat)*Math.sin(dec)+Math.cos(lat)*Math.cos(dec)*Math.cos(angle))*180/Math.PI;
 // sin(hour angle) is negative on the rising arc, including across UTC midnight.
 const twilight=Math.sin(angle)<0?'dawn':'sunset';
 return {clock,state:altitude < -5?'night':altitude < 9?twilight:'day'};
}
const lightPins=new Set(['dawn','day','sunset','night']);
export function resolveLightState(explicitState,shot,now){
 if(lightPins.has(explicitState))return explicitState;
 if(shot==='E4')return 'night';
 if(shot==='E5'||shot==='E7')return 'sunset';
 if(['E1','E2','E3','E6','E8'].includes(shot))return 'day';
 return localClock(now).state;
}
