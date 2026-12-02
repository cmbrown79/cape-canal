"""Ordinary El Cafecito controls, chase pixels and captured game audio on the parent CDP target."""
import array
import base64
import json
import math
import subprocess
import tempfile
from pathlib import Path

ROUTE = 'ride.html?state=day&rider=cafecito'

# Record the live master in the left channel. The right channel is an isolated
# copy of the actual routed impact oscillator for offline identification. Only
# the original master goes into the saved mono movie.
AUDIO_TAP = r"""
(() => {
  const connect=AudioNode.prototype.connect, start=OscillatorNode.prototype.start;
  const ownStart=Object.hasOwn(OscillatorNode.prototype,'start');
  const setValue=AudioParam.prototype.setValueAtTime, pitches=new WeakMap(), wires=new WeakMap();
  AudioParam.prototype.setValueAtTime=function(value,...args){
    pitches.set(this,value);return setValue.call(this,value,...args);
  };
  AudioNode.prototype.connect=function(dest,...args){
    const result=connect.call(this,dest,...args);
    wires.set(this,dest);
    if(dest===this.context.destination && !window.impactAudio){
      const ctx=this.context, stereo=ctx.createChannelMerger(2);
      const track=ctx.createMediaStreamDestination(), stem=ctx.createGain();
      stem.gain.value=.075;
      connect.call(this,stereo,0,0);connect.call(stem,stereo,0,1);connect.call(stereo,track);
      window.impactAudio={ctx,master:this,stem,stereo,stream:track.stream,cues:[]};
    }
    return result;
  };
  OscillatorNode.prototype.start=function(...args){
    const tap=window.impactAudio,env=wires.get(this),hz=pitches.get(this.frequency);
    if(tap && env && wires.get(env)===tap.master && this.type==='sine' && [113,157].includes(hz)){
      connect.call(env,tap.stem);
      tap.cues.push({kind:hz===113?'kick':'bash',hz,audioTime:this.context.currentTime,wall:performance.now()});
    }
    return start.apply(this,args);
  };
  window.releaseImpactTap=()=>{
    AudioNode.prototype.connect=connect;AudioParam.prototype.setValueAtTime=setValue;
    if(ownStart)OscillatorNode.prototype.start=start;else delete OscillatorNode.prototype.start;
    const tap=window.impactAudio;
    if(tap){tap.master.disconnect(tap.stereo);tap.stem.disconnect();tap.stereo.disconnect();
      tap.stream.getTracks().forEach(t=>t.stop());}
    delete window.impactAudio;
  };
})();
"""

DRIVE = r"""
(() => {
  const canvas=document.querySelector('#water'),tap=window.impactAudio;
  if(!tap || tap.ctx.state!=='running')throw Error('Enable the live motor through the sound button');
  const trace={rows:[],keys:[],events:[],mode:MODE,route:location.href,cues:[],error:null};
  const qa=window.impactRide={trace,done:false,recording:null};
  const seen=new Set(),held=new Map();
  let step=0,lastRAF=0,previousImpact=null,recorder,stream,started,firstCue=tap.cues.length;
  // Queue a small stripe spanning the rider and water in a GPU pack buffer.
  // Collect it only after the GPU signals completion. A synchronous WebGL-to-2D
  // copy in the measured frame can itself consume the entire contact hold.
  const gl=canvas.getContext('webgl2'), pending=[];
  const pixelWidth=Math.min(192,gl.drawingBufferWidth),pixelHeight=12;
  const bytes=new Uint8Array(pixelWidth*pixelHeight*4);
  function collect(){
    while(pending.length){
      const {buffer,sync,row}=pending[0],status=gl.clientWaitSync(sync,0,0);
      if(status===gl.TIMEOUT_EXPIRED)return;
      if(status===gl.WAIT_FAILED)throw Error('GPU pixel sample failed');
      const previous=gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER,buffer);gl.getBufferSubData(gl.PIXEL_PACK_BUFFER,0,bytes);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER,previous);gl.deleteSync(sync);gl.deleteBuffer(buffer);pending.shift();
      let hash=2166136261,lit=0;
      for(let i=0;i<bytes.length;i+=4){
        if(bytes[i]+bytes[i+1]+bytes[i+2]>30)lit++;
        for(let c=0;c<3;c++)hash=Math.imul(hash^bytes[i+c],16777619);
      }
      row.pixels=hash>>>0;row.lit=lit;
      if(row.windSample||(row.impact&&Math.abs(row.raf-row.impact.ms)<1)){
        const patch=[];
        for(let y=0;y<12;y+=4)for(let x=0;x<pixelWidth;x+=6)for(let c=0;c<3;c++){
          let sum=0;
          for(let dy=0;dy<4;dy++)for(let dx=0;dx<6;dx++)
            sum+=bytes[4*((y+dy)*pixelWidth+x+dx)+c];
          patch.push(Math.round(sum/24));
        }
        row.contactPatch=btoa(String.fromCharCode(...patch));
      }
    }
  }
  function samplePixels(row){
    const previous=gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING),buffer=gl.createBuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER,buffer);gl.bufferData(gl.PIXEL_PACK_BUFFER,bytes.length,gl.STREAM_READ);
    gl.readPixels(Math.floor((gl.drawingBufferWidth-pixelWidth)/2),Math.floor(gl.drawingBufferHeight*.39),
      pixelWidth,pixelHeight,gl.RGBA,gl.UNSIGNED_BYTE,0);
    const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER,previous);gl.flush();pending.push({buffer,sync,row});
  }
  qa.readChunk=async(offset,length)=>{
    const bytes=new Uint8Array(await qa.recording.slice(offset,offset+length).arrayBuffer());
    return btoa(String.fromCharCode(...bytes));
  };
  function key(letter,down){
    canvas.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{key:letter.toLowerCase(),
      code:'Key'+letter,bubbles:true,cancelable:true}));
    if(down)held.set(letter,lastRAF);else held.delete(letter);
    const s=rideTelemetry();
    trace.keys.push({letter,down,wall:performance.now(),race:s.time,ready:s.actionReady,inReach:s.inReach});
  }
  function film(){
    stream=canvas.captureStream(30);
    stream.addTrack(tap.stream.getAudioTracks()[0].clone());
    const mime='video/webm;codecs=vp8,opus';
    if(!MediaRecorder.isTypeSupported(mime))throw Error('VP8/Opus unavailable');
    recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:3200000,audioBitsPerSecond:192000});
    const chunks=[];
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
    recorder.onerror=e=>{trace.error=String(e.error);qa.done=true};
    recorder.onstop=()=>{
      qa.recording=new Blob(chunks,{type:mime});trace.webmBytes=qa.recording.size;
      stream.getTracks().forEach(t=>t.stop());
      const deadline=performance.now()+4000;
      function finishPixels(){
        try{
          collect();
          if(pending.length&&performance.now()<deadline){setTimeout(finishPixels,12);return}
          if(pending.length)throw Error('GPU pixel samples did not finish');
        }catch(e){trace.error=String(e)}
        qa.done=true;
      }
      finishPixels();
    };
    started=performance.now();trace.startWall=started;trace.audioStart=tap.ctx.currentTime;
    recorder.start(250);
  }
  function finish(){
    for(const k of [...held.keys()])key(k,false);
    trace.endWall=performance.now();trace.cues=tap.cues.slice(firstCue);
    if(recorder?.state==='recording')recorder.stop();else qa.done=true;
  }
  qa.abort=()=>{qa.aborted=true;finish()};
  function frame(stamp){
    if(qa.aborted)return;
    try{
      lastRAF=stamp;
      const s=rideTelemetry();
      if(s.paused||s.actionShot||s.modelId!=='cafecito')throw Error('Expected ordinary live chase');
      // Apply throttle in the last countdown beat. A late first capture RAF
      // must not give the rival an extra 100+ ms of unopposed launch.
      if(s.phase==='countdown' && s.countdown<.75 && !held.has('W'))key('W',true);
      if(s.phase==='racing'){
        if(!recorder){film();if(!held.has('W'))key('W',true)}
        for(const [k,when] of held)if(k!=='W'&&stamp>when)key(k,false);
        const wall=performance.now(),row={wall,raf:stamp,t:s.time,s:s.s,frame:s.frames,
          low:s.lowEffects,reduced:s.reducedMotion,impact:s.lastImpact,wind:s.potWindup,speed:s.speed};
        trace.rows.push(row);collect();
        const contact=s.lastImpact&&(stamp-s.lastImpact.ms<350||previousImpact!==s.lastImpact.ms);
        if(s.lastImpact&&stamp>s.lastImpact.ms&&stamp>=s.lastImpact.ms+s.lastImpact.holdMs)
          previousImpact=s.lastImpact.ms;
        const miss=trace.missPressed!==undefined&&!trace.missSampleComplete;
        if(miss&&s.time>=trace.missPressed+.65)trace.missSampleComplete=true;
        if(row.wind&&!trace.windRaf&&step===1){trace.windRaf=stamp;row.windSample=true}
        if(contact||miss||row.windSample)samplePixels(row);
        for(const e of s.events){
          const id=[e.time,e.actor,e.kind,e.objectId].join('/');
          if(!seen.has(id)){seen.add(id);trace.events.push(e)}
        }
        // The closing ski travels about two metres during the sandal's
        // wind-up. Time the kick as it catches the rear quarter.
        const gap=s.rivalS-s.s;
        if(step===1&&gap< -3)trace.rivalFellBehind=true;
        if(step===0&&s.time>=.65&&s.actionReady.strike){key('Z',true);step++}
        else if(step===1&&s.lastImpact?.actor==='player'&&s.lastImpact.kind==='bash'&&trace.rivalFellBehind&&gap>=-2.9&&s.time>s.lastImpact.raceTime+1.5){key('X',true);step++}
        else if(step===2&&s.lastImpact?.kind==='kick'&&s.time>s.lastImpact.raceTime+1.52&&!s.inReach){key('Z',true);step++;trace.missPressed=s.time}
        if((wall-started>=5100 && step===3 && s.time>trace.missPressed+.55)||wall-started>=9000){
          finish();return;
        }
      }
      requestAnimationFrame(frame);
    }catch(e){trace.error=String(e);finish()}
  }
  requestAnimationFrame(frame);
})();
"""


def command(args, data=False):
    return subprocess.check_output(args) if data else subprocess.run(args, check=True, stdout=subprocess.DEVNULL)


def probe(path):
    return json.loads(command(['ffprobe','-v','error','-count_frames','-show_entries',
        'stream=codec_type,codec_name,channels,width,height,nb_read_frames,start_time:format=duration',
        '-of','json',str(path)], True))


def pcm(path, channels):
    raw=command(['ffmpeg','-v','error','-i',str(path),'-map','0:a:0','-ac',str(channels),
                 '-ar','16000','-f','f32le','pipe:1'],True)
    result=array.array('f')
    result.frombytes(raw)
    return result


def audio_evidence(raw, movie, trace):
    stereo=pcm(raw,2)
    stem=stereo[1::2]
    mixed=pcm(movie,1)
    evidence=[]
    for cue in trace['cues']:
        expected=cue['audioTime']-trace['audioStart']
        start=max(0,round((expected-.18)*16000))
        end=min(len(stem)-640,round((expected+.22)*16000))
        def energy(pos):
            return sum(x*x for x in stem[pos:pos+640])
        at=max(range(start,end,32),key=energy)
        ref=stem[at:at+640]
        power=sum(x*x for x in ref)
        assert power>640*.002**2,('silent rendered thump',cue,power)
        # Opus preroll/re-encode can move mono PCM by a few samples. Compare
        # the rendered thump with the independently decoded final movie mix.
        best=(0,0,0)
        for shift in range(-160,161,2):
            block=mixed[at+shift:at+shift+640]
            amp=sum(x*x for x in block)
            if not amp:continue
            dot=sum(a*b for a,b in zip(ref,block))
            corr=dot/math.sqrt(power*amp)
            if corr>best[0]:best=(corr,math.sqrt(amp/640),shift)
        assert best[0]>.33 and best[1]>.006,('thump missing from decoded movie',cue,best)
        evidence.append(dict(kind=cue['kind'],cueWallMs=cue['wall'],audioClockSeconds=cue['audioTime'],
            stemWindowSeconds=at/16000,stemRMS=math.sqrt(power/640),movieRMS=best[1],
            mixCorrelation=best[0],alignmentSamples=best[2]))
    assert [e['kind'] for e in evidence]==['bash','kick'],evidence
    return evidence


def contact_stills(movie, trace, media, root):
    video=next(s for s in media['streams'] if s['codec_type']=='video')
    width,height=video['width'],video['height']
    pts=json.loads(command(['ffprobe','-v','error','-select_streams','v:0','-show_frames',
        '-show_entries','frame=best_effort_timestamp_time','-of','json',str(movie)],True))
    times=[float(f['best_effort_timestamp_time']) for f in pts['frames']]
    y=height-math.floor(height*.39)-12
    crop=f'crop=192:12:{(width-192)//2}:{y}:exact=1,vflip,scale=32:3:flags=area'
    pixels=command(['ffmpeg','-v','error','-i',str(movie),'-map','0:v:0','-vf',crop,
                    '-vsync','0','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],True)
    n=32*3*3
    assert len(pixels)==len(times)*n,'Movie frame and presentation counts differ'
    stills=[]
    for row in trace['rows']:
        if 'contactPatch' not in row:continue
        ref=base64.b64decode(row['contactPatch'],validate=True)
        t=(row['wall']-trace['startWall'])/1000
        choices=[i for i,pts in enumerate(times) if abs(pts-t)<.27]
        def difference(i):
            return sum(abs(a-b) for a,b in zip(pixels[i*n:(i+1)*n],ref))/n
        i=min(choices,key=lambda i:(difference(i),abs(times[i]-t)))
        kind='wind-up' if row.get('windSample') else row['impact']['kind']
        suffix='wind-up' if kind=='wind-up' else kind+'-contact'
        dest=root/(movie.stem+'-'+suffix+'.png')
        command(['ffmpeg','-v','error','-y','-i',str(movie),'-vf',f'select=eq(n\\,{i})',
                 '-frames:v','1',str(dest)])
        stills.append(dict(kind=kind,image=dest.name,frame=i,pts=times[i],meanRGBError=difference(i),
            surface=(row['impact'] or {}).get('surface'),gapM=(row['impact'] or {}).get('gapM')))
    assert [frame['kind'] for frame in stills]==['wind-up','bash','kick'],stills
    return stills


def visual_evidence(movie, trace, media, root):
    stills=contact_stills(movie,trace,media,root)
    preview=movie.with_suffix('.gif')
    filters=('fps=15,scale=480:-1:flags=lanczos,split[frames][colors];'
             '[colors]palettegen=stats_mode=diff[p];[frames][p]paletteuse=dither=bayer')
    command(['ffmpeg','-v','error','-y','-i',str(movie),'-an','-filter_complex',filters,
             '-loop','0',str(preview)])
    return dict(contactStills=stills,gif=preview.name)


def validate(trace):
    rows=trace['rows']
    assert not trace['error'] and rows,trace['error']
    sampled=[r for r in rows if 'pixels' in r]
    assert sampled and all(r['lit']>100 for r in sampled),'Canvas sample was empty'
    assert all(b['t']>=a['t'] and b['frame']>a['frame'] for a,b in zip(rows,rows[1:]))
    actions=[e for e in trace['events'] if e['actor']=='player' and e['kind'] in ('bash','kick')]
    assert [(e['kind'],e['hit']) for e in actions]==[('bash',True),('kick',True),('bash',False)],actions
    keys=[k for k in trace['keys'] if k['down'] and k['letter'] in ('X','Z')]
    assert len(keys)==3 and all(-.009<=a['startedAt']-k['race']<.06 for k,a in zip(keys,actions)),(keys,actions)
    low=trace['mode']!='full'
    assert all(r['low']==low and r['reduced']==(trace['mode']=='reduced') for r in rows)
    seen={}
    for r in rows:
        if r['impact']:seen.setdefault(r['impact']['ms'],[]).append(r)
    assert len(seen)==2 and len(trace['cues'])==2,(len(seen),trace['cues'])
    contacts=[]
    for group,event,cue in zip(seen.values(),actions,trace['cues']):
        first=group[0];beat=first['impact'];kind=event['kind']
        assert beat['kind']==kind==cue['kind'] and beat['audible'] and beat['modelId']=='cafecito'
        age={'bash':.38,'kick':.19}[kind]
        assert abs(beat['raceTime']-event['startedAt']-age)<1e-6 and len(beat['point'])==3
        assert all(math.isfinite(v) for v in beat['point'])
        assert beat['region'] in (('upper arm near shoulder','nearest upper arm') if kind=='bash' else ('thigh','hip')),('Body contact required for this ride',kind,beat)
        assert beat.get('gapM',math.inf)<.04,('Visible limb missed its target',kind,beat.get('surface'),beat.get('gapM'))
        # Schedule the thump on the contact RAF. Also bound the interval
        # through the completed draw so a stalled render cannot pass on
        # oscillator scheduling alone.
        cue_delay=cue['wall']-beat['ms']
        draw_delay=first['wall']-cue['wall']
        assert abs(beat['ms']-first['raf'])<1 and -.1<=cue_delay<180 and -.1<=draw_delay<180, (kind,cue_delay,draw_delay)
        plateau=[first]
        for row in group[1:]:
            if row['impact']['heldFrames']!=len(plateau):break
            plateau.append(row)
        next_frame=next(r for r in group[len(plateau):] if r['t']>first['t']+1e-6)
        if low:
            assert beat['holdMs']==0 and all(r['impact']['heldFrames']==0 for r in group)
        else:
            assert beat['holdMs']==(28 if kind=='bash' else 43)
            assert 2<=len(plateau)<=(2 if kind=='bash' else 3),('Display too slow to observe the hold',kind,first['raf'],next_frame['raf'])
            assert len({r['pixels'] for r in plateau})==1 and plateau[-1]['impact']['heldFrames']>=1
            assert abs(plateau[-1]['impact']['firstHeldMs']-plateau[1]['raf'])<1e-5
            assert next_frame['impact']['resumedMs'] is not None
            if plateau[1]['raf']>=beat['ms']+beat['holdMs']:
                assert len(plateau)==2,('More than one guaranteed slow-frame repeat',kind)
            assert plateau[-1]['t']>first['t'] and plateau[-1]['s']>first['s']
            elapsed=(plateau[-1]['raf']-first['raf'])/1000
            assert abs(plateau[-1]['t']-first['t']-elapsed)<.020,('Race clock drifted through hold',elapsed,plateau)
        assert next_frame['pixels']!=first['pixels'],('Chase failed to resume',kind)
        contacts.append(dict(kind=kind,inputWallMs=keys[len(contacts)]['wall'],eventRaceTime=event['time'],
            actualTipOrFoot=beat['point'],surface=beat['surface'],region=beat['region'],speedMPH=first['speed'],surfaceDistanceM=beat['gapM'],
            contactRaceTime=beat['raceTime'],contactRafMs=beat['ms'],
            holdMs=beat['holdMs'],identicalFrames=len(plateau),resumedRafMs=next_frame['raf'],cueAfterFrameStartMs=cue_delay,frameReadAfterCueMs=draw_delay,
            raceAdvancedSeconds=plateau[-1]['t']-first['t'],metresThroughHold=plateau[-1]['s']-first['s']))
    # After an out-of-range input a moving chase must still present fresh frames.
    miss=actions[-1];around=[r for r in rows if miss['startedAt']+.32<=r['t']<=miss['startedAt']+.49]
    moving=[(a,b) for a,b in zip(around,around[1:]) if b['t']>a['t'] and b['s']>a['s']]
    if not moving:
        # At a slow display cadence the adjacent frames bracket expected contact.
        before=next((r for r in reversed(rows) if 'pixels' in r and r['t']<=miss['startedAt']+.38),None)
        after=next((r for r in rows if 'pixels' in r and r['t']>miss['startedAt']+.38),None)
        if before and after and after['t']-before['t']<=.30 and after['s']>before['s']:
            moving=[(before,after)]
    assert moving and all(a['pixels']!=b['pixels'] for a,b in moving),'Miss plateau or insufficient frames'
    elapsed=(rows[-1]['raf']-rows[0]['raf'])/1000
    assert abs(rows[-1]['t']-rows[0]['t']-elapsed)<.075,('Race clock drifted over clip',elapsed)
    wind=[r for r in rows if r.get('wind') and r['t']<actions[1]['time']]
    assert wind and all(r['wind']['rimAboveShoulderM']>=0 for r in wind),('Shoulder-high wind-up skipped',wind)
    return dict(contacts=contacts,windup=dict(frames=len(wind),firstRace=wind[0]['t'],lastRace=wind[-1]['t'],
        rimAboveShoulderM=wind[0]['wind']['rimAboveShoulderM']),miss=miss,missFrames=len(around),missInputWallMs=keys[-1]['wall'])


def wait(b, test, timeout=12000):
    return b.js("""new Promise((ok,no)=>{const end=performance.now()+"""+str(timeout)+""";
      function tick(){if("""+test+""")ok(true);else if(performance.now()>end)no(Error('Impact ride timeout'));
      else setTimeout(tick,8)}tick()})""")


def write_recording(browser, path, size):
    if size<4:raise ValueError('MediaRecorder produced an empty WebM')
    with path.open('wb') as output:
        for offset in range(0,size,24576):
            count=min(size-offset,24576)
            data=base64.b64decode(browser.js(f'impactRide.readChunk({offset},{count})'),validate=True)
            if len(data)!=count:raise ValueError(f'Missing recording bytes at offset {offset}')
            if offset==0 and data[:4]!=bytes.fromhex('1a45dfa3'):raise ValueError('Missing WebM EBML header')
            output.write(data)


def capture_run(b, root, mode):
    # Reset with the two shipped pit controls. Audio stays unlocked across runs.
    b.js("if(!document.querySelector('#pit').open)document.querySelector('#pause').click()")
    for setting,checked in [('reduced-motion',mode=='reduced'),('low-hit-effects',mode=='low')]:
        b.js(f"if(document.getElementById('{setting}').checked!=={json.dumps(checked)})document.getElementById('{setting}').click()")
    b.js("document.querySelector('#restart').click();"+DRIVE.replace('MODE',json.dumps(mode)))
    wait(b,'impactRide.done',18000)
    sample="(()=>{const s=rideTelemetry();return {wall:performance.now(),time:s.time,frame:s.frames,impact:s.lastImpact,ready:s.actionReady,prompt:document.querySelector('#reach-prompt').textContent}})()"
    before=b.js(sample)
    b.capture(root/f'impact-{mode}-hud.png')
    after=b.js(sample)
    trace=b.js('impactRide.trace')
    trace['hudSample']={'before':before,'after':after}
    trace_path=root/f'impact-{mode}-frames.json'
    trace_path.write_text(json.dumps(trace,separators=(',',':')))
    assert not trace['error'],trace['error']
    movie=root/f'impact-{mode}.webm'
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        raw=Path(tmp)/'master-and-reference.webm'
        write_recording(b,raw,trace['webmBytes'])
        command(['ffmpeg','-v','error','-y','-i',str(raw),'-map','0:v:0','-map','0:a:0','-c:v','copy',
                 '-af','pan=mono|c0=c0','-c:a','libopus','-b:a','128k',str(movie)])
        media=probe(movie)
        assert 4<=float(media['format']['duration'])<=9.7,media
        assert {s['codec_name'] for s in media['streams']}=={'vp8','opus'},media
        assert int(next(s for s in media['streams'] if s['codec_type']=='video')['nb_read_frames'])>=24,media
        result=dict(mode=mode,movie=movie.name,frames=trace_path.name,hud=f'impact-{mode}-hud.png',
                    decoded=media,failures=[])
        try:result.update(visual_evidence(movie,trace,media,root))
        except (AssertionError,ValueError) as exc:result['failures'].append('Frames: '+str(exc))
        try:result['audio']=audio_evidence(raw,movie,trace)
        except (AssertionError,ValueError) as exc:
            # Preserve both captured channels for independent audio diagnosis.
            raw.replace(root/f'impact-{mode}-reference.webm')
            result['failures'].append('Audio: '+str(exc))
    try:result.update(validate(trace))
    except (AssertionError,KeyError,StopIteration) as exc:
        result['failures'].append('Motion: '+(str(exc) or 'Missing or inconsistent captured frame'))
    return result


def impact_ride(b,root,requested=None):
    modes=('full','low','reduced')
    selected=tuple(requested or modes)
    if len(set(selected))!=len(selected) or any(m not in modes for m in selected):
        raise ValueError('Specify each impact mode once: full, low, reduced')
    report=root/'impact-ride.json'
    prior=json.loads(report.read_text()) if report.exists() and set(selected)!=set(modes) else []
    results={row['mode']:row for row in prior}
    root.mkdir(parents=True,exist_ok=True)
    hook=b.call('Page.addScriptToEvaluateOnNewDocument',source=AUDIO_TAP)['identifier']
    settings=None
    try:
        b.open(ROUTE,800,450)
        settings=b.js("['cape-canal.camera-motion','cape-canal.low-hit-effects'].map(k=>[k,localStorage.getItem(k)])")
        x,y=b.js("(()=>{const r=document.querySelector('#audio').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()")
        for event in ['mousePressed','mouseReleased']:
            b.call('Input.dispatchMouseEvent',type=event,x=x,y=y,button='left',clickCount=1)
        wait(b,"window.impactAudio?.ctx.state==='running'")
        # Warm ordinary scene streaming and the first two mounted contacts
        # before recording. All measured input still starts at a fresh grid.
        b.js("""(async()=>{
          if(!document.querySelector('#pit').open)document.querySelector('#pause').click();
          document.querySelector('#restart').click();
          const water=document.querySelector('#water');
          const key=(letter,down)=>water.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',
            {key:letter.toLowerCase(),code:'Key'+letter,bubbles:true,cancelable:true}));
          let gas=false,bash=false,kick=false,behind=false;
          const end=performance.now()+18000;
          while(performance.now()<end){
            await new Promise(requestAnimationFrame);
            const s=rideTelemetry(),gap=s.rivalS-s.s;
            if(!gas&&s.phase==='countdown'&&s.countdown<.75){key('W',true);gas=true}
            if(s.phase!=='racing')continue;
            if(!gas){key('W',true);gas=true}
            if(!bash&&s.time>=.65){key('Z',true);bash=true}
            if(gap< -3)behind=true;
            if(!kick&&behind&&gap>=-2.9&&s.time>2.65){key('X',true);kick=true}
            if(s.time>5.5)break;
          }
          for(const letter of ['W','Z','X'])key(letter,false);
        })()""")
        for mode in selected:
            row=results[mode]=capture_run(b,root,mode)
            ordered=[results[m] for m in modes if m in results]
            report.with_suffix('.tmp').write_text(json.dumps(ordered,indent=2)+'\n')
            report.with_suffix('.tmp').replace(report)
            print('Impact ride',mode,row.get('contacts') or row['failures'],flush=True)
        assert not b.errors,b.errors
        failures={m:row['failures'] for m,row in results.items() if row['failures']}
        assert not failures,failures
    finally:
        try:
            b.js("""if(window.impactRide&&!impactRide.done)impactRide.abort();
                 if(document.querySelector('#audio')?.getAttribute('aria-pressed')==='true')document.querySelector('#audio').click();
                 window.releaseImpactTap?.()""")
            if settings is not None:
                b.js("for(const [k,v] of "+json.dumps(settings)+"){if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v)}")
        finally:
            b.call('Page.removeScriptToEvaluateOnNewDocument',identifier=hook)
