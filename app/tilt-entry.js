const inApp=/FBAN|FBAV|FB_IAB|Instagram|TikTok|musical_ly|BytedanceWebview|BytedanceWebviewSdk/i;
export const inAppBrowser=ua=>inApp.test(ua);
const failed=error=>error?.name==='NotAllowedError'?'blocked':'error';
export function requestRideTilt(win=window) {
  if(inAppBrowser(win.navigator.userAgent)) return Promise.resolve('webview');
  if(win.isSecureContext===false) return Promise.resolve('insecure');
  const api=win.DeviceOrientationEvent;
  if(!api) return Promise.resolve('unavailable');
  if(typeof api.requestPermission!=='function') return Promise.resolve('listen');
  // This call must run synchronously in the originating tap, before awaiting
  // navigation or loading course assets. A denied prompt still enters the race.
  try{
    return Promise.resolve(api.requestPermission()).then(
      value=>value==='granted'||value==='denied'?value:'error',failed);
  }catch(error){return Promise.resolve(failed(error));}
}
