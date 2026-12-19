// Run with bootProbe active after making the temporary test page using
// replay-stale-combat.mjs. The old dock appended tilt=unavailable on LAN.
window.staleCombat=()=>{
  const win=w(),doc=win.document;
  const course=doc.querySelector('#dock-course');
  course.value='bikini';
  course.dispatchEvent(new win.Event('change'));
  doc.querySelector('#slips button:nth-child(4)').click();
  doc.querySelector('#riders [data-rider="mr-o"]').click();
  const play=doc.querySelector('a.ride-as');
  const url=new URL(play.href);
  url.searchParams.set('tilt','unavailable');
  bootResult.picker=[course.value,url.href];
  url.pathname='/scripts/ride.html';
  play.href=url;
  play.click();
};
