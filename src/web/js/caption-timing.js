function group(words){
 let out=[],g=[];
 for(let i=0;i<words.length;i++){
  const w=words[i],next=words[i+1];g.push(w);
  if(!next||g.length>=4||/[.!?,;…]$/.test(w[2])||next[0]-w[1]>.32||g.map(x=>x[2]).join(' ').length+next[2].length>23){
   const start=g[0][0];
   const rawEnd=Math.min(next?.[0]??Infinity,w[1]+.15);
   const end=rawEnd>start?rawEnd:Math.max(w[1],start+.05);
   out.push({start,end,text:g.map(x=>x[2]).join(' '),at:g.map(x=>x[0])});g=[]
  }
 }return out
}
function wordProgress(age,i){
 return Math.min(1,age/(styles[i][4]??.15))
}
function captionFrameKey(t,i=index){
 const gi=groups.findIndex(g=>t>=g.start&&t<g.end);
 if(gi<0)return 'blank';
 const g=groups[gi];
 if(!g.text.trim())return 'blank';
 const words=g.text.trim().split(/\s+/);
 const starts=words.length===g.at.length?g.at:words.map((_,k)=>g.start+k*(g.end-g.start)/words.length);
 const active=Math.max(0,starts.findLastIndex(x=>x<=t));
 const age=Math.max(0,t-starts[active]);
 const p=wordProgress(age,i);
 const gAge=Math.max(0,t-g.start);
 let extra='';
 if(i===3){const a=Math.min(1,.15+gAge*5);extra='|a'+a.toFixed(4)}
 else if(i===13){extra='|e'+Math.min(1,gAge/.22).toFixed(4)+'|d'+Math.min(1,gAge/.2).toFixed(4)}
 return gi+'|'+active+'|'+(p>=1?'1':p.toFixed(4))+extra
}
