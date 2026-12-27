(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const check = (ok, reason) => { if (!ok) throw Error(reason); };
  const report = (action, text) => window.webkit.messageHandlers.studio.postMessage({action, text});
  // Name outside interference in a failure. None of these notes can turn a failure into a pass.
  const outside = [], startDelay = Number(await report('latency','')) || 0;
  const noteHidden = () => { if (document.hidden) outside.push('the test window was hidden'); };
  document.addEventListener('visibilitychange', noteHidden);
  // Taking out an AirPod or pressing a media key reaches the page here and would pause the test.
  for (const command of ['play','pause'])
    navigator.mediaSession?.setActionHandler(command, () => {
      outside.push('macOS sent '+command);
      report('log','NOTE: ignored a '+command+' command from macOS');
    });
  try {
    for (let i=0; i<100 && (busy || !d || activeV.readyState<2); i++) await wait(50);
    check(d && !busy && activeV.readyState>=2, 'load: '+$('#status').textContent);
    check(playhead===0 && activeV.currentTime===0, 'not at 0:00');
    const getAudioLatency = async () => Number(await report('latency','')) || 0;
    for (let i=0; i<100 && !sound; i++) await wait(20);
    check(sound && Math.abs(sound.duration-clipDur())<.03, 'preview sound not loaded into memory');
    const audioLatency = await getAudioLatency();
    const phase = await report('phase','');
    if (phase==='cadence' || phase==='early' || phase==='flash') {
      if (phase==='early') shots[1][0]=36;
      if (phase==='flash') shots[1][0]=59;
      const ctx=$('#footage').getContext('2d');
      const draw=ctx.drawImage.bind(ctx);
      let flashes=0, left=0, right=0, latestRow=null;
      // Inspect every draw, even if a second paint arrives before our next
      // animation callback. Only the premature incoming crop is flat grey.
      ctx.drawImage=(...args)=>{
        draw(...args);
        const row=ctx.getImageData(0,300,ctx.canvas.width,1).data;
        latestRow=row;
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
      const sliceRow = r => r.subarray(200*4, 300*4);
      let lastRow = latestRow;
      let last = lastRow ? sliceRow(lastRow) : ctx.getImageData(200,300,100,1).data;
      let changed=0, longest=0;
      const start=performance.now();
      let previous=start, lastRaf=start, maxRafGap=0, longestInfo='';
      while (performance.now()-start < 3400) {
        await new Promise(requestAnimationFrame);
        const now=performance.now();
        maxRafGap=Math.max(maxRafGap,now-lastRaf);
        lastRaf=now;
        // The travelling wave changes every frame. Repainting a held panel
        // still counts as a draw in the throughput check below. Reuse the
        // row read during drawImage to avoid redundant 60 Hz GPU readbacks.
        if (latestRow && latestRow !== lastRow) {
          lastRow = latestRow;
          const pixels = sliceRow(lastRow);
          if (pixels.some((v,i)=>Math.abs(v-last[i])>=8)) {
            const hold=now-previous;
            if (hold>longest) {
              longest=hold;
              longestInfo='at +'+Math.round(now-start)+'ms curT='+activeV.currentTime.toFixed(3)+' picT='+(pictureTime==null?'null':pictureTime.toFixed(3));
            }
            previous=now;
            changed++;
            last=pixels;
          }
        }
      }
      const tailHold=performance.now()-previous;
      if (tailHold>longest) {
        longest=tailHold;
        longestInfo='tail at +'+Math.round(performance.now()-start)+'ms curT='+activeV.currentTime.toFixed(3)+' picT='+(pictureTime==null?'null':pictureTime.toFixed(3));
      }
      pausePlayer();
      await report('log','Visible changes '+changed+', longest hold '+Math.round(longest)+' ms (maxRafGap='+Math.round(maxRafGap)+' ms, '+longestInfo+'), flashes '+flashes);
      const failures=[];
      if(!(longest<125 && changed>=75))failures.push('held speaker panel');
      if(!(left>0 && right>0))failures.push('missing speaker transition');
      if(flashes!==0)failures.push('premature crop flash: '+flashes+' draws');
      check(!failures.length,failures.join(', '));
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
    if (phase==='quit') {
      // Hold the autosave timer so only the quit path can write this edit.
      const real=window.setTimeout;
      window.setTimeout=(f,ms)=>real(f,ms===250?60000:ms);
      groups[0].text='Saved on quit';scheduleSave();
      check(saveTimer,'no pending edit');
      await report('quit','');
      return;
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
    let presented = -1, presentedAt = 0, gaps = [];
    function frame(_, metadata) {
      frames++;
      if (!activeV.seeking) {
        presented = metadata.mediaTime;
        presentedAt = performance.now();
        const heard = soundTime();
        if (heard!==null) {
          const gap = heard-presented;
          gaps.push(gap-clipDur()*Math.round(gap/clipDur()));
        }
      }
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
      const latency = await getAudioLatency();
      const command = performance.now();
      presented = -1;
      presentedAt = 0;
      if (action) action();
      let startup = 0, settleMs = 0;
      if (tone!==null) {
        const budget = (name==='seek' ? 700 : 500) + latency;
        const deadline = command + budget;
        while (presented<=from && performance.now()<deadline) await wait(5);
        startup = presented > from ? Math.max(0, presentedAt - command) : performance.now() - command;
        check(presented>from && presentedAt<=deadline,
          name+': slow start (startup='+Math.round(startup)+' ms, budget='+budget+' ms, presented='+presented.toFixed(3)+', from='+from.toFixed(3)+', currentTime='+activeV.currentTime.toFixed(3)+', paused='+activeV.paused+', seeking='+activeV.seeking+')');
        // Video can present on resume (~40 ms) well before CoreAudio/ScreenCaptureKit
        // delivers the first audio buffer (~250 ms). Wait up to 180 ms from command
        // so all resume audio (including its fade-in) is still captured without
        // losing a quarter of the 1 s audio window to startup silence.
        const extra = Math.max(0, 180 - (performance.now() - command));
        if (extra > 0) {
          const settleStart = performance.now();
          await wait(extra);
          settleMs = performance.now() - settleStart;
        }
      }
      await report('meter','');
      frames = draws = 0; gaps = [];
      const start = performance.now();
      await wait(1000);
      const elapsed = (performance.now()-start)/1000;
      const t = playhead, mediaTime = activeV.currentTime, isPlaying = playing, isPaused = activeV.paused;
      const fps = frames/elapsed, paints = draws/elapsed;
      const levels = await report('meter','');
      const settled = gaps.slice(-10).sort((a,b)=>a-b), sync = settled.length ? settled[settled.length>>1] : null;
      await report('log', name+' sync='+(sync===null ? 'none' : Math.round(sync*1000)+' ms')+' t='+t.toFixed(2)+' startup='+Math.round(startup)+' ms fps='+fps.toFixed(1)+' draws/s='+paints.toFixed(1)
        +' tone blocks (500/1000 Hz)='+levels[0]+'/'+levels[1]+' clicks='+levels[2]+' dropouts='+levels[3]+' distorted='+levels[4]);
      const expected = tone===null ? from : from + settleMs/1000 + elapsed;
      const failures=[];
      if(!(t > expected - 0.35 && t < expected + 0.35 + (tone===null ? 0 : latency/1000)))failures.push(name+': wrong playhead');
      if (tone===null) {
        check(!failures.length,failures.join(', '));
        check(!isPlaying && isPaused && Math.max(levels[0],levels[1])<5, name+': still playing');
        return;
      }
      if(!(isPlaying && !isPaused && Math.abs(t-mediaTime)<0.12))failures.push(name+': clock drift (playhead='+t.toFixed(3)+', mediaTime='+mediaTime.toFixed(3)+')');
      if(!(sync!==null && Math.abs(sync)<.06))failures.push(name+': picture out of sync with sound ('+sync+' s)');
      if(!(fps>=25 && paints>=25))failures.push(name+': video stalled or choppy');
      if(!(levels[tone]>=60 && levels[1-tone]<10))failures.push(name+': missing or wrong audio');
      if(levels[2]>0)failures.push(name+': audio pops/clicks ('+levels[2]+')');
      if(levels[3]>0)failures.push(name+': audio dropouts ('+levels[3]+')');
      if(levels[4]>1)failures.push(name+': audio distortion ('+levels[4]+' blocks)');
      check(!failures.length,failures.join(', '));
    }

    await measure('start',0,0,toggle);
    toggle();
    await wait(250 + await getAudioLatency());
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
    const marker = () => ($('#tlPlayhead').getBoundingClientRect().left-rect.left)*6/rect.width;
    for(const [target,hold,tone] of [[1.2,100,0],[3.5,0,1]]){
      const clickLatency = await getAudioLatency();
      // The old picture is split or red. The destination is solid red or blue.
      // Check the rendered preview itself, independent of the playhead and video clock.
      const preview = $('#footage'), oldDraw = ctx.drawImage;
      let pictureMs = -1, pressed = Infinity;
      ctx.drawImage = (...args) => {
        oldDraw(...args);
        if(!Number.isFinite(pressed) || pictureMs>=0 || args[0]!==activeV || activeV.seeking ||
           Math.abs(activeV.currentTime-target)>.45)return;
        const row=ctx.getImageData(0,preview.height*(tone===0 ? .65 : .25),preview.width,1).data;
        let matches=0;
        for(let i=0;i<row.length;i+=4)if(row[i+tone*2]>180 && row[i+2-tone*2]<80)matches++;
        if(matches>preview.width*.72)pictureMs=Math.round(performance.now()-pressed);
      };
      await report('meter','');
      pressed=performance.now();
      drag('pointerdown', target);
      // A real click spans several animation ticks. The old media clock must
      // not pull the visible marker back before the user releases the mouse.
      if(hold)await wait(hold);
      const held = marker();
      const clickCmd = performance.now();
      presented = -1;
      presentedAt = 0;
      drag('pointerup', target);
      check(Math.abs(held-target)<.02 && Math.abs(playhead-target)<.02,
        'rulerClick: lost click target '+target+'s (marker='+held.toFixed(3)+', release='+playhead.toFixed(3)+')');
      const clickBudget = 700 + clickLatency;
      const clickDeadline = clickCmd + clickBudget;
      while (!(presented>target && presented<target+1.3) && performance.now()<clickDeadline) await wait(5);
      const clickStartup = presented>target && presented<target+1.3 ? Math.max(0, presentedAt - clickCmd) : performance.now() - clickCmd;
      check(presented>target && presented<target+1.3 && presentedAt<=clickDeadline,
        'rulerClick: slow start (startup='+Math.round(clickStartup)+' ms, budget='+clickBudget+' ms, presented='+presented.toFixed(3)+')');
      let audioMs=-1;
      while(performance.now()<pressed+700+clickLatency){
        audioMs=(await report('onsets',''))[tone];
        if(audioMs>=0 && pictureMs>=0)break;
        await wait(10)
      }
      ctx.drawImage=oldDraw;
      const motionMs=Math.round(clickStartup+clickCmd-pressed);
      const response='hold='+hold+' ms preview='+pictureMs+' ms motion='+motionMs+' ms audio='+audioMs+' ms device='+clickLatency+' ms';
      await report('log','rulerClick '+response);
      check(pictureMs>=0 && pictureMs<=100 && motionMs<=180+clickLatency && audioMs>=0 && audioMs<=100,
        'rulerClick: delayed response '+response);
      const transition = await report('meter','');
      await report('log','rulerClick hold='+hold+' ms transition startup='+Math.round(clickStartup)+' ms clicks='+transition[2]);
      check(transition[2]===0,'rulerClick: audio pops/clicks during click-seek ('+transition[2]+')');
      await measure('rulerClick',tone,playhead);
      check(Math.abs(marker()-activeV.currentTime)<.12,'rulerClick: visible marker out of sync');
    }
    // One stray sample at the start or end of a fade pops only on some clicks.
    await report('meter','');
    for (let k=0; k<60; k++) {
      playFrom(k%2 ? .3+(k%9)*.1003 : 3.3+(k%7)*.1007);
      await wait(50+(k*37)%60);
    }
    const rapid = await report('meter','');
    await report('log','rapid clicks pops='+rapid[2]);
    check(rapid[0]+rapid[1]>200, 'rapidClicks: missing audio');
    check(rapid[2]===0, 'rapidClicks: audio pops ('+rapid[2]+')');
    // WebKit can jump 100-230 ms by itself on resume. Force that offset both ways.
    for (const jump of [.23,-.23]) {
      playFrom(1);
      await wait(700 + await getAudioLatency());
      voice.from += jump;
      await wait(700);
      gaps = [];
      await wait(400);
      const middle = gaps.sort((a,b)=>a-b)[gaps.length>>1];
      await report('log','forced offset '+jump*1000+' ms, after 700 ms: '+Math.round(middle*1000)+' ms');
      check(gaps.length>5 && Math.abs(middle)<.06, 'resync: picture still off by '+middle+' s');
    }
    seekTo(5.5);
    for (let i=0; i<80 && playhead>1; i++) await wait(20);
    check(playhead<0.5 && playing, 'loop did not return to start');
    const loopLatency = await getAudioLatency();
    const loopWrap = performance.now();
    const loopDeadline = loopWrap + 1000 + loopLatency;
    while ((!(presented > 0.05 && presented < 1 && Math.abs(playhead - presented) < 0.15) || performance.now() - loopWrap < 200 + loopLatency) && performance.now() < loopDeadline) {
      await wait(10);
    }
    check(presented > 0.05 && presented < 1 && Math.abs(playhead - presented) < 0.15,
      'loop did not resume playback (presented='+presented.toFixed(3)+', playhead='+playhead.toFixed(3)+')');
    await measure('loop',0,playhead);
    toggle();
    seekTo(0.5);
    await wait(150 + await getAudioLatency());
    await measure('mediaKey',0,.5,()=>activeV.play());
    activeV.pause();
    await wait(100);
    check(!playing && $('#play').dataset.icon==='play', 'mediaKey pause did not sync');
    if (phase==='edit') await verifyEditor(check, wait, report);
    await report('pass','');
  } catch (e) {
    const endDelay = Number(await report('latency','')) || 0;
    if (endDelay!==startDelay) outside.push('the output delay changed from '+startDelay+' to '+endDelay+' ms');
    await report('fail',String(e)+" "+e.stack+(outside.length ? "\nOUTSIDE INTERFERENCE: "+[...new Set(outside)].join(', ') : ''));
  }
})();
