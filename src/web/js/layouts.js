function validGroups(raw){
 return Array.isArray(raw)&&raw.every(g=>g&&typeof g==='object'&&Number.isFinite(g.start)&&Number.isFinite(g.end)&&g.end>g.start&&typeof g.text==='string'&&Array.isArray(g.at))
}
// Mode 2 stays reserved for split in existing drafts and timeline metadata.
function speakerMode(index){return index<2?index:index+1}
function speakerIndex(mode){return mode<2?mode:mode-1}
function initialLayouts(meta){
 return (meta.layouts||[{frame:0,centers:meta.centers,faceY:meta.faceY}]).map(layout=>({
  frame:layout.frame,centers:[...layout.centers],faceY:[...(layout.faceY||[])]
 }))
}
function restoreLayouts(meta){
 const saved=meta.saved?.layouts;
 if(Array.isArray(saved)&&saved.length&&saved.every((l,i)=>
  Number.isInteger(l?.frame)&&(i?l.frame>saved[i-1].frame:l.frame===0)&&l.frame<meta.frames&&
  Array.isArray(l.centers)&&l.centers.length>=2&&l.centers.every(x=>Number.isFinite(x)&&x>=0&&x<=1)&&
  Array.isArray(l.faceY)&&l.faceY.every(y=>Number.isFinite(y)&&y>=0&&y<=1)&&
  (l.zooms===undefined||Array.isArray(l.zooms)&&l.zooms.every(z=>Number.isFinite(z)&&z>=1&&z<=3))&&
  (l.cropY===undefined||Array.isArray(l.cropY)&&l.cropY.every(y=>Number.isFinite(y)&&y>=0&&y<=1))))return JSON.parse(JSON.stringify(saved));
 return initialLayouts(meta)
}
function sourceAspect(){
 return activeV.videoWidth>0&&activeV.videoHeight>0?activeV.videoWidth/activeV.videoHeight:16/9
}
function targetAspect(){
 return d?.w>0&&d?.h>0?d.w/d.h:9/16
}
function seatZoom(view,k){
 const z=Number(view?.zooms?.[k]);
 return Number.isFinite(z)?Math.max(1,Math.min(3,z)):1
}
function seatCropY(view,k){
 const y=Number(view?.cropY?.[k]);
 return Number.isFinite(y)?Math.max(0,Math.min(1,y)):.5
}
function cropMetrics(zoom=1){
 const z=Math.max(1,Math.min(3,Number(zoom)||1));
 const scaleFactor=sourceAspect()/targetAspect();
 // A source taller than the Reel fills its width and loses rows instead of columns.
 const visH=Math.min(1,scaleFactor)/z;
 const visW=1/(Math.max(1,scaleFactor)*z);
 return {z,scaleFactor,visW,visH,halfW:visW/2,halfH:visH/2}
}
function clampedSeatBox(view,k){
 const z=seatZoom(view,k),m=cropMetrics(z);
 const cx=Math.max(m.halfW,Math.min(1-m.halfW,view.centers[k]??.5));
 const cy=Math.max(m.halfH,Math.min(1-m.halfH,seatCropY(view,k)));
 return {...m,cx,cy,left:cx-m.halfW,top:cy-m.halfH}
}
function ensureSeatArrays(view,k){
 if(!Array.isArray(view.faceY))view.faceY=[];
 while(view.faceY.length<=k)view.faceY.push(.28);
 if(!Array.isArray(view.zooms))view.zooms=view.centers.map(()=>1);
 while(view.zooms.length<=k)view.zooms.push(1);
 if(!Array.isArray(view.cropY))view.cropY=view.centers.map(()=>.5);
 while(view.cropY.length<=k)view.cropY.push(.5);
}
// The automatic layout behind a view. Merged views no longer match one to one.
function autoLayout(view){
 const vi=d?.views?d.views.indexOf(view):-1,all=d?.layouts;
 if(all&&vi>=0&&all.length!==d.views.length){
  const end=d.views[vi+1]?.frame??d.frames;
  return all.find(l=>l.frame>=view.frame&&l.frame<end&&l.centers.length===view.centers.length)||null
 }
 return (vi>=0&&all?.[vi])||(vi<=0?{centers:d?.centers,faceY:d?.faceY}:null)
}
function autoSeatDefaults(view,k){
 const base=autoLayout(view);
 const hasAuto=!!(base?.centers&&k>=0&&k<base.centers.length);
 return {
  hasAuto,
  center:hasAuto?base.centers[k]:(view.centers[k]??.5),
  faceY:hasAuto?(base.faceY?.[k]??.28):.28,
  zoom:1,
  cropY:.5
 }
}
function isSeatReframed(view,k){
 if(k<0)return false;
 if(seatZoom(view,k)>1.001||Math.abs(seatCropY(view,k)-.5)>.002)return true;
 const def=autoSeatDefaults(view,k);
 if(!def.hasAuto)return false;
 return Math.abs((view.centers[k]??.5)-def.center)>.005||Math.abs((view.faceY?.[k]??.28)-def.faceY)>.005
}
function roundFrac(v,places=4){
 const p=10**places;return Math.round(v*p)/p
}
function setSeatZoom(view,k,nextZoom){
 ensureSeatArrays(view,k);
 const prevZoom=seatZoom(view,k);
 const z=roundFrac(Math.max(1,Math.min(3,Number(nextZoom)||1)),3);
 view.zooms[k]=z;
 const m=cropMetrics(z);
 if(z<=1.001){
  view.zooms[k]=1;
  view.cropY[k]=.5
 }else{
  const targetY=prevZoom<=1.001&&Math.abs(seatCropY(view,k)-.5)<.002?(view.faceY[k]??.28)+.14*m.visH:seatCropY(view,k);
  view.cropY[k]=roundFrac(Math.max(m.halfH,Math.min(1-m.halfH,targetY)),4)
 }
 view.centers[k]=roundFrac(Math.max(m.halfW,Math.min(1-m.halfW,view.centers[k]??.5)),4);
}
function setSeatPosition(view,k,nextCx,nextCy,{syncFaceY=true,clampToBox=true}={}){
 ensureSeatArrays(view,k);
 const m=cropMetrics(seatZoom(view,k));
 const cx=clampToBox?Math.max(m.halfW,Math.min(1-m.halfW,nextCx)):Math.max(0,Math.min(1,nextCx));
 view.centers[k]=roundFrac(cx,4);
 if(nextCy!=null){
  const cy=Math.max(m.halfH,Math.min(1-m.halfH,nextCy));
  view.cropY[k]=roundFrac(cy,4);
  if(syncFaceY&&m.z>1.001){
   const top=cy-m.halfH,fy=view.faceY[k]??.28;
   if(fy<top+.12*m.visH||fy>top+.88*m.visH)view.faceY[k]=roundFrac(Math.max(0,Math.min(1,top+.35*m.visH)),4)
  }
 }
}
function resetSeatFraming(view,k){
 if(k<0)return;
 ensureSeatArrays(view,k);
 const def=autoSeatDefaults(view,k);
 if(def.hasAuto){
  view.centers[k]=def.center;
  view.faceY[k]=def.faceY
 }
 view.zooms[k]=1;
 view.cropY[k]=.5
}
function layoutAt(frame){
 return (d.views||d.layouts)?.findLast(l=>l.frame<=frame)||d
}
