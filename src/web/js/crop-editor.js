// The crop box and sliders shared by people and the single shot.
function syncCropEditor(els,view,k,custom){
 const box=clampedSeatBox(view,k),zPct=Math.round(box.z*100);
 Object.assign(els.box.style,{left:box.left*100+'%',top:box.top*100+'%',width:box.visW*100+'%',height:box.visH*100+'%'});
 els.zoom.input.value=String(zPct);
 els.zoom.out.textContent=zPct+'%';
 for(const [ctrl,center,size] of [[els.x,box.cx,box.visW],[els.y,box.cy,box.visH]]){
  ctrl.input.value=String(Math.round(center*1000));
  ctrl.out.textContent=(center*100).toFixed(1)+'%';
  ctrl.input.disabled=size>.999;
  ctrl.row.classList.toggle('disabled',size>.999)
 }
 els.resetBtn.disabled=!custom
}
function cropEditor(overlay,bar,view,k,{color,title,note,zoom,reset,changed,commit,done}){
 const boxEl=document.createElement('div');
 boxEl.className='cropBox';
 boxEl.style.setProperty('--pc',color);
 const gh=document.createElement('div');gh.className='cropGridH';
 const gv=document.createElement('div');gv.className='cropGridV';
 boxEl.append(gh,gv);
 function drag(el,e,move,end){
  e.stopPropagation();e.preventDefault();
  el.setPointerCapture?.(e.pointerId);
  boxEl.classList.add('dragging');
  el.onpointermove=move;
  el.onpointerup=el.onpointercancel=()=>{
   boxEl.classList.remove('dragging');
   el.onpointermove=el.onpointerup=el.onpointercancel=null;
   end()
  }
 }
 for(const [cls,sx,sy] of [['nw',-1,-1],['ne',1,-1],['sw',-1,1],['se',1,1]]){
  const h=document.createElement('div');h.className='cropHandle '+cls;
  h.onpointerdown=e=>{
   const rect=overlay.getBoundingClientRect();
   const start=clampedSeatBox(view,k),fullH=start.visH*start.z;
   const ax=start.cx-sx*start.halfW,ay=start.cy-sy*start.halfH;
   const boxAspect=targetAspect();
   const maxH=Math.min(fullH,sy>0?1-ay:ay,(sx>0?1-ax:ax)*start.scaleFactor);
   drag(h,e,ev=>{
    const px=(ev.clientX-rect.left)/Math.max(1,rect.width);
    const py=(ev.clientY-rect.top)/Math.max(1,rect.height);
    const dxPx=(px-ax)*sx*rect.width,dyPx=(py-ay)*sy*rect.height;
    const newHPx=(dxPx*boxAspect+dyPx)/(boxAspect*boxAspect+1);
    const newH=Math.max(fullH/3,Math.min(maxH,newHPx/Math.max(1,rect.height)));
    const newZ=roundFrac(Math.max(1,Math.min(3,fullH/newH)),3);
    ensureSeatArrays(view,k);
    view.zooms[k]=newZ<=1.001?1:newZ;
    setSeatPosition(view,k,ax+sx*newH/start.scaleFactor/2,ay+sy*newH/2);
    changed()
   },commit)
  };
  boxEl.append(h)
 }
 boxEl.onpointerdown=e=>{
  if(e.target.classList?.contains('cropHandle'))return;
  const rect=overlay.getBoundingClientRect(),start=clampedSeatBox(view,k);
  let moved=false;
  drag(boxEl,e,ev=>{
   const dx=ev.clientX-e.clientX,dy=ev.clientY-e.clientY;
   if(Math.abs(dx)>2||Math.abs(dy)>2)moved=true;
   setSeatPosition(view,k,start.cx+dx/Math.max(1,rect.width),start.cy+dy/Math.max(1,rect.height));
   changed()
  },()=>{if(moved)commit()})
 };
 boxEl.addEventListener('wheel',e=>{
  e.preventDefault();
  zoom(seatZoom(view,k)*Math.exp(-e.deltaY*0.004));
  changed();scheduleSave()
 },{passive:false});
 overlay.replaceChildren(boxEl);

 const head=document.createElement('div');head.className='reframe-head';
 const titleEl=document.createElement('span');titleEl.className='reframe-title';titleEl.style.setProperty('--pc',color);
 const dot=document.createElement('span');dot.className='reframe-dot';
 titleEl.append(dot,tr('reframeTitle',{name:title}));
 const btns=document.createElement('div');btns.className='reframe-btns';
 const resetBtn=makeButton(tr('resetFraming'),()=>{reset();changed();commit()},'reframe-reset');
 btns.append(resetBtn);
 if(done)btns.append(makeButton(tr('done'),done,'reframe-done'));
 head.append(titleEl,btns);
 bar.replaceChildren(head);

 const slider=(key,min,max,cls,apply)=>{
  const row=document.createElement('label');row.className='reframe-row '+cls;
  const lbl=document.createElement('span');lbl.textContent=tr(key);
  const input=document.createElement('input');input.type='range';input.min=min;input.max=max;input.step=1;
  const out=document.createElement('output');
  row.append(lbl,input,out);
  bar.append(row);
  input.oninput=()=>{apply(Number(input.value));changed();scheduleSave()};
  input.onchange=commit;
  return {row,input,out}
 };
 const z=slider('zoom',100,300,'reframe-zoom',v=>zoom(v/100));
 const x=slider('horizontal',0,1000,'reframe-x',v=>setSeatPosition(view,k,v/1000,null,{syncFaceY:false}));
 const y=slider('vertical',0,1000,'reframe-y',v=>setSeatPosition(view,k,view.centers[k],v/1000));
 const noteEl=document.createElement('p');noteEl.style.margin='0';noteEl.textContent=note;
 bar.append(noteEl);
 return {box:boxEl,zoom:z,x,y,resetBtn}
}
