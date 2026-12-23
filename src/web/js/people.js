// Shots use view-local seat numbers. People keep their own stable indices, including when excluded.
const palette=['#83c8ff','#c6a4ff','#8ce3c6','#ffa9cb','#ff9fb7','#fff17e'];
function newProfile(id){
 return {name:'',color:palette[id%palette.length],active:true}
}
function initPeople(meta){
 const saved=meta.saved;
 const profiles=Array.isArray(saved?.people)?saved.people:[];
 const count=Math.max(profiles.length,...meta.views.map(v=>v.centers.length));
 meta.people=Array.from({length:count},(_,i)=>{
  const p=profiles[i],base=newProfile(i);
  if(typeof p?.name==='string')base.name=p.name.trim().slice(0,40);
  if(typeof p?.color==='string'&&/^#[a-f0-9]{6}$/i.test(p.color))base.color=p.color;
  base.active=p?.active!==false;
  return base
 });
 for(const v of meta.views){
  if(v.splitCrops&&typeof v.splitCrops==='object'&&!Array.isArray(v.splitCrops)){
   const clean={};
   for(const [key,val] of Object.entries(v.splitCrops)){
    if(!val||typeof val!=='object')continue;
    const x=Number(val.x),y=Number(val.y),zoom=Number(val.zoom);
    if(Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(zoom))
     clean[key]={x:Math.max(0,Math.min(1,x)),y:Math.max(0,Math.min(1,y)),zoom:Math.max(.5,Math.min(3,zoom))}
   }
   v.splitCrops=Object.keys(clean).length?clean:undefined
  }else delete v.splitCrops;
  if(!Array.isArray(v.ids)||v.ids.length!==v.centers.length||new Set(v.ids).size!==v.ids.length||
     !v.ids.every(id=>Number.isInteger(id)&&meta.people[id]))v.ids=v.centers.map((_,k)=>k)
 }
}
function personName(id){return d.people[id]?.name||tr('speaker',{n:id+1})}
function personShortName(id){return d.people[id]?.name?.trim()||('P'+(id+1))}
function available(view){
 return view.centers.map((_,k)=>k).filter(k=>!view.ids||d.people[view.ids[k]]?.active)
}
function chosenSide(side,view){
 if(!view.ids)return side;
 const seats=available(view);
 if(side===2&&seats.length>=2)return 2;
 if(side!==2&&seats.includes(speakerIndex(side)))return side;
 return seats.length?speakerMode(seats[0]):-1
}
function pairSeats(view,ids){
 const seats=available(view).sort((a,b)=>view.centers[a]-view.centers[b]);
 const pair=Array.isArray(ids)?ids.map(id=>view.ids?.indexOf(id)):[];
 if(pair.length===2&&pair[0]!==pair[1]&&pair.every(k=>seats.includes(k)))return pair;
 return [seats[0],seats.at(-1)]
}
function splitLabel(view,ids){
 const seats=pairSeats(view,ids);
 if(seats.length<2||seats[0]==null||seats[1]==null||!view.ids)return tr('splitShort');
 return personShortName(view.ids[seats[0]])+' / '+personShortName(view.ids[seats[1]])
}
function addSeat(view,x,y,id=d.people.length){
 if(id===d.people.length)d.people.push(newProfile(id));
 const existing=view.ids.indexOf(id);
 const k=existing<0?view.ids.length:existing;
 view.ids[k]=id;view.centers[k]=x;
 while(view.faceY.length<k)view.faceY.push(.28);
 view.faceY[k]=y;
 if(Array.isArray(view.zooms)){while(view.zooms.length<k)view.zooms.push(1);if(existing<0)view.zooms[k]=1}
 if(Array.isArray(view.cropY)){while(view.cropY.length<k)view.cropY.push(.5);if(existing<0)view.cropY[k]=.5}
 return k
}
// Match people by where they sit. Each seat is used once, nearest first.
function matchSeats(from,to){
 const map=[],pairs=[];
 from.centers.forEach((x,k)=>to.centers.forEach((y,j)=>{if(Math.abs(x-y)<.12)pairs.push([Math.abs(x-y),k,j])}));
 for(const [,k,j] of pairs.sort((a,b)=>a[0]-b[0]))if(map[k]===undefined&&!map.includes(j))map[k]=j;
 return map
}
// Two views of one camera shot become one. The first keeps its framing. The view that shows
// more people decides who they are, because the other one missed somebody.
function mergeView(i){
 const first=d.views[i-1],second=d.views[i];
 if(!first||!second)return;
 const end=d.views[i+1]?.frame??d.frames;
 for(const v of [first,second])v.centers.forEach((_,k)=>ensureSeatArrays(v,k));
 const keep=second.centers.length>first.centers.length?second:first,other=keep===first?second:first;
 const map=matchSeats(other,keep),{ids}=keep;
 const copySeat=(k,j)=>{
  for(const key of ['centers','faceY','zooms','cropY'])keep[key][j]=other[key][k];
  if(keep.splitCrops)delete keep.splitCrops[ids[j]];
  const crop=other.splitCrops?.[other.ids[k]];
  if(crop)keep.splitCrops={...keep.splitCrops,[ids[j]]:crop}
 };
 other.ids.forEach((id,k)=>{
  // Numbers only identify people that the user has named.
  if(map[k]===undefined&&d.people[id]?.name){
   const j=ids.indexOf(id);
   if(j>=0&&!map.includes(j))map[k]=j
  }
  if(map[k]===undefined){
   if(ids.includes(id))id=d.people.findIndex((_,n)=>!ids.includes(n));
   if(id<0)id=d.people.push(newProfile(d.people.length))-1;
   map[k]=ids.length;ids.push(id);
   copySeat(k,map[k])
  }else if(other===first)copySeat(k,map[k])
 });
 const people=(v,pair)=>pairSeats(v,pair).map(k=>ids[v===keep?k:map[k]]);
 const shown=[first,second].find(v=>available(v).length>1);
 if(shown)keep.pair=people(shown,shown.pair);
 // Keep whoever is on screen, even where a shot runs across both views.
 const at=shots.findLastIndex(s=>s[0]<=second.frame);
 if(at>=0&&shots[at][0]<second.frame)shots.splice(at+1,0,[second.frame,...shots[at].slice(1)]);
 for(const s of shots){
  if(s[0]<first.frame||s[0]>=end)continue;
  const v=s[0]<second.frame?first:second;
  if(s[1]===2){if(available(v).length>1)s[2]=people(v,s[2])}
  else if(v===other&&map[speakerIndex(s[1])]!==undefined)s[1]=speakerMode(map[speakerIndex(s[1])])
 }
 const cut=shots.findIndex(s=>s[0]===second.frame);
 if(cut>0&&JSON.stringify(shots[cut].slice(1))===JSON.stringify(shots[cut-1].slice(1)))shots.splice(cut,1);
 keep.frame=first.frame;
 d.views.splice(i-1,2,keep);
 placing=null;closeSplitEditor();
 selectedShot=Math.max(0,shots.findLastIndex(s=>s[0]<=currentFrame()));
 changeShots()
}
function makeButton(text,action,cls=''){
 const b=document.createElement('button');b.textContent=text;b.className=cls;b.onclick=action;return b
}
let shownView=null,placing=null,wideTime=null,reframeEls=null;
function activeReframeSeat(view){
 if(!view?.ids||placing===null||placing>=d?.people?.length)return -1;
 return view.ids.indexOf(placing)
}
function ensureFollowOnReframe(){
 if(!d?.marked&&!follow&&!fullSplit){follow=true;}
}
function personDetailText(view,id,counts){
 const p=d.people[id],k=view.ids.indexOf(id);
 if(!p.active)return tr('excluded');
 if(k<0)return tr('offView');
 let txt=tr('shotCount',{n:counts?counts[id]:0});
 const z=seatZoom(view,k);
 if(z>1.001)txt+=' · '+z.toFixed(1)+'×';
 else if(isSeatReframed(view,k))txt+=' · '+tr('customCrop');
 return txt
}
function refreshPeople(){
 placing=null;shownView=null;
 renderShots();redraw(true);save()
}
function placePerson(view,x,y,seat=-1){
 if(placing===null)return;
 const id=placing;
 if(seat>=0&&id<d.people.length){
  const old=view.ids.indexOf(id);
  if(old>=0)view.ids[old]=view.ids[seat];
  view.ids[seat]=id
 }else addSeat(view,x,y,id);
 refreshPeople();
 const input=$('#personName'+id);
 if(input){input.focus();input.select()}
}
function syncReframeUI(view,k,id){
 const box=clampedSeatBox(view,k);
 if(reframeEls?.box){
  reframeEls.box.style.left=(box.left*100)+'%';
  reframeEls.box.style.top=(box.top*100)+'%';
  reframeEls.box.style.width=(box.visW*100)+'%';
  reframeEls.box.style.height=(box.visH*100)+'%'
 }
 if(reframeEls?.pin){
  reframeEls.pin.style.left=Math.max(14,Math.min(86,view.centers[k]*100))+'%';
  reframeEls.pin.style.top=Math.min(82,100*(view.faceY[k]??.28)+14+(k%2)*15)+'%'
 }
 if(reframeEls?.zoomIn){
  const zPct=Math.round(box.z*100);
  reframeEls.zoomIn.value=String(zPct);
  reframeEls.zoomOut.textContent=zPct+'%';
  reframeEls.xIn.value=String(Math.round(box.cx*1000));
  reframeEls.xOut.textContent=(box.cx*100).toFixed(1)+'%';
  reframeEls.yIn.value=String(Math.round(box.cy*1000));
  reframeEls.yOut.textContent=(box.cy*100).toFixed(1)+'%';
  const yDisabled=box.z<=1.001;
  reframeEls.yIn.disabled=yDisabled;
  reframeEls.yRow.classList.toggle('disabled',yDisabled);
  reframeEls.resetBtn.disabled=!isSeatReframed(view,k)
 }
 redraw()
}
function updatePeopleDetails(view){
 const counts=d.people.map(()=>0);
 for(const shot of originalFraming()?[]:shots){
  const v=layoutAt(shot[0]);
  const side=chosenSide(fullSplit?2:shot[1],v);
  const seats=side===2?pairSeats(v,fullSplit?v.pair:shot[2]):[speakerIndex(side)];
  for(const k of new Set(seats))if(v.ids[k]!=null)counts[v.ids[k]]++
 }
 const details=document.querySelectorAll('#peopleList .personInfo small');
 d.people.forEach((_,id)=>{if(details[id])details[id].textContent=personDetailText(view,id,counts)})
}
function commitReframe(view){
 drawPortraits(view);
 updatePeopleDetails(view);
 redraw(true);
 save()
}
function renderCropOverlay(view){
 const overlay=$('#cropOverlay'),bar=$('#reframeBar');
 overlay.replaceChildren();bar.replaceChildren();reframeEls=null;
 const k=activeReframeSeat(view);
 if(k<0){overlay.hidden=true;bar.hidden=true;return}
 const id=placing,person=d.people[id];
 overlay.hidden=false;bar.hidden=false;
 const boxEl=document.createElement('div');
 boxEl.className='cropBox';
 boxEl.style.setProperty('--pc',person.color);
 const gh=document.createElement('div');gh.className='cropGridH';
 const gv=document.createElement('div');gv.className='cropGridV';
 boxEl.append(gh,gv);
 const corners=[['nw',-1,-1],['ne',1,-1],['sw',-1,1],['se',1,1]];
 for(const [cls,sx,sy] of corners){
  const h=document.createElement('div');h.className='cropHandle '+cls;
  h.onpointerdown=e=>{
   e.stopPropagation();e.preventDefault();
   h.setPointerCapture?.(e.pointerId);
   boxEl.classList.add('dragging');
   const rect=$('#wide').getBoundingClientRect();
   const start=clampedSeatBox(view,k);
   const ax=start.cx-sx*start.halfW,ay=start.cy-sy*start.halfH;
   const boxAspect=targetAspect();
   const maxHy=sy>0?(1-ay):ay;
   const maxHx=(sx>0?(1-ax):ax)*start.scaleFactor;
   const maxH=Math.min(1,maxHy,maxHx);
   const onMove=ev=>{
    const px=(ev.clientX-rect.left)/Math.max(1,rect.width);
    const py=(ev.clientY-rect.top)/Math.max(1,rect.height);
    const dxPx=(px-ax)*sx*rect.width,dyPx=(py-ay)*sy*rect.height;
    const newHPx=(dxPx*boxAspect+dyPx)/(boxAspect*boxAspect+1);
    const newH=Math.max(1/3,Math.min(maxH,newHPx/Math.max(1,rect.height)));
    const newZ=roundFrac(Math.max(1,Math.min(3,1/newH)),3);
    const newW=newH/start.scaleFactor;
    const newCx=ax+sx*newW/2,newCy=ay+sy*newH/2;
    ensureSeatArrays(view,k);
    view.zooms[k]=newZ<=1.001?1:newZ;
    setSeatPosition(view,k,newCx,newZ<=1.001?.5:newCy);
    ensureFollowOnReframe();
    syncReframeUI(view,k,id)
   };
   const onUp=()=>{
    boxEl.classList.remove('dragging');
    h.onpointermove=null;h.onpointerup=null;h.onpointercancel=null;
    commitReframe(view)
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
  const rect=$('#wide').getBoundingClientRect();
  const start=clampedSeatBox(view,k);
  const startX=e.clientX,startY=e.clientY;
  let moved=false;
  const onMove=ev=>{
   const dx=(ev.clientX-startX)/Math.max(1,rect.width);
   const dy=(ev.clientY-startY)/Math.max(1,rect.height);
   if(Math.abs(ev.clientX-startX)>2||Math.abs(ev.clientY-startY)>2)moved=true;
   setSeatPosition(view,k,start.cx+dx,start.z>1.001?start.cy+dy:start.cy);
   ensureFollowOnReframe();
   syncReframeUI(view,k,id)
  };
  const onUp=()=>{
   boxEl.classList.remove('dragging');
   boxEl.onpointermove=null;boxEl.onpointerup=null;boxEl.onpointercancel=null;
   if(moved)commitReframe(view)
  };
  boxEl.onpointermove=onMove;boxEl.onpointerup=onUp;boxEl.onpointercancel=onUp
 };
 boxEl.addEventListener('wheel',e=>{
  e.preventDefault();
  const nextZ=seatZoom(view,k)*Math.exp(-e.deltaY*0.004);
  setSeatZoom(view,k,nextZ);
  ensureFollowOnReframe();
  syncReframeUI(view,k,id);
  scheduleSave()
 },{passive:false});
 overlay.append(boxEl);

 const head=document.createElement('div');head.className='reframe-head';
 const title=document.createElement('span');title.className='reframe-title';title.style.setProperty('--pc',person.color);
 const dot=document.createElement('span');dot.className='reframe-dot';
 title.append(dot,tr('reframeTitle',{name:personName(id)}));
 const btns=document.createElement('div');btns.className='reframe-btns';
 const resetBtn=makeButton(tr('resetFraming'),()=>{
  resetSeatFraming(view,k);
  syncReframeUI(view,k,id);
  commitReframe(view)
 },'reframe-reset');
 const doneBtn=makeButton(tr('done'),()=>{
  placing=null;renderPeople(view);redraw(true)
 },'reframe-done');
 btns.append(resetBtn,doneBtn);
 head.append(title,btns);
 bar.append(head);

 const mkRow=(label,min,max,cls)=>{
  const row=document.createElement('label');row.className='reframe-row '+cls;
  const lbl=document.createElement('span');lbl.textContent=label;
  const input=document.createElement('input');input.type='range';input.min=min;input.max=max;input.step=1;
  const out=document.createElement('output');
  row.append(lbl,input,out);
  bar.append(row);
  return {row,input,out}
 };
 const zCtrl=mkRow(tr('zoom'),100,300,'reframe-zoom');
 const xCtrl=mkRow(tr('horizontal'),0,1000,'reframe-x');
 const yCtrl=mkRow(tr('vertical'),0,1000,'reframe-y');
 zCtrl.input.oninput=()=>{
  setSeatZoom(view,k,Number(zCtrl.input.value)/100);
  ensureFollowOnReframe();
  syncReframeUI(view,k,id);
  scheduleSave()
 };
 zCtrl.input.onchange=()=>commitReframe(view);
 xCtrl.input.oninput=()=>{
  setSeatPosition(view,k,Number(xCtrl.input.value)/1000,null,{syncFaceY:false});
  ensureFollowOnReframe();
  syncReframeUI(view,k,id);
  scheduleSave()
 };
 xCtrl.input.onchange=()=>commitReframe(view);
 yCtrl.input.oninput=()=>{
  setSeatPosition(view,k,view.centers[k],Number(yCtrl.input.value)/1000);
  ensureFollowOnReframe();
  syncReframeUI(view,k,id);
  scheduleSave()
 };
 yCtrl.input.onchange=()=>commitReframe(view);
 const note=document.createElement('p');note.style.margin='0';
 note.textContent=tr(d.views.length<2?'reframeClipHint':'reframeViewHint');
 bar.append(note);

 const pins=$('#pins').querySelectorAll('.pin');
 const pinEl=[...pins].find(el=>Number(el.dataset.seat)===k)||null;
 reframeEls={box:boxEl,pin:pinEl,zoomIn:zCtrl.input,zoomOut:zCtrl.out,xIn:xCtrl.input,xOut:xCtrl.out,yIn:yCtrl.input,yOut:yCtrl.out,yRow:yCtrl.row,resetBtn};
 syncReframeUI(view,k,id)
}
$('#wide').onclick=e=>{
 if(placing===null)return;
 const rect=e.target.getBoundingClientRect();
 const x=Math.max(0,Math.min(1,(e.clientX-rect.left)/Math.max(1,rect.width)));
 const y=Math.max(0,Math.min(1,(e.clientY-rect.top)/Math.max(1,rect.height)));
 const view=layoutAt(currentFrame()),k=activeReframeSeat(view);
 if(k>=0){
  ensureSeatArrays(view,k);
  view.faceY[k]=roundFrac(y,4);
  const z=seatZoom(view,k);
  setSeatPosition(view,k,x,z>1.001?y+.14/z:.5,{syncFaceY:false});
  ensureFollowOnReframe();
  syncReframeUI(view,k,placing);
  commitReframe(view);
  return
 }
 placePerson(view,x,y)
};
function choosePlacement(id){
 closeSplitEditor();
 pausePlayer();placing=placing===id?null:id;
 renderPeople(layoutAt(currentFrame()));
 drawPeople(currentFrame());
 redraw(true)
}
function openVisualReframe(id,frame){
 tab(false,false,true);
 pausePlayer(frame===currentFrame()?null:frame/d.fps);
 placing=id;
 renderPeople(layoutAt(currentFrame()));
 drawPeople(currentFrame());
 redraw(true)
}
$('#newPerson').onclick=()=>choosePlacement(d.people.length);
function renderPeople(view){
 if(shownView!==view)closeSplitEditor();
 shownView=view;wideTime=null;
 renderFramingChoices(view);
 const count=d.people.filter(p=>p.active).length;
 const editingSeat=activeReframeSeat(view);
 $('#peopleTitle').textContent=tr('peopleTitle',{n:count});
 $('#newPerson').textContent=tr(placing===d.people.length?'cancel':'addSpeaker');
 $('#sourceView').classList.toggle('placing',placing!==null&&editingSeat<0);
 $('#placeHint').textContent=tr(placing===null?'peopleHint':placing===d.people.length?'placeNew':editingSeat>=0?'reframeHint':'placeExisting');
 const times=$('#viewTimes'),pins=$('#pins'),list=$('#peopleList');
 times.replaceChildren();pins.replaceChildren();list.replaceChildren();
 times.hidden=d.views.length<2;
 for(const v of d.views){
  const b=makeButton(fmt(v.frame/d.fps)+' · '+tr('peopleTitle',{n:available(v).length}),()=>{
   placing=null;pausePlayer(v.frame/d.fps)
  });
  b.setAttribute('aria-pressed',v===view);times.append(b)
 }
 const viewIndex=d.views.indexOf(view);
 if(viewIndex>0){
  const b=makeButton(tr('mergeView'),()=>{pausePlayer();mergeView(viewIndex)},'mergeView');
  b.title=tr('mergeViewHint');times.append(b)
 }
 const counts=d.people.map(()=>0);
 for(const shot of originalFraming()?[]:shots){
  const v=layoutAt(shot[0]);
  const side=chosenSide(fullSplit?2:shot[1],v);
  const seats=side===2?pairSeats(v,fullSplit?v.pair:shot[2]):[speakerIndex(side)];
  for(const k of new Set(seats))if(v.ids[k]!=null)counts[v.ids[k]]++
 }
 d.people.forEach((p,id)=>{
  const k=view.ids.indexOf(id),name=personName(id);
  const row=document.createElement('div');row.className='person';row.style.setProperty('--pc',p.color);
  const info=document.createElement('div');info.className='personInfo';
  const input=document.createElement('input');input.className='personName';input.id='personName'+id;
  input.maxLength=40;input.value=name;input.setAttribute('aria-label',tr('speaker',{n:id+1}));
  input.onfocus=()=>{if(playing)pausePlayer();input.select()};
  input.oninput=()=>{
   p.name=input.value.trim();
   if(pin)pin.textContent=personName(id);
   scheduleSave()
  };
  input.onchange=()=>{input.value=personName(id);renderFramingChoices(view);renderShots();save()};
  const detail=document.createElement('small');
  detail.textContent=personDetailText(view,id,counts);
  info.append(input,detail);
  let pin;
  if(k>=0&&p.active){
   const face=document.createElement('canvas');face.width=face.height=80;face.dataset.seat=k;
   face.title=tr('reframe');
   face.onclick=()=>choosePlacement(id);
   row.append(face);
   pin=makeButton(name,()=>{
    if(placing!==null)placePerson(view,view.centers[k],view.faceY[k]??.28,k);
    else{input.focus();input.select()}
   },'pin'+(placing===id?' editing':''));
   pin.dataset.seat=k;
   pin.style.setProperty('--pc',p.color);
   pin.style.left=Math.max(14,Math.min(86,view.centers[k]*100))+'%';
   pin.style.top=Math.min(82,100*(view.faceY[k]??.28)+14+(k%2)*15)+'%';
   pins.append(pin)
  }
  row.append(info);
  if(p.active){
   const place=makeButton(tr(k<0?'linkHere':'reframe'),()=>choosePlacement(id),'placePerson');
   place.setAttribute('aria-pressed',placing===id);
   row.append(place)
  }
  const toggle=makeButton(tr(p.active?'exclude':'restore'),()=>{
   if(playing)pausePlayer();
   const commit=()=>{p.active=!p.active;refreshPeople()};
   if(!p.active||!counts[id])return commit();
   list.querySelector('.removeConfirm')?.remove();
   const confirm=document.createElement('div');confirm.className='removeConfirm';
   confirm.append(tr('removeInfo',{name,n:counts[id]}),makeButton(tr('cancel'),()=>confirm.remove()),
     makeButton(tr('confirmRemove'),commit,'confirmRemove'));
   row.append(confirm);confirm.scrollIntoView({block:'nearest'})
  },p.active?'exclude':'restore');
  row.append(toggle);list.append(row)
 });
 renderCropOverlay(view)
}
function drawPortraits(view){
 const w=activeV.videoWidth,h=activeV.videoHeight;
 if(!w||!h||activeV.readyState<2||activeV.seeking)return;
 const size=h*.32;
 for(const face of document.querySelectorAll('#peopleList canvas')){
  const k=Number(face.dataset.seat);
  const x=Math.max(0,Math.min(w-size,w*view.centers[k]-size/2));
  const y=Math.max(0,Math.min(h-size,h*(view.faceY[k]??.28)-size/2));
  face.getContext('2d').drawImage(activeV,x,y,size,size,0,0,80,80)
 }
}
function drawPeople(frame){
 const view=layoutAt(frame);
 if(shownView!==view){placing=null;renderPeople(view)}
 const canvas=$('#wide'),w=activeV.videoWidth,h=activeV.videoHeight;
 if(!w||!h||activeV.readyState<2||activeV.seeking)return;
 // Keep a still for identification during playback. Scrubbing updates the source frame.
 const time=pictureTime??activeV.currentTime;
 if(time===wideTime||playing&&(wideTime!==null||pictureId!==null&&pictureTime===null))return;
 const portraits=wideTime===null;
 wideTime=time;
 const height=Math.round(640*h/w);
 if(canvas.height!==height)canvas.height=height;
 canvas.getContext('2d').drawImage(activeV,0,0,640,height);
 if(!portraits)return;
 drawPortraits(view)
}

