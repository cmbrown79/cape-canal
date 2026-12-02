const inApp=/FBAN|FBAV|FB_IAB|Instagram|TikTok|musical_ly|BytedanceWebview|BytedanceWebviewSdk/i;
export const inAppBrowser=ua=>inApp.test(ua);
export function requestRideTilt(win=window) {
  if(inAppBrowser(win.navigator.userAgent)) return Promise.resolve('webview');
  const api=win.DeviceOrientationEvent;
  if(!api) return Promise.resolve('unavailable');
  if(typeof api.requestPermission!=='function') return Promise.resolve('listen');
  // This call must run synchronously in the originating tap, before awaiting
  // navigation or loading course assets. A denied prompt still enters the race.
  try{return Promise.resolve(api.requestPermission()).then(v=>v==='granted'?'granted':'denied',()=>'denied');}
  catch{return Promise.resolve('denied');}
}
export function dockRideTap(event,win=window) {
  const link=event.target.closest?.('a.play,a.ride-as,#festival-card');
  if(!link || !link.href || event.defaultPrevented || event.button!==0 || event.metaKey || event.ctrlKey ||
     event.shiftKey || event.altKey || link.target==='_blank') return;
  const url=new URL(link.href,win.location.href);
  if(url.origin!==win.location.origin || !url.pathname.endsWith('/ride.html')) return;
  event.preventDefault();
  requestRideTilt(win).then(status=>{
    url.searchParams.set('tilt',status);
    win.location.assign(url.href);
  });
}
