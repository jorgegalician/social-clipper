(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const check = (ok, reason) => { if (!ok) throw Error(reason); };
  const report = (action, text) => window.webkit.messageHandlers.studio.postMessage({action, text});
  try {
    for (let i=0; i<100 && (busy || !d || activeV.readyState<2); i++) await wait(50);
    check(d && !busy && activeV.readyState>=2, 'load: '+$('#status').textContent);
    check(playhead===0 && activeV.currentTime===0, 'not at 0:00');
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
      $('#play').click();
      // Exclude decoder startup. The start phase separately bounds startup time.
      for (let i=0; i<100 && activeV.currentTime<.2; i++) await wait(10);
      check(activeV.currentTime>=.2 && activeV.currentTime<.6,'cadence startup');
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
        seekTo(t);
        for(let i=0;i<100 && activeV.seeking;i++) await wait(10);
        check(!activeV.seeking,'paused seek timed out');
        return ctx.getImageData(0,300,ctx.canvas.width,1).data;
      };
      const boundary=await sample(38/30);
      const middle=await sample(38.5/30);
      check(boundary.every((v,i)=>v===middle[i]),'paused seek decoded previous frame');
      await report('log','PASS exact paused frame pixels');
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
    function frame() { frames++; activeV.requestVideoFrameCallback(frame); }
    activeV.requestVideoFrameCallback(frame);
    const ctx = $('#footage').getContext('2d');
    const draw = ctx.drawImage.bind(ctx);
    ctx.drawImage = (...args) => { draw(...args); if (args[0]===activeV) draws++; };

    async function measure(name, tone, expected) {
      await report('meter','');
      frames = draws = 0;
      const start = performance.now();
      await wait(1000);
      const elapsed = (performance.now()-start)/1000;
      const t = playhead, fps = frames/elapsed, paints = draws/elapsed;
      const levels = await report('meter','');
      await report('log', name+' t='+t.toFixed(2)+' fps='+fps.toFixed(1)+' draws/s='+paints.toFixed(1)
        +' tone blocks (500/1000 Hz)='+levels.join('/'));
      check(Math.abs(t-expected)<0.35, name+': wrong playhead');
      if (tone===null) {
        check(!playing && activeV.paused && Math.max(...levels)<5, name+': still playing');
        return;
      }
      check(playing && !activeV.paused && Math.abs(t-activeV.currentTime)<0.12, name+': clock drift');
      check(fps>=22 && paints>=22, name+': video stalled or choppy');
      check(levels[tone]>=60 && levels[1-tone]<10, name+': missing or wrong audio');
    }

    toggle();
    await measure('start',0,1);
    toggle();
    await wait(250);
    await measure('pause',null,playhead);
    const resumeAt = playhead;
    toggle();
    await measure('resume',0,resumeAt+1);
    // Synthetic pointer events cannot acquire native capture. Keep all scrub handlers intact.
    const ruler = $('#tlRuler');
    ruler.setPointerCapture = () => {};
    const rect = $('#tlTrack').getBoundingClientRect();
    const drag = (type, seconds) => ruler.dispatchEvent(new PointerEvent(type, {
      pointerId: 1, clientX: rect.left + rect.width * seconds / 6
    }));
    drag('pointerdown', 1);
    for (let i=0; i<=20; i++) drag('pointermove', 1+i/8);
    drag('pointerup', 3.5);
    await wait(200);
    await measure('seek',1,4.7);
    seekTo(5.5);
    for (let i=0; i<80 && playhead>1; i++) await wait(20);
    check(playhead<0.5 && playing, 'loop did not return to start');
    await wait(200);
    await measure('loop',0,playhead+1);
    toggle();
    seekTo(0.5);
    await wait(150);
    await activeV.play();
    await measure('mediaKey',0,1.5);
    activeV.pause();
    await wait(100);
    check(!playing && $('#play').textContent==='▶', 'mediaKey pause did not sync');
    if (phase==='edit') await verifyEditor(check, wait, report);
    await report('pass','');
  } catch (e) { await report('fail',String(e)+" "+e.stack); }
})();
