function tab(edit,focus=false,people=false){
 const wasPlacing=placing!==null||editingPair!==null;
 closeSplitEditor();
 $('#people').hidden=!people;$('#peopleTab').setAttribute('aria-pressed',people);
 placing=null;shownView=null;
 if(people)drawPeople(currentFrame());
 exportState();
 $('#framing').hidden=!focus;$('.options').hidden=edit||focus||people;$('#focus').setAttribute('aria-pressed',focus);
 $('#stylePanel').hidden=true;$('#editStyle').hidden=false;
 for(let id of ['#filters','#gallery'])$(id).hidden=edit||focus||people;
 syncCaptionBox();
 $('#lines').hidden=$('#retranscribe').hidden=!edit;
 $('#looks').setAttribute('aria-pressed',!edit&&!focus&&!people);$('#edit').setAttribute('aria-pressed',edit);
 if(wasPlacing||(singleShot&&focus))redraw(true);else if(d)$('figure').classList.toggle('can-reframe',!!previewReframeTarget());
 highlight();
 syncGalleryAnimation()
}
$('#peopleTab').onclick=()=>tab(false,false,true);
$('#focus').onclick=()=>tab(false,true);$('#looks').onclick=()=>{gallery();tab(false)};$('#edit').onclick=()=>tab(true);
function transcript(){
 $('#lines').replaceChildren();shownLine=-1;
 groups.forEach((g,i)=>{
  let div=document.createElement('div'),b=document.createElement('button'),input=document.createElement('input');
  b.textContent='▶ '+fmt(g.start);b.title=tr('playFromHere');b.onclick=()=>{playFrom(g.start+.01)};
  input.value=g.text;input.setAttribute('aria-label',tr('captionAria',{n:i+1}));input.maxLength=90;
  input.onfocus=()=>{pausePlayer(g.start+.06)};
  input.oninput=()=>{g.text=input.value;redraw();scheduleSave()};
  div.append(b,input);$('#lines').append(div)
 })
}
