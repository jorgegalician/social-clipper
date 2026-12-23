const $=s=>document.querySelector(s),activeV=$('#vA'),screenCanvas=$('#screen'),send=(action,props={})=>window.webkit.messageHandlers.studio.postMessage({action,...props});
let playing=false,playhead=0,rafId=0,loadSeq=0,playSeq=0,saveTimer=0,pendingSeekT=null,galleryItems=[],galleryRafId=0,galleryAnimStart=null,galleryLastDraw=-Infinity;
