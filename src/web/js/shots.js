let shots=[],follow=false,fullSplit=false,selectedShot=0,tlZoom=1,lastRulerStep=0;
let previewEnd=null;
function limits(i){
 return [shots[i-1][0]+1,(shots[i+1]?.[0]??d.frames)-1]
}
function shift(i,value){
 let [lo,hi]=limits(i);
 const view=d.views?.find(v=>v.frame===shots[i][0]);
 // Keep camera changes in order even if a speaker cut was removed.
 for(const v of d.views||[]){
  if(v.frame<shots[i][0])lo=Math.max(lo,v.frame+1);
  if(v.frame>shots[i][0])hi=Math.min(hi,v.frame-1)
 }
 shots[i][0]=Math.max(lo,Math.min(hi,Math.round(value)));
 if(view)view.frame=shots[i][0];
 follow=true;selectedShot=i;
 pausePlayer(shots[i][0]/d.fps);
 updateTimelineGeometry();renderInspector();redraw()
}
function preview(i){
 const t=shots[i][0]/d.fps,end=clipDur();
 playFrom(Math.max(0,t-1.25),Math.min(end,t+1.25))
}
function currentFrame(){return Math.min(d.frames-1,Math.round(playhead*d.fps))}
// An existing vertical Reel keeps its Resolve framing until the user picks another.
function originalFraming(){return !!d&&!d.marked&&!follow&&!fullSplit&&!singleShot}
function shotIndex(){return singleShot||fullSplit||originalFraming()?0:Math.max(0,shots.findLastIndex(s=>s[0]<=currentFrame()))}
function modeLabel(mode,frame,pair){
 const v=layoutAt(frame);
 mode=chosenSide(mode,v);
 if(mode<0)return tr('centerCrop');
 if(v.ids&&mode!==2)return personName(v.ids[speakerIndex(mode)]);
 if(mode===2)return v.ids?splitLabel(v,pair):tr('splitShort');
 if(layoutAt(frame).centers.length===2&&mode<2)return tr(mode?'right':'left');
 return tr('speaker',{n:speakerIndex(mode)+1})
}
function sanitizeShots(raw,totalFrames,count=2){
 if(!Array.isArray(raw)||!raw.length)return [[0,0]];
 const out=[];
 for(const s of raw){
  if(!Array.isArray(s)||s.length<2)continue;
  const f=Math.round(Number(s[0])),side=Number(s[1]);
  if(!Number.isFinite(f)||f<0||f>=totalFrames)continue;
  if(!Number.isInteger(side)||side<0||side>count)continue;
  if(out.length&&f<=out.at(-1)[0])continue;
  const shot=[out.length?f:0,side];
  if(side===2&&Array.isArray(s[2])&&s[2].length===2&&s[2].every(Number.isInteger))shot.push(s[2]);
  out.push(shot)
 }
 return out.length?out:[[0,0]]
}
function applyCoverage(baseShots,cov,totalFrames,fps=24,count=2){
 const clean=sanitizeShots(baseShots,totalFrames,count);
 if(!cov||!cov.length)return clean;
 const pts=new Set(clean.map(s=>s[0]));
 const covPts=new Set();
 for(const [a,b] of cov){
  if(a>=0&&a<totalFrames){pts.add(a);covPts.add(a)}
  if(b>0&&b<totalFrames){pts.add(b);covPts.add(b)}
 }
 const ordered=[...pts].sort((a,b)=>a-b);
 const minSliver=Math.max(1,Math.round(fps*0.25));
 const out=[];
 for(let idx=0;idx<ordered.length;idx++){
  const f=ordered[idx],end=ordered[idx+1]??totalFrames;
  const nextIsCov=idx+1<ordered.length&&covPts.has(ordered[idx+1]);
  const isCovSliver=(end-f<minSliver)&&(covPts.has(f)||nextIsCov);
  if(isCovSliver){
   if(out.length)continue;
   if(nextIsCov)continue;
  }
  const hit=cov.find(([a,b])=>f>=a&&f<b);
  const side=hit?hit[2]:(clean.findLast(s=>s[0]<=f)?.[1]??clean[0][1]);
  const startF=out.length?f:0;
  if(!out.length||out.at(-1)[1]!==side)out.push([startF,side]);
 }
 return out.length?out:[[0,0]]
}
function autoShotsFor(meta){
 const base=config.allowSplit===false?meta.shots:(meta.splitShots||meta.shots);
 return applyCoverage(base,meta.coverage,meta.frames,meta.fps||24,meta.centers?.length)
}
function restoredShots(meta){
 const saved=meta.saved;
 if(!saved?.shots)return autoShotsFor(meta);
 // Only upgrade an unmodified automatic list on a marked source. Applied
 // reels and manual edits must keep their exact cut positions.
 if(meta.marked&&saved.v===2&&saved.follow&&!saved.fullSplit){
  for(const [key,old] of Object.entries(meta.previousCuts||{})){
   const covered=base=>applyCoverage(base,meta.coverage,meta.frames,meta.fps);
   if(JSON.stringify(saved.shots)===JSON.stringify(covered(old)))return covered(meta[key])
  }
 }
 const count=Math.max(meta.centers?.length||2,...(meta.views||[]).map(l=>l.centers.length));
 return saved.v>=2?sanitizeShots(saved.shots,meta.frames,count):applyCoverage(saved.shots,meta.coverage,meta.frames,meta.fps||24,count)
}
let splitPanelSlot=0;
function splitBaseZoom(){
 return d?.panelScale??Math.max(.5,targetAspect()/sourceAspect())
}
function splitPanelBounds(view,k,zoom){
 const base=splitBaseZoom(),z=Math.max(base,Math.min(3,zoom));
 const visH=1/(2*z);
 const visW=Math.min(1,visH*2*targetAspect()/sourceAspect());
 const radius=Math.min(.5,visW/2);
 return {base,zoom:z,visH,visW,start:0,end:1,minX:radius,maxX:1-radius,maxTop:Math.max(0,1-visH)}
}
function splitPanelState(view,k){
 const id=view.ids?.[k],ov=id!=null?view.splitCrops?.[id]:null;
 const base=splitBaseZoom();
 const zoom=Math.max(base,Math.min(3,Number(ov?.zoom)||base));
 const b=splitPanelBounds(view,k,zoom);
 const rawX=Number.isFinite(ov?.x)?ov.x:(view.centers[k]??.5);
 const rawY=Number.isFinite(ov?.y)?ov.y:(view.faceY?.[k]??.28);
 const x=ov?Math.max(b.minX,Math.min(b.maxX,rawX)):rawX;
 const srcTop=Math.max(0,Math.min(b.maxTop,rawY-0.42*b.visH));
 return {...b,x,y:ov?rawY:(view.faceY?.[k]??.28),srcTop,effX:Math.max(b.minX,Math.min(b.maxX,rawX)),custom:!!ov}
}
function setSplitPanel(view,k,next){
 const id=view.ids?.[k];
 if(id==null)return;
 const cur=splitPanelState(view,k);
 const b=splitPanelBounds(view,k,next.zoom??cur.zoom);
 const x=Math.max(b.minX,Math.min(b.maxX,next.x??cur.effX));
 const y=Math.max(0,Math.min(1,next.y??cur.y));
 view.splitCrops=view.splitCrops||{};
 view.splitCrops[id]={x:roundFrac(x,4),y:roundFrac(y,4),zoom:roundFrac(b.zoom,4)}
}
function resetSplitPanel(view,k){
 const id=view.ids?.[k];
 if(id==null||!view.splitCrops)return;
 delete view.splitCrops[id];
 if(!Object.keys(view.splitCrops).length)delete view.splitCrops
}
function modeForSide(side,frame=0,pair){
 const view=layoutAt(frame),{centers,faceY=[]}=view;
 side=chosenSide(side,view);
 if(side<0)return {kind:'single',center:.5,zoom:1,y:.5};
 if(side===2){
  const [first,last]=pairSeats(view,pair);
  const top=splitPanelState(view,first);
  const bot=splitPanelState(view,last);
  return {kind:'split',top:top.x,bottom:bot.x,zoom:top.zoom,zoomBot:bot.zoom,
          faceYTop:top.y,faceYBot:bot.y}
 }
 const index=speakerIndex(side);
 return {kind:'single',center:centers[index]??d.centers[index]??centers[0],zoom:seatZoom(view,index),y:seatCropY(view,index)}
}
function effectiveModeAt(frame){
 if(singleShot)return singleMode();
 if(fullSplit)return modeForSide(2,frame,layoutAt(frame).pair);
 if(follow){
  const s=shots.findLast(x=>x[0]<=frame)||shots[0]||[0,0];
  return modeForSide(s[1],frame,s[2])
 }
 if(d.marked){
  const s0=shots[0]?.[1]??0;
  return modeForSide(s0===2?0:s0)
 }
 const [center,zoom,y]=d.framing||[.5-d.pan/d.w,1,.5];
 return {kind:'single',center,zoom,y}
}
function sameCut(a,b){
 if(a.length!==b.length)return false;
 for(let k=1;k<a.length;k++)if(a[k]!==b[k])return false;
 return true
}
function cutEntry(f,m){
 if(m.kind==='split'){
  const zb=m.zoomBot??m.zoom;
  return Math.abs(zb-m.zoom)>1e-4
   ?[f,'split',m.top,m.bottom,m.zoom,m.faceYTop,m.faceYBot,zb]
   :[f,'split',m.top,m.bottom,m.zoom,m.faceYTop,m.faceYBot]
 }
 const z=m.zoom??1,y=m.y??.5;
 // Only a source taller than the Reel can move vertically without zoom.
 return z>1.001||Math.abs(y-.5)>.002?[f,m.center,roundFrac(z,3),roundFrac(y,4)]:[f,m.center]
}
function cuts(fileOnly=false){
 if(singleShot)return [cutEntry(0,singleMode())];
 if(!follow&&!fullSplit)return d.marked||fileOnly?[cutEntry(0,effectiveModeAt(0))]:[];
 const result=[];
 const starts=new Set(fullSplit?[0]:shots.map(s=>s[0]));
 for(const view of d.views||d.layouts||[])starts.add(view.frame);
 for(const f of [...starts].sort((a,b)=>a-b)){
  const entry=cutEntry(f,effectiveModeAt(f));
  if(!result.length||!sameCut(result.at(-1),entry))result.push(entry)
 }
 return result
}
function insertShotAt(i,frame){
 if(fullSplit)return;
 const start=shots[i][0],end=shots[i+1]?.[0]??d.frames;
 if(end-start<2)return statusKey('shotTooShort',null,true);
 const f=Math.max(start+1,Math.min(end-1,Math.round(frame)));
 const curSide=shots[i][1];
 const choices=available(layoutAt(f)).map(speakerMode);
 const nextSide=choices.length?choices[(choices.indexOf(curSide)+1)%choices.length]:0;
 shots.splice(i+1,0,[f,nextSide]);
 selectedShot=i+1;follow=true;
 changeShots()
}
function removeShot(i){
 if(fullSplit||shots.length<2)return;
 const refocus=document.activeElement?.closest?.('#tlShots');
 if(i===0){shots.splice(0,1);shots[0][0]=0}
 else{shots.splice(i,1)}
 selectedShot=Math.max(0,Math.min(shots.length-1,i-1));
 changeShots();
 if(refocus)$('#tlShots').querySelectorAll('.tl-clip')[selectedShot]?.focus()
}
