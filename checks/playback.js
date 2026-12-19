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
      for (let i=0; i<100 && (activeV.currentTime<.2 || (pictureTime??0)<=0); i++) await wait(10);
      check(activeV.currentTime>=.2 && activeV.currentTime<.8,'cadence startup');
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
    let frames = 0, draws = 0, firstFrame;
    function frame() { if(!frames)firstFrame=performance.now(); frames++; activeV.requestVideoFrameCallback(frame); }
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
        +(frames?' first frame ms='+Math.round(firstFrame-start):'')+' tone blocks (500/1000 Hz)='+levels[0]+'/'+levels[1]+' clicks='+levels[2]+' dropouts='+levels[3]+' distorted='+levels[4]);
      // A slow start can coincide with a missing tone. Report both failures.
      const failures=[];
      if(!(Math.abs(t-expected)<0.35))failures.push(name+': wrong playhead');
      if (tone===null) {
        check(!failures.length,failures.join(', '));
        check(!playing && activeV.paused && Math.max(levels[0],levels[1])<5, name+': still playing');
        return;
      }
      if(!(playing && !activeV.paused && Math.abs(t-activeV.currentTime)<0.12))failures.push(name+': clock drift');
      if(!(fps>=22 && paints>=22))failures.push(name+': video stalled or choppy');
      if(!(levels[tone]>=60 && levels[1-tone]<10))failures.push(name+': missing or wrong audio');
      if(levels[2]>0)failures.push(name+': audio pops/clicks ('+levels[2]+')');
      if(levels[3]>0)failures.push(name+': audio dropouts ('+levels[3]+')');
      if(levels[4]>1)failures.push(name+': audio distortion ('+levels[4]+' blocks)');
      check(!failures.length,failures.join(', '));
    }

    toggle();
    const start0 = performance.now();
    for (let i=0; i<60 && (activeV.currentTime<0.05 || (pictureTime??0)<=0); i++) await wait(10);
    const startupMs = Math.round(performance.now()-start0);
    await report('log', 'startup ms='+startupMs);
    check(startupMs<600 && activeV.currentTime>=0.05, 'start: slow startup '+startupMs+' ms');
    await measure('start',0,activeV.currentTime+1);
    toggle();
    await wait(350);
    await measure('pause',null,playhead);
    const resumeAt = playhead;
    toggle();
    for (let i=0; i<40 && activeV.currentTime<=resumeAt+0.02; i++) await wait(10);
    await measure('resume',0,activeV.currentTime+1);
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
    for (let i=0; i<60 && (activeV.seeking || activeV.currentTime<3.55 || (pictureTime??0)<3.5); i++) await wait(10);
    await measure('seek',1,activeV.currentTime+1);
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
