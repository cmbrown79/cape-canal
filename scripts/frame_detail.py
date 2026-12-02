"""Production render callback and WebGL submission cost. GPU work may finish asynchronously."""
import json

PROBE = r"""(() => {
  if (!location.pathname.endsWith('/ride.html')) return;
  const rows = [], firstPrograms = [], longTasks = [], restore = [];
  const inputEdges=[], pendingQueries=[];
  let row, framebuffer, activeProgram, observer, stopped=false, programSeq = 0;
  let context, timer, nextInput=0;
  const ids = new WeakMap(), tags = new WeakMap(), first = new Set();
  const clock = performance.now.bind(performance);
  const driver = WebGL2RenderingContext.prototype;
  function wrap(name, hook) {
    const original = driver[name];
    if (!original) return;
    driver[name] = function (...args) {
      const start = clock();
      const result = original.apply(this, args);
      const ms = clock() - start;
      if (hook) hook.call(this, args, result);
      if (row) {
        row.glMs += ms;
        if (ms >= 2) {
          const program=name==='getProgramParameter'?ids.get(args[0]):activeProgram;
          const call=[name,+ms.toFixed(1),framebuffer?'mirror':'canvas',program??null];
          if(name==='texSubImage2D') {
            const src=args.at(-1);
            call.push(args.length>=9?[args[4],args[5]]:[src?.width,src?.height]);
          }
          row.slowGL.push(call);
        }
      }
      return result;
    };
    restore.push(() => {driver[name]=original;});
  }
  wrap('createProgram', function (_, program) {
    ids.set(program,++programSeq);
    if(!context) {
      context=this;
      timer=context.getExtension('EXT_disjoint_timer_query_webgl2');
    }
  });
  wrap('shaderSource', ([shader, source]) => {
    const keyword = ['bedHeights','leafSurface','lilyWorld','shoreSun','capillaries','cumulus','gl_PointSize'].find(s => source.includes(s));
    tags.set(shader, keyword || source.match(/#define SHADER_TYPE (\w+)/)?.[1] || 'shader');
  });
  wrap('attachShader', ([program, shader]) => {
    tags.set(program, [...(tags.get(program) || []), tags.get(shader)]);
  });
  wrap('useProgram', ([program]) => {
    activeProgram = ids.get(program);
    const key = activeProgram + '/' + Boolean(framebuffer);
    if (program && !first.has(key)) {
      first.add(key);
      firstPrograms.push({t:clock(), id:activeProgram, target:framebuffer?'mirror':'canvas', shaders:tags.get(program)});
    }
  });
  wrap('bindFramebuffer', ([target, buffer]) => {
    if (target !== 0x8ca8) framebuffer=buffer; // READ_FRAMEBUFFER does not alter draw target
  });
  for (const name of ['drawElements','drawElementsInstanced','drawArrays','drawArraysInstanced']) {
    wrap(name, args => {
      if (!row) return;
      const band=framebuffer?row.mirror:row.canvas;
      const indexed=name.startsWith('drawElements');
      const count=args[indexed?1:2], instances=name.endsWith('Instanced')?args.at(-1):1;
      band[0]++;
      if (args[0]===4) band[1]+=count*instances/3;
    });
  }
  for (const name of ['compileShader','linkProgram','getShaderParameter','getProgramParameter',
    'getActiveUniform','getActiveAttrib','getUniformLocation','getAttribLocation','getParameter',
    'uniformMatrix4fv','bufferData','bufferSubData','texImage2D','texSubImage2D','generateMipmap',
    'clear','bindVertexArray','flush','finish']) wrap(name);
  if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
    observer=new PerformanceObserver(list => {
      for (const e of list.getEntries()) longTasks.push([e.startTime,e.duration]);
    });
    observer.observe({type:'longtask'});
  }
  let previous;
  function input(e) {
    if(e.code==='ArrowUp') inputEdges.push({type:e.type, eventMs:e.timeStamp, listenerMs:clock()});
  }
  for(const name of ['keydown','keyup']) window.addEventListener(name,input,true);
  function sampleGPU() {
    if(!timer || rows.length%6) return;
    // Read results only after availability. A disjoint invalidates all outstanding samples.
    if(context.getParameter(timer.GPU_DISJOINT_EXT)) {
      for(const {query} of pendingQueries) context.deleteQuery(query);
      pendingQueries.length=0;
      return;
    }
    while(pendingQueries.length) {
      const {query,frame}=pendingQueries[0];
      if(!context.getQueryParameter(query,context.QUERY_RESULT_AVAILABLE)) break;
      frame.gpuMs=context.getQueryParameter(query,context.QUERY_RESULT)/1e6;
      context.deleteQuery(query);
      pendingQueries.shift();
    }
    if(pendingQueries.length>=4) return;
    const query=context.createQuery();
    if(query) context.beginQuery(timer.TIME_ELAPSED_EXT,query);
    return query;
  }
  const nativeRAF=window.requestAnimationFrame, raf=nativeRAF.bind(window);
  window.requestAnimationFrame = callback => callback.name!=='render'?raf(callback):raf(ts => {
    if(stopped) return callback(ts);
    const query=sampleGPU(), start=clock();
    row={t:start, gap:previous==null?null:ts-previous, rafDelay:start-ts, glMs:0, mirror:[0,0],canvas:[0,0],slowGL:[]};
    previous=ts;
    try { callback(ts); }
    finally {
      const submitted=clock();
      if(query) {
        context.endQuery(timer.TIME_ELAPSED_EXT);
        pendingQueries.push({query,frame:row});
      }
      row.jsMs=submitted-start;
      const st=window.rideTelemetry?.();
      row.s=st?.s;row.raceTime=st?.time;row.phase=st?.phase;
      while(nextInput<inputEdges.length) Object.assign(inputEdges[nextInput++],{
        frameStartMs:start,callbackEndMs:submitted,throttle:st?.throttle,phase:st?.phase});
      rows.push(row);
      row=null;
    }
  });
  window.readPacingTrace=()=>({rows,firstPrograms,longTasks,inputEdges,gpuTimerAvailable:!!timer,
    firstFrame:document.documentElement.dataset.firstFrame});
  window.stopPacingTrace=()=>{
    stopped=true; window.requestAnimationFrame=nativeRAF;
    for(const name of ['keydown','keyup']) window.removeEventListener(name,input,true);
    for(const {query} of pendingQueries) context.deleteQuery(query);
    for(const undo of restore) undo();
    observer?.disconnect();
    delete window.readPacingTrace;
    delete window.stopPacingTrace;
  };
})();"""

def frame_detail(b, root):
    key=dict(key='ArrowUp', code='ArrowUp', windowsVirtualKeyCode=38)
    script=b.call('Page.addScriptToEvaluateOnNewDocument', source=PROBE)['identifier']
    try:
        b.open('ride.html?state=day',1280,720)
        b.call('Input.dispatchKeyEvent', type='keyDown', **key)
        b.js("""new Promise(ok => {function check() {
          if(rideTelemetry().time>=7) ok(); else requestAnimationFrame(check);
        } check();})""")
        result=b.js('readPacingTrace()')
        # Measure an actual active control edge after the uninterrupted throttle run.
        b.call('Input.dispatchKeyEvent', type='keyUp', **key)
        result['inputEdges']=b.js("""new Promise((ok,fail)=>{const end=performance.now()+3000;function check(){
          const edges=readPacingTrace().inputEdges;
          if(edges.some(e=>e.type==='keyup'&&e.callbackEndMs!=null)) ok(edges);
          else if(performance.now()>=end) fail(Error('Missing rendered throttle release'));
          else requestAnimationFrame(check);
        }check()})""")
        if not result['rows']:
            raise RuntimeError('No production render callbacks recorded')
        result['errors']=b.errors
        root.mkdir(parents=True,exist_ok=True)
        (root/'render-pacing.json').write_text(json.dumps(result,separators=(',',':')))
        print(len(result['rows']), 'production callbacks', len(result['longTasks']), 'long tasks',flush=True)
    finally:
        b.js('window.stopPacingTrace?.()')
        b.call('Input.dispatchKeyEvent', type='keyUp', **key)
        b.call('Page.removeScriptToEvaluateOnNewDocument', identifier=script)
