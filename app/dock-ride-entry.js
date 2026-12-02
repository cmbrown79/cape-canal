import {dockMenuPad} from './dock-menu-pad.js';
import { dockRideTap } from './tilt-entry.js';
import { fillCoursePicker, rideCourses } from './commercial-courses.js';

import {canFreeRideCourse,progressStorage,onCupProgressChanged} from './cups.js';

const store=progressStorage();
const courses = document.getElementById('dock-course');
const requested=new URLSearchParams(location.search).get('course');
const allowed=id=>canFreeRideCourse(id,store);
const initial=rideCourses.some(course=>course.id===requested) && allowed(requested) ? requested : courses.value;
fillCoursePicker(courses, initial, allowed);
onCupProgressChanged(()=>{
  const id=canFreeRideCourse(courses.value,store)?courses.value:'eureka';
  fillCoursePicker(courses,id,key=>canFreeRideCourse(key,store));
  courses.dispatchEvent(new Event('change'));
});
function syncCourse(link) {
  if (!link?.href) return;
  const url = new URL(link.href);
  const chart=link.matches('.course-map');
  const state=new URLSearchParams(location.search).get('state');
  if(chart && state)url.searchParams.set('state',state);
  if (courses.value === 'eureka' && !chart) url.searchParams.delete('course');
  else url.searchParams.set('course', courses.value);
  link.href = url.href;
}
courses.addEventListener('change', () => {
  syncCourse(document.querySelector('.course-map'));
  syncCourse(document.querySelector('a.play'));
  syncCourse(document.querySelector('a.ride-as'));
});
courses.dispatchEvent(new Event('change'));
document.addEventListener('click', event => {
  syncCourse(event.target.closest?.('a.play,a.ride-as'));
  dockRideTap(event);
});

dockMenuPad(store);
