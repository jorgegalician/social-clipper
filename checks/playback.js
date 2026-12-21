(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const check = (ok, reason) => { if (!ok) throw Error(reason); };
  const report = (action, text) => window.webkit.messageHandlers.studio.postMessage({action, text});
  try {
    for (let i=0; i<100 && (busy || !d || activeV.readyState<2); i++) await wait(50);
    check(d && !busy && activeV.readyState>=2, 'load: '+$('#status').textContent);
    check(playhead===0 && activeV.currentTime===0, 'not at 0:00');
    const audioLatency = Number(await report('latency','')) || 0;
    const phase = await report('phase','');
    if (phase==='cadence' || phase==='early' || phase==='flash') {
      if (phase==='early') shots[1][0]=36;
      if (phase==='flash') shots[1][0]=59;
      const ctx=$('#footage').getContext('2d');
      const draw=ctx.drawImage.bind(ctx);
      let flashes=0, left=0, right=0;
      // Inspect every draw, even if a second paint arrives before our next
      // animation callback. Only the premature incoming crop is flat grey.
      ctx.drawImage=(...args)=>{
        draw(...args);
        const row=ctx.getImageData(0,300,ctx.canvas.width,1).data;
        let low=255, high=0;
        for(let i=0;i<row.length;i+=4){
          low=Math.min(low,row[i]);
          high=Math.max(high,row[i]);
        }
        if(high-low<20) flashes++;
        if(args[1]<activeV.videoWidth/2) left++; else right++;
      };
      // WebKit can advance currentTime ahead of the first displayed frame.
      // Begin the continuous-motion sample on the picture itself.
      let ready = false;
      function warmup(_, metadata) {
        ready = metadata.mediaTime>=.2;
        if(!ready) activeV.requestVideoFrameCallback(warmup);
      }
      activeV.requestVideoFrameCallback(warmup);
      $('#play').click();
      for (let i=0; i<100 + Math.ceil(audioLatency/10) && !ready; i++) await wait(10);
      check(ready && activeV.currentTime < .6 + audioLatency/1000,'cadence startup');
      let last=ctx.getImageData(200,300,100,1).data, changed=0, longest=0;
      const start=performance.now();
      let previous=start;
      while (performance.now()-start < 3400) {
        await new Promise(requestAnimationFrame);
        // The travelling wave changes every frame. Repainting a held panel
        // still counts as a draw in the throughput check below.
        const pixels=ctx.getImageData(200,300,100,1).data;
        const now=performance.now();
        if (pixels.some((v,i)=>Math.abs(v-last[i])>=8)) {
          longest=Math.max(longest,now-previous);
          previous=now;
          changed++;
        }
        last=pixels;
      }
      longest=Math.max(longest,performance.now()-previous);
      pausePlayer();
      await report('log','Visible changes '+changed+', longest hold '+Math.round(longest)+' ms');
      check(longest<125 && changed>=75,'held speaker panel');
      check(left>0 && right>0,'missing speaker transition');
      check(flashes===0,'premature crop flash: '+flashes+' draws');
      await report('log','PASS live cut without a stale frame');
      // Compare an exact paused seek against the same sample well inside
      // its interval. The moving wave distinguishes adjacent video frames.
      const sample=async t=>{
        // WebKit can clear seeking before dispatching seeked. The editor
        // redraws the paused canvas in its seeked handler.
        let painted=false;
        const onSeeked=()=>{painted=true};
        activeV.addEventListener('seeked',onSeeked,{once:true});
        seekTo(t);
        for(let i=0;i<100 && (!painted || activeV.seeking);i++) await wait(10);
        activeV.removeEventListener('seeked',onSeeked);
        check(painted && !activeV.seeking,'paused seek timed out');
        return ctx.getImageData(0,300,ctx.canvas.width,1).data;
      };
      const boundary=await sample(38/30);
      const middle=await sample(38.5/30);
      check(boundary.every((v,i)=>v===middle[i]),'paused seek decoded previous frame');
      await report('log','PASS exact paused frame pixels');
      return report('pass','');
    }
    if (phase==='group' || phase==='group-restore') {
      await verifyGroup(check,wait,phase==='group-restore');
      await report('log','PASS '+phase+' camera change, guest pixels and cut positions');
      return report('pass','');
    }
    if (phase==='crop') {
      checkShot(check,'left');
      return report('pass','');
    }
    if (phase==='restore') {
      await verifyRestored(check, wait, report);
      return report('pass','');
    }
    const toggle = () => $('#play').click();
    let frames = 0, draws = 0;
    let presented = -1;
    function frame(_, metadata) {
      frames++;
      if (!activeV.seeking) presented = metadata.mediaTime;
      activeV.requestVideoFrameCallback(frame);
    }
    activeV.requestVideoFrameCallback(frame);
    const ctx = $('#footage').getContext('2d');
    const draw = ctx.drawImage.bind(ctx);
    ctx.drawImage = (...args) => { draw(...args); if (args[0]===activeV) draws++; };

    async function measure(name, tone, from, action) {
      // A seek can update currentTime before the old picture disappears.
      // Keep the ruler's existing 200 ms seek allowance, then give playback
      // the same startup budget as play/resume. Count a full second after it.
      const command = performance.now();
      presented = -1;
      if (action) action();
      if (tone!==null) {
        const deadline = command + (name==='seek' ? 700 : 500) + audioLatency;
        while (presented<=from && performance.now()<deadline) await wait(5);
        check(presented>from && performance.now()<deadline,name+': slow start');
      }
      const startup = performance.now()-command;
      await report('meter','');
      frames = draws = 0;
      const start = performance.now();
      await wait(1000);
      const elapsed = (performance.now()-start)/1000;
      const t = playhead, fps = frames/elapsed, paints = draws/elapsed;
      const levels = await report('meter','');
      await report('log', name+' t='+t.toFixed(2)+' startup='+Math.round(startup)+' ms fps='+fps.toFixed(1)+' draws/s='+paints.toFixed(1)
        +' tone blocks (500/1000 Hz)='+levels[0]+'/'+levels[1]+' clicks='+levels[2]+' dropouts='+levels[3]+' distorted='+levels[4]);
      const expected = tone===null ? from : from+elapsed;
      const failures=[];
      if(!(t > expected - 0.35 && t < expected + 0.35 + (tone===null ? 0 : audioLatency/1000)))failures.push(name+': wrong playhead');
      if (tone===null) {
        check(!failures.length,failures.join(', '));
        check(!playing && activeV.paused && Math.max(levels[0],levels[1])<5, name+': still playing');
        return;
      }
      if(!(playing && !activeV.paused && Math.abs(t-activeV.currentTime)<0.12))failures.push(name+': clock drift');
      if(!(fps>=25 && paints>=25))failures.push(name+': video stalled or choppy');
      if(!(levels[tone]>=60 && levels[1-tone]<10))failures.push(name+': missing or wrong audio');
      if(levels[2]>0)failures.push(name+': audio pops/clicks ('+levels[2]+')');
      if(levels[3]>0)failures.push(name+': audio dropouts ('+levels[3]+')');
      if(levels[4]>1)failures.push(name+': audio distortion ('+levels[4]+' blocks)');
      check(!failures.length,failures.join(', '));
    }

    await measure('start',0,0,toggle);
    toggle();
    await wait(250 + audioLatency);
    await measure('pause',null,playhead);
    await measure('resume',0,playhead,toggle);
    // Synthetic pointer events cannot acquire native capture. Keep all scrub handlers intact.
    const ruler = $('#tlRuler');
    ruler.setPointerCapture = () => {};
    const rect = $('#tlTrack').getBoundingClientRect();
    const drag = (type, seconds) => ruler.dispatchEvent(new PointerEvent(type, {
      pointerId: 1, clientX: rect.left + rect.width * seconds / 6
    }));
    drag('pointerdown', 1);
    for (let i=0; i<=20; i++) drag('pointermove', 1+i/8);
    await measure('seek',1,3.5,()=>drag('pointerup', 3.5));
    // Click-seek on the ruler while playing must stay in the live session without popping.
    await report('meter','');
    const clickCmd = performance.now();
    presented = -1;
    drag('pointerdown', 1.2);
    drag('pointerup', 1.2);
    const clickDeadline = clickCmd + 500 + audioLatency;
    while (!(presented>1.2 && presented<2.5) && performance.now()<clickDeadline) await wait(5);
    check(presented>1.2 && presented<2.5 && performance.now()<clickDeadline,'rulerClick: slow start');
    const clickStartup = performance.now() - clickCmd;
    const transition = await report('meter','');
    await report('log','rulerClick transition startup='+Math.round(clickStartup)+' ms clicks='+transition[2]);
    check(transition[2]===0,'rulerClick: audio pops/clicks during click-seek ('+transition[2]+')');
    await measure('rulerClick',0,playhead);
    seekTo(5.5);
    for (let i=0; i<80 && playhead>1; i++) await wait(20);
    check(playhead<0.5 && playing, 'loop did not return to start');
    await wait(200 + audioLatency);
    await measure('loop',0,playhead);
    toggle();
    seekTo(0.5);
    await wait(150 + audioLatency);
    await measure('mediaKey',0,.5,()=>activeV.play());
    activeV.pause();
    await wait(100);
    check(!playing && $('#play').dataset.icon==='play', 'mediaKey pause did not sync');
    if (phase==='edit') await verifyEditor(check, wait, report);
    await report('pass','');
  } catch (e) { await report('fail',String(e)+" "+e.stack); }
})();
