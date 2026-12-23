let project;
async function sources(){
 const r=await sendJob('list');project=r.project;
 const select=$('#source');select.replaceChildren();
 for(const x of r.items){
  const option=new Option(x.name+(x.seconds?' · I/O '+x.seconds.toFixed(2)+' s':''),x.uid);
  select.add(option)
 }
 select.value=r.active
}
$('#source').onchange=()=>load('load',$('#source').value);
async function load(action="load",uid=null){
 lock(true);pausePlayer();
 if(saveTimer&&d){
  const savedOk=await save();
  if(!savedOk){lock(false);$('main').inert=!d;$('#timelineDock').inert=!d;return}
 }
 clearTimeout(saveTimer);saveTimer=0;
 statusKey('loading');startJob();
 loadSeq++;
 try{
  if(!uid)await sources();
  $('#reveal').hidden=true;previewEnd=null;
  d=await sendJob(action,{uid:uid||$('#source').value,project});defaultNameShown='';$('#filename').value='';$('#auto').checked=config.saveTimeline!==false;$('#videoOut').checked=config.exportVideo!==false;
  $('#intro').hidden=true;$('nav').hidden=false;$('#dockSplitter').hidden=false;$('#timelineDock').hidden=false;
  singleShot=d.saved?.singleShot===true;
  const [center,zoom,y]=d.framing||[];
  singleCrop=restoreSingleCrop(d.saved?.singleCrop??{center,zoom,y});
  fullSplit=!!d.saved?.fullSplit;
  d.views=restoreLayouts(d);initPeople(d);shownView=null;placing=null;
  shots=restoredShots(d);
  follow=!!d.marked||!!d.saved&&d.saved.follow!==false;
  selectedShot=0;
  $('#guideBar').hidden=false;restoreFit(d.saved);
  $('#captions').checked=d.saved?.captions??true;
  const defIdx=Math.max(0,Math.min(styles.length-1,Number(config.styleIndex)||0));
  const savedIdx=Number.isInteger(d.saved?.index)?Math.max(0,Math.min(styles.length-1,d.saved.index)):null;
  groups=validGroups(d.saved?.groups)?d.saved.groups:group(d.words);index=savedIdx??defIdx;
  restoreCaptions(d.saved);
  updateTitle();lastScreenSig=null;lastFootageSig=null;screenCanvas.width=d.w;$('figure').style.aspectRatio=d.w+'/'+d.h;
  $('#footage').width=540;$('#footage').height=Math.round(540*d.h/d.w);
  pendingSeekT=null;
  const dur=clipDur();
  playhead=0;tlZoom=1;lastRulerStep=0;$('#less').disabled=true;$('#more').disabled=false;$('#tlScroll').scrollLeft=0;
  const uri='file://'+d.video.split('/').map(encodeURIComponent).join('/');
  activeV.onloadeddata=()=>redraw(true);
  activeV.onseeked=onVideoSeeked;
  activeV.onerror=()=>d&&statusKey('previewError',null,true);
  activeV.onloadedmetadata=()=>{if(d)seekVideo(playhead)};
  activeV.src=uri;
  loadSound(uri.slice(7));
  $('#clock').textContent=fmt(playhead)+' / '+fmt(dur);
  transcript();renderShots();tab(false,true);redraw()
  checkpoints=[];historyIndex=-1;checkpoint();
  if(d.marked)status('');else statusKey('readyReel')
 }catch(e){
  // The previous clip is still loaded when a new one is cancelled.
  if(wasCancelled(e)&&d){$('#source').value=d.id[1];cancelStatus(e,'loadCancelled');return}
  d=null;sound=null;captionBox.hidden=$('#stylePanel').hidden=true;$('#guideBar').hidden=true;$('#reframeBadge').hidden=true;renderGuides();lastScreenSig=null;lastFootageSig=null;activeV.removeAttribute('src');activeV.load();for(const el of [screenCanvas,$('#footage')])el.getContext('2d').clearRect(0,0,el.width,el.height);$('#title').textContent='';$('#intro').hidden=false;$('#dockSplitter').hidden=true;$('#timelineDock').hidden=true;for(let id of ['nav','#people','#filters','#gallery','#lines','#hint','#retranscribe','#framing','.options'])$(id).hidden=true;
  if(wasCancelled(e))cancelStatus(e,'loadCancelled');else status(String(e),true)
 }finally{lock(false);$('main').inert=!d;$('#timelineDock').inert=!d}
}
$('#reload').onclick=()=>load();$('#marks').onclick=()=>load('marks');
$('#play').onclick=()=>{
 if(playing){pausePlayer()}
 else{playFrom(playhead>=clipDur()-.05?0:playhead)}
};
async function retranscribe(){
 if(!d||busy)return;
 pausePlayer();lock(true);
 if(saveTimer&&!await save()){lock(false);return}
 startJob();statusKey('retranscribing');
 try{
  const result=await sendJob('transcribe');
  d.words=result.words;groups=group(d.words);
  transcript();renderShots();lastScreenSig=null;redraw(true);
  if(await save())statusKey('retranscribed')
 }catch(e){
  if(wasCancelled(e))cancelStatus(e,'retranscribeCancelled');else status(String(e),true)
 }finally{lock(false)}
}
$('#retranscribe').onclick=retranscribe;
