let config={language:'auto',systemLang:'en',effectiveLang:'en',allowSplit:true,saveTimeline:true,exportVideo:true,styleIndex:0,styleSize:'.081',stylePos:'.65',styleColor:'',previewPct:35,dockHeight:156,exportDir:'',defaultExportDir:''};
let activeLang='en',lastStatus={key:'connecting',vars:null,text:null,bad:false};
let d,groups=[],index=0,filter=0,busy=false,cancelled=false;

function tr(key,vars){
 let s=STRINGS[activeLang]?.[key]??STRINGS.en[key]??key;
 if(vars)for(const [k,val] of Object.entries(vars))s=s.replaceAll('{'+k+'}',String(val));
 return s
}
function shortPath(p){
 if(!p)return '';
 const m=p.match(/^\/Users\/[^/]+(\/.*)?$/);
 return m?'~'+(m[1]||''):p
}
const fmt=t=>{
 const s=Math.max(0,Math.floor(t)),h=Math.floor(s/3600),m=Math.floor((s%3600)/60),sec=String(s%60).padStart(2,'0');
 return h?`${h}:${String(m).padStart(2,'0')}:${sec}`:`${m}:${sec}`;
};
function setStatusText(msg,bad=false){$('#status').textContent=msg;$('#status').className=bad?'error':'';if(!bad)$('#loadingText').textContent=msg}
function statusKey(key,vars=null,bad=false){lastStatus={key,vars,text:null,bad};setStatusText(tr(key,vars),bad)}
function status(msg,bad=false){lastStatus={key:null,vars:null,text:msg,bad};setStatusText(msg,bad)}
function setProgress(pct=null){
 $('#loadingProgress').hidden=pct===null;
 const percent=Math.max(0,Math.min(100,pct??0));
 $('#loadingProgressBar').style.transform=`translateX(${percent-100}%)`;
}
// Each cancellable job gets its own id. Swift accepts Cancel while a helper is running.
let jobId=null,jobCount=0;
const sendJob=(action,props={})=>send(action,{...props,op:jobId});
function startJob(){
 jobId=String(++jobCount);cancelled=false;
 $('#cancel').hidden=$('#cancel').disabled=false
}
function wasCancelled(e){return String(e).includes('SC_CANCELLED')}
function cancelStatus(e,key,vars=null){
 if(String(e).includes('SC_CANCELLED_FORCED'))statusKey('cancelForced',null,true);
 else statusKey(key,vars)
}
function bridgeProgress(fraction){if(busy&&!cancelled)setProgress(100*fraction)}
$('#cancel').onclick=()=>{
 cancelled=true;$('#cancel').disabled=true;statusKey('cancelling');
 send('cancelJob',{op:jobId}).catch(()=>{})
};
function lock(on){busy=on;syncHistory();document.body.classList.toggle('busy',on);$('#statusSpinner').hidden=!on;$('#loadingOverlay').hidden=!on;if(!on){setProgress(null);$('#cancel').hidden=true}for(let id of ['#source','#settingsBtn'])$(id).disabled=on;$('main').inert=on;$('#timelineDock').inert=on;$('#reload').disabled=$('#marks').disabled=$('#captions').disabled=on;$('#apply').disabled=on||!d;syncGalleryAnimation()}

