const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
function thumbFrameKey(t,i){
 const active=t<.5?0:1;
 const age=Math.max(0,t-(active?.5:0));
 const p=wordProgress(age,i);
 let extra='';
 if(i===3)extra='|a'+Math.min(1,.15+t*5).toFixed(4);
 else if(i===13)extra='|e'+Math.min(1,t/.22).toFixed(4)+'|d'+Math.min(1,t/.2).toFixed(4);
 return active+'|'+(p>=1?'1':p.toFixed(4))+extra
}
function shouldAnimateGallery(){
 return !busy&&!document.hidden&&!$('#gallery').hidden&&galleryItems.length>0&&!reducedMotion.matches
}
function galleryTime(now=performance.now()){
 if(galleryAnimStart===null)galleryAnimStart=now;
 return (((now-galleryAnimStart)/1000)%1+1)%1
}
function drawGalleryFrame(now=performance.now()){
 const list=$('#gallery'),rect=list.getBoundingClientRect();
 const t=galleryTime(now);
 const cull=rect.height>0;
 for(const item of galleryItems){
  if(cull){
   const r=item.button.getBoundingClientRect();
   if(r.bottom<rect.top||r.top>rect.bottom)continue
  }
  const key=thumbFrameKey(t,item.index);
  if(item.lastKey===key)continue;
  item.lastKey=key;
  draw(item.canvas,t,item.index,true)
 }
}
function tickGallery(now){
 galleryRafId=0;
 if(!shouldAnimateGallery())return;
 if(now-galleryLastDraw>=33){galleryLastDraw=now;drawGalleryFrame(now)}
 galleryRafId=requestAnimationFrame(tickGallery)
}
function syncGalleryAnimation(){
 if(shouldAnimateGallery()){
  if(!galleryRafId){
   const now=performance.now();
   galleryLastDraw=now;
   drawGalleryFrame(now);
   galleryRafId=requestAnimationFrame(tickGallery)
  }
 }else if(galleryRafId){
  cancelAnimationFrame(galleryRafId);galleryRafId=0
 }
}
document.addEventListener('visibilitychange',syncGalleryAnimation);
reducedMotion.addEventListener?.('change',syncGalleryAnimation);
function gallery(){
 const list=$('#gallery'),scroll=list.scrollTop;list.replaceChildren();galleryItems=[];
 const animating=!reducedMotion.matches&&!busy&&!document.hidden&&!list.hidden;
 const t0=animating?galleryTime():0.68;
 styles.forEach(([name],i)=>{
  const matches=[true,i%2===0,i%2===1,i===4,[0,1,2,6,8,9,15,21,25,26,27,29].includes(i),[9,13,15,17,23,31].includes(i),[5,11,19].includes(i)];
  if(!matches[filter])return;
  let b=document.createElement('button'),c=document.createElement('canvas'),s=document.createElement('span');
  c.width=360;c.height=144;s.textContent=name;b.append(c,s);b.setAttribute('aria-pressed',i===index);
  b.onclick=()=>{
   if(index===i)return;
   index=i;applyLook(config.styleDefaults?.[i]);
   for(const item of galleryItems)item.button.setAttribute('aria-pressed',item.index===index);
   redraw();save();updateConfig({styleIndex:i,styleColor:""})
  };
  list.append(b);draw(c,t0,i,true);
  galleryItems.push({button:b,canvas:c,index:i,lastKey:thumbFrameKey(t0,i)})
 });list.scrollTop=scroll;
 syncGalleryAnimation()
}
