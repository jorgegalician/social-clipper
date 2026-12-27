// Runs in the page world, using the editor's controls and rendered canvases.
function field(selector, value) {
  const el = $(selector);
  el.value = value;
  for (const type of ['input','change']) el.dispatchEvent(new Event(type, {bubbles:true}));
}

function key(key) {
  window.dispatchEvent(new KeyboardEvent('keydown', {key,code:key===' '?'Space':'KeyX'}));
}

function checkShot(check, expected) {
  const film = $('#footage'), ctx = film.getContext('2d');
  const widths = [];
  for (const [i,y] of [0.25,0.65].entries()) {
    const row = ctx.getImageData(0,film.height*y,film.width,1).data;
    let red=0, blue=0, white=0;
    for (let x=0; x<row.length; x+=4) {
      if (row[x]>180 && row[x+2]<80) red++;
      if (row[x+2]>180 && row[x]<80) blue++;
      if (Math.min(row[x],row[x+1],row[x+2])>200) white++;
    }
    const left = expected==='left' || (expected==='split' && i===0);
    check((left?red:blue)>film.width*.72 && white>8, expected+' crop row '+i+': '+[red,blue,white]);
    widths.push(white);
  }
  return widths;
}

async function verifyEditor(check, wait, report) {
  async function jump(t, mode) {
    let seeked = false;
    const onSeeked = () => { seeked = true; };
    activeV.addEventListener('seeked', onSeeked, {once: true});
    seekTo(t);
    const started = activeV.seeking;
    for(let i=0;i<100 && (activeV.seeking || (started && !seeked));i++) await wait(20);
    activeV.removeEventListener('seeked', onSeeked);
    check(!activeV.seeking && Math.abs(activeV.currentTime-t)<.04,'seek '+t);
    return checkShot(check,mode);
  }
  $('#focus').click();
  await jump(.5,'left');
  await jump(2.5,'right');
  await jump(4.5,'split');
  check(!$('#refresh'),'removed redundant refresh button');
  check(getComputedStyle($('#source')).webkitAppearance==='none'||getComputedStyle($('#source')).appearance==='none','styled dropdowns');
  check(follow && !$('#follow'),'automatic speaker tracking');
  d.marked=false;d.framing=[.7,1,.5];follow=false;redraw(true);
  const originalBlocks=[...document.querySelectorAll('.tl-clip strong')].map(x=>x.textContent);
  check(originalBlocks.length===1 && originalBlocks[0]===tr('originalFraming') && $('#split').disabled,'original framing block');
  await jump(.5,'right');
  check(cuts().length===0 && cuts(true)[0][1]===.7,'original framing cuts');
  $('#shotInspector .useAutoCuts').click();
  check(follow && document.querySelectorAll('.tl-clip').length===3 && !$('#split').disabled,'automatic cuts replace original framing');
  checkShot(check,'left');
  d.marked=true;delete d.framing;
  await jump(1,'left');
  for(const [side,mode] of ['left','right','split'].entries()){
    $('.mode-pills .m-'+side).click();
    checkShot(check,mode);
  }
  document.querySelectorAll('#shotInspector .m-2')[1].click();
  check(d.people.length===2 && shots.length===3 && cuts()[0][2]===.7 && cuts()[0][3]===.3,'reversed shot preset');
  check(document.querySelectorAll('#shotInspector .m-2').length===2,'both split orders available');
  $('.swapPair').click();
  checkShot(check,'split');
  for(const [x,mode] of [[.7,'right'],[.3,'left']]){
    $('#peopleTab').click();
    $('#newPerson').click();
    const rect=$('#wide').getBoundingClientRect();
    $('#wide').dispatchEvent(new MouseEvent('click',{clientX:rect.left+x*rect.width,clientY:rect.top+.3*rect.height}));
    $('#focus').click();
    const extra=document.querySelectorAll('.mode-pills .extra');
    extra[extra.length-1].click();
    $('.openReframe').click();
    field('#reframeBar .reframe-x input',String(x*1000));
    $('#focus').click();
    await jump(.5,mode);
    check(shots[0][1]===d.people.length && cuts()[0][1]===x,'added person crop');
  }
  $('#reset').click();
  check(layoutAt(0).centers.length===4,'reset discarded people');
  $('#peopleTab').click();
  for(let id of [3,2]){
    $('#personName'+id).closest('.person').querySelector('.exclude').click();
    $('.confirmRemove')?.click();
  }
  check(available(layoutAt(0)).length===2,'exclude manual speakers');
  await jump(.5,'left');
  const baseLeft=checkShot(check,'left');
  const beforeBrowse=JSON.stringify(cuts());
  $('#framingChoices').children[2].click();
  checkShot(check,'split');
  check(JSON.stringify(cuts())===beforeBrowse,'browsing a split must preserve the edit');
  $('#framingChoices').children[0].click();
  checkShot(check,'left');
  $('.reframe-done').click();
  document.querySelectorAll('#peopleList .person canvas')[1].click();
  check(!$('#cropOverlay').hidden && !$('#reframeBar').hidden && !$('#reframeBadge').hidden,'reframe overlay visible');
  check($('#placeHint').hidden,'one hint while reframing');
  $('.reframe-done').click();
  const nameInput=$('#peopleList .personName');
  check(nameInput.offsetWidth<$('#peopleList .personInfo').offsetWidth/2,'the name field is only as wide as the name');
  nameInput.click();
  check($('#reframeBar').hidden,'clicking a name must not reframe');
  document.querySelectorAll('#peopleList .person')[1].click();
  check(!$('#reframeBar').hidden,'clicking a person row reframes');
  checkShot(check,'right');
  $('.reframe-done').click();
  check($('#cropOverlay').hidden && $('#reframeBar').hidden && $('#reframeBadge').hidden,'reframe overlay closed');
  checkShot(check,'left');
  document.querySelectorAll('#peopleList .person canvas')[0].click();
  field('#reframeBar .reframe-zoom input','180');
  field('#reframeBar .reframe-y input','380');
  const zoomedLeft=checkShot(check,'left');
  check(zoomedLeft[0]>baseLeft[0]*1.6,'manual person zoom widens crop '+baseLeft+' -> '+zoomedLeft);
  check(cuts()[0].length===4 && cuts()[0][2]===1.8 && cuts()[0][3]===.38,'zoomed person cut '+JSON.stringify(cuts()[0]));
  check(cuts()[1].length===2,'other person stays unzoomed '+JSON.stringify(cuts()[1]));
  $('.reframe-reset').click();
  check(cuts()[0].length===2 && cuts()[0][1]===.3,'reset person framing '+JSON.stringify(cuts()[0]));
  $('.reframe-done').click();
  $('#focus').click();
  await jump(1,'left');
  $('#fullSplitBtn').click();
  check($('#split').disabled && cuts().length===1 && cuts()[0][1]==='split','full split');
  const baseSplit=checkShot(check,'split');
  check(!$('#splitZoom') && cuts()[0][4]===.5,'automatic split panel geometry');
  $('.openReframe').click();
  check(!$('#people').hidden && $('#framing').hidden,'split opens in Framing');
  const splitWide=$('.split-reframe .split-wide');
  const splitRect=splitWide.getBoundingClientRect();
  check(splitRect.width>100 && $('.split-crop-box') && $('.split-other-box'),'interactive split crop box');
  const se=$('.split-crop-box .cropHandle.se');
  se.setPointerCapture=()=>{};
  const seRect=se.getBoundingClientRect();
  se.dispatchEvent(new PointerEvent('pointerdown',{pointerId:1,clientX:seRect.left+seRect.width/2,clientY:seRect.top+seRect.height/2}));
  se.dispatchEvent(new PointerEvent('pointermove',{pointerId:1,clientX:seRect.left-splitRect.width*.20,clientY:seRect.top-splitRect.height*.35}));
  se.dispatchEvent(new PointerEvent('pointerup',{pointerId:1,clientX:seRect.left-splitRect.width*.20,clientY:seRect.top-splitRect.height*.35}));
  const zoomedSplit=checkShot(check,'split');
  check(zoomedSplit[0]>baseSplit[0]*1.3 && Math.abs(zoomedSplit[1]-baseSplit[1])<=3,'independent top split zoom '+baseSplit+' -> '+zoomedSplit);
  check(cuts()[0].length===8 && cuts()[0][4]>cuts()[0][7]*1.3,'per-panel split zoom cut '+JSON.stringify(cuts()[0]));
  const cropBox=$('.split-crop-box');
  cropBox.setPointerCapture=()=>{};
  const boxRect=cropBox.getBoundingClientRect();
  cropBox.dispatchEvent(new PointerEvent('pointerdown',{pointerId:1,clientX:boxRect.left+boxRect.width/2,clientY:boxRect.top+boxRect.height/2}));
  cropBox.dispatchEvent(new PointerEvent('pointermove',{pointerId:1,clientX:boxRect.left+boxRect.width/2+splitRect.width*.52,clientY:boxRect.top+boxRect.height/2+splitRect.height*.06}));
  cropBox.dispatchEvent(new PointerEvent('pointerup',{pointerId:1,clientX:boxRect.left+boxRect.width/2+splitRect.width*.52,clientY:boxRect.top+boxRect.height/2+splitRect.height*.06}));
  check(cuts()[0][2]>.65,'drag split crop box freely crosses video midpoint '+JSON.stringify(cuts()[0]));
  checkShot(check,'right');
  check(seatZoom(layoutAt(0),0)===1,'split reframe must not alter single-shot zoom');
  $('.split-other-box').click();
  check(document.querySelectorAll('.split-panel-tabs button')[1].getAttribute('aria-pressed')==='true','switch split panel by clicking other box');
  document.querySelectorAll('.split-panel-tabs button')[0].click();
  $('.splitResetFraming').click();
  check(cuts()[0].length===7 && cuts()[0][4]===.5,'reset split panel framing '+JSON.stringify(cuts()[0]));
  $('#focus').click();
  $('#fullSplitBtn').click();
  checkShot(check,'left');
  const previousCuts=JSON.stringify(cuts());
  $('#singleShot').click();
  key('x');
  check($('#split').hidden && $('#peopleTab').hidden && $('#tlShots').children.length===1,'single shot tools');
  const sourceBox=$('#singleOverlay .cropBox'),bounds=$('#singleSource').getBoundingClientRect();
  sourceBox.setPointerCapture=()=>{};
  const startX=Math.round(bounds.left+bounds.width/2),distance=Math.round(bounds.width*.2);
  const center=Math.round((.5+distance/bounds.width)*10000)/10000;
  for(const [type,x] of [['pointerdown',startX],['pointermove',startX+distance],['pointerup',startX+distance]]){
    sourceBox.dispatchEvent(new PointerEvent(type,{pointerId:1,clientX:x,clientY:bounds.top+bounds.height/2}));
  }
  checkShot(check,'right');
  const corner=$('#singleOverlay .cropHandle.se'),grip=corner.getBoundingClientRect();
  corner.setPointerCapture=()=>{};
  for(const [type,move] of [['pointerdown',0],['pointermove',-.4],['pointerup',-.4]])
    corner.dispatchEvent(new PointerEvent(type,{pointerId:1,clientX:grip.left+grip.width/2,clientY:grip.top+grip.height/2+move*bounds.height}));
  check(seatZoom(singleCrop,0)>1.2,'drag a corner to zoom the single shot '+seatZoom(singleCrop,0));
  $('#singleBar .reframe-reset').click();
  field('#singleBar .reframe-x input',String(center*1000));
  field('#singleBar .reframe-zoom input','150');
  await jump(4.5,'right');
  check(JSON.stringify(cuts())===JSON.stringify([[0,center,1.5,.5]]),'fixed crop '+JSON.stringify(cuts()));
  $('#singleBar .reframe-reset').click();
  check(JSON.stringify(cuts())==='[[0,0.5]]','reset single shot');
  $('#multipleShots').click();
  check(JSON.stringify(cuts())===previousCuts && !$('#peopleTab').hidden,'restore multiple shots');
  await jump(1,'left');
  const width=$('#tlTrack').offsetWidth;
  for(const zoom of [2,4,2,1]){
    if(zoom===4)key('+');
    else if(zoom===1)key('-');
    else $(tlZoom<zoom?'#more':'#less').click();
    check(Math.abs($('#tlTrack').offsetWidth-width*zoom)<4,'timeline zoom '+zoom);
  }
  key('x');
  check(shots.length===4 && shots[1][0]===30,'X cut');
  checkShot(check,'right');
  $('#removeShotBtn').click();
  check(shots.length===3,'remove cut');
  $('#split').click();
  check(shots.length===4,'button cut');
  $('#undo').click();
  check(shots.length===3 && !$('#redo').disabled,'undo button cut');
  checkShot(check,'left');
  $('#redo').click();
  check(shots.length===4 && $('#redo').disabled,'redo button cut');
  checkShot(check,'right');
  historyCommand(false);
  check(shots.length===3,'undo menu command');
  $('#split').click();
  check(shots.length===4 && $('#redo').disabled,'new edit clears redo');
  $('#reset').click();
  const handle=$('.tl-handle'), rect=$('#tlTrack').getBoundingClientRect();
  handle.setPointerCapture=()=>{};
  for(const type of ['pointerdown','pointermove','pointerup']){
    handle.dispatchEvent(new PointerEvent(type,{pointerId:1,clientX:rect.left+rect.width*.3}));
  }
  check(shots[1][0]===54,'drag boundary');
  // 56/30 and 119/30 round down in WebKit. Jump directly to a cut,
  // then cross it again from less than the usual 10 ms seek tolerance.
  const original=shots;
  shots=[[0,0],[56,1],[90,2],[119,0]];
  await jump(56/30,'right');
  await jump(119/30-.005,'split');
  await jump(119/30,'left');
  shots=original;
  await jump(53/30,'left');
  await jump(54/30,'right');
  key(' ');
  await wait(500+(Number(await report('latency',''))||0)); // Bluetooth output starts later
  check(playing && playhead>2,'space start');
  document.querySelectorAll('#tlShots .tl-clip')[0].click();
  for(let i=0;i<50 && (!playing || activeV.paused || activeV.seeking || playhead>=1 || playhead<.05);i++) await wait(20);
  check(playing && !activeV.paused && selectedShot===0 && playhead>=.05 && playhead<1,'click shot while playing must keep playing');
  key(' ');
  check(!playing && activeV.paused,'space pause');
  await report('log','PASS framing, zoom, shot controls, cut boundary and keyboard');

  $('#looks').click();
  check(!$('.options').hidden,'caption options visible on Styles tab');
  await jump(.4,'left');
  await verifyCaptionEditing(check);
  verifyStyles(check);
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
    const thumb=$('#gallery canvas'), tctx=thumb.getContext('2d');
    const snap=()=>{
      const data=tctx.getImageData(0,0,thumb.width,thumb.height).data;
      let h=0;
      for(let i=0;i<data.length;i+=16)h=(Math.imul(h,31)+data[i]+data[i+1]*7+data[i+2]*11+data[i+3])|0;
      return h;
    };
    const before=snap();
    let changed=false;
    for(let i=0;i<16 && !changed;i++){await wait(50);changed=snap()!==before}
    check(galleryRafId!==0 && changed,'gallery thumbnails animate without hover');
  }
  await report('log','PASS '+styles.length+' caption styles, motion, position, size, color and visibility');
  $('#edit').click();
  check(galleryRafId===0 && $('.options').hidden,'gallery thumbnails and style options hidden on Transcript tab');
  const input=$('#lines input');
  input.focus();
  key('x'); key(' ');
  check(!playing && shots.length===3,'shortcuts while editing');
  field('#lines input','Green sky.');
  input.blur();
  $('#peopleTab').click();
  field('#personName1','Guest');
  await wait(500); // allow the 250 ms autosave to run before terminating this host
  check(!saveTimer && !$('#status').classList.contains('error'),'autosave');
}

async function verifyCaptionEditing(check){
  check($('#stylePanel').hidden && !captionBox.hidden,'one-click styles by default');
  $('#editStyle').click();
  check(!$('#stylePanel').hidden && $('#gallery').hidden,'optional style editor');
  field('#styleFont','Georgia');field('#styleAlign','right');field('#styleCase','upper');field('#color','#12abcd');
  await $('#saveStyle').onclick();
  const saved=(await send('getConfig')).styleDefaults[0];
  check(saved.font==='Georgia' && saved.align==='right' && saved.letterCase==='upper' && saved.color==='#12abcd','per-style default on disk');
  $('#backStyles').click();$('#gallery').children[1].click();
  check(!currentLook().font && currentLook().color===styles[1][3],'style defaults isolated');
  $('#gallery').children[0].click();
  check(currentLook().font==='Georgia' && currentLook().color==='#12abcd','reuse saved appearance');
  $('#editStyle').click();await $('#restoreStyle').onclick();
  check(!(await send('getConfig')).styleDefaults[0] && !currentLook().font && currentLook().color===styles[0][3],'factory style restored');
  $('#backStyles').click();
  const original=groups[0].text;
  groups[0].text='Make every moment count';
  placeCaption({x:.25,y:.1,w:.4,h:.1});
  const w=d.w,h=d.h,ctx=screenCanvas.getContext('2d');
  check(screenCanvas.height===h && $('#pos').value==='custom','full preview for free placement');
  for(const [i,[name]] of styles.entries()){
    draw(screenCanvas,.4,i);
    const data=ctx.getImageData(0,0,w,h).data;
    let visible=0;
    for(let n=3;n<data.length;n+=4)if(data[n]>40){
      const x=(n>>2)%w,y=Math.floor(n/4/w);
      if(x<w*.05-1||x>w*.45+1||y<h*.05-1||y>h*.15+1)throw Error(name+' outside custom box');
      visible++
    }
    check(visible>100,name+' missing from custom box')
  }
  groups[0].text=original;
  captionBox.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}));
  check(Math.abs(customBox.x-.25-1/w)<1e-6,'one pixel keyboard nudge');
  captionBox.ondblclick();
  check(!customBox && screenCanvas.height===h/2,'reset caption placement');
}

function verifyStyles(check) {
  const ctx=screenCanvas.getContext('2d'), w=screenCanvas.width, h=screenCanvas.height;
  function pixels(){
    const data=ctx.getImageData(0,0,w,h).data;
    const mid=w/2;
    let count=0,green=0,left=0,right=0,sum=0,hash=0,minX=w,maxX=0,maxY=0;
    for(let i=0;i<data.length;i+=4){
      if(data[i+3]<30)continue;
      const x=(i/4)%w, y=Math.floor(i/4/w);
      count++; sum+=y;minX=Math.min(minX,x);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
      hash=(Math.imul(hash,31)+i+data[i]+data[i+1]*7+data[i+2]*11+data[i+3])|0;
      if(data[i+1]>180 && data[i]<60 && data[i+2]<60){
        green++; if(x<mid)left++;else right++;
      }
    }
    return {count,green,left,right,y:sum/count,hash,minX,maxX,maxY};
  }
  function at(t){ playhead=t; redraw(); return pixels(); }
  check(styles.length>=32 && $('#gallery').children.length===styles.length,'style gallery');
  check((!$('#fitCaptions') && !edits().fitCaptions && $('#platform').disabled && $('#platform').value==='reels') && $('#guides').hidden,'safe zone defaults');
  $('#filters').children[3].click();
  check(galleryItems.length===1 && galleryItems[0].index===4,'single word tag');
  $('#filters').children[0].click();
  const original=groups[0].text;
  groups[0].text='Make every moment count';
  const centered=at(.4);
  check(centered.count>500 && centered.minX>=0 && centered.maxX<w && Math.abs((centered.minX+centered.maxX)/2-w/2)<w*.04,'lower centered '+JSON.stringify(centered));
  const stage=()=>JSON.stringify([$('figure'),$('#guideBar')].map(el=>el.getBoundingClientRect())),stageBefore=stage();
  $('#showGuides').click();
  check(stage()===stageBefore,'overlay switches must not move the preview');
  check(!$('#guides').hidden && $('#guides svg').getBoundingClientRect().width>0 && pixels().hash===centered.hash,'preview guides');
  check(!$('.chrome')&&!$('#platform').disabled,'safe area only');
  $('#showUI').click();
  for(const platform of ['reels','shorts','tiktok']){
    field('#platform',platform);
    check($('#guides .chrome text')?.textContent===platforms[platform].title,'platform icons '+platform);
    const a=pixels();
    check(a.hash===centered.hash && Math.abs((a.minX+a.maxX)/2-w/2)<w*.04,'platform '+platform+' must not shift captions '+JSON.stringify(a));
  }
  $('#showGuides').click();
  check(!$('#platform').disabled && $('#guides .safeArea').getAttribute('visibility')==='hidden' && $('#guides .chrome'),'interface only');
  $('#showUI').click();
  check($('#platform').disabled && $('#guides').hidden,'platform selector off');
  field('#platform','reels');
  $('#showGuides').click();
  field('#pos','.54');
  const middle=pixels();
  check(middle.count>500 && Math.abs((middle.minX+middle.maxX)/2-w/2)<w*.04 && middle.y<centered.y,'middle centered '+JSON.stringify(middle));
  field('#pos','.42');
  const upper=pixels();
  check(upper.count>500 && Math.abs((upper.minX+upper.maxX)/2-w/2)<w*.04 && upper.y<middle.y,'upper centered '+JSON.stringify(upper));
  field('#pos','.65');
  $('#showGuides').click();
  check($('#guides').hidden && pixels().hash===centered.hash,'hiding guides moved captions');
  for(const [i,[name]] of styles.entries()){
    for(const t of [.03,.4,1.52]){
      draw(screenCanvas,t,i);
      const a=pixels();
      check(a.count && a.minX>=0 && a.maxX<w && a.maxY<h,name+' frame bounds '+JSON.stringify(a));
      if(t===1.52)check(Math.abs((a.minX+a.maxX)/2-w/2)<w*.06,name+' centered '+JSON.stringify(a));
    }
  }
  groups[0].text=original;

  const unique=new Set();
  for(const [i,[name]] of styles.entries()){
    $('#gallery').children[i].click();
    check(index===i,'select '+name);
    const early=at(.05), a=at(.4), b=at(1.4);
    check(a.count>500 && b.count>500 && Math.abs(a.y/h-.8)<.12,name+' layout');
    if(i!==3)check(a.hash!==b.hash,name+' word transition');
    if(![8,15,17,21].includes(i))check(early.hash!==a.hash,name+' entry animation '+JSON.stringify([early,a]));
    if(i>=24){
      const late=at(.18);
      check(late.hash!==a.hash && late.hash!==early.hash,name+' animation after 150 ms');
    }
    if(name==='Typewriter')check(a.count<b.count*.7,'Typewriter revealed future words');
    unique.add(a.hash);
  }
  check(unique.size===styles.length,'duplicated style rendering');
  $('#gallery').children[0].click();
  field('#color','#00ff00');
  const first=at(.4),second=at(1.4);
  check(first.left>500 && first.left>first.right*4 && second.right>500 && second.right>second.left*4,'active word accent '+JSON.stringify([first,second]));
  field('#pos','.42');
  field('#size','.066');
  const small=pixels();
  field('#size','.1');
  check(small.y<h*.45 && pixels().green>small.green*1.5,'caption controls');
  $('#captions').click();
  check(pixels().count===0,'captions off');
  $('#captions').click();
  check(pixels().count>500 && at(2.6).count===0,'caption gap');
  // Simulate the clock reaching the next line before its picture arrives.
  pictureTime=4-1/30;
  check(at(4.01).count===0,'caption appeared on outgoing frame');
  pictureTime=4;
  check(at(4.01).count>500,'missing caption on incoming frame');
  pictureTime=null;
  field('#platform','reels');

}

async function verifyKeyboard(check, wait) {
  const press=(el,key,extra={})=>el.dispatchEvent(new KeyboardEvent('keydown',{key,code:key===' '?'Space':key,bubbles:true,cancelable:true,...extra}));
  const clips=()=>[...document.querySelectorAll('.tl-clip')],handles=()=>[...document.querySelectorAll('.tl-handle')];
  check([...clips(),...handles()].every(el=>el.tabIndex===0 && el.getAttribute('aria-label')),'timeline keyboard access');
  press(clips()[1],'Enter');
  check(selectedShot===1 && !playing && clips()[1].getAttribute('aria-pressed')==='true' && clips()[0].getAttribute('aria-pressed')==='false','Enter selects a shot');
  press(clips()[0],' ');
  check(selectedShot===0 && !playing,'Space selects a focused shot without playing');
  const handle=handles()[0];handle.focus();
  press(handle,'ArrowRight');press(handle,'ArrowRight',{shiftKey:true});
  check(shots[1][0]===60 && handle.getAttribute('aria-valuenow')==='60' && document.activeElement===handle,'arrows move a cut and keep focus');
  press(handle,'ArrowLeft',{shiftKey:true});press(handle,'ArrowLeft');
  check(shots[1][0]===54,'arrows move a cut back');
  await wait(300);
  const count=shots.length,color=$('#color');
  $('#looks').click();$('#editStyle').click();color.focus();
  check(document.activeElement===color,'color focus');
  press(color,'Backspace');
  check(shots.length===count,'Backspace on a control removed a shot');
  color.blur();
  const bars=$('#tlSpeech').firstChild;
  renderShots();
  check(bars && $('#tlSpeech').firstChild===bars,'unchanged speech bars were rebuilt');
}

async function verifyTranscribeAgain(check, wait) {
  $('#edit').click();
  check(!$('#retranscribe').hidden,'transcribe again button');
  const until=async ok=>{for(let i=0;i<200 && !ok();i++)await wait(20)};
  $('#retranscribe').click();
  await until(()=>!$('#loadingProgress').hidden);
  check(busy && !$('#cancel').hidden && $('#loadingProgressBar').style.transform==='translateX(-50%)','helper progress');
  $('#cancel').click();
  check($('#status').textContent===tr('cancelling'),'cancelling status');
  await until(()=>!busy);
  check(!busy && $('#cancel').hidden && $('#status').textContent===tr('retranscribeCancelled') && groups[0].text==='Green sky.','cancel a running helper: '+$('#status').textContent);
  $('#retranscribe').click();
  await until(()=>!busy);
  check(groups[0].text==='Fresh words.' && $('#lines input').value==='Fresh words.' && $('#tlSpeech').children.length===2,'new transcript');
  $('#undo').click();
  check(groups[0].text==='Green sky.' && $('#lines input').value==='Green sky.','undo restores the transcript');
}

async function verifyReelMedia(check, wait) {
  const until=async ok=>{for(let i=0;i<200 && !ok();i++)await wait(20)};
  const group=state=>$(`#mediaGroups [data-state=${state}]`),buttons=state=>[...group(state).querySelectorAll('button')].map(b=>b.textContent);
  $('#settingsBtn').click();
  check(!group('used'),'settings open before the media list');
  const rowTops=()=>JSON.stringify(['#langSelect','#clearStorage','#mediaSize'].map(id=>$(id).getBoundingClientRect().top)),topBefore=rowTops();
  await until(()=>group('used'));
  check(rowTops()===topBefore,'the media list must not move the settings');
  check($('#mediaSize').textContent==='4.5 GB' && $('#mediaNote').textContent.includes('Episode'),'Reel media total '+$('#mediaSize').textContent);
  for(const el of $('#mediaGroups').children)el.open=true;
  check(group('used').textContent.includes('Reel 1 · Last seen in Episode'),'Reel media use '+group('used').textContent);
  for(const state of ['used','unknown'])check(buttons(state).join()===tr('reveal'),'only unused media can be removed: '+buttons(state));
  const card=$('.modal-card'),box=card.getBoundingClientRect();
  check(box.top>=0 && box.bottom<=innerHeight && card.scrollWidth<=card.clientWidth,'settings fit the window');
  const press=label=>[...group('unused').querySelectorAll('button')].find(b=>b.textContent===tr(label)).click();
  press('mediaTrash');
  await wait(200);
  check(group('unused')?.open && group('unused').textContent.includes(tr('mediaConfirm',{size:'1.5 GB'})),'confirm before using the Trash');
  press('cancel');
  await wait(100);
  check(buttons('unused').join()===[tr('reveal'),tr('mediaTrash')].join(),'cancel keeps the files');
  press('mediaTrash');press('mediaTrashNow');
  await until(()=>!group('unused'));
  check(!group('unused') && group('used') && group('unknown') && $('#mediaSize').textContent==='3.0 GB','unused media moved to the Trash');
  $('#closeSettings').click();
}

async function verifyRestored(check, wait, report) {
  check(!edits().fitCaptions && $('#platform').value==='reels','draft safe-area fit stays off');
  $('#showGuides').click(); // Export with the guide visible. Blank frames must stay transparent.
  check(d.people[1].name==='Guest' && !d.people[2].active && !d.people[3].active,'restored people');
  check(d.pending && groups[0].text==='Green sky.' && $('#lines input').value==='Green sky.','draft transcript');
  check(JSON.stringify(shots)==='[[0,0],[54,1],[120,2]]' && follow && !fullSplit,'draft shots');
  check(index===0 && $('#size').value==='.1' && $('#pos').value==='.42'
    && $('#color').value==='#00ff00' && $('#captions').checked,'draft style');
  checkShot(check,'left');
  await report('log','PASS draft restored in a fresh process');
  await verifyKeyboard(check,wait);
  await verifyTranscribeAgain(check,wait);
  await verifyReelMedia(check,wait);
  await report('log','PASS Reel media groups, confirmation and Trash');
  await report('log','PASS keyboard timeline, transcribe again, helper progress and cancel');
  $('#apply').click();
  check(!shade.hidden && $('#auto').checked && $('#videoOut').checked && $('#direct').textContent==='Export and save to new timeline','export dialog defaults to both');
  check(!$('#filename').disabled && $('#filename').value==='' && /^SC \d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}$/.test($('#filename').placeholder),'default timestamped output placeholder');
  const dialog=()=>JSON.stringify([$('#delivery'),$('#videoOut'),$('#back')].map(el=>{const r=el.getBoundingClientRect();return [r.top,r.bottom]})),dialogBefore=dialog();
  const still=()=>check(dialog()===dialogBefore,'export choices must not move the dialog '+dialogBefore+' -> '+dialog());
  field('#codec','prores');
  still();
  check($('#rate').disabled,'ProRes has no bitrate');
  field('#codec','h264');
  $('#auto').click();
  still();
  check(!$('#filename').disabled && $('#direct').textContent==='Export','video only action');
  $('#videoOut').click();
  check($('#filename').disabled && $('#videoFields').disabled && $('#direct').disabled,'empty output');
  still();
  $('#auto').click();
  check(!$('#filename').disabled && $('#videoFields').disabled && $('#direct').textContent==='Save new timeline','timeline only');
  still();
  await wait(50);
  const savedCfg=await send('getConfig');
  check(savedCfg.saveTimeline===true && savedCfg.exportVideo===false,'persisted export dialog checkboxes');
  $('#direct').click();
  check(busy && !$('#cancel').hidden && !$('#loadingOverlay').hidden,'render busy state');
  check(getComputedStyle($('#status')).visibility==='hidden','one loading message');
  const progress=$('#loadingProgress'),fill=$('#loadingProgressBar');
  const visibleFill=()=>fill.getBoundingClientRect().right-progress.getBoundingClientRect().left;
  for(let i=0;i<200 && busy && visibleFill()<1;i++)await wait(10);
  check(busy && visibleFill()>=1 && fill.offsetWidth===progress.clientWidth,'render progress without resizing: '+$('#status').textContent);
  $('#cancel').click();
  for(let i=0;i<200 && busy;i++)await wait(25);
  check(!busy && $('#status').textContent===tr('cancelled') && $('#cancel').hidden,'render cancellation');
  $('#apply').click();$('#direct').click();
  for(let i=0;i<1200 && busy;i++)await wait(50);
  check(!busy && d.name==='Verified reel','apply: '+$('#status').textContent);
  check($('#loadingOverlay').hidden && $('#loadingProgress').hidden,'apply cleanup');
  await report('log','PASS render cancellation, retry, Create Reel and Swift overlay encoding');
  // Video only sends a small lossless strip and skips repeated pictures.
  $('#auto').checked=false;$('#videoOut').checked=true;exportState();
  $('#apply').click();$('#auto').checked=false;$('#videoOut').checked=true;exportState();$('#direct').click();
  for(let i=0;i<1200 && busy;i++)await wait(50);
  check(!busy && $('#status').textContent.includes('Verified.mp4') && !$('#reveal').hidden,'video only: '+$('#status').textContent);
  await report('log','PASS video-only overlay');
  placeCaption({x:.3,y:.1,w:.5,h:.16});
  await apply(false,true);
  check($('#status').textContent.includes('Verified.mp4'),'custom box export: '+$('#status').textContent);
  field('#pos','.42');
}

async function verifyGroup(check, wait, restored) {
  const film=$('#footage'),ctx=film.getContext('2d');
  async function sample(frame,channel) {
    seekTo(frame/30);
    for(let i=0;i<100 && activeV.seeking;i++) await wait(10);
    check(!activeV.seeking,'group seek timed out');
    const rgb=ctx.getImageData(film.width/2,film.height/2,1,1).data;
    check(rgb[channel]>200 && rgb[(channel+1)%3]<50 && rgb[(channel+2)%3]<50,
          'group crop at frame '+frame+' got '+rgb);
  }
  $('#focus').click();
  check($('#peopleTab')===document.querySelector('nav button'),'people first');
  check(follow && shots.length===3,'group auto shots');
  await sample(59,1);
  await sample(60,1);
  await sample(150,2);
  const plan=cuts();
  check(plan.length===3 && plan[0][1]===.65 && plan[1][0]===60 && plan[1][1]===.4 &&
        Math.abs(plan[2][0]-120)<=6 && plan[2][1]===(restored?.83:.85) &&
        (!restored || (plan[2][2]===1.5 && plan[2][3]===.4)),'group export '+JSON.stringify(plan));
  const blocks=document.querySelectorAll('#tlShots .tl-clip');
  blocks[0].click();
  check(!$('.mode-pills .extra'),'guest appeared before camera change');
  blocks[2].click();
  check($('.mode-pills .extra')?.getAttribute('aria-pressed')==='true','guest selection');
  if(!restored){
    $('.openReframe').click();
    field('#reframeBar .reframe-x input','830');
    $('#peopleTab').click();
    const originalSeats=[...layoutAt(150).ids];
    function swap(){
      $('#peopleList .person canvas').click();
      document.querySelectorAll('#pins .pin')[1].click()
    }
    swap();
    check(layoutAt(150).ids[1]===0 && layoutAt(0).ids[1]===1,'view-local identity swap');
    swap();
    check(String(layoutAt(150).ids)===String(originalSeats),'reverse identity swap');
    $('#newPerson').click();
    const rect=$('#wide').getBoundingClientRect();
    $('#wide').dispatchEvent(new MouseEvent('click',{clientX:rect.left+.6*rect.width,clientY:rect.top+.3*rect.height}));
    check(d.people.length===4 && Math.abs(layoutAt(150).centers[3]-.6)<.01 && layoutAt(0).ids.length===2,'click to place new person');
    $('#personName3').closest('.person').querySelector('.exclude').click();
    field('#personName2','Invitada');
    $('#personName2').closest('.person').querySelector('.exclude').click();
    $('.confirmRemove').click();
    check(cuts().every(c=>c[1]!==.83),'guest excluded');
    $('#reset').click();
    check(cuts().every(c=>c[1]!==.83),'auto reset revived guest');
    $('.restore').click();
    check(cuts()[2][1]===.83,'restored guest position');
    $('#focus').click();
    document.querySelectorAll('#tlShots .tl-clip')[2].click();
    $('.mode-pills .m-2').click();
    check($('.mode-pills .m-2[aria-pressed=true]').textContent==='Split · P1 / Invitada','default split label');
    field('.pairRow select','1');
    check(cuts()[2][2]===.4 && cuts()[2][3]===.83,'choose middle and right');
    check($('.mode-pills .m-2[aria-pressed=true]').textContent==='Split · P2 / Invitada','updated split pill label');
    check(document.querySelectorAll('#tlShots .tl-clip')[2].querySelector('strong').textContent==='P2 / Invitada','updated timeline split label');
    $('.pairRow .swapPair').click();
    check(cuts()[2][2]===.83 && cuts()[2][3]===.4,'swap stack via swap button');
    check($('.mode-pills .m-2[aria-pressed=true]').textContent==='Split · Invitada / P2','swapped split label');
    $('.mode-pills .extra').click();
    $('.openReframe').click();
    field('#reframeBar .reframe-zoom input','150');
    field('#reframeBar .reframe-y input','400');
    check(cuts()[2][2]===1.5 && cuts()[2][3]===.4,'inspector zoom and vertical reframing');
    check(await save(),'group draft save');
  }
  // Zoom belongs to a view, so a false view change makes the picture jump inside a shot.
  const planned=JSON.stringify(cuts()),extra=JSON.parse(JSON.stringify(d.views[0]));
  extra.frame=30;d.views[0].zooms=[1.5,1.5];d.views[0].cropY=[.5,.5];d.views.splice(1,0,extra);
  changeShots();
  check(cuts().some(c=>c[0]===30),'second view cuts the shot');
  const mark=document.querySelectorAll('#tlShots .tl-view');
  check(mark.length===1,'view change shown on the timeline');
  mark[0].click();
  check(!$('#people').hidden && currentFrame()===30,'timeline mark opens the view');
  check(!!$('#viewTimes .mergeView'),'merge button');
  $('#viewTimes .mergeView').click();
  check(!cuts().some(c=>c[0]===30) && cuts()[0][2]===1.5 && !$('#tlShots .tl-view'),'merge views '+JSON.stringify(cuts()));
  await sample(59,1);
  $('#undo').click();
  check(cuts().some(c=>c[0]===30) && !!$('#tlShots .tl-view'),'undo merge');
  $('#undo').click();
  check(JSON.stringify(cuts())===planned,'undo view change');
  check(await save(),'group draft save after merging');
  check(d.people[2].name==='Invitada','guest name persisted');
  check(cuts()[2][1]===.83 && cuts()[2][2]===1.5 && cuts()[2][3]===.4 && cuts()[0][1]===.65,'guest framing persisted independently');
}
