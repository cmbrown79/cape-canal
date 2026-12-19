// Diagnostic pass only. Consecutive GPU work is timed in groups, never
// waiting on the driver. CPU buckets include query overhead and backpressure.
export function profile(renderer,scene){
  const gl=renderer.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const groups=['mirror','water','shore','sky','other'],pending=[],samples=[],gpu={},calls={},cpu={},triangles={},names={};
  const root=scene.getObjectByName('GIS water surface').parent;
  let active,query,frame=0,record=false,reads=0,disjoint=0,checkpoint,start,previous,heapUp=0,heapDown=0,drops=0;
  const now=()=>performance.now(),read=gl.readPixels,slow=[],dropsAt=[],hot=[];
  const link=gl.linkProgram,links=[];
  const firstDraws=[],seen=new Set(),pauses=[],stages=[];
  let phaseName,priorEnd,origin;
  const late=[];
  gl.linkProgram=function(...args){if(record)links.push(frame);return link.apply(this,args)};
  gl.readPixels=function(...args){reads++;return read.apply(this,args)};
  function switchGroup(key){
    if(key===active)return;
    if(query){
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      pending.push({query,key:active,frame});
      query=null;
    }
    active=key;
    if(key && ext){
      query=gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT,query);
    }
  }
  function poll(){
    if(!ext)return;
    if(gl.getParameter(ext.GPU_DISJOINT_EXT)){
      disjoint++;
      for(const p of pending)gl.deleteQuery(p.query);
      pending.length=0;
    }
    while(pending.length && frame-pending[0].frame>=5 && gl.getQueryParameter(pending[0].query,gl.QUERY_RESULT_AVAILABLE)){
      const {query,key,frame:i}=pending.shift();
      gpu[key][i]+=gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6;
      gl.deleteQuery(query);
    }
  }
  const draw=renderer.renderBufferDirect,render=renderer.render;
  renderer.renderBufferDirect=function(camera,s,geo,mat,obj,group){
    const name=obj.name||obj.parent?.name;
    const target=renderer.getRenderTarget()?'reflection':'screen';
    const tracked=/pads|crossing pipework|asphalt|concrete|roadside|glide chevron/i.test(name);
    const key=tracked && target+'/'+name;
    const first=tracked && !seen.has(key);
    if(first){
      seen.add(key);
      firstDraws.push({name,target,phase:phaseName,frame,instances:obj.count});
    }
    if(!record)return draw.apply(this,arguments);
    let top=obj;
    while(top.parent && top.parent!==scene)top=top.parent;
    const category=renderer.getRenderTarget()?'mirror':mat.uniforms?.shoreProfile?'water':
      obj.name==='Gulf sky'?'sky':top===root?'shore':'other';
    const t=now(),before=renderer.info.render.triangles,priorLinks=links.length;
    switchGroup(category);
    const value=draw.apply(this,arguments);
    const count=renderer.info.render.triangles-before;
    const cost=now()-t;
    if(links.length!==priorLinks)stages.push({frame,name,target,cost,links:links.length-priorLinks});
    if(first)Object.assign(firstDraws.at(-1),{cost,count});
    cpu[category][frame]+=cost;
    if(cost>3)slow.push([frame,category,obj.name||obj.parent?.name,cost]);
    calls[category][frame]++;
    triangles[category][frame]+=count;
    const id=category+'/'+(obj.name||obj.parent?.name||'mesh');
    const spec=names[id]??={calls:0,triangles:0};
    spec.calls++;spec.triangles+=count;
    return value;
  };
  renderer.render=function(){
    const v=render.apply(this,arguments);
    switchGroup(null);
    return v;
  };
  function split(key){
    if(!record)return;
    const t=now();
    samples[frame][key]=t-checkpoint;checkpoint=t;
  }
  const stats=values=>{
    const sorted=values.slice().sort((a,b)=>a-b);
    return {mean:values.reduce((s,v)=>s+v,0)/values.length,p99:sorted[Math.ceil(values.length*.99)-1],max:sorted.at(-1)};
  };
  for(const k of groups){cpu[k]=[];gpu[k]=[];calls[k]=[];triangles[k]=[]}
  return {
    begin(phase){
      phaseName=phase;
      record=phase==='racing';
      if(!record)return;
      const at=now();
      origin??=at;
      if(priorEnd && at-priorEnd>25)pauses.push([frame,at-priorEnd]);
      poll();
      start=checkpoint=now();
      samples.push({stream:0,actors:0,wake:0,poll:start-at});
      if(at-origin>=43500 && at-origin<=47000)
        late.push({frame,ms:at-origin,gap:at-priorEnd,body:samples[frame]});
      for(const k of groups)cpu[k][frame]=gpu[k][frame]=calls[k][frame]=triangles[k][frame]=0;
    },
    wake(ms){if(record)samples[frame].wake+=ms},
    stream(ms){if(record)samples[frame].stream+=ms},
    split,
    end(){
      if(!record)return;
      split('HUDandPrep');
      samples[frame].total=now()-start;
      priorEnd=now();
      const heap=performance.memory?.usedJSHeapSize;
      if(previous!=null){
        if(heap<previous){heapDown+=previous-heap;drops++;dropsAt.push(frame)}
        else heapUp+=heap-previous;
      }
      previous=heap;
      if(samples[frame].total>14 || samples[frame].stream>4)hot.push([frame,samples[frame]]);
      frame++;
      record=false;
    },
    summary(){
      const complete=pending[0]?.frame??frame;
      const summarize=(rows,n=frame)=>Object.fromEntries(groups.map(k=>[k,stats(rows[k].slice(0,n))]));
      return {frames:frame,groups,slow,hot,dropsAt,links,firstDraws,pauses,stages,late,
        bend:samples.slice(215,266).map((s,i)=>[215+i,s.total,s.stream,...groups.map(k=>gpu[k][215+i])]),
        cpu:Object.fromEntries(Object.keys(samples[0]).map(k=>[k,stats(samples.map(s=>s[k]))])),
        dispatch:summarize(cpu),draws:summarize(calls),triangles:summarize(triangles),
        gpu:ext&&summarize(gpu,complete),complete,disjoint,reads,heapUp,heapDown,drops,
        byTriangles:Object.entries(names).sort((a,b)=>b[1].triangles-a[1].triangles).slice(0,15),
        byCalls:Object.entries(names).sort((a,b)=>b[1].calls-a[1].calls).slice(0,12)};
    }
  };
}
