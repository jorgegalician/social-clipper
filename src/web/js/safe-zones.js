// Calibrated portrait UI insets (percent of 1080x1920), measured on iPhone 16 Pro
// with a small buffer for 2-line captions and Reels tab header.
const platforms={
 reels:{top:10,right:16,bottom:16,left:5,rightTop:49,crop:4.7,title:'Reels',icons:['heart','comment','repost','send','save'],disc:'square'},
 tiktok:{top:14,right:17,bottom:18,left:5,rightTop:50,crop:4.7,title:'For You',icons:['profile','heart','comment','save','share'],disc:'circle'},
 shorts:{top:6,right:13,bottom:15,left:4,rightTop:51,crop:0,title:'Shorts',icons:['heart','comment','save','share','remix'],disc:'square'}
};
function safeZone(){
 const p=platforms[$('#platform').value];
 return {left:p.left/100,top:p.top/100,right:(100-p.right)/100,bottom:(100-p.bottom)/100,rightTop:p.rightTop/100,crop:p.crop/100};
}
const guideIcons={
 heart:'M12 21 3 12C-2 5 7 0 12 6C17 0 26 5 21 12Z',
 comment:'M21 11a9 9 0 1 0-16 6l-2 5 6-2a9 9 0 0 0 12-9Z',
 repost:'M7 7h11l-3-3m3 3-3 3M17 17H6l3 3m-3-3 3-3',
 send:'M2 3 22 2 14 22 10 13ZM10 13 22 2',
 save:'M5 3H19V22L12 17 5 22Z',
 share:'M2 19Q3 9 13 8V3L22 12 13 20V15Q6 14 2 19Z',
 profile:'M12 2a10 10 0 1 0 .01 0M12 5a3 3 0 1 0 .01 0M5 19Q12 8 19 19',
 remix:'M3 11a9 9 0 0 1 17-3M20 3v5h-5M21 13a9 9 0 0 1-17 3M4 21v-5h5'
};
function renderGuides(){
 const layer=$('#guides');
 const showArea=$('#showGuides').checked,showUI=$('#showUI').checked;
 $('#platform').disabled=!(showUI||showArea);
 layer.hidden=!d||!(showArea||showUI);
 if(layer.hidden)return;
 const p=platforms[$('#platform').value],z=safeZone();
 const lx=z.left*1080,rx=z.right*1080,urx=(1-z.left)*1080;
 const ty=z.top*1920,my=z.rightTop*1920,by=z.bottom*1920;
 const safePoly=`M${lx} ${ty}H${urx}V${my}H${rx}V${by}H${lx}Z`;
 const cropPx=z.crop*1080;
 const cropLines=cropPx>0?`<line x1="${cropPx}" y1="0" x2="${cropPx}" y2="1920" stroke="#ffffff" stroke-opacity=".28" stroke-width="2" stroke-dasharray="10 10"/><line x1="${1080-cropPx}" y1="0" x2="${1080-cropPx}" y2="1920" stroke="#ffffff" stroke-opacity=".28" stroke-width="2" stroke-dasharray="10 10"/>`:'';
 let chrome='';
 if(showUI){
  const lx=10.8*p.left,rx=10.8*(100-p.right),cropPx=10.8*p.crop,my=19.2*p.rightTop,by=19.2*(100-p.bottom);
  const colX=(rx+(1080-cropPx))/2;
  const step=(1840-my-40)/p.icons.length;
  const icons=p.icons.map((key,n)=>`<path transform="translate(${colX-36} ${my+16+n*step}) scale(3)" d="${guideIcons[key]}"/>`).join('');
  const disc=p.disc==='circle'?`<circle cx="${colX}" cy="1842" r="34" stroke="white" stroke-width="4" fill="none"/>`:`<rect x="${colX-32}" y="1810" width="64" height="64" rx="14" stroke="white" stroke-width="4" fill="none"/>`;
  const titleX=p.title==='For You'?540:lx+24;
  const titleAnchor=p.title==='For You'?'middle':'start';
  const titleY=p.title==='Shorts'?88:p.title==='For You'?226:154;
  const metaY=by+52;
  chrome=`<g class="chrome" opacity=".82">
   <text x="${titleX}" y="${titleY}" text-anchor="${titleAnchor}" fill="white" font-size="48" font-weight="700">${p.title}</text>
   <g stroke="white" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round">${icons}</g>${disc}
   <g fill="white" font-size="37"><circle cx="${lx+48}" cy="${metaY}" r="32"/><text x="${lx+100}" y="${metaY+12}" font-weight="700">${activeLang==='es'?'@creador':'@creator'}</text>
    <text x="${lx+15}" y="${metaY+85}">${activeLang==='es'?'Descripción de ejemplo':'Sample caption'}</text>
    <text x="${lx+15}" y="${metaY+145}" font-size="31">${activeLang==='es'?'♫  Audio original':'♫  Original audio'}</text></g>
  </g>`;
 }
 layer.innerHTML=`<svg viewBox="0 0 1080 1920" preserveAspectRatio="none">
  <g class="safeArea" visibility="${showArea?'visible':'hidden'}"><path fill="#161616" fill-opacity=".42" fill-rule="evenodd" d="M0 0H1080V1920H0Z ${safePoly}"/>
  ${cropLines}
  <path d="${safePoly}" fill="none" stroke="#bcffe5" stroke-width="4" stroke-dasharray="16 12"/>
  </g>${chrome}</svg>`;
}
$('#showGuides').onchange=renderGuides;
$('#showUI').onchange=renderGuides;
$('#platform').onchange=()=>{
 renderGuides();save()
};
function restoreFit(saved){
 $('#platform').value=Object.hasOwn(platforms,saved?.platform)?saved.platform:'reels';
 renderGuides()
}
