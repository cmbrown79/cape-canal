"""Capture one local Cook preset from an isolated Chrome DevTools target.
Start Chrome with --headless=new --mute-audio --remote-debugging-port=9476 and a private profile.
Start python3 -m http.server 8769 --bind 127.0.0.1 in the project root.
Usage: python3 scripts/capture.py index.html cook/captures/r01/dock.png
"""
import argparse, base64, itertools, json, time
from pathlib import Path
from urllib.request import urlopen
import websocket

class Browser:
    def __init__(self, target_id=None):
        targets=json.load(urlopen('http://127.0.0.1:9476/json/list'))
        page=next(t for t in targets if t['type']=='page' and (target_id is None or t['id']==target_id))
        self.ws=websocket.create_connection(page['webSocketDebuggerUrl'],suppress_origin=True,timeout=40)
        self.ids=itertools.count(1)
        self.errors=[]
        self.call('Page.enable')
        self.call('Runtime.enable')
        self.call('Runtime.discardConsoleEntries')
        # The recorder taps the game graph before the monitor. Chrome's silent
        # sink processes that graph without opening the owner's audio device.
        self.call('Page.addScriptToEvaluateOnNewDocument',source="""
          if(location.origin==='http://127.0.0.1:8769'){
            const Live=window.AudioContext;
            window.AudioContext=class extends Live {
              constructor(options){
                if(!('sinkId' in Live.prototype))throw Error('Silent capture sink unavailable');
                super({...options,sinkId:{type:'none'}});
                if(this.sinkId?.type!=='none'){this.close();throw Error('Silent capture sink unavailable');}
              }
            };
          }""")
        self.errors.clear()
    def call(self,method,**params):
        tag=next(self.ids)
        self.ws.send(json.dumps(dict(id=tag,method=method,params=params)))
        while True:
            msg=json.loads(self.ws.recv())
            event=msg.get('params',{})
            if msg.get('method')=='Runtime.exceptionThrown':self.errors.append(event.get('exceptionDetails'))
            if msg.get('method')=='Runtime.consoleAPICalled' and event.get('type')=='error':self.errors.append([a.get('value',a.get('description')) for a in event['args']])
            if msg.get('id')==tag:
                if 'error' in msg: raise RuntimeError(msg)
                return msg.get('result',{})
    def js(self,expr):
        res=self.call('Runtime.evaluate',expression=expr,returnByValue=True,awaitPromise=True)
        if 'exceptionDetails' in res: raise RuntimeError(res['exceptionDetails'])
        return res['result'].get('value')
    def open(self,route,w=1440,h=900):
        self.call('Emulation.setDeviceMetricsOverride',width=w,height=h,deviceScaleFactor=1,mobile=False)
        self.call('Page.bringToFront')
        self.call('Page.navigate',url='http://127.0.0.1:8769/'+route)
        start=time.monotonic()
        while time.monotonic()-start<30:
            if self.js('location.href === '+json.dumps('http://127.0.0.1:8769/'+route)+' && document.documentElement?.dataset.ready'): return
            if self.errors and self.js('location.href === '+json.dumps('http://127.0.0.1:8769/'+route)+" && document.querySelector('#render-status')?.textContent.includes('could not open')"):break
            time.sleep(.08)
        raise RuntimeError('Scene readiness timed out: '+str(self.js('document.body.innerText.slice(-800)'))+' '+str(self.errors))
    def capture(self,path):
        Path(path).parent.mkdir(parents=True,exist_ok=True)
        encoded=self.call('Page.captureScreenshot',format='png',fromSurface=True)['data']
        Path(path).write_bytes(base64.b64decode(encoded))

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('route');p.add_argument('output');p.add_argument('--size',default='1440x900');p.add_argument('--action')
    args=p.parse_args();w,h=map(int,args.size.split('x'))
    b=Browser();b.open(args.route,w,h)
    if args.action:b.js(args.action)
    b.js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
    b.capture(args.output);print(args.output);b.ws.close()
