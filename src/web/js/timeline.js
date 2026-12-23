function updateTimelineGeometry(){
 const clips=[...$('#tlShots').querySelectorAll('.tl-clip')];
 const handles=[...$('#tlShots').querySelectorAll('.tl-handle')];
 shots.forEach(([frame,side],i)=>{
  const end=shots[i+1]?.[0]??d.frames;
  const leftPct=(frame/d.frames)*100;
  const widthPct=((end-frame)/d.frames)*100;
  const el=clips[i];
  if(el){
   el.style.left=leftPct+'%';
   el.style.width=widthPct+'%';
   const durS=((end-frame)/d.fps).toFixed(1)+'s';
   el.querySelector('small').textContent=durS;
  }
  if(i>0&&handles[i-1]){
   handles[i-1].style.left=leftPct+'%';
   describeHandle(handles[i-1],i)
  }
 })
}
function describeHandle(el,i){
 const [lo,hi]=limits(i),frame=shots[i][0];
 for(const [name,value] of [['valuemin',lo],['valuemax',hi],['valuenow',frame],['valuetext',(frame/d.fps).toFixed(2)+' s']])el.setAttribute('aria-'+name,value)
}
let shownOriginal=false,shownClipState=null,shownWords=null,shownLine=-1;
function updatePlayheadUI(){
 if(!d||$('#timelineDock').hidden)return;
 if(shownOriginal!==originalFraming())return renderShots();
 const pct=Math.max(0,Math.min(100,(playhead/clipDur())*100));
 $('#tlPlayhead').style.left=pct+'%';
 const active=shotIndex(),whole=singleShot||fullSplit||shownOriginal;
 const showActive=singleShot||follow||shownOriginal;
 const state=[active,selectedShot,whole,showActive].join();
 if(state===shownClipState)return;
 shownClipState=state;
 [...$('#tlShots').querySelectorAll('.tl-clip')].forEach((el,i)=>{
  el.classList.toggle('active',i===active&&showActive);
  el.classList.toggle('selected',whole||i===selectedShot);
  if(!whole)el.setAttribute('aria-pressed',i===selectedShot)
 })
}

function maxTimelineZoom(){return Math.max(8,Math.min(256,Math.ceil(clipDur()/15)))}
function renderRuler(force=false){
 if(!d)return;
 const dur=clipDur();
 const vis=dur/tlZoom;
 const stepS=vis>3600?600:vis>1800?300:vis>900?120:vis>360?60:vis>180?30:vis>90?15:vis>45?10:vis>20?5:vis>8?2:vis>3?1:0.5;
 if(!force&&stepS===lastRulerStep)return;
 lastRulerStep=stepS;
 const ruler=$('#tlRuler');ruler.replaceChildren();
 for(let t=0;t<=dur+0.001;t+=stepS){
  const tick=document.createElement('span');tick.className='tl-tick';
  tick.style.left=Math.min(99.5,(t/dur)*100)+'%';
  tick.textContent=stepS<1?t.toFixed(1)+'s':fmt(t);
  ruler.append(tick)
 }
}
function setTimelineZoom(nextZoom,anchorClientX=null){
 if(!d)return;
 const scroll=$('#tlScroll'),track=$('#tlTrack'),maxZ=maxTimelineZoom();
 const clamped=Math.max(1,Math.min(maxZ,nextZoom));
 const rect=scroll.getBoundingClientRect();
 const viewX=anchorClientX!==null?(anchorClientX-rect.left):(rect.width*(playhead/clipDur()));
 const oldW=Math.max(1,track.offsetWidth);
 const frac=Math.max(0,Math.min(1,(scroll.scrollLeft+viewX)/oldW));
 tlZoom=clamped;
 track.style.width=(tlZoom*100)+'%';
 renderRuler(false);
 const newW=track.offsetWidth;
 scroll.scrollLeft=Math.max(0,frac*newW-viewX);
 $('#less').disabled=tlZoom<=1;$('#more').disabled=tlZoom>=maxZ;
 updatePlayheadUI()
}
// The framing changes here although the shot continues.
function markViews(lane){
 for(const v of d.views){
  if(!v.frame||!fullSplit&&shots.some(s=>s[0]===v.frame))continue;
  const mark=makeButton('',()=>{tab(false,false,true);pausePlayer(v.frame/d.fps)},'tl-view');
  mark.style.left=(v.frame/d.frames)*100+'%';
  mark.title=tr('viewChange',{t:fmt(v.frame/d.fps)});mark.setAttribute('aria-label',mark.title);
  lane.append(mark)
 }
}
function renderShots(){
 if(!d)return;
 const original=shownOriginal=originalFraming();
 $('#singleShot').setAttribute('aria-pressed',singleShot);
 $('#multipleShots').setAttribute('aria-pressed',!singleShot);
 $('#singlePanel').hidden=!singleShot;
 for(const id of ['shotInspector','peopleTab','fullSplitBtn','split','removeShotBtn','reset'])$('#'+id).hidden=singleShot;
 $('#fullSplitBtn').setAttribute('aria-pressed',fullSplit);
 $('#fullSplitBtn').disabled=!fullSplit&&!d.views.some(v=>available(v).length>=2);
 $('#split').disabled=singleShot||fullSplit||original;
 $('#removeShotBtn').disabled=fullSplit||original||shots.length<2;
 $('#reset').disabled=fullSplit;

 $('#tlTrack').style.width=(tlZoom*100)+'%';
 const dur=clipDur();
 renderRuler(true);
 // Speech word blocks
 const speech=$('#tlSpeech'),rebuild=shownWords!==d.words;
 if(rebuild){speech.replaceChildren();shownWords=d.words}
 for(const w of rebuild&&d.words||[]){
  const bar=document.createElement('div');bar.className='tl-word';
  bar.style.left=Math.max(0,(w[0]/dur)*100)+'%';
  bar.style.width=Math.max(0.25,((w[1]-w[0])/dur)*100)+'%';
  speech.append(bar)
 }
 // Shot blocks & draggable crossover handles
 const lane=$('#tlShots');lane.replaceChildren();shownClipState=null;

 if(singleShot||fullSplit||original){
  const clip=document.createElement('div');
  clip.className='tl-clip selected active '+(fullSplit&&!singleShot?'side-2':'side-1');
  clip.style.left='0%';clip.style.width='100%';
  const name=document.createElement('strong');
  name.textContent=singleShot?tr('singleShot'):original?tr('originalFraming'):d.views.map(v=>available(v).length>=2?splitLabel(v,v.pair):modeLabel(0,v.frame)).join(' → ');
  const durEl=document.createElement('small');durEl.textContent=dur.toFixed(1)+'s';
  clip.append(name,durEl);
  lane.append(clip);
  if(fullSplit&&!singleShot)markViews(lane);
  renderInspector();updatePlayheadUI();
  return
 }
 shots.forEach(([frame,side,pair],i)=>{
  const end=shots[i+1]?.[0]??d.frames;
  const clip=document.createElement('div');
  const view=layoutAt(frame),shown=chosenSide(side,view);
  clip.className='tl-clip side-'+shown+(shown>2?' extra':'');
  if(shown>=0&&shown!==2){
   const color=d.people[view.ids[speakerIndex(shown)]].color;
   clip.style.setProperty('--tone',color)
  }
  clip.style.left=(frame/d.frames)*100+'%';
  clip.style.width=((end-frame)/d.frames)*100+'%';
  const name=document.createElement('strong');name.textContent=modeLabel(side,frame,pair);
  const durEl=document.createElement('small');durEl.textContent=((end-frame)/d.fps).toFixed(1)+'s';
  clip.append(name,durEl);
  clip.onclick=()=>{
   if(!$('#people').hidden)tab(false,true);
   selectedShot=i;seekTo(frame/d.fps);renderInspector();updatePlayheadUI()
  };
  clip.tabIndex=0;clip.setAttribute('role','button');
  clip.setAttribute('aria-label',tr('shotLabel',{n:i+1})+' · '+name.textContent+' · '+durEl.textContent);
  clip.onkeydown=e=>{
   if(e.repeat||e.metaKey||e.ctrlKey||e.altKey||e.key!=='Enter'&&e.key!==' ')return;
   e.preventDefault();e.stopPropagation();clip.onclick()
  };
  clip.ondblclick=e=>{
   e.stopPropagation();
   const rect=$('#tlTrack').getBoundingClientRect();
   const frac=Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width));
   insertShotAt(i,Math.round(frac*d.frames))
  };
  lane.append(clip)
 });
 markViews(lane);
 shots.forEach(([frame],i)=>{
  if(!i)return;
  const handle=document.createElement('div');handle.className='tl-handle';
  handle.style.left=(frame/d.frames)*100+'%';
  handle.tabIndex=0;handle.setAttribute('role','slider');handle.setAttribute('aria-label',tr('cutLabel',{n:i+1}));
  describeHandle(handle,i);
  handle.onkeydown=e=>{
   const step={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1}[e.key];
   if(!step||e.metaKey||e.ctrlKey||e.altKey)return;
   e.preventDefault();e.stopPropagation();
   shift(i,shots[i][0]+step*(e.shiftKey?5:1));scheduleSave()
  };
  let tip=null;
  handle.onpointerdown=e=>{
   e.stopPropagation();e.preventDefault();
   handle.setPointerCapture(e.pointerId);
   handle.classList.add('dragging');
   selectedShot=i;
   tip=document.createElement('div');tip.className='tl-drag-tip';
   tip.textContent=(shots[i][0]/d.fps).toFixed(2)+' s';
   handle.append(tip);
   const onMove=ev=>{
    const rect=$('#tlTrack').getBoundingClientRect();
    const frac=Math.max(0,Math.min(1,(ev.clientX-rect.left)/rect.width));
    shift(i,Math.round(frac*d.frames));
    if(tip)tip.textContent=(shots[i][0]/d.fps).toFixed(2)+' s'
   };
   const onUp=()=>{
    handle.classList.remove('dragging');
    tip?.remove();tip=null;
    handle.onpointermove=null;handle.onpointerup=null;handle.onpointercancel=null;
    save()
   };
   handle.onpointermove=onMove;handle.onpointerup=onUp;handle.onpointercancel=onUp
  };
  lane.append(handle)
 });
 renderInspector();updatePlayheadUI()
}
function rulerTime(e){
 const rect=$('#tlTrack').getBoundingClientRect();
 const frac=Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width));
 return Math.max(0,Math.min(clipDur(),frac*clipDur()))
}
function scrubTimeline(e){
 if(!d)return;
 playhead=rulerTime(e);
 previewEnd=null;
 scrubVideoTo(playhead);
 syncUI()
}
$('#tlRuler').onpointerdown=e=>{
 if(!d)return;
 e.preventDefault();
 const ruler=$('#tlRuler');
 ruler.setPointerCapture(e.pointerId);
 const resumeAfterScrub=playing;
 const startX=e.clientX;
 let dragging=false;
 if(!resumeAfterScrub){
  scrubTimeline(e);
  ruler.onpointermove=scrubTimeline;
 }else{
  rulerSeeking=true;
  // Start the live seek on press. A drag will cancel it through pausePlayer().
  playhead=rulerTime(e);
  previewEnd=null;
  $('#clock').textContent=fmt(playhead)+' / '+fmt(clipDur());
  updatePlayheadUI();
  playFrom(playhead);
  ruler.onpointermove=ev=>{
   if(!dragging&&Math.abs(ev.clientX-startX)>4){
    dragging=true;
    pausePlayer();
    scrubTimeline(ev);
    return
   }
   if(dragging)scrubTimeline(ev)
  }
 }
 ruler.onpointerup=ruler.onpointercancel=ruler.onlostpointercapture=()=>{
  rulerSeeking=false;
  ruler.onpointermove=ruler.onpointerup=ruler.onpointercancel=ruler.onlostpointercapture=null;
  pendingSeekT=null;
  if(resumeAfterScrub&&!dragging)return;
  if(resumeAfterScrub){playFrom(playhead)}
  else if(d){seekVideo(playhead);syncUI()}
 }
};
function zoomBy(factor){setTimelineZoom(tlZoom*factor)}
$('#less').onclick=()=>zoomBy(.5)
$('#more').onclick=()=>zoomBy(2)
$('#less').disabled=true
let pinchBaseZoom=1,pinchX=null,inGesture=false;
$('#tlWrap').addEventListener('wheel',e=>{
 if(!d||!e.ctrlKey)return;
 e.preventDefault();
 if(inGesture)return;
 const factor=Math.exp(-e.deltaY*0.012);
 setTimelineZoom(tlZoom*factor,e.clientX)
},{passive:false});
$('#tlWrap').addEventListener('gesturestart',e=>{
 if(!d)return;
 e.preventDefault();inGesture=true;pinchBaseZoom=tlZoom;pinchX=e.clientX??null
});
$('#tlWrap').addEventListener('gesturechange',e=>{
 if(!d)return;
 e.preventDefault();
 setTimelineZoom(pinchBaseZoom*(e.scale||1),e.clientX??pinchX)
});
$('#tlWrap').addEventListener('gestureend',e=>{inGesture=false;if(d)e.preventDefault()});
function highlight(){updatePlayheadUI()}
function changeShots(){shownView=null;renderShots();redraw();save()}

$('#fullSplitBtn').onclick=()=>{
 if(!d)return;
 fullSplit=!fullSplit;
 changeShots()
};
$('#reset').onclick=()=>{fullSplit=false;
 const merged=d.layouts&&d.layouts.length!==d.views.length;
 if(!merged)d.views.forEach((v,i)=>{v.frame=d.layouts?.[i]?.frame??v.frame});
 shots=autoShotsFor(d);
 if(merged)shots=shots.map(([frame,side])=>{
  // Automatic shots count the seats of their own layout.
  const seat=side===2?-1:matchSeats(d.layouts.findLast(l=>l.frame<=frame),layoutAt(frame))[speakerIndex(side)];
  return [frame,seat>=0?speakerMode(seat):side]
 }).filter((s,i,all)=>!i||s[1]!==all[i-1][1]||d.views.some(v=>v.frame===s[0]));
 selectedShot=0;follow=true;changeShots()};
$('#removeShotBtn').onclick=()=>removeShot(selectedShot);
$('#split').onclick=()=>{
 if(fullSplit)return;
 const f=currentFrame(),i=shotIndex();
 if(!f||shots.some(s=>s[0]===f))return statusKey('moveBetweenCuts',null,true);
 insertShotAt(i,f)
};
