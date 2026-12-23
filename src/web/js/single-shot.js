let singleShot=false,singleCrop=restoreSingleCrop();
function restoreSingleCrop(saved){
 const fraction=v=>Number.isFinite(v)?Math.max(0,Math.min(1,v)):.5;
 return {centers:[fraction(saved?.center)],cropY:[fraction(saved?.y)],zooms:[Math.max(1,Math.min(3,Number(saved?.zoom)||1))]}
}
function singleMode(){
 return {kind:'single',center:singleCrop.centers[0],y:seatCropY(singleCrop,0),zoom:seatZoom(singleCrop,0)}
}
function drawSingleSource(){
 const b=clampedSeatBox(singleCrop,0);
 $('#singleZoom').value=b.z;
 $('#singlePercent').textContent=Math.round(100*b.z)+'%';
 $('#singleHint').textContent=tr(Math.min(b.visW,b.visH)>.999?'fullFrame':'singleHint');
 Object.assign($('#singleBox').style,{left:b.left*100+'%',top:b.top*100+'%',width:b.visW*100+'%',height:b.visH*100+'%'});
 const canvas=$('#singleImage');
 if(canvas.width!==activeV.videoWidth||canvas.height!==activeV.videoHeight){
  canvas.width=activeV.videoWidth;canvas.height=activeV.videoHeight;
  $('#singleSource').style.width='min(100%, '+sourceAspect()*340+'px)'
 }
 canvas.getContext('2d').drawImage(activeV,0,0)
}
function chooseShotMode(single){
 if(!d||singleShot===single)return;
 singleShot=single;
 changeShots()
}
$('#singleShot').onclick=()=>chooseShotMode(true);
$('#multipleShots').onclick=()=>chooseShotMode(false);
$('#singleReset').onclick=()=>{singleCrop=restoreSingleCrop();redraw();save()};
$('#singleZoom').oninput=e=>{
 singleCrop.zooms[0]=+e.target.value;
 const b=clampedSeatBox(singleCrop,0);
 setSeatPosition(singleCrop,0,b.cx,b.cy,{syncFaceY:false});
 redraw();scheduleSave()
};
$('#singleSource').onpointerdown=e=>{
 const el=$('#singleSource'),rect=el.getBoundingClientRect();
 const b=clampedSeatBox(singleCrop,0);
 const x=(e.clientX-rect.left)/rect.width,y=(e.clientY-rect.top)/rect.height;
 const inside=Math.abs(x-b.cx)<=b.halfW&&Math.abs(y-b.cy)<=b.halfH;
 el.setPointerCapture(e.pointerId);
 el.onpointermove=ev=>{
  setSeatPosition(singleCrop,0,(inside?b.cx:x)+(ev.clientX-e.clientX)/rect.width,
    (inside?b.cy:y)+(ev.clientY-e.clientY)/rect.height,{syncFaceY:false});
  redraw();scheduleSave()
 };
 if(!inside)el.onpointermove(e);
 el.onpointerup=el.onpointercancel=()=>{el.onpointermove=null}
};
