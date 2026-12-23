function applySettings(){
 $('#allowSplitSetting').checked=config.allowSplit!==false;
 $('#auto').checked=config.saveTimeline!==false;
 $('#videoOut').checked=config.exportVideo!==false;
 activeV.loop=previewEnd===null
}
function updateExportPathUI(){
 const dir=config.exportDir||config.defaultExportDir||'';
 const display=shortPath(dir);
 const isDefault=!dir||dir===config.defaultExportDir;
 for(const id of ['#exportDirDisplay','#settingsExportPath']){
  const el=$(id);el.textContent=display;el.title=dir
 }

 exportState()
}
function updateTitle(){
 if(!d){$('#title').textContent='';return}
 $('#title').textContent=(d.marked?tr('fromTime',{time:fmt(d.relative/d.fps)}):'')+(d.frames/d.fps).toFixed(2)+' s'
}
function renderFilters(){
 const bar=$('#filters');bar.replaceChildren();
 [tr('filterAll'),tr('filterEnergetic'),tr('filterEditorial'),...(activeLang==='es'?['Una palabra','Resaltado','Con fondo','Progresivo']:['Single word','Highlight','Boxed','Reveal'])].forEach((label,n)=>{
  let b=document.createElement('button');b.textContent=label;b.setAttribute('aria-pressed',n===filter);
  b.onclick=()=>{filter=n;$('#gallery').scrollTop=0;for(let x of bar.children)x.setAttribute('aria-pressed',x===b);gallery()};
  bar.append(b)
 })
}
const historyArrow='M9 4 3 10l6 6M3 10h11a6 6 0 0 1 6 6v3';
const iconPaths={
 undo:historyArrow,redo:historyArrow,
 play:'M6 4L19 12L6 20Z',pause:'M8 5V19M16 5V19',
 fullSplitBtn:'M4 3H20V21H4ZM4 12H20M10 7.5H14M10 16.5H14',
 split:'M9 8a3 3 0 1 1-3-3 3 3 0 0 1 3 3ZM9 17a3 3 0 1 1-3-3 3 3 0 0 1 3 3ZM8.5 9.5 20 20M8.5 15.5 20 4',
 removeShotBtn:'M3 6H21M6 6L7 21H17L18 6M9 6V3H15V6M10 10V17M14 10V17',
 reset:'M4 4V10H10M4 10A8.5 8.5 0 1 1 5 17',
 less:'M5 12H19',more:'M5 12H19M12 5V19'
}
function toolIcon(id,name,key,shape=id){
 if(activeLang==='es')name=({undo:'Deshacer',redo:'Rehacer',play:'Reproducir',pause:'Pausa',fullSplitBtn:'Doble completo',split:'Cortar',removeShotBtn:'Quitar plano',reset:'Restablecer',less:'Alejar',more:'Acercar'})[shape]
 const el=$('#'+id);el.dataset.icon=shape;el.title=name+' ('+key+')';el.setAttribute('aria-label',name);el.setAttribute('aria-keyshortcuts',key);
 el.innerHTML='<svg viewBox="0 0 24 24" width="17" height="17" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="'+(shape==='play'?'currentColor':'none')+'" aria-hidden="true"><path d="'+iconPaths[shape]+'"/></svg>'
}
function iconPlay(on){toolIcon('play',on?'Pause':'Play','Space',on?'pause':'play')}
function timelineIcons(){
 iconPlay(playing);toolIcon('fullSplitBtn','Full split','S');toolIcon('split','Cut at playhead','X');toolIcon('removeShotBtn','Remove shot','Backspace');toolIcon('reset','Reset to auto','R');toolIcon('less','Zoom out','-');toolIcon('more','Zoom in','+')
}
function applyLanguage(){
 activeLang=config.language==='auto'?(config.systemLang==='es'?'es':'en'):config.language;
 document.documentElement.lang=activeLang;
 $('#sourceLabel').textContent=tr('source');
 $('#source').setAttribute('aria-label',tr('sourceAria'));
 $('#reload').textContent=tr('loadActive');
 $('#marks').textContent=tr('loadIO');
 $('#settingsBtn').title=tr('settings');$('#settingsBtn').setAttribute('aria-label',tr('settings'));
 $('#play').setAttribute('aria-label',tr('playPause'));
 $('#peopleTab').textContent=tr('tabPeople');
 $('#looks').textContent=tr('tabStyles');
 $('#edit').textContent=tr('tabTranscript');
 $('#focus').textContent=tr('tabFraming');
 $('#safeTitle').textContent=tr('tabExport')==='Export'?'Social preview':'Vista previa en redes';
 $('#deliveryHeading').textContent=activeLang==='es'?'Guardar o exportar':'Save or export'
 $('#videoLabel').textContent=activeLang==='es'?'Exportar vídeo':'Export video'
 $('#back').textContent=activeLang==='es'?'Cancelar':'Cancel'
 $('#fileNameLabel').textContent=tr('fileName');
 $('#filename').placeholder=defaultNameShown||tr('fileNamePlaceholder');
 $('#folderLabel').textContent=tr('saveTo');
 $('#chooseExportDir').textContent=tr('choose');

 $('#formatLabel').textContent=tr('format');
 $('#codec').options[0].textContent=tr('codecH264');
 $('#codec').options[1].textContent=tr('codecHevc');
 $('#codec').options[2].textContent=tr('codecProres');
 $('#bitrateLabel').textContent=tr('bitrate');
 $('#rate').options[0].textContent=tr('bitrateAuto');
 $('#autoLabel').textContent=tr('autoExport');
 $('#direct').textContent=tr('directExport');
 $('#intro').innerHTML=tr('introHtml');
 for(const id of ['multipleShots','singleShot'])$('#'+id).textContent=tr(id);
 $('#singleZoomLabel').textContent=tr('zoom');
 $('#singleReset').textContent=tr('resetFraming');
 $('#fullSplitBtn').textContent=tr('fullSplit');
 $('#fullSplitBtn').title=tr('fullSplitTitle');
 $('#split').textContent=tr('cutHere');
 $('#removeShotBtn').textContent=tr('remove');
 timelineIcons();
 toolIcon('undo','Undo','⌘Z');toolIcon('redo','Redo','⇧⌘Z');
 $('#undo').setAttribute('aria-keyshortcuts','Meta+Z');
 $('#redo').setAttribute('aria-keyshortcuts','Meta+Shift+Z');

 $('#hint').textContent=tr('transcriptHint');
 $('#sizeLabel').textContent=tr('size');
 $('#size').options[0].textContent=tr('sizeSmall');
 $('#size').options[1].textContent=tr('sizeMedium');
 $('#size').options[2].textContent=tr('sizeLarge');
 $('#platform').setAttribute('aria-label',activeLang==='es'?'Plataforma':'Social platform');

 $('#guideLabel').textContent=activeLang==='es'?'Zona segura':'Safe area';
 $('#uiLabel').textContent=activeLang==='es'?'Interfaz':'Interface';
 $('#uiLabel').title=tr('guideTip');
 $('#posLabel').textContent=tr('position');
 $('#pos').options[0].textContent=tr('posUpper');
 $('#pos').options[1].textContent=tr('posMiddle');
 $('#pos').options[2].textContent=tr('posLower');
 $('#accentLabel').textContent=tr('accent');
 for(const el of document.querySelectorAll('[data-style-label]'))el.textContent=tr(el.dataset.styleLabel);
 captionBox.title=tr('moveCaption');captionBox.setAttribute('aria-label',captionBox.title);
 $('#captionsLabel').textContent=tr('captions');
 $('#reveal').textContent=tr('reveal');
 $('#cancel').textContent=tr('cancel');
 $('#settingsHeading').textContent=tr('settings');
 $('#closeSettings').setAttribute('aria-label',tr('close'));
 $('#langLabel').textContent=tr('language');
 const sysLabel=tr(config.systemLang==='es'?'langNameEs':'langNameEn');
 $('#langSelect').options[0].textContent=tr('systemLang',{lang:sysLabel});
 $('#langSelect').value=config.language||'auto';
 $('#allowSplitSettingLabel').textContent=tr('allowSplitSetting');
 $('#settingsFolderLabel').textContent=tr('exportFolder');
 $('#settingsChooseDir').textContent=tr('choose');
 $('#storageLabel').textContent=tr('storage');
 $('#clearStorage').textContent=tr('clearStorage');
 $('#storageNote').textContent=tr('storageNote');
 $('#mediaLabel').textContent=tr('media');
 renderMedia();
 $('#retranscribe').textContent=tr('retranscribe');
 $('#retranscribe').title=tr('retranscribeHint');
 renderFilters();
 applySettings();
 updateExportPathUI();
 updateTitle();
 if(d){renderShots();transcript();exportState();shownView=null;redraw()}
 else{$('#apply').textContent=activeLang==='es'?'Guardar o exportar…':'Save or export…'}
 if(lastStatus.key)statusKey(lastStatus.key,lastStatus.vars,lastStatus.bad);
}

