function openSettings(){$('#settingsModal').hidden=false;$('#langSelect').focus();showStorage('storage');showMedia()}
const fileSize=bytes=>bytes>=1e9?(bytes/1e9).toFixed(1)+' GB':(bytes/1e6).toFixed(bytes<1e8?1:0)+' MB';
async function showStorage(action){
 $('#clearStorage').disabled=true;
 try{
  const bytes=await send(action);
  $('#storageSize').textContent=fileSize(bytes);
  $('#clearStorage').disabled=!bytes
 }catch(e){status(String(e),true)}
}
$('#clearStorage').onclick=()=>showStorage('clearStorage');
let media=null,confirmTrash=false;
async function showMedia(names=null){
 $('#mediaGroups').inert=true;
 $('#mediaSize').textContent=tr('mediaChecking');
 let error=null;
 try{media=await send(names?'trashMedia':'media',names?{names}:{})}
 catch(e){
  error=String(e);
  // Some files may have moved before the failure.
  if(names)try{media=await send('media')}catch{}
 }
 confirmTrash=false;
 $('#mediaGroups').inert=false;
 renderMedia();
 if(error)$('#mediaNote').textContent=error
}
function renderMedia(){
 const box=$('#mediaGroups'),make=(tag,text='',props={})=>Object.assign(document.createElement(tag),{textContent:text,...props});
 if(!media){box.replaceChildren();$('#mediaSize').textContent=$('#mediaNote').textContent='';return}
 const total=files=>fileSize(files.reduce((sum,f)=>sum+f.size,0));
 $('#mediaSize').textContent=total(media.files);
 $('#mediaNote').textContent=media.project===null?tr('mediaNoProject'):tr('mediaNote',{project:media.project});
 const opened=new Set([...box.children].filter(x=>x.open).map(x=>x.dataset.state));
 box.replaceChildren(...[['used','mediaUsed'],['unused','mediaUnused'],['unknown','mediaUnknown']].flatMap(([state,label])=>{
  const files=media.files.filter(f=>f.state===state);
  if(!files.length)return [];
  const group=make('details'),list=make('ul'),actions=make('div','',{className:'path-row'}),names=files.map(f=>f.name);
  group.dataset.state=state;group.open=opened.has(state);
  for(const f of files){
   const row=make('li',`${f.name} · ${fileSize(f.size)}`);
   const where=f.uses.map(u=>[...u.timelines,tr(state==='used'?'mediaSeen':'mediaChecked',
    {project:u.project,date:new Date(u.checked+'T12:00').toLocaleDateString(activeLang)})].join(' · '));
   if(state==='used'&&!where.length)where.push(tr('mediaOpen'));
   row.append(...where.map(text=>make('small',text)));
   list.append(row)
  }
  group.append(make('summary',`${tr(label)} · ${files.length} · ${total(files)}`),list);
  if(state==='unknown')group.append(make('p',tr('mediaUnknownNote')));
  const reveal=make('button',tr('reveal'),{type:'button',onclick:()=>send('revealMedia',{names})});
  if(state!=='unused')actions.append(reveal);
  else if(!confirmTrash)actions.append(reveal,make('button',tr('mediaTrash'),{type:'button',disabled:media.project===null,
   onclick(){confirmTrash=true;renderMedia()}}));
  else{
   group.append(make('p',tr('mediaConfirm',{size:total(files)})));
   actions.append(make('button',tr('cancel'),{type:'button',onclick(){confirmTrash=false;renderMedia()}}),
    make('button',tr('mediaTrashNow'),{type:'button',onclick:()=>showMedia(names)}))
  }
  group.append(actions);
  return [group]
 }))
}
function closeSettings(){$('#settingsModal').hidden=true}
$('#settingsBtn').onclick=openSettings;
$('#closeSettings').onclick=closeSettings;
$('#settingsModal').onclick=e=>{if(e.target===$('#settingsModal'))closeSettings()};
window.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!$('#settingsModal').hidden){closeSettings();return}
 if(e.key==='Escape'&&(placing!==null||editingPair)&&d){closeSplitEditor();placing=null;renderPeople(layoutAt(currentFrame()));redraw(true);return}
 if(e.repeat||e.metaKey||e.ctrlKey||e.altKey||!$('#settingsModal').hidden||!d||busy)return;
 const el=document.activeElement,tag=el?.tagName;
 const textInput=tag==='TEXTAREA'||el?.isContentEditable||(tag==='INPUT'&&!['range','checkbox','radio','button','color'].includes(el.type));
 if(textInput||tag==='SELECT'||!shade.hidden)return;
 const space=e.code==='Space'||e.key===' ';
 // Someone moving with Tab expects Space to press the focused control.
 if(space&&el?.matches?.('button:focus-visible,input[type=checkbox]:focus-visible'))return;
 if(tag==='INPUT'&&['Backspace','Delete'].includes(e.key))return;
 const tool={s:'fullSplitBtn',backspace:'removeShotBtn',delete:'removeShotBtn',r:'reset'}[e.key.toLowerCase()]
 if(tool&&!singleShot){e.preventDefault();$('#'+tool).click();return}
 if(['+','=','-'].includes(e.key)){e.preventDefault();zoomBy(e.key==='-'?.5:2);return}
 if(el?.id==='showGuides'||el?.id==='showUI')return;
 if(space){
  e.preventDefault();
  if(playing)pausePlayer();
  else playFrom(playhead>=clipDur()-.05?0:playhead)
 }else if(e.key==='x'||e.key==='X'){
  if(singleShot||fullSplit)return;
  e.preventDefault();
  $('#split').click()
 }
});

async function updateConfig(patch){
 try{
  config=await send('setConfig',patch);
  if('language' in patch)applyLanguage();
  if('allowSplit' in patch)applySettings();
  if('exportDir' in patch)updateExportPathUI();
  return true
 }catch(e){status(String(e),true)}
}
$('#langSelect').onchange=()=>updateConfig({language:$('#langSelect').value});
$('#allowSplitSetting').onchange=()=>updateConfig({allowSplit:$('#allowSplitSetting').checked});
async function pickExportDir(){
 try{
  const res=await send('chooseExportDir');
  if(res&&!res.cancelled){config=res;updateExportPathUI()}
 }catch(e){status(String(e),true)}
}
$('#chooseExportDir').onclick=pickExportDir;
$('#settingsChooseDir').onclick=pickExportDir;

