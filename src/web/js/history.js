function edits(){return {v:5,platform:$('#platform').value,fitCaptions:false,captionBox:customBox,look:currentLook(),people:d.people,layouts:d.views,groups,index,shots,follow,fullSplit,singleShot,singleCrop:singleMode(),captions:$('#captions').checked,size:$('#size').value,pos:$('#pos').value,color:$('#color').value}}
// Immutable snapshots share the draft schema. Selection travels with a checkpoint
// but moving the playhead or switching tabs never creates an edit.
let checkpoints=[],historyIndex=-1;
function syncHistory(){
 $('#undo').disabled=busy||!d||(historyIndex<1&&!saveTimer);
 $('#redo').disabled=busy||!d||!!saveTimer||historyIndex+1>=checkpoints.length
}
function checkpoint(){
 const data=JSON.stringify(edits());
 if(data!==checkpoints[historyIndex]?.data){
  checkpoints.length=historyIndex+1;
  checkpoints.push({data,selectedShot});
  if(checkpoints.length>101)checkpoints.shift();
  historyIndex=checkpoints.length-1
 }
 syncHistory()
}
function stepHistory(delta){
 if(!d||busy)return;
 if(saveTimer){clearTimeout(saveTimer);saveTimer=0;checkpoint()}
 const next=checkpoints[historyIndex+delta];
 if(!next)return;
 historyIndex+=delta;
 const state=JSON.parse(next.data);
 closeSplitEditor();placing=null;shownView=null;reframeEls=null;
 d.people=state.people;d.views=state.layouts;
 ({groups,index,shots,follow,fullSplit,singleShot}=state);
 selectedShot=next.selectedShot;
 singleCrop=restoreSingleCrop(state.singleCrop);
 restoreCaptions(state);
 $('#captions').checked=state.captions;
 restoreFit(state);
 lastScreenSig=lastFootageSig=null;
 if(singleShot&&!$('#people').hidden)tab(false,true);
 transcript();renderShots();redraw(true);
 if(!$('#gallery').hidden)gallery();
 syncHistory();
 save(false)
}
$('#undo').onclick=()=>stepHistory(-1);
$('#redo').onclick=()=>stepHistory(1);
function historyCommand(redo){
 const el=document.activeElement;
 if(el?.isContentEditable||el?.tagName==='TEXTAREA'||(el?.tagName==='INPUT'&&['text','search','url','email','password','number'].includes(el.type))){
  document.execCommand(redo?'redo':'undo');
  return
 }
 if(shade.hidden&&$('#settingsModal').hidden)stepHistory(redo?1:-1)
}
// Finish a pending slider, wheel or typing burst before a different edit.
document.addEventListener('pointerdown',()=>{if(d&&saveTimer)checkpoint()},true);
function scheduleSave(){
 if(!d)return;
 exportState();
 clearTimeout(saveTimer);
 const seq=loadSeq;
 saveTimer=setTimeout(()=>{saveTimer=0;if(seq===loadSeq&&!busy)save()},250);
 syncHistory()
}
async function save(record=true){
 clearTimeout(saveTimer);saveTimer=0;
 if(!d)return true;
 if(record)checkpoint();
 exportState();
 try{
  const ok=await send('save',{id:d.id,key:d.key,edits:edits()});
  return ok!==false
 }catch(e){status(String(e),true);return false}
}
// Swift awaits this before quitting.
async function flushSave(){return saveTimer&&d?save():true}
window.addEventListener('pagehide',flushSave);
for(const x of document.querySelectorAll('.options select,#stylePanel select,#color')){
 x.oninput=()=>{
  if(x.id==='pos')customBox=null;
  $('#styleNotice').textContent='';lastScreenSig=null;redraw();scheduleSave()
 };
 x.onchange=()=>{
  save();
  if(x.id==='size')updateConfig({styleSize:x.value});
  if(x.id==='pos')updateConfig({stylePos:x.value})
 }
}
