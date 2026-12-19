import {fillFieldPicker} from './field-picker.js';
import {dockMenuPad} from './dock-menu-pad.js';
import { fillCoursePicker, rideCourses } from './commercial-courses.js';

import {canFreeRideCourse,progressStorage,onCupProgressChanged} from './cups.js';

const store=progressStorage();
const courses = document.getElementById('dock-course');
const field=document.getElementById('dock-class');
const requested=new URLSearchParams(location.search).get('course');
const allowed=id=>canFreeRideCourse(id,store);
const initial=rideCourses.some(course=>course.id===requested) && allowed(requested) ? requested : 'eureka-demo';
fillCoursePicker(courses, initial, allowed);
fillFieldPicker(field,new URLSearchParams(location.search).get('cc'),store);
onCupProgressChanged(()=>{
  fillFieldPicker(field,field.value,store);
  const id=canFreeRideCourse(courses.value,store)?courses.value:'eureka';
  fillCoursePicker(courses,id,key=>canFreeRideCourse(key,store));
  courses.dispatchEvent(new Event('change'));
});
function syncCourse(link) {
  if (!link?.href) return;
  const url = new URL(link.href);
  const chart=link.matches('.course-map');
  if(!chart && url.origin===location.origin && url.pathname.endsWith('/ride.html')){
    url.searchParams.set('cc',field.value);
    url.searchParams.set('build',document.documentElement.dataset.build);
  }
  const state=new URLSearchParams(location.search).get('state');
  if(chart && state)url.searchParams.set('state',state);
  url.searchParams.set('course', courses.value);
  link.href = url.href;
}
courses.addEventListener('change', () => {
  syncCourse(document.querySelector('.course-map'));
  syncCourse(document.querySelector('a.play'));
  syncCourse(document.querySelector('a.ride-as'));
});
field.addEventListener('change',()=>courses.dispatchEvent(new Event('change')));
courses.dispatchEvent(new Event('change'));
document.addEventListener('click', event => {
  syncCourse(event.target.closest?.('a.play,a.ride-as'));

});

dockMenuPad(store);
