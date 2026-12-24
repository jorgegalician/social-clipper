let singleShot=false,singleCrop=restoreSingleCrop();
function restoreSingleCrop(saved){
 const fraction=v=>Number.isFinite(v)?Math.max(0,Math.min(1,v)):.5;
 return {centers:[fraction(saved?.center)],cropY:[fraction(saved?.y)],zooms:[Math.max(1,Math.min(3,Number(saved?.zoom)||1))]}
}
function singleMode(){
 return {kind:'single',center:singleCrop.centers[0],y:seatCropY(singleCrop,0),zoom:seatZoom(singleCrop,0)}
}
function setSingleZoom(z){
 singleCrop.zooms[0]=Math.max(1,Math.min(3,z));
 const b=clampedSeatBox(singleCrop,0);
 setSeatPosition(singleCrop,0,b.cx,b.cy)
}
let singleEditor=null;
function drawSingleSource(){
 if(singleEditor?.crop!==singleCrop||singleEditor.lang!==activeLang)singleEditor={
  crop:singleCrop,lang:activeLang,
  ...cropEditor($('#singleOverlay'),$('#singleBar'),singleCrop,0,{
   color:'var(--accent)',
   title:tr('singleShot'),
   note:tr('singleHint'),
   zoom:setSingleZoom,
   reset:()=>Object.assign(singleCrop,restoreSingleCrop()),
   changed:()=>redraw(),
   commit:()=>{redraw(true);save()}
  })
 };
 const {kind,...crop}=singleMode();
 syncCropEditor(singleEditor,singleCrop,0,crop.zoom>1.001||Math.abs(crop.center-.5)>.002||Math.abs(crop.y-.5)>.002);
 const canvas=$('#singleImage');
 if(canvas.width!==activeV.videoWidth||canvas.height!==activeV.videoHeight){
  canvas.width=activeV.videoWidth;canvas.height=activeV.videoHeight;
  $('#singleSource').style.width='min(100%, 480px, '+sourceAspect()*340+'px)'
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
$('#singleImage').onclick=e=>{
 const rect=e.target.getBoundingClientRect();
 setSeatPosition(singleCrop,0,(e.clientX-rect.left)/Math.max(1,rect.width),(e.clientY-rect.top)/Math.max(1,rect.height));
 redraw();save()
};
