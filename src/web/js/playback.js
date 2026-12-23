function clipDur(){return d?d.frames/d.fps:0}
function seekVideo(t){
 // WebKit can truncate a fractional boundary (e.g. 350/30) into the
 // previous sample. Seek just inside it without changing the edit position.
 const frame=Math.floor(t*d.fps+1e-6);
 const target=Math.ceil(t*1e6)/1e6;
 const now=activeV.currentTime;
 if(Math.abs(now-target)<=.01&&Math.floor(now*d.fps+1e-6)===frame&&
    Math.floor(now*30+1e-6)===Math.floor(target*30+1e-6))return false;
 activeV.currentTime=target;
 return true
}
function scrubVideoTo(t){
 if(!d||!activeV)return;
 if(activeV.seeking){pendingSeekT=t;return}
 pendingSeekT=null;
 seekVideo(t)
}
function onVideoSeeked(){
 if(!d)return;
 if(!playing&&pendingSeekT!==null){
  const nextT=pendingSeekT;pendingSeekT=null;
  if(seekVideo(nextT))return
 }
 if(!playing)redraw(true)
}
// The playback clock can cross a cut while the previous picture is still
// visible. Use the presented picture's timestamp for both crop and draw.
let pictureTime=null,pictureId=null,volTimer=0,playPending=0,lastRafAt=0,fallbackTimer=0;
function stopVolumeFade(){if(volTimer){clearTimeout(volTimer);volTimer=0}}
function fadeIn(seq){
 const from=activeV.volume,start=performance.now();
 let step=0;
 function raiseVolume(){
  volTimer=0;
  if(seq!==playSeq||!playing)return;
  const p=Math.min(1,Math.max((performance.now()-start)/40,++step/10));
  activeV.volume=from+(1-from)*p*p;
  if(p<1)volTimer=setTimeout(raiseVolume,4)
 }
 volTimer=setTimeout(raiseVolume,4)
}
function waitSeekReady(seq){
 if(!activeV||!activeV.seeking)return Promise.resolve();
 return new Promise(resolve=>{
  let done=false;
  const finish=()=>{
   if(done)return;done=true;
   clearTimeout(timer);
   activeV.removeEventListener?.('seeked',finish);
   resolve()
  };
  const timer=setTimeout(finish,180);
  activeV.addEventListener?.('seeked',finish,{once:true});
  if(!activeV.seeking||seq!==playSeq)finish()
 })
}
// WebKit's video element takes about 300 ms to restart its own sound after a seek.
// Play the clip's sound from memory instead. It starts at once and leads the picture.
const soundRate=48000,maxSoundSeconds=20*60,soundFade=.008,soundLead=.01,pictureLead=20;
// The audio thread renders ahead in blocks. soundLead keeps fades from being
// scheduled in the past, where they would start partway through.
let soundCtx=null,sound=null,voice=null,soundIdle=0,soundDelay=0;
async function measureSoundDelay(){
 try{soundDelay=Math.max(0,Number(await send('soundDelay'))||0)/1000}catch(_){}
}
async function loadSound(path){
 stopSound();sound=null;
 if(typeof AudioContext==='undefined'||clipDur()>maxSoundSeconds)return;
 const clip=d;
 try{
  soundCtx??=new AudioContext({sampleRate:soundRate,latencyHint:'interactive'});
  const pcm=new Int16Array(await (await fetch('previewsound://local'+path)).arrayBuffer());
  if(d!==clip||pcm.length<2)return;
  const frames=pcm.length>>1,buffer=soundCtx.createBuffer(2,frames,soundRate);
  for(let c=0;c<2;c++){
   const out=buffer.getChannelData(c);
   for(let i=0,j=c;i<frames;i++,j+=2)out[i]=pcm[j]/32768
  }
  await measureSoundDelay();
  if(d===clip)sound=buffer
 }catch(e){console.warn('Preview sound: '+e)} // The video element still has the sound.
}
function stopSound(){
 if(!voice)return;
 const {source,out}=voice,end=soundCtx.currentTime+soundLead;
 voice=null;
 out.gain.setValueAtTime(1,end);
 out.gain.linearRampToValueAtTime(0,end+soundFade);
 source.stop(end+soundFade+.005);
 activeV.playbackRate=1;
 clearTimeout(soundIdle);
 soundIdle=setTimeout(()=>{if(!voice)soundCtx.suspend()},30000)
}
function startSound(from,until){
 stopSound();
 if(!sound)return;
 clearTimeout(soundIdle);
 if(soundCtx.state!=='running')soundCtx.resume();
 const source=soundCtx.createBufferSource(),gain=soundCtx.createGain(),out=soundCtx.createGain(),at=soundCtx.currentTime+soundLead;
 source.buffer=sound;
 source.loop=until===null;
 source.loopEnd=Math.min(sound.duration,clipDur());
 source.connect(gain).connect(out).connect(soundCtx.destination);
 gain.gain.value=0; // Otherwise the first sample can slip out at full volume.
 gain.gain.setValueAtTime(0,at);
 gain.gain.linearRampToValueAtTime(1,at+soundFade);
 source.start(at,from);
 if(until!==null)source.stop(at+until-from);
 voice={source,out,at,from,length:source.loopEnd,loops:source.loop,began:performance.now()};
 measureSoundDelay()
}
// The position being heard now, or null while the video element supplies the sound.
function soundTime(){
 if(!voice)return null;
 const t=voice.from+Math.max(0,soundCtx.currentTime-voice.at-soundDelay);
 return voice.loops?t%voice.length:Math.min(t,voice.length)
}
function mediaClock(){return soundTime()??activeV.currentTime}
// Nudge the picture's speed until it matches the sound. This is only smooth
// while the video element's own audio track is off.
function followSound(shown){
 if(!voice||activeV.seeking||activeV.paused)return;
 let gap=soundTime()-shown;
 if(voice.loops)gap-=voice.length*Math.round(gap/voice.length);
 const settled=Math.abs(gap)<(activeV.playbackRate===1?.045:.015);
 // WebKit sometimes jumps 100-230 ms on resume, so correct within about half a second.
 const rate=settled?1:Math.max(.5,Math.min(2,Math.round(10+gap*50+Math.sign(gap)*.5)/10));
 if(activeV.playbackRate!==rate)activeV.playbackRate=rate
}
function stopTicks(){
 cancelAnimationFrame(rafId);rafId=0;
 clearTimeout(fallbackTimer);fallbackTimer=0;
 stopVolumeFade();
 if(pictureId!==null)activeV.cancelVideoFrameCallback(pictureId);
 pictureId=null;pictureTime=null
}
function trackPicture(seq){
 if(!activeV.requestVideoFrameCallback)return;
 pictureId=activeV.requestVideoFrameCallback((_,frame)=>{
  if(seq!==playSeq||!playing)return;
  pictureTime=frame.mediaTime;
  followSound(pictureTime);
  if(!fallbackTimer&&performance.now()-lastRafAt>40){
   fallbackTimer=setTimeout(()=>{fallbackTimer=0;if(seq===playSeq)advancePlayhead()},0)
  }
  trackPicture(seq)
 })
}
function pausePlayer(atTime=null){
 const wasPlaying=playing,heard=soundTime();
 playSeq++;
 playPending=0;
 stopTicks();
 playing=false;previewEnd=null;
 stopSound();
 activeV.pause();
 if(atTime!==null&&d){
  playhead=Math.max(0,Math.min(clipDur(),atTime));
  scrubVideoTo(playhead)
 }else if(wasPlaying&&d){
  // A pause between animation ticks must not seek back on the next play.
  playhead=Math.min(clipDur(),heard??activeV.currentTime);
  if(Math.abs(playhead-activeV.currentTime)<.07)playhead=Math.min(clipDur(),activeV.currentTime);
  else scrubVideoTo(playhead)
 }
 iconPlay(false);
 syncUI()
}
function seekTo(t){
 if(!d)return;
 const dur=clipDur();
 playhead=Math.max(0,Math.min(dur,t));
 previewEnd=null;
 if(playing){playFrom(playhead)}
 else{scrubVideoTo(playhead);syncUI()}
}
function syncUI(){
 if(!d)return;
 const dur=clipDur();
 $('#clock').textContent=fmt(playhead)+' / '+fmt(dur);
 if(!$('#lines').hidden){
  const line=groups.findIndex(g=>playhead>=g.start&&playhead<g.end);
  if(line!==shownLine){
   $('#lines').children[shownLine]?.classList.remove('active');
   $('#lines').children[line]?.classList.add('active');
   shownLine=line
  }
 }
 redraw()
}
let rulerSeeking=false;
function advancePlayhead(){
 if(!playing||!d)return false;
 // Until release the ruler owns the playhead. The video still has its old time.
 if(rulerSeeking)return true;
 // If the output stalls, continue with the video element's own sound.
 if(voice&&soundCtx.state!=='running'&&performance.now()-voice.began>1000){
  sound=null;playFrom(activeV.currentTime,previewEnd);return false
 }
 const dur=clipDur();
 playhead=Math.min(dur,mediaClock());
 if(previewEnd!==null&&playhead>=previewEnd){pausePlayer(previewEnd);return false}
 if(activeV.paused){pausePlayer(playhead);return false}
 syncUI();
 return true
}
function tick(){
 lastRafAt=performance.now();
 if(!advancePlayhead())return;
 rafId=requestAnimationFrame(tick)
}
async function playFrom(fromTime,stopAt=null){
 if(!d)return;
 if(placing!==null||editingPair){closeSplitEditor();placing=null;if(!$('#people').hidden&&d.people)renderPeople(layoutAt(currentFrame()))}
 const wasLive=playing&&!activeV.paused;
 const seq=++playSeq;
 const startT=Math.max(0,Math.min(clipDur()-0.005,fromTime));
 stopTicks();
 pendingSeekT=null;playhead=startT;previewEnd=stopAt;playing=true;playPending=seq;
 iconPlay(true);
 startSound(startT,stopAt);
 // An enabled audio track holds the picture back about 300 ms after a seek, even when silent.
 for(const track of activeV.audioTracks||[])if(track.enabled!==!voice)track.enabled=!voice;
 activeV.muted=false;
 activeV.loop=stopAt===null;
 // Keep live audio running at its current gain. Only fade in from a paused start.
 try{
  if(!voice&&!wasLive)activeV.volume=startT>.02?.01:1;
  if(activeV.seeking){
   await waitSeekReady(seq);
   if(seq!==playSeq||!playing)return
  }
  seekVideo(startT);
  if(activeV.seeking){
   await waitSeekReady(seq);
   if(seq!==playSeq||!playing)return
  }
  // Paint the decoded destination before WebKit starts delivering moving frames.
  if(wasLive||voice)redraw(true);
  // Slow outputs, such as Bluetooth, are heard late. Hold the new picture until then.
  const hold=voice?soundDelay*1000-(performance.now()-voice.began)-pictureLead:0;
  if(hold>0){
   activeV.pause();
   await new Promise(resolve=>setTimeout(resolve,hold));
   if(seq!==playSeq||!playing)return
  }
  trackPicture(seq);
  playPending=0;
  await activeV.play();
  if(seq!==playSeq||!playing)return;
  if(!voice&&activeV.volume<1){
   const finishFade=()=>{if(seq===playSeq&&playing)fadeIn(seq)};
   if(activeV.seeking)waitSeekReady(seq).then(finishFade);
   else finishFade()
  }
 }catch(e){
  if(seq===playSeq){pausePlayer();statusKey('previewError',null,true)}
  return
 }
 if(seq===playSeq&&playing){lastRafAt=performance.now();rafId=requestAnimationFrame(tick)}
}
function onVideoPlay(){
 if(activeV.paused)return;
 if(!d||busy||!shade.hidden){activeV.pause();return}
 if(playing)return;
 const t=activeV.ended||activeV.currentTime>=clipDur()-.05?0:activeV.currentTime;
 playFrom(t)
}
function onVideoPause(){
 if(!playing||!activeV.paused||playPending===playSeq)return;
 playhead=Math.min(clipDur(),activeV.currentTime);
 pausePlayer()
}
activeV.addEventListener('play',onVideoPlay);
activeV.addEventListener('pause',onVideoPause);
if(typeof navigator!=='undefined'&&navigator.mediaSession){
 try{
  navigator.mediaSession.setActionHandler('play',()=>{if(d&&!busy&&!playing)playFrom(playhead>=clipDur()-.05?0:playhead)});
  navigator.mediaSession.setActionHandler('pause',()=>{if(playing)pausePlayer()});
 }catch(_){}
}

