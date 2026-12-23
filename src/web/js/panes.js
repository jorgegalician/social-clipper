function applyLayoutSizes(){
 const pct=Math.max(20,Math.min(65,Number(config.previewPct)||35));
 const dh=Math.max(135,Math.min(420,Number(config.dockHeight)||156));
 document.body.style.setProperty('--preview-w',pct.toFixed(1)+'%');
 document.body.style.setProperty('--dock-h',Math.round(dh)+'px')
}
$('#paneSplitter').onpointerdown=e=>{
 e.preventDefault();
 const el=$('#paneSplitter');
 el.setPointerCapture(e.pointerId);el.classList.add('dragging');
 const onMove=ev=>{
  const rect=$('main').getBoundingClientRect();
  const pct=Math.max(20,Math.min(65,((ev.clientX-rect.left)/Math.max(1,rect.width))*100));
  config.previewPct=pct;applyLayoutSizes()
 };
 const onUp=()=>{
  el.classList.remove('dragging');
  el.onpointermove=el.onpointerup=el.onpointercancel=null;
  updateConfig({previewPct:config.previewPct})
 };
 el.onpointermove=onMove;el.onpointerup=onUp;el.onpointercancel=onUp
};
$('#paneSplitter').ondblclick=()=>{config.previewPct=35;applyLayoutSizes();updateConfig({previewPct:35})};
$('#dockSplitter').onpointerdown=e=>{
 e.preventDefault();
 const el=$('#dockSplitter');
 el.setPointerCapture(e.pointerId);el.classList.add('dragging');
 const onMove=ev=>{
  const footerTop=$('footer').getBoundingClientRect().top;
  const maxH=Math.min(420,Math.max(180,window.innerHeight*0.55));
  const dh=Math.max(135,Math.min(maxH,footerTop-ev.clientY-3));
  config.dockHeight=dh;applyLayoutSizes()
 };
 const onUp=()=>{
  el.classList.remove('dragging');
  el.onpointermove=el.onpointerup=el.onpointercancel=null;
  updateConfig({dockHeight:config.dockHeight})
 };
 el.onpointermove=onMove;el.onpointerup=onUp;el.onpointercancel=onUp
};
$('#dockSplitter').ondblclick=()=>{config.dockHeight=156;applyLayoutSizes();updateConfig({dockHeight:156})};

