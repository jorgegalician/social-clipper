let defaultNameShown='';
function defaultOutputName(now=new Date()){
 const p=n=>String(n).padStart(2,'0');
 return `SC ${now.getFullYear()}-${p(now.getMonth()+1)}-${p(now.getDate())} ${p(now.getHours())}-${p(now.getMinutes())}-${p(now.getSeconds())}`
}
function chosenOutputName(){
 return $('#filename').value.trim()||defaultNameShown||defaultOutputName()
}
function exportState(){
 if(!d)return;
 $('#summary').textContent=d.name+' · '+d.w+' × '+d.h+' · '+d.fps+' fps · '+(d.frames/d.fps).toFixed(2)+' s';
 const video=$('#videoOut').checked, timeline=$('#auto').checked,es=activeLang==='es'
 $('#filename').disabled=!video&&!timeline
 $('#videoFields').disabled=!video
 $('#direct').disabled=!video&&!timeline
 $('#direct').textContent=video?tr(timeline?'bothExport':'directExport'):timeline?tr('createReel'):(es?'Continuar':'Continue')
 $('#apply').textContent=es?'Guardar o exportar…':'Save or export…'
 if(video&&!timeline){
  $('#exportNote').textContent=es?'Usa la cámara original y las ediciones de Social Clipper. No incluye efectos de Resolve.':'Uses original camera media and Social Clipper edits. Resolve effects are excluded.'
  return
 }
 $('#exportNote').textContent=video?tr('exportNote',{dir:$('#exportDirDisplay').textContent}):timeline?(es?'Se conservará la línea de tiempo original.':'Your original timeline stays unchanged.'):(es?'Elige al menos una opción.':'Choose at least one option.')
}
$('#auto').onchange=()=>{exportState();updateConfig({saveTimeline:$('#auto').checked})}
$('#videoOut').onchange=()=>{exportState();updateConfig({exportVideo:$('#videoOut').checked})}
$('#codec').onchange=()=>$('#rate').disabled=$('#codec').value==='prores'
const shade=$('#shade')
function showDelivery(open){
 if(open){
  pausePlayer();
  defaultNameShown=defaultOutputName();
  $('#filename').placeholder=defaultNameShown;
  exportState()
 }
 shade.hidden=!open
 for(const el of document.querySelectorAll('header,main,footer,#timelineDock,#paneSplitter,#dockSplitter'))el.inert=open
 if(open)$('#auto').focus({preventScroll:true})
 else $('#apply').focus({preventScroll:true})

}
$('#dismiss').onclick=$('#back').onclick=()=>showDelivery(false)
shade.onclick=e=>{if(e.target===shade)showDelivery(false)}
$('#direct').onclick=()=>{
 const timeline=$('#auto').checked,video=$('#videoOut').checked
 if(!timeline&&!video)return
 showDelivery(false)
 apply(timeline,video)
}
$('#reveal').onclick=()=>send('reveal')
window.addEventListener('keydown',e=>{
 if(shade.hidden)return
 e.stopImmediatePropagation()
 if(e.key==='Escape'){e.preventDefault();showDelivery(false)}
 if(e.key==='Tab'){
  const items=[...$('#delivery').querySelectorAll('input,button,select')].filter(el=>el.offsetWidth&&!el.matches(':disabled'))
  const first=items[0],last=items.at(-1)
  if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
  else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
 }
},true)
function exportOptions(name){
 return {filename:name||chosenOutputName(),codec:$('#codec').value,rate:+$('#rate').value,exportDir:config.exportDir}
}
async function apply(timeline,video){
 if(!timeline&&originalFraming()&&!d.framing)return statusKey('originalVideoOnly',null,true)
 const chosenName=chosenOutputName()
 const options=exportOptions(chosenName)
 $('#reveal').hidden=true
 pausePlayer();lock(true);startJob();
 let created=null;
 try{
  const captions=$('#captions').checked;
  if(captions){statusKey('rendering',{style:styles[index][0],pct:0});setProgress(0)}
  else{statusKey('creatingTimeline')}
  if(!await save())return;
  await send('checkSpace',{timeline,video,captions,codec:options.codec,rate:options.rate});
  const appliedCuts=cuts(!timeline);
  if(captions){
   let frame=document.createElement('canvas');frame.width=d.w;frame.height=captionHeight();
   const {start,size}=captionRows(frame.height),top=Math.max(0,Math.floor(start)),rows=Math.min(frame.height,Math.ceil(start+size))-top;
   await send('begin',{fileOnly:!timeline,height:frame.height,top,rows});
   const blank=new Uint8ClampedArray(frame.width*rows*4);
   let lastKey=null,run=null,sent=Promise.resolve();
   // One picture often lasts many frames. Send it once with a count, and draw the next one meanwhile.
   const flush=async()=>{
    await sent;
    if(!run)return;
    sent=fetch('captionframes://local/?count='+run.count,{method:'POST',body:run.rgba}).then(async r=>{if(!r.ok)throw await r.text()});
    sent.catch(()=>{}); // Reported by the next flush.
    run=null
   };
   for(let n=0;n<d.frames;n++){
    if(cancelled){await send('cancel').catch(()=>{});statusKey('cancelled');return}
    if(n%5===0){const pct=Math.floor(100*n/d.frames);statusKey('rendering',{style:styles[index][0],pct});setProgress(pct)}
    const t=n/d.fps,key=captionFrameKey(t);
    if(run&&key===lastKey&&run.count<120){run.count++;continue}
    let rgba=run&&key===lastKey?run.rgba:key==='blank'?blank:null;
    await flush();
    if(!rgba){draw(frame,t);rgba=frame.getContext('2d').getImageData(0,top,frame.width,rows).data}
    run={rgba,count:1};lastKey=key
   }
   await flush();await sent
  }
  if(cancelled){await send('cancel').catch(()=>{});statusKey('cancelled');return}
  setProgress(null);statusKey('creatingTimeline');
  if(!timeline)statusKey('exporting')
  const result=await sendJob(captions?'finish':'create',{fileOnly:timeline?null:options,timelineName:chosenName,edits:edits(),cuts:appliedCuts,style:captions?styles[index][0]:'Framing'});
  if(!timeline){
   defaultNameShown='';$('#filename').value='';
   statusKey('exported',{name:result.name,path:shortPath(result.file)})
   $('#reveal').hidden=false
   return
  }
  const fc=appliedCuts[0];if(d.marked&&fc)d.pan=(.5-(fc[1]==='split'?fc[2]:fc[1]))*d.w;
  created=result.name;
  Object.assign(d,result);updateTitle();await sources();exportState();statusKey('readyInResolve',{name:result.name});
  if(video){
   statusKey('exporting')
   const out=await sendJob('export',exportOptions(result.name))
   statusKey('exported',{name:out.name,path:shortPath(out.file)})
   $('#reveal').hidden=false
  }
  defaultNameShown='';$('#filename').value='';
 }catch(e){
  await send('cancel').catch(()=>{});
  if(!wasCancelled(e))status(String(e),true);
  else if(created)cancelStatus(e,'cancelledAfterTimeline',{name:created});
  else cancelStatus(e,'cancelled')
 }finally{lock(false)}
}
$('#apply').onclick=()=>showDelivery(true);
