// Evaluate in a fresh same-origin scripts/dock-proof.html browser session.
// Set the UA on the browser itself before navigation. This script cannot simulate WebKit.
window.bootProbe = ({width=390,height=844,mobile=true,limitMiB=128,fail='',device=mobile?'touch':'keys'}={})=>{
  const frame=document.querySelector('#game');
  const result=window.bootResult={ua:navigator.userAgent,width,height,limitMiB,fail,errors:[],pages:[]};
  let previous;
  function install(win) {
    const doc=win.document;
    if(!doc.documentElement || doc===previous || win.location.protocol==='about:')return;
    previous=doc;
    const ride=win.location.pathname.endsWith('/ride.html');
    const fault=ride && result.pages.filter(p=>p.ride).length===0 ? fail : '';
    const p={ride,href:win.location.href,reads:0,canvasReads:0,buffers:0,textures:0,peak:0,draws:0,checkpoints:[]};
    result.pages.push(p);
    const now=()=>Math.round(win.performance.now()*10)/10;
    const mark=name=>p.checkpoints.push([name,now()]);
    mark('attached');
    if(mobile){
      Object.defineProperty(win,'devicePixelRatio',{value:3});
      if(!win.navigator.maxTouchPoints)Object.defineProperty(win.navigator,'maxTouchPoints',{value:5,configurable:true});
    }
    const canvas=win.HTMLCanvasElement.prototype,context=canvas.getContext;
    const log=win.console.error.bind(win.console);
    win.console.error=(err,...args)=>{result.errors.push(String(err));log(err,...args)};
    win.addEventListener('error',e=>result.errors.push(e.message));
    win.addEventListener('unhandledrejection',e=>result.errors.push(String(e.reason)));
    if(fault==='stall'){
      const fetch=win.fetch;
      win.fetch=(path,...args)=>String(path).includes('site.json')?new Promise(()=>{}):fetch.call(win,path,...args);
    }
    if(fault==='throw'){
      const original=win.ResizeObserver;
      win.ResizeObserver=class extends original {observe(){throw Error('test: observer unavailable')}};
    }
    const ctx2=win.CanvasRenderingContext2D.prototype,read=ctx2.getImageData;
    ctx2.getImageData=function(...a){p.canvasReads++;return read.apply(this,a)};
    canvas.getContext=function(kind,...args){
      if(!kind.includes('webgl'))return context.call(this,kind,...args);
      if(fault==='context')return null;
      const gl=context.call(this,kind,...args);
      if(!gl||gl.bootMeasured)return gl;
      gl.bootMeasured=true;
      mark('context');
      const dbg=gl.getExtension('WEBGL_debug_renderer_info');
      p.renderer=dbg&&gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
      const sizes=new WeakMap(),bindings=new Map(),aa=gl.getContextAttributes()?.antialias;
      const charge=(obj,key,size)=>{
        if(!obj)return;
        p[key]+=size-(sizes.get(obj)||0);
        sizes.set(obj,size);
        // Approximate RGBA8 + depth/stencil with MSAA and resolved colour.
        const pixels=gl.drawingBufferWidth*gl.drawingBufferHeight;
        const total=p.buffers+p.textures+pixels*(aa?36:8);
        p.peak=Math.max(p.peak,total);
        if(!p.loss && limitMiB && total>limitMiB*1048576){
          p.loss={at:now(),total,key};gl.getExtension('WEBGL_lose_context')?.loseContext();
        }
      };
      const hook=(key,before)=>{
        const original=gl[key];
        if(original)gl[key]=function(...a){before(...a);return original.apply(this,a)};
      };
      hook('bindBuffer',(k,b)=>bindings.set(k,b));
      hook('bufferData',(k,b)=>charge(bindings.get(k),'buffers',b.byteLength??b));
      hook('deleteBuffer',b=>charge(b,'buffers',0));
      hook('bindTexture',(k,b)=>bindings.set(k,b));
      hook('texStorage2D',(k,l,f,x,y)=>charge(bindings.get(k),'textures',Math.ceil(x*y*4*(l>1?4/3:1))));
      hook('texImage2D',(k,l,f,x,y,...a)=>{if(l===0)charge(bindings.get(k),'textures',4*(a.length===1?a[0].width*a[0].height:x*y)||0)});
      hook('deleteTexture',b=>charge(b,'textures',0));
      hook('readPixels',()=>p.reads++);
      for(const name of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced'])hook(name,()=>{
        if(!p.draws++)mark('first draw');
      });
      if(mobile){
        const get=gl.getParameter.bind(gl);
        gl.getParameter=k=>[gl.MAX_TEXTURE_SIZE,gl.MAX_RENDERBUFFER_SIZE,gl.MAX_CUBE_MAP_TEXTURE_SIZE].includes(k)?Math.min(4096,get(k)):get(k);
      }
      this.addEventListener('webglcontextlost',()=>mark('lost'));
      if(fault==='lost')win.requestAnimationFrame(()=>gl.getExtension('WEBGL_lose_context').loseContext());
      return gl;
    };
    const observe=()=>{
      if(win.document!==doc)return;
      const status=doc.querySelector('#render-status')?.textContent;
      if(status!==undefined && p.status!==status){p.status=status;mark(status||'status cleared')}
      const count=doc.querySelector('#countdown')?.textContent;
      const panel=doc.querySelector('#ride-boot');
      if(panel?.dataset.fill!==undefined){
        const card=p.card??={levels:[]};
        if(card.levels.at(-1)?.[0]!==panel.dataset.fill)card.levels.push([panel.dataset.fill,now()]);
        if(!card.decoded && panel.dataset.mark!==undefined)card.decoded=now();
      }
      if(!p.visibleGrid && panel?.dataset.grid!==undefined && !panel.hidden){
        p.visibleGrid=panel.querySelector('h1').innerText;
        mark(p.visibleGrid);
      }
      if(count && count!==p.signal){p.signal=count;mark(count)}
      if(!p.ready && doc.documentElement.dataset.ready){
        p.ready=doc.documentElement.dataset.ready;mark(p.ready);
        p.lots=win.performance.getEntriesByType('resource').find(e=>e.name.includes('demo-lots'))?.responseEnd;
        p.size=[win.innerWidth,win.innerHeight,win.devicePixelRatio];
        p.heap=win.performance.memory?.usedJSHeapSize;
        p.readyBytes=[p.buffers,p.textures];p.readyDraws=p.draws;
        if(p.card){
          p.card.hidden=panel.hidden;
          p.card.animations=panel.getAnimations({subtree:true}).length;
          p.card.paint=win.performance.getEntriesByType('paint').map(e=>[e.name,e.startTime]);
          p.card.externalArt=win.performance.getEntriesByType('resource')
            .filter(e=>/\.(?:otf|ttf|woff2?)\b|sigil|studio-mark/.test(e.name)).map(e=>e.name);
        }
      }
    };
    new win.MutationObserver(observe).observe(doc,{childList:true,subtree:true,attributes:true,attributeFilter:['data-ready','data-grid','data-fill','data-mark']});
    observe();
  }
  const timer=setInterval(()=>install(frame.contentWindow),1);
  window.stopProbe=()=>clearInterval(timer);
  openDock(width,height,device);
  window.enterRide=()=>{
    result.picker=checkPicker();
    frame.contentDocument.querySelector('a.play').click();
  };
};
