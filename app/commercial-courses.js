import atlasCourses from './ride-index.js';
// Keys are stable for local records and shareable offline ride URLs.
export const rideCourses = [
  {id:'eureka',short:true, data:'eureka', label:'Eureka Canal'},
  {id:'eureka-loop',short:true, data:'eureka', layout:'authoring/eureka-loop', label:'Eureka Buoy Circuit'},
  {id:'mast',short:true, data:'commercial-mast', label:'Mast Wash Sprint'},
  {id:'highlander',short:true, data:'commercial-highlander', label:'Highlander Storage Slalom'},
  ...atlasCourses
];
export function selectCourse(key) {
  return rideCourses.find(course=>course.id===key) ?? rideCourses[0];
}
// Carry the current rider and page mix across local destinations. Each
// destination owns its course and any championship entry it issues.
export function riderPageURL(target, base, choice) {
  const source=new URL(base), url=new URL(target,source);
  if(url.origin!==source.origin)return url;
  const rider=choice?choice.person.id:source.searchParams.get('rider');
  const variant=choice?choice.variant:source.searchParams.get('variant');
  if(rider){
    url.searchParams.set('rider',rider);
    if(variant)url.searchParams.set('variant',variant);
    else url.searchParams.delete('variant');
  }
  if(source.searchParams.get('mix')==='quiet')url.searchParams.set('mix','quiet');
  return url;
}
export function courseURL(current, courseId, choice) {
  const url=new URL(current);
  url.searchParams.set('course',courseId);
  url.searchParams.set('rider',choice.person.id);
  if(choice.variant) url.searchParams.set('variant',choice.variant);
  else url.searchParams.delete('variant');
  for(const param of ['start','shot','action','age','atlas-review','at','cup','run','leg','berth','festival']) url.searchParams.delete(param);
  return url;
}
export function bestTimeKey(courseId, rider, crossing, finishStation) {
  const distance = Number.isFinite(finishStation) ? '.finish-'+Math.round(finishStation*1000) : '';
  return 'cape-canal.'+courseId+'.'+rider+(crossing?'.crossing':'')+distance;
}

export const courseGroups = ['Distance races', 'Short stack', 'King finals'];
export function courseGroup(course) {
  if (course.oldWater) return 'King finals';
  return course.short ? 'Short stack' : 'Distance races';
}

export function fillCoursePicker(select, selectedId="eureka-demo", allowed=()=>true) {
  const groups = new Map(courseGroups.map(label => {
    const node = document.createElement('optgroup');
    node.label = label;
    return [label,node];
  }));
  let demo;
  for (const course of rideCourses) {
    const label = course.format ? course.label+' · '+course.format : course.label;
    const option=new Option(label,course.id,false,course.id===selectedId);
    if(!allowed(course.id)){
      option.disabled=true;
      option.textContent=label+' · Win the Gulf Cup';
    }
    if(course.id==='eureka-demo'){
      option.textContent=course.label+' · Demo';
      demo=option;
    }else groups.get(courseGroup(course)).append(option);
  }
  select.replaceChildren(demo,...groups.values());
  select.value = selectedId;
}
