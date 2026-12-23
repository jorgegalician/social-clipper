function renderInspector(){
 const box=$('#shotInspector');box.replaceChildren();
 if(!d||singleShot||!shots.length)return;
 if(originalFraming()){
  const head=document.createElement('div');head.className='insp-head';
  const title=document.createElement('span');title.className='insp-title';title.textContent=tr('originalFraming');
  head.append(title,makeButton(tr('useAutoCuts'),()=>$('#reset').onclick(),'useAutoCuts'));
  const note=document.createElement('p');note.textContent=tr('originalNote')+(d.framing?'':' '+tr('originalApprox'));
  box.append(head,note);
  return
 }
 if(fullSplit){
  const head=document.createElement('div');head.className='insp-head';
  const title=document.createElement('span');title.className='insp-title';
  title.textContent=tr('fullSplitInfo');
  const backBtn=document.createElement('button');backBtn.textContent=tr('backToCuts');
  backBtn.style.cssText='background:#3d374c;font-size:12px;padding:5px 10px';
  backBtn.onclick=()=>{fullSplit=false;changeShots()};
  head.append(title,backBtn);
  const note=document.createElement('p');note.textContent=tr('fullSplitNote');
  box.append(head,note);
  for(const view of d.views)pairControls(box,view);
  return
 }
 selectedShot=Math.max(0,Math.min(shots.length-1,selectedShot));
 const i=selectedShot,[frame,requested]=shots[i],end=shots[i+1]?.[0]??d.frames;
 const side=chosenSide(requested,layoutAt(frame));
 const head=document.createElement('div');head.className='insp-head';
 const title=document.createElement('span');title.className='insp-title';
 title.textContent=tr('shotLabel',{n:i+1})+' · '+(frame/d.fps).toFixed(2)+' s → '+(end/d.fps).toFixed(2)+' s ('+((end-frame)/d.fps).toFixed(2)+' s)';
 head.append(title);box.append(head);

 const pills=document.createElement('div');pills.className='mode-pills';
 const view=layoutAt(frame);
 const seats=available(view)
 const current=side===2?pairSeats(view,shots[i][2]).map(k=>view.ids[k]):null
 const pairs=pairsFor(view)
 function useShot(mode,pair){
  shots[i]=pair?[frame,2,[...pair]]:[frame,mode];follow=true
  if(shotIndex()!==i)pausePlayer(frame/d.fps)
  changeShots()
 }
 function option(mode,pair){
  const b=makeButton(pair?tr('splitShort')+' · '+splitLabel(view,pair):modeLabel(mode,frame),()=>useShot(mode,pair),pair?'m-2':mode>2?'extra':'m-'+mode)
  b.setAttribute('aria-pressed',pair?current?.join()===pair.join():mode===side)
  b.style.setProperty('--tone',pair?'#ffcb78':d.people[view.ids[speakerIndex(mode)]].color)
  pills.append(b)
 }
 seats.forEach(k=>option(speakerMode(k)))
 pairs.forEach(pair=>option(2,pair))
 box.append(pills)
 if(current)pairControls(box,view,shots[i]);
 if(side>=0)box.append(makeButton(tr('reframeVisual'),()=>{
  const at=shotIndex()===i&&layoutAt(currentFrame())===view?currentFrame():frame;
  if(current)openSplitEditor(current,at);
  else openVisualReframe(view.ids[speakerIndex(side)],at)
 },'openReframe'));

 if(i>0){
  const nudge=document.createElement('div');nudge.className='cut-nudge';
  const lbl=document.createElement('span');lbl.textContent=tr('startCut')+':';
  const timeTxt=document.createElement('span');timeTxt.className='cut-time';timeTxt.textContent=(frame/d.fps).toFixed(2)+' s';
  const mkNudge=(txt,delta)=>{
   const b=document.createElement('button');b.textContent=txt;
   b.onclick=()=>{shift(i,shots[i][0]+delta);save()};return b
  };
  const prevBtn=document.createElement('button');prevBtn.textContent='▶ '+tr('preview');
  prevBtn.onclick=()=>preview(i);
  const remBtn=document.createElement('button');remBtn.className='danger';remBtn.textContent=tr('remove');
  remBtn.disabled=shots.length<2;
  remBtn.onclick=()=>removeShot(i);
  nudge.append(lbl,mkNudge('−5f',-5),mkNudge('−1f',-1),timeTxt,mkNudge('+1f',1),mkNudge('+5f',5),prevBtn,remBtn);
  box.append(nudge)
 }else if(shots.length>1){
  const nudge=document.createElement('div');nudge.className='cut-nudge';
  const remBtn=document.createElement('button');remBtn.className='danger';remBtn.textContent=tr('remove');
  remBtn.onclick=()=>removeShot(0);
  nudge.append(remBtn);
  box.append(nudge)
 }
}
