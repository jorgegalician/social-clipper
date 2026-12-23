function pairsFor(view){
 const ids=available(view).map(k=>view.ids[k])
 if(ids.length<2)return []
 const base=pairSeats(view).map(k=>view.ids[k])
 const pairs=[base];
 for(const a of ids)for(const b of ids){
  if(a!==b&&(a!==base[0]||b!==base[1]))pairs.push([a,b])
 }
 return pairs
}
let editingPair=null;
function closeSplitEditor(){
 editingPair=null;
 $('#splitEditor').replaceChildren();
 $('#splitEditor').hidden=true;
 $('.peopleColumns').hidden=false
}
function renderFramingChoices(view){
 const choices=$('#framingChoices');
 choices.replaceChildren();
 function add(label,color,active,select){
  const button=makeButton(label,select);
  button.style.setProperty('--tone',color);
  button.setAttribute('aria-pressed',active);
  choices.append(button)
 }
 for(const k of available(view)){
  const id=view.ids[k];
  add(personName(id),d.people[id].color,placing===id,()=>choosePlacement(id))
 }
 for(const pair of pairsFor(view)){
  add(tr('splitShort')+' · '+splitLabel(view,pair),'#ffcb78',editingPair?.join()===pair.join(),()=>openSplitEditor(pair,currentFrame()))
 }
}
function openSplitEditor(pair,frame){
 tab(false,false,true);
 pausePlayer(frame===currentFrame()?null:frame/d.fps);
 editingPair=pair;
 splitPanelSlot=0;
 $('.peopleColumns').hidden=true;
 $('#splitEditor').hidden=false;
 renderFramingChoices(layoutAt(frame));
 renderSplitEditor();
 redraw(true)
}
function renderSplitEditor(){
 const box=$('#splitEditor'),view=layoutAt(currentFrame());
 box.replaceChildren();
 splitReframeControls(box,view,pairSeats(view,editingPair))
}
function pairControls(box,view,shot){
 const seats=available(view);
 if(seats.length<2)return;
 const pair=pairSeats(view,shot?shot[2]:view.pair).map(k=>view.ids[k]);
 const row=document.createElement('div');row.className='pairRow';
 if(!shot)row.append(fmt(view.frame/d.fps)+' · ');
 const applyPair=next=>{
  if(shot)shot[2]=next;else view.pair=next;
  if(!shot)pausePlayer(view.frame/d.fps);
  changeShots()
 };
 const selects=['topPerson','bottomPerson'].map((label,j)=>{
  const select=document.createElement('select');
  select.setAttribute('aria-label',tr(label));
  for(const k of seats)select.add(new Option(personName(view.ids[k]),String(view.ids[k])));
  select.value=String(pair[j]);
  select.onchange=()=>{
   const id=Number(select.value),next=[...pair];
   if(next[1-j]===id)next[1-j]=next[j];
   next[j]=id;
   applyPair(next)
  };
  return [tr(label),select]
 });
 const swapBtn=makeButton('⇅',()=>applyPair([pair[1],pair[0]]),'swapPair');
 swapBtn.title=tr('swapPair');swapBtn.setAttribute('aria-label',tr('swapPair'));
 row.append(selects[0][0],selects[0][1],swapBtn,selects[1][0],selects[1][1]);
 if(!shot)row.append(makeButton(tr('reframeVisual'),()=>openSplitEditor(pair,layoutAt(currentFrame())===view?currentFrame():view.frame),'openReframe'));
 box.append(row)
}
function drawSplitSource(){
 const canvas=$('#splitEditor .split-wide');
 if(!canvas||!activeV?.videoWidth||activeV.readyState<2)return;
 const w=640,h=Math.round(w*activeV.videoHeight/activeV.videoWidth);
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 canvas.getContext('2d').drawImage(activeV,0,0,w,h)
}
function splitReframeControls(box,view,seats){
 if(seats.length<2||seats[0]==null||seats[1]==null)return;
 const wrap=document.createElement('div');wrap.className='split-reframe';
 const tabs=document.createElement('div');tabs.className='split-panel-tabs';
 const activeSlot=splitPanelSlot===1?1:0;
 const mkTab=(slot,labelKey)=>{
  const k=seats[slot],id=view.ids?.[k],color=id!=null?d.people[id]?.color:'var(--accent)';
  const b=document.createElement('button');
  b.setAttribute('aria-pressed',slot===activeSlot);
  const dot=document.createElement('span');dot.className='split-panel-dot';dot.style.setProperty('--pc',color);
  const txt=document.createElement('span');txt.textContent=tr(labelKey)+' · '+(id!=null?personShortName(id):'');
  b.append(dot,txt);
  b.onclick=()=>{splitPanelSlot=slot;renderSplitEditor()};
  return b
 };
 tabs.append(mkTab(0,'topPerson'),mkTab(1,'bottomPerson'));
 const k=seats[activeSlot],otherK=seats[1-activeSlot];
 const activeId=view.ids?.[k],otherId=view.ids?.[otherK];
 const activeColor=activeId!=null?d.people[activeId]?.color:'var(--accent)';
 const otherColor=otherId!=null?d.people[otherId]?.color:'var(--accent)';
 const activeLabel=tr(activeSlot?'bottomPerson':'topPerson')+' · '+(activeId!=null?personShortName(activeId):'');
 const otherLabel=tr(activeSlot?'topPerson':'bottomPerson')+' · '+(otherId!=null?personShortName(otherId):'');

 // Interactive wide video frame with draggable & corner-resizable split crop box.
 const srcWrap=document.createElement('div');srcWrap.className='split-source';
 const wide=document.createElement('canvas');wide.className='split-wide';wide.width=640;wide.height=360;
 const overlay=document.createElement('div');overlay.className='split-overlay';
 const otherBox=document.createElement('div');otherBox.className='split-other-box';
 otherBox.style.setProperty('--pc',otherColor);
 const otherTag=document.createElement('span');otherTag.className='split-box-tag';otherTag.textContent=otherLabel;
 otherBox.append(otherTag);
 otherBox.onclick=e=>{e.stopPropagation();splitPanelSlot=1-activeSlot;renderSplitEditor()};

 const boxEl=document.createElement('div');boxEl.className='cropBox split-crop-box';
 boxEl.style.setProperty('--pc',activeColor);
 const gh=document.createElement('div');gh.className='cropGridH';
 const gv=document.createElement('div');gv.className='cropGridV';
 const activeTag=document.createElement('span');activeTag.className='split-box-tag';activeTag.textContent=activeLabel;
 boxEl.append(gh,gv,activeTag);

 const zRow=document.createElement('label');zRow.className='split-zoom-row';
 const zSlider=document.createElement('input'),zVal=document.createElement('output');
 zSlider.type='range';zSlider.min=100;zSlider.max=300;zSlider.step=1;zSlider.className='split-insp-zoom';
 const xRow=document.createElement('label');xRow.className='split-zoom-row';
 const xSlider=document.createElement('input'),xVal=document.createElement('output');
 xSlider.type='range';xSlider.min=0;xSlider.max=1000;xSlider.step=1;xSlider.className='split-insp-x';
 const yRow=document.createElement('label');yRow.className='split-zoom-row';
 const ySlider=document.createElement('input'),yVal=document.createElement('output');
 ySlider.type='range';ySlider.min=0;ySlider.max=1000;ySlider.step=1;ySlider.className='split-insp-y';
 const actions=document.createElement('div');actions.className='reframe-actions';
 const resetBtn=makeButton(tr('resetFraming'),()=>{
  resetSplitPanel(view,k);
  syncSplit();redraw(true);save()
 },'splitResetFraming');

 const placeBox=(el,st)=>{
  el.style.left=((st.effX-st.visW/2)*100)+'%';
  el.style.top=(st.srcTop*100)+'%';
  el.style.width=(st.visW*100)+'%';
  el.style.height=(st.visH*100)+'%'
 };
 const syncSplit=()=>{
  const st=splitPanelState(view,k);
  const ost=splitPanelState(view,otherK);
  placeBox(boxEl,st);
  placeBox(otherBox,ost);
  const zPct=Math.max(100,Math.min(300,Math.round((st.zoom/st.base)*100)));
  zSlider.value=String(zPct);zVal.textContent=zPct+'%';
  const xSpan=st.maxX-st.minX,xOff=xSpan<=0.002;
  const xFrac=xOff?.5:(st.effX-st.minX)/xSpan;
  xSlider.value=String(Math.round(xFrac*1000));
  xVal.textContent=(xFrac*100).toFixed(0)+'%';
  xSlider.disabled=xOff;xRow.style.opacity=xOff?'.48':'';
  const yOff=st.maxTop<=0.002;
  const yFrac=yOff?.5:st.srcTop/st.maxTop;
  ySlider.value=String(Math.round(yFrac*1000));
  yVal.textContent=(yFrac*100).toFixed(0)+'%';
  ySlider.disabled=yOff;yRow.style.opacity=yOff?'.48':'';
  resetBtn.disabled=!st.custom
 };

 for(const [cls,sx,sy] of [['nw',-1,-1],['ne',1,-1],['sw',-1,1],['se',1,1]]){
  const h=document.createElement('div');h.className='cropHandle '+cls;
  h.onpointerdown=e=>{
   e.stopPropagation();e.preventDefault();
   h.setPointerCapture?.(e.pointerId);
   boxEl.classList.add('dragging');
   const rect=wide.getBoundingClientRect();
   const start=splitPanelState(view,k);
   const left0=start.effX-start.visW/2,top0=start.srcTop;
   const ax=sx>0?left0:(left0+start.visW),ay=sy>0?top0:(top0+start.visH);
   const boxAspect=targetAspect()*2;
   const maxW=sx>0?(start.end-ax):(ax-start.start);
   const maxHy=sy>0?(1-ay):ay;
   const normAspect=start.visW/start.visH;
   const maxH=Math.min(1/(2*start.base),maxHy,maxW/Math.max(0.01,normAspect));
   const minH=1/(2*3);
   const onMove=ev=>{
    const px=(ev.clientX-rect.left)/Math.max(1,rect.width);
    const py=(ev.clientY-rect.top)/Math.max(1,rect.height);
    const dxPx=(px-ax)*sx*rect.width,dyPx=(py-ay)*sy*rect.height;
    const newHPx=(dxPx*boxAspect+dyPx)/(boxAspect*boxAspect+1);
    const newH=Math.max(minH,Math.min(maxH,newHPx/Math.max(1,rect.height)));
    const newZ=Math.max(start.base,Math.min(3,1/(2*newH)));
    const newW=newH*normAspect;
    const newCx=ax+sx*newW/2;
    const newTop=sy>0?ay:(ay-newH);
    setSplitPanel(view,k,{x:newCx,y:newTop+0.42*newH,zoom:newZ});
    follow=true;syncSplit();redraw()
   };
   const onUp=()=>{
    boxEl.classList.remove('dragging');
    h.onpointermove=null;h.onpointerup=null;h.onpointercancel=null;
    save()
   };
   h.onpointermove=onMove;h.onpointerup=onUp;h.onpointercancel=onUp
  };
  boxEl.append(h)
 }
 boxEl.onpointerdown=e=>{
  if(e.target.classList?.contains('cropHandle'))return;
  e.stopPropagation();e.preventDefault();
  boxEl.setPointerCapture?.(e.pointerId);
  boxEl.classList.add('dragging');
  const rect=wide.getBoundingClientRect();
  const start=splitPanelState(view,k);
  const startX=e.clientX,startY=e.clientY;
  let moved=false;
  const onMove=ev=>{
   const dx=(ev.clientX-startX)/Math.max(1,rect.width);
   const dy=(ev.clientY-startY)/Math.max(1,rect.height);
   if(Math.abs(ev.clientX-startX)>2||Math.abs(ev.clientY-startY)>2)moved=true;
   const nextTop=Math.max(0,Math.min(start.maxTop,start.srcTop+dy));
   setSplitPanel(view,k,{x:start.effX+dx,y:nextTop+0.42*start.visH,zoom:start.zoom});
   follow=true;syncSplit();redraw()
  };
  const onUp=()=>{
   boxEl.classList.remove('dragging');
   boxEl.onpointermove=null;boxEl.onpointerup=null;boxEl.onpointercancel=null;
   if(moved)save()
  };
  boxEl.onpointermove=onMove;boxEl.onpointerup=onUp;boxEl.onpointercancel=onUp
 };
 boxEl.addEventListener('wheel',e=>{
  e.preventDefault();
  const st=splitPanelState(view,k);
  const nextZ=Math.max(st.base,Math.min(3,st.zoom*Math.exp(-e.deltaY*0.004)));
  setSplitPanel(view,k,{zoom:nextZ});
  follow=true;syncSplit();redraw();scheduleSave()
 },{passive:false});
 wide.onclick=e=>{
  const rect=wide.getBoundingClientRect();
  const px=Math.max(0,Math.min(1,(e.clientX-rect.left)/Math.max(1,rect.width)));
  const py=Math.max(0,Math.min(1,(e.clientY-rect.top)/Math.max(1,rect.height)));
  const st=splitPanelState(view,k);
  const nextTop=Math.max(0,Math.min(st.maxTop,py-0.42*st.visH));
  setSplitPanel(view,k,{x:px,y:nextTop+0.42*st.visH,zoom:st.zoom});
  follow=true;syncSplit();redraw();save()
 };
 overlay.append(otherBox,boxEl);
 srcWrap.append(wide,overlay);

 syncSplit();
 zSlider.oninput=()=>{
  const st=splitPanelState(view,k);
  const nextZ=Math.min(3,st.base*Number(zSlider.value)/100);
  setSplitPanel(view,k,{zoom:nextZ});
  follow=true;syncSplit();redraw();scheduleSave()
 };
 zSlider.onchange=()=>save();
 xSlider.oninput=()=>{
  const st=splitPanelState(view,k);
  const nextX=st.minX+(st.maxX-st.minX)*(Number(xSlider.value)/1000);
  setSplitPanel(view,k,{x:nextX});
  follow=true;syncSplit();redraw();scheduleSave()
 };
 xSlider.onchange=()=>save();
 ySlider.oninput=()=>{
  const st=splitPanelState(view,k);
  const nextTop=st.maxTop*(Number(ySlider.value)/1000);
  setSplitPanel(view,k,{y:nextTop+0.42*st.visH});
  follow=true;syncSplit();redraw();scheduleSave()
 };
 ySlider.onchange=()=>save();
 zRow.append(tr('zoom'),zSlider,zVal);
 xRow.append(tr('horizontal'),xSlider,xVal);
 yRow.append(tr('vertical'),ySlider,yVal);
 actions.append(resetBtn);
 const hint=document.createElement('p');hint.textContent=tr('splitReframeHint');
 wrap.append(tabs,srcWrap,zRow,xRow,yRow,actions,hint);
 box.append(wrap);
 drawSplitSource()
}
