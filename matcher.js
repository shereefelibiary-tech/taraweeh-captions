// Verse tracker: aligns recognized Arabic words to the Quran word stream and follows the imam.
function normAr(s){
  s=s.replace(/[ؐ-ًؚ-ٰٟۖ-ۭـ]/g,'');
  s=s.replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/ؤ/g,'و').replace(/ئ/g,'ي').replace(/ء/g,'');
  return s.replace(/[^ء-ي ]/g,' ').split(/\s+/).filter(Boolean);
}
function makeTracker(AR){
  const N=AR.length, GW=[], VOF=[], VSTART=[];
  AR.forEach((t,v)=>{VSTART.push(GW.length);for(const w of t.split(' ')){GW.push(w);VOF.push(v);}});
  const M=GW.length, FAT_END=VSTART[7]-1;
  const df=new Map();for(const w of GW)df.set(w,(df.get(w)||0)+1);
  const wt=w=>{const d=df.get(w)||0;return d?0.4+Math.min(1.6,Math.log10(M/d)/2.2):0;};
  // verse-level bigram index for cold start
  const inv=new Map();
  for(let i=1;i<M;i++){if(VOF[i]!==VOF[i-1])continue;const b=GW[i-1]+' '+GW[i];let a=inv.get(b);if(!a)inv.set(b,a=[]);if(a[a.length-1]!==VOF[i])a.push(VOF[i]);}
  // local alignment of query q against GW[a..b]; records best score ending at each word position
  function align(q,a,b,out){
    a=Math.max(0,a);b=Math.min(M-1,b);if(b<a)return;
    const L=b-a+1,n=q.length;let prev=new Float32Array(L+1),cur=new Float32Array(L+1);
    const qw=q.map(w=>wt(w));
    for(let i=1;i<=n;i++){
      cur[0]=0;
      for(let j=1;j<=L;j++){
        const m=q[i-1]===GW[a+j-1]?prev[j-1]+qw[i-1]:prev[j-1]-0.6;
        cur[j]=Math.max(0,m,prev[j]-0.5,cur[j-1]-0.5);
      }
      if(i>=n-1)for(let j=1;j<=L;j++){const p=a+j-1,s=cur[j];if(s>(out.get(p)||0))out.set(p,s);}
      const t=prev;prev=cur;cur=t;
    }
  }
  const st={wp:-1,resume:-1,buf:[],miss:0,pend:-1,pendN:0};
  const verse=()=>st.wp<0?-1:VOF[st.wp];
  function push(words){
    if(!words.length)return verse();
    st.buf.push(...words);if(st.buf.length>24)st.buf=st.buf.slice(-24);
    const q=st.buf.slice(-9);
    let lb=-1,lbs=0;
    if(st.wp>=0){
      const sc=new Map();
      if(st.wp>FAT_END)align(q,st.wp-25,st.wp+45,sc);
      align(q,0,FAT_END,sc);
      if(st.resume>=0)align(q,st.resume-25,st.resume+90,sc);
      for(const [p,s0] of sc){
        let s=s0;const d=p-st.wp;
        let near=st.wp>FAT_END&&d>=-3&&d<=30;
        if(st.resume>=0&&p>FAT_END){const r=p-st.resume;if(r>=-3&&r<=90)near=true;}
        if(p<=FAT_END)near=true;
        if(!near)s-=1.0;
        if(s>lbs){lbs=s;lb=p;}
      }
      if(lb>=0&&lbs>=3.2){st.wp=lb;st.miss=0;if(lb>FAT_END)st.resume=lb;}
      else if(++st.miss>14){st.wp=-1;st.miss=0;}
    }
    // cold start: candidate verses from bigrams, then align
    const w=st.buf.slice(-12),c=new Map();
    for(let i=1;i<w.length;i++){const a=inv.get(w[i-1]+' '+w[i]);if(a&&a.length<300)for(const v of a)c.set(v,(c.get(v)||0)+1);}
    const top=[...c.entries()].sort((x,y)=>y[1]-x[1]).slice(0,25);
    const sc=new Map();for(const [v] of top)align(w,VSTART[v]-12,VSTART[v]+AR[v].split(' ').length+12,sc);
    let best=-1,bs=0,sec=0;
    for(const [p,s] of sc){if(s>bs){if(best<0||Math.abs(p-best)>6)sec=bs;bs=s;best=p;}else if(s>sec&&Math.abs(p-best)>6)sec=s;}
    const locked=st.wp>=0&&st.miss===0;
    const far=st.wp<0||Math.abs(best-st.wp)>40;
    if(best>=0&&bs>=6&&bs>sec*1.25&&(!locked||(far&&best>FAT_END&&bs>lbs+2.5))){
      if(st.pend>=0&&best>=st.pend&&best-st.pend<20)st.pendN++;else st.pendN=1;st.pend=best;
      if(st.pendN>=2){st.wp=best;st.miss=0;if(best>FAT_END)st.resume=best;st.pend=-1;}
    }else if(locked)st.pend=-1;
    return verse();
  }
  function seek(v){st.wp=VSTART[v];st.resume=v>=7?VSTART[v]:-1;st.buf=[];st.miss=0;}
  function reset(){st.wp=-1;st.buf=[];st.pend=-1;}
  return {push,seek,reset,verse,state:st};
}
export {normAr,makeTracker};
