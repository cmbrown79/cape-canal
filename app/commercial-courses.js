// Keys are stable for local records and shareable offline ride URLs.
export const rideCourses = [
  {id:'eureka',short:true, data:'eureka', label:'Eureka Canal'},
  {id:'eureka-loop',short:true, data:'eureka', layout:'authoring/eureka-loop', label:'Eureka Buoy Circuit'},
  {id:'mast',short:true, data:'commercial-mast', label:'Mast Wash Sprint'},
  {id:'highlander',short:true, data:'commercial-highlander', label:'Highlander Storage Slalom'},
  {id:'bikini',data:'rides/bikini',label:'Bikini Basin Bridge Circuit',atlas:true,format:'2 × 5.37 km'},
  {id:'harbour',data:'rides/harbour',label:'Cape Harbour to the South Spreader',atlas:true,format:'7.15 km'},
  {id:'weir-run',data:'rides/weir-run',label:'Weir Run · Fresh to Tide',atlas:true,format:'6.20 km'},
  {id:'gator-endurance',data:'rides/gator-endurance',label:'Gator Slough to Matlacha Pass',atlas:true,format:'22.76 km'},
  {id:'gator-gulf',data:'rides/gator-gulf',label:'Gator Slough to the Gulf',atlas:true,format:'55.50 km'},
  {id:'shamrock-chain',short:true,data:'rides/shamrock-chain',label:'Shamrock to Killarney',atlas:true,format:'1.99 km'},
  {id:'north-spreader',data:'rides/north-spreader',label:'North Spreader · Laguna to Meadowview',atlas:true,format:'3.78 km'},
  {id:'tarpon-approach',short:true,data:'rides/tarpon-approach',label:'Cape Harbour toward Tarpon Point',atlas:true,format:'1.32 km'},
  {id:'four-mile-edge',short:true,data:'rides/four-mile-edge',label:"Four Mile Cove Approach",atlas:true,format:'1.49 km'},
  {id:'bimini-block',data:'rides/bimini-block',label:"Bimini–Malibu Street Circuit",atlas:true,format:'2 × 3.77 km'},
  {id:'yacht-club',short:true,data:'rides/yacht-club',label:"Anchorage to Flamingo",atlas:true,format:'0.39 km'},
  {id:'east-cape-reaches',data:'rides/east-cape-reaches',label:'East Cape · Two River Mouths',atlas:true,format:'1 × 5.95 km'},
  {id:'kings-approach',data:'rides/kings-approach',label:'Mound Key Approach',atlas:true,oldWater:true,format:'1.70 km'},
  {id:'kings-tide',data:'rides/kings-tide',label:'The King’s Tide',atlas:true,oldWater:true,format:'4.52 km'},
  {id:'kings-watercourt',data:'rides/kings-watercourt',label:'Mound Key Watercourts',atlas:true,oldWater:true,format:'2.45 km'}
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

export function fillCoursePicker(select, selectedId, allowed=()=>true) {
  const groups = new Map(courseGroups.map(label => {
    const node = document.createElement('optgroup');
    node.label = label;
    return [label,node];
  }));
  for (const course of rideCourses) {
    const label = course.format ? course.label+' · '+course.format : course.label;
    const option=new Option(label,course.id,false,course.id===selectedId);
    if(!allowed(course.id)){
      option.disabled=true;
      option.textContent=label+' · Win the Gulf Cup';
    }
    groups.get(courseGroup(course)).append(option);
  }
  select.replaceChildren(...groups.values());
  select.value = selectedId;
}
