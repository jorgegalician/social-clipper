function draw(canvas,t,i=index,thumb=false){
 const c=canvas.getContext('2d'),W=canvas.width,H=canvas.height;
 c.clearRect(0,0,W,H);
 const g=thumb?{text:'Lorem ipsum',start:0,end:1,at:[0,.5]}:groups.find(g=>t>=g.start&&t<g.end);
 if(!g||!g.text.trim())return;
 const [name,baseFont,weight,defaultColor]=styles[i];
 const look=thumb?config.styleDefaults?.[i]:currentLook();
 const font=look?.font||baseFont,accent=look?.color||defaultColor;
 let words=g.text.trim().split(/\s+/),starts=words.length===g.at.length?g.at:words.map((_,k)=>g.start+k*(g.end-g.start)/words.length);
 let active=Math.max(0,starts.findLastIndex(x=>x<=t)),age=Math.max(0,t-starts[active]),p=wordProgress(age,i);
 const caps=[4,6,10,12,16,20,22].includes(i)||['Pow','Arcade','Flipboard'].includes(name);
 if(look?.letterCase==='upper'||(!look?.letterCase&&caps))words=words.map(x=>x.toUpperCase());
 if(look?.letterCase==='lower')words=words.map(x=>x.toLowerCase());
 if(i===4){words=[words[active]];active=0}
 let fs=W*(thumb?.126:+$('#size').value)*(i===4?1.55:i===7?1.16:i===19?1.27:1);
 const bounds=thumb?null:captionBounds(),limit=thumb?W*.92:W*bounds.w;
 function setFont(){c.font=weight+' '+fs+'px "'+font+'",sans-serif';c.textAlign='center';c.textBaseline='middle'}
 setFont();

 const measured=new Map();
 function width(text){
  if(!measured.has(text))measured.set(text,c.measureText(text).width);
  return measured.get(text)
 }
 const kinetic=!!styles[i][4];
 const gap=kinetic?.4:[2,14,18,20].includes(i)?.35:.26;
 const length=a=>a.reduce((s,x)=>s+width(x),0)+fs*gap*(a.length-1);
 // Reserve the largest animated word expansion, side bearings, boxes and glow.
 const zoom=[10,22].includes(i)?1.2:[0,4,12,18,21].includes(i)?1.1:1;
 const pad=kinetic?.47:i===12?.58:[10,22].includes(i)?.36:.25;
 const extent=a=>length(a)+(zoom-1)*Math.max(...a.map(width))+2*pad*fs;
 let split=words.length;
 if(!thumb&&extent(words)>limit&&words.length>1){
  let best=Infinity;
  for(let k=1;k<words.length;k++){
   let cost=Math.max(extent(words.slice(0,k)),extent(words.slice(k)));
   if(cost<best){best=cost;split=k}
  }
 }
 let lines=[words.slice(0,split),words.slice(split)].filter(a=>a.length);
 const center=thumb?W/2:W*bounds.x;
 const rows=thumb?null:captionRows(H),mid=thumb?H/2:rows.mid;
 fs*=Math.min(1,limit/Math.max(...lines.map(thumb?(kinetic?extent:length):extent)));
 if(!thumb){
  // Reserve both lines and the highest animated glyph before drawing any frame.
  const half=(lines.length-1)*.63+(i===12?1.22:[10,14,22].includes(i)?1.17:.96);
  fs=Math.min(fs,rows.size/(2*half));
  c.save();c.beginPath();c.rect(center-limit/2,rows.start,limit,rows.size);c.clip();
 }
 measured.clear();setFont();
 let y=mid-(lines.length-1)*fs*.63,k=0;
 function box(x,y,w,h,r,color){c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()}
 for(let line of lines){
  const margin=thumb?0:Math.max(0,limit-extent(line))/2;
  let x=center-length(line)/2+(look?.align==='left'?-margin:look?.align==='right'?margin:0);
  if(i===13||i===15||i===17||i===23){
   const full=length(line)+fs*.36;
   const enter=Math.min(1,(t-g.start)/.22);
   if(i===13||i===23)box(x-fs*.18,y-fs*.61,full,fs*1.22,fs*.04,accent);
   if(i===13)box(x-fs*.12,y+fs*.49,(full-fs*.24)*enter,fs*.03,0,'#452837');
   if(i===15){box(x-fs*.18,y-fs*.59,full,fs*1.18,fs*.09,'#141521eb');box(x-fs*.18,y-fs*.59,fs*.07,fs*1.18,0,accent)}
   if(i===17)box(x-fs*.18,y-fs*.56,full,fs*1.12,fs*.56,'#371837e8')
  }
  if(i===9)box(x-fs*.14,y-fs*.6,length(line)+fs*.28,fs*1.16,fs*.04,accent);
  for(let text of line){
   let w=width(text),on=k===active,ink='#fff',scale=1,dy=0;
   c.save();
   if(i===0&&on){ink=accent;scale=1+.09*Math.sin(p*Math.PI)}
   if(i===1&&on)box(x,y+fs*.32,w*p,fs*.09,2,accent);
   if(i===2&&on){ink='#1c1623';dy=-fs*.12*(1-p);box(x-fs*.12,y-fs*.56+dy,w+fs*.24,fs*1.1,fs*.17,accent)}
   if(i===3){ink=accent;c.globalAlpha=Math.min(1,.15+(t-g.start)*5);dy=fs*.14*(1-c.globalAlpha)}
   if(i===4){scale=.8+.2*p+.15*Math.sin(Math.PI*p);ink=accent}
   if(i===5||i===11){if(k>active)c.globalAlpha=0;else if(on){c.globalAlpha=.35+.65*p;dy=i===5?fs*.27*(1-p):0;ink=accent}}
   if(i===6&&on){dy=-fs*.24*Math.sin(Math.PI*p);ink=accent}
   if(i===7){ink=k<=active?accent:'#fff';dy=on?fs*.15*(1-p):0}
   if(i===8)ink=k<=active?accent:'white';
   if(i===9){ink='#201e28';if(on)box(x,y+fs*.38,w*p,fs*.045,0,ink)}
   if(i===10){if(k>active)c.globalAlpha=.38;if(on){scale=1.05+.14*(1-p);ink=accent}}
   if(i===12){ink=on?'#fff':accent;if(on)scale=1+.09*(1-p)}
   if(i===13){ink=on?'#923538':'#251628';dy=fs*.12*(1-Math.min(1,(t-g.start)/.2))}
   if(i===14){ink='#1c1027';dy=on?-fs*.17*(1-p):0}
   if(i===15)ink=on?accent:'white';
   if(i===16){ink=on?accent:'#fff';dy=on?fs*.18*(p-1):0}
   if(i===17){ink=on?accent:'white';c.globalAlpha=k<=active?1:.6}
   if(i===18){ink=on?'#121829':'#fff';scale=on?.8+.2*p+.13*Math.sin(p*Math.PI):1}
   if(i===19){ink=accent;if(k>active)c.globalAlpha=0;else if(on){c.globalAlpha=.4+.6*p;dy=fs*.16*(1-p)}}
   if(i===20){ink=k<=active?accent:'#f2f6ff';dy=on?-.18*fs*(1-p):0}
   if(i===21){ink=on?accent:'#fff';c.globalAlpha=on?1:.58;scale=on?1.06:.93}
   if(i===22){ink=on?accent:'#fff';if(on)scale=1.2-.2*p;else if(k>active)c.globalAlpha=.45}
   if(i===23){ink='#221d19';if(k>active)c.globalAlpha=.18;else if(on)c.globalAlpha=.25+.75*p}
   c.translate(x+w/2,y+dy);c.scale(scale,scale);
   const dark='#151126';
   if(name==='Pow'){
    // A hard offset outline and a quick impact squash.
    if(on){ink=accent;c.scale(1,1+.22*Math.sin(2*Math.PI*p)*(1-p))}
    c.lineJoin='round';c.lineWidth=fs*.14;c.strokeStyle=dark;
    c.strokeText(text,fs*.065,fs*.075);c.strokeText(text,0,0)
   }
   if(name==='Marker'){
    if(on){
     const sweep=1-(1-p)**3;
     box(-w/2-fs*.12,-fs*.46,(w+fs*.24)*sweep,fs*.94,fs*.04,accent);
     box(-w/2-fs*.05,fs*.4,(w+fs*.21)*sweep,fs*.12,fs*.02,accent)
    }
   }
   if(name==='Jelly'&&on){
    const spring=Math.sin(3*Math.PI*p)*(1-p);
    c.scale(1,1+.38*spring);
    box(-w/2-fs*.16,-fs*.49,w+fs*.32,fs*.98,fs*.49,accent);
    ink=dark
   }
   if(name==='Singalong'){
    ink=k<active?accent:'#fff';
   }
   if(name==='Arcade'){
    const step=on?Math.round(4*(1-p)):0;
    c.translate(0,-step*fs*.045);
    for(let j=3;j>0;j--){
     const offset=fs*.032*j;
     c.fillStyle=j===3?'#190834':j===2?'#f82790':'#6c30e9';
     c.fillText(text,offset,offset)
    }
    if(on)ink=accent
   }
   if(name==='Skip'&&on){
    const r=fs*.1;
    const ballY=-fs*(.55+.25*Math.sin(Math.PI*p));
    box(-w/2+w*p-r,ballY-r,2*r,2*r,r,accent);
    ink=accent
   }
   if(name==='Confetti'&&on){
    ink=accent;
    for(let j=0;j<8;j++){
     c.save();
     c.translate((j%4-1.5)*w/4+(j%2?1:-1)*fs*.16*p,
                 (j<4?-1:1)*fs*(.34+(.42+.1*(j%3))*p));
     c.rotate(j+p*5);
     const size=fs*.09*(1-p);
     box(-size/2,-size,size,size*2,0,[accent,'#60fff0','#ffdb52'][j%3]);
     c.restore()
    }
    c.translate(0,-fs*.09*Math.sin(Math.PI*p))
   }
   if(name==='Flipboard'){
    if(on)c.scale(1,.18+.82*Math.sin(p*Math.PI/2));
    box(-w/2-fs*.14,-fs*.55,w+fs*.28,fs*1.1,fs*.08,on?accent:dark);
    ink=on?dark:'#fff'
   }
   if(i===14){c.rotate((k%2?1:-1)*.056);box(-w/2-fs*.1,-fs*.54,w+fs*.2,fs*1.08,0,on?accent:'#fff6e9')}
   if(i===18)box(-w/2-fs*.15,-fs*.55,w+fs*.3,fs*1.1,fs*.54,on?accent:'#121829e8')
   if(i===20)box(-w/2-fs*.13,-fs*.56,w+fs*.26,fs*1.12,fs*.06,'#111922f0')
   if(i===22&&on){c.rotate(-.07);c.strokeStyle=accent;c.lineWidth=fs*.045;c.strokeRect(-w/2-fs*.07,-fs*.52,w+fs*.14,fs*1.04)}
   if(i===16){c.fillStyle='#23dfec';c.fillText(text,-fs*.06,0);c.fillStyle='#ed3370';c.fillText(text,fs*.06,0)}
   if(i===12){c.shadowColor=accent;c.shadowBlur=fs*(on?.35:.14);c.fillStyle=accent;c.fillText(text,0,0)}
   if(i===10&&on)c.rotate(-.07*(1-p));
   // WebKit can ignore globalAlpha on shadowed text. Apply opacity to each ink instead.
   const shadowed=!['Pow','Arcade','Flipboard'].includes(name)&&!(name==='Jelly'&&on)&&![9,12,13,14,15,16,17,18,20,23].includes(i)&&!(i===2&&on);
   if(shadowed){
    const opacity=c.globalAlpha;
    c.globalAlpha=1;
    const alphaHex=a=>Math.round(a*opacity).toString(16).padStart(2,'0');
    if(opacity<1)ink=(ink==='#fff'||ink==='white'?'#ffffff':ink)+alphaHex(255);
    c.shadowColor='#08040f'+alphaHex(237);c.shadowBlur=fs*.1;c.shadowOffsetY=fs*.045;
    c.lineJoin='round';c.lineWidth=fs*([4,6,10].includes(i)?.108:.033);c.strokeStyle='#15121d'+alphaHex(187);c.strokeText(text,0,0);
   }
   c.fillStyle=ink;c.fillText(text,0,0);
   if(on&&(name==='Marker'||name==='Singalong')){
    // Reveal the second ink over the same shaped glyphs, including ligatures.
    const sweep=name==='Marker'?1-(1-p)**3:p;
    c.beginPath();c.rect(-w/2-fs*.12,-fs,(w+fs*.24)*sweep,2*fs);c.clip();
    c.shadowColor='transparent';c.fillStyle=name==='Marker'?dark:accent;c.fillText(text,0,0)
   }
   if(name==='Flipboard')box(-w/2-fs*.14,0,w+fs*.28,fs*.027,0,'#0006');
   c.restore();
   x+=w+fs*gap;k++
  } y+=fs*1.26
 }
 if(!thumb)c.restore()
}
