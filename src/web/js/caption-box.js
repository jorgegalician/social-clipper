const captionBox=$('#captionBox');
let customBox=null;
function currentLook(){
 return {font:$('#styleFont').value,letterCase:$('#styleCase').value,align:$('#styleAlign').value,color:$('#color').value}
}
function applyLook(look){
 $('#styleFont').value=look?.font||'';
 $('#styleCase').value=look?.letterCase||'';
 $('#styleAlign').value=look?.align||'center';
 $('#color').value=look?.color||styles[index][3];
 $('#styleName').textContent=styles[index][0];
 $('#styleNotice').textContent='';
 lastScreenSig=null
}
function restoreCaptions(state){
 $('#size').value=state?.size||config.styleSize||'.081';
 customBox=state?.captionBox?boundedCaption(state.captionBox):null;
 $('#pos').value=customBox?'custom':state?.pos||config.stylePos||'.65';
 const legacy=state?.color||(state?.index==null?config.styleColor:null);
 applyLook(state?.look||(legacy?{color:legacy}:config.styleDefaults?.[index]))
}
$('#editStyle').onclick=()=>{
 $('#filters').hidden=$('#gallery').hidden=$('#editStyle').hidden=true;
 $('#stylePanel').hidden=false;syncGalleryAnimation()
};
$('#backStyles').onclick=()=>$('#looks').click();
async function saveStyleDefault(reset){
 const i=index;
 $('#saveStyle').disabled=$('#restoreStyle').disabled=true;
 const ok=await updateConfig({defaultIndex:i,defaultLook:reset?null:currentLook()});
 $('#saveStyle').disabled=$('#restoreStyle').disabled=false;
 if(!ok||i!==index)return;
 if(reset){applyLook();redraw();save()}
 $('#styleNotice').textContent=tr(reset?'restoredStyle':'savedStyle',{name:styles[i][0]})
}
$('#saveStyle').onclick=()=>saveStyleDefault(false);
$('#restoreStyle').onclick=()=>saveStyleDefault(true);

// Coordinates are fractions of the entire output, independent of preview zoom.
function captionBounds(){
 return customBox||{x:.5,y:+$('#pos').value,w:.92,h:.2}
}
function captionHeight(){return customBox?d.h:Math.floor(d.h/2)}
// draw() clips captions to these rows of a canvas with height H.
function captionRows(H){
 const {y,h}=captionBounds(),full=customBox?H:H*2,mid=H/2+(y-.5)*full;
 return {mid,start:mid-h*full/2,size:h*full}
}
function boundedCaption({x,y,w,h}){
 const limit=(v,min,max)=>Math.max(min,Math.min(max,v));
 if(![x,y,w,h].every(Number.isFinite))return null;
 w=limit(w,.16,1);h=limit(h,.04,1);
 return {x:limit(x,w/2,1-w/2),y:limit(y,h/2,1-h/2),w,h}
}
function syncCaptionBox(){
 captionBox.hidden=!d||$('.options').hidden||!$('#captions').checked;
 if(captionBox.hidden)return;
 const {x,y,w,h}=captionBounds();
 Object.assign(captionBox.style,{left:(x-w/2)*100+'%',top:(y-h/2)*100+'%',width:w*100+'%',height:h*100+'%'})
}
function placeCaption(next){
 customBox=boundedCaption(next);
 $('#pos').value='custom';
 lastScreenSig=null;redraw()
}
for(const a of [-1,0,1])for(const b of [-1,0,1]){
 if(!a&&!b)continue;
 const handle=document.createElement('i');
 handle.dataset.a=a;handle.dataset.b=b;
 const edge=!a?'ns':!b?'ew':a===b?'nwse':'nesw';
 Object.assign(handle.style,{left:(a+1)*50+'%',top:(b+1)*50+'%',cursor:edge+'-resize'});
 captionBox.append(handle)
}
captionBox.onpointerdown=e=>{
 if(e.button!==0||busy)return;
 e.preventDefault();e.stopPropagation();
 captionBox.focus({preventScroll:true});
 captionBox.setPointerCapture?.(e.pointerId);
 const r=$('figure').getBoundingClientRect(),start=captionBounds();
 const a=+e.target.dataset.a||0,b=+e.target.dataset.b||0;
 let moved=false;
 captionBox.onpointermove=ev=>{
  if(ev.pointerId!==e.pointerId)return;
  const dx=(ev.clientX-e.clientX)/r.width,dy=(ev.clientY-e.clientY)/r.height;
  if(!moved&&Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)<2)return;
  moved=true;
  const next={...start};
  if(a){
   next.w=Math.max(.16,Math.min(start.w+a*dx,start.w/2+(a>0?1-start.x:start.x)));
   next.x+=a*(next.w-start.w)/2
  }
  if(b){
   next.h=Math.max(.04,Math.min(start.h+b*dy,start.h/2+(b>0?1-start.y:start.y)));
   next.y+=b*(next.h-start.h)/2
  }
  if(!a&&!b){
   next.x+=dx;next.y+=dy;
   if(!ev.altKey&&Math.abs(next.x-.5)<.015)next.x=.5;
   $('#captionAxis').hidden=next.x!==.5
  }
  placeCaption(next)
 };
 captionBox.onlostpointercapture=()=>{
  captionBox.onpointermove=null;
  $('#captionAxis').hidden=true;
  if(moved)save()
 }
};
captionBox.ondblclick=()=>{
 customBox=null;$('#pos').value='.65';lastScreenSig=null;redraw();save()
};
captionBox.onkeydown=e=>{
 if(e.key==='Escape'){captionBox.blur();return}
 if(['Backspace','Delete'].includes(e.key)){e.stopPropagation();return}
 const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
 if(!delta)return;
 e.preventDefault();e.stopPropagation();
 const box=captionBounds(),step=e.shiftKey?10:1;
 placeCaption({...box,x:box.x+delta[0]*step/d.w,y:box.y+delta[1]*step/d.h});scheduleSave()
};

