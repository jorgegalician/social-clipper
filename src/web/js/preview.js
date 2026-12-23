$('#captions').onchange=()=>{redraw();save()};
let lastScreenSig=null,lastFootageSig=null;
function previewReframeTarget(clientY=null){
 if(!d||busy||playing)return null;
 if(singleShot)return $('#framing').hidden?null:{view:singleCrop,k:0,single:true};
 if(!$('#people').hidden&&d.people){
  const view=layoutAt(currentFrame()),k=activeReframeSeat(view);
  if(k>=0)return {view,k,id:placing,inPeople:true}
 }
 if(editingPair){
  const view=layoutAt(currentFrame()),seats=pairSeats(view,editingPair);
  const rect=$('figure').getBoundingClientRect();
  const slot=clientY===null?splitPanelSlot:Number(clientY-rect.top>=rect.height/2);
  return {view,k:seats[slot],otherK:seats[1-slot],slot,split:true,inPeople:true}
 }
 return null
}
function redraw(force=false){
 if(!d)return;
 const film=$('#footage');
 if(!$('#people').hidden&&d.people)drawPeople(playing?Math.floor((pictureTime??playhead)*d.fps+1e-6):currentFrame());
 const reframeTarget=!playing&&!$('#people').hidden&&d.people?(()=>{
  const v=layoutAt(currentFrame()),k=activeReframeSeat(v);
  return k>=0?{view:v,k,id:placing}:null
 })():null;
 const badge=$('#reframeBadge');
 if(reframeTarget){
  badge.hidden=false;
  badge.style.setProperty('--pc',d.people[reframeTarget.id].color);
  badge.textContent=tr('reframeTitle',{name:personName(reframeTarget.id)})
 }else badge.hidden=true;
 $('figure').classList.toggle('can-reframe',!!previewReframeTarget());
 if(activeV.readyState>=2&&activeV.videoWidth&&!activeV.seeking&&
    (!playing||pictureId===null||pictureTime!==null)){
  if(singleShot&&!$('#framing').hidden)drawSingleSource();
  else if(!playing&&editingPair)drawSplitSource();
  const time=pictureTime??activeV.currentTime;
  const frame=Math.min(d.frames-1,Math.floor(time*d.fps+1e-6));
  let mode;
  if(editingPair&&!playing)mode=modeForSide(2,currentFrame(),editingPair);
  else if(reframeTarget){
   const {view,k}=reframeTarget;
   mode=modeForSide(speakerMode(k),view.frame)
  }else mode=effectiveModeAt(frame);
  const modeSig=mode.kind==='split'?('s|'+mode.top+'|'+mode.bottom+'|'+mode.zoom+'|'+(mode.zoomBot??mode.zoom)+'|'+mode.faceYTop+'|'+mode.faceYBot):('1|'+mode.center+'|'+(mode.zoom??1)+'|'+(mode.y??.5));
  const footSig=time+'|'+modeSig+'|'+film.width+'x'+film.height;
  if(force||footSig!==lastFootageSig){
   lastFootageSig=footSig;
   const ctx=film.getContext('2d');
   if(mode.kind==='split'){
    const halfH=Math.round(film.height/2);
    const drawPanel=(center,faceY,zoom,destY,destH)=>{
     const visH=1/(2*zoom);
     const srcH=activeV.videoHeight*visH;
     const srcY=activeV.videoHeight*Math.max(0,Math.min(1-visH,(faceY??0.28)-0.42*visH));
     const srcW=Math.min(activeV.videoWidth,srcH*(d.w/(d.h/2)));
     const left=Math.max(0,Math.min(activeV.videoWidth-srcW,center*activeV.videoWidth-srcW/2));
     ctx.drawImage(activeV,left,srcY,srcW,srcH,0,destY,film.width,destH)
    };
    drawPanel(mode.top,mode.faceYTop,mode.zoom,0,halfH);
    drawPanel(mode.bottom,mode.faceYBot,mode.zoomBot??mode.zoom,halfH,film.height-halfH)
   }else{
    const zoom=Math.max(1,Math.min(3,mode.zoom??1));
    const height=Math.min(activeV.videoHeight,activeV.videoWidth*d.h/d.w)/zoom,width=height*d.w/d.h;
    const left=Math.max(0,Math.min(activeV.videoWidth-width,mode.center*activeV.videoWidth-width/2));
    const top=Math.max(0,Math.min(activeV.videoHeight-height,(mode.y??.5)*activeV.videoHeight-height/2));
    ctx.drawImage(activeV,left,top,width,height,0,0,film.width,film.height)
   }
  }
 }
 // A caption starting on a cut must not appear over the outgoing picture.
 const captionTime=pictureTime??playhead;
 const showCap=$('#captions').checked;
 const overlayHeight=captionHeight();
 if(screenCanvas.height!==overlayHeight){
  screenCanvas.height=overlayHeight;screenCanvas.classList.toggle('full',!!customBox);lastScreenSig=null
 }
 const fk=showCap?captionFrameKey(captionTime):'off';
 const gTxt=showCap?(groups.find(g=>captionTime>=g.start&&captionTime<g.end)?.text??''):'';
 const sig=showCap?(fk+'|'+index+'|'+$('#size').value+'|'+$('#pos').value+'|'+$('#color').value+'|'+screenCanvas.width+'x'+screenCanvas.height+'|'+gTxt):'off';
 if(sig!==lastScreenSig){
  lastScreenSig=sig;syncCaptionBox();
  if(showCap)draw(screenCanvas,captionTime);
  else screenCanvas.getContext('2d').clearRect(0,0,screenCanvas.width,screenCanvas.height)
 }
 highlight()
}
$('figure').onpointerdown=e=>{
 const target=previewReframeTarget(e.clientY);
 if(!target)return;
 e.preventDefault();
 const fig=$('figure');
 fig.setPointerCapture?.(e.pointerId);
 const rect=fig.getBoundingClientRect();
 const startX=e.clientX,startY=e.clientY;
 let moved=false;
 if(target.split){
  if(splitPanelSlot!==target.slot){splitPanelSlot=target.slot;renderSplitEditor()}
  const start=splitPanelState(target.view,target.k);
  const panelH=Math.max(1,rect.height/2);
  const onMove=ev=>{
   if(!moved&&(Math.abs(ev.clientX-startX)>3||Math.abs(ev.clientY-startY)>3)){
    moved=true;fig.classList.add('dragging')
   }
   if(!moved)return;
   const dx=(ev.clientX-startX)/Math.max(1,rect.width);
   const dy=(ev.clientY-startY)/panelH;
   const nextTop=Math.max(0,Math.min(start.maxTop,start.srcTop-dy*start.visH));
   setSplitPanel(target.view,target.k,{x:start.effX-dx*start.visW,y:nextTop+0.42*start.visH,zoom:start.zoom});
   follow=true;renderSplitEditor();redraw()
  };
  const onUp=()=>{
   fig.classList.remove('dragging');
   fig.onpointermove=null;fig.onpointerup=null;fig.onpointercancel=null;
   if(moved)save()
  };
  fig.onpointermove=onMove;fig.onpointerup=onUp;fig.onpointercancel=onUp;
  return
 }
 const start=clampedSeatBox(target.view,target.k);
 const onMove=ev=>{
  if(!moved&&(Math.abs(ev.clientX-startX)>3||Math.abs(ev.clientY-startY)>3)){
   moved=true;fig.classList.add('dragging')
  }
  if(!moved)return;
  const dx=(ev.clientX-startX)/Math.max(1,rect.width);
  const dy=(ev.clientY-startY)/Math.max(1,rect.height);
  setSeatPosition(target.view,target.k,start.cx-dx*start.visW,start.z>1.001?start.cy-dy*start.visH:start.cy);
  if(target.single)redraw();
  else{ensureFollowOnReframe();syncReframeUI(target.view,target.k,target.id)}
 };
 const onUp=()=>{
  fig.classList.remove('dragging');
  fig.onpointermove=null;fig.onpointerup=null;fig.onpointercancel=null;
  if(!moved)return;
  if(target.inPeople)commitReframe(target.view);
  else save()
 };
 fig.onpointermove=onMove;fig.onpointerup=onUp;fig.onpointercancel=onUp
};
$('figure').addEventListener('wheel',e=>{
 const target=previewReframeTarget(e.clientY);
 if(!target||(!target.inPeople&&!e.ctrlKey))return;
 e.preventDefault();
 if(target.split){
  splitPanelSlot=target.slot;
  const st=splitPanelState(target.view,target.k);
  const nextZ=Math.max(st.base,Math.min(3,st.zoom*Math.exp(-e.deltaY*0.004)));
  setSplitPanel(target.view,target.k,{zoom:nextZ});
  follow=true;renderSplitEditor();redraw();scheduleSave();
  return
 }
 const nextZ=seatZoom(target.view,target.k)*Math.exp(-e.deltaY*0.004);
 if(target.single){
  const slider=$('#singleZoom');slider.value=nextZ;slider.oninput({target:slider});return
 }
 setSeatZoom(target.view,target.k,nextZ);
 ensureFollowOnReframe();syncReframeUI(target.view,target.k,target.id);
 scheduleSave()
},{passive:false});
