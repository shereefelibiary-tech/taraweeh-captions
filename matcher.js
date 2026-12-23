// Verse tracker: aligns recognized Arabic words (often sparse and misheard) to the Quran word stream.
function normAr(s){
  s=s.replace(/[ؐ-ًؚ-ٰٟۖ-ۭـ]/g,'');
  s=s.replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/ؤ/g,'و').replace(/ئ/g,'ي').replace(/ء/g,'');
  return s.replace(/[^ء-ي ]/g,' ').split(/\s+/).filter(Boolean);
}
function stem(w){
  let s=w;
  if(s.length>3&&(s[0]==='و'||s[0]==='ف'))s=s.slice(1);
  if(s.length>3&&'بلك'.includes(s[0])&&s.startsWith('ال',1))s=s.slice(1);
  if(s.length>4&&s.startsWith('ال'))s=s.slice(2);
  if(s.length>4&&/(ون|ين|هم|ها|كم|نا)$/.test(s))s=s.slice(0,-2);
  return s;
}
function lev(a,b){
  const m=a.length,n=b.length;if(!m||!n)return Math.max(m,n);
  let p=Array.from({length:n+1},(_,j)=>j);
  for(let i=1;i<=m;i++){const c=[i];for(let j=1;j<=n;j++)c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));p=c;}
  return p[n];
}
const SIMC=new Map();
function sim(a,b){
  if(a===b)return 1;
  const k=a+'|'+b;let r=SIMC.get(k);if(r!==undefined)return r;
  const sa=stem(a),sb=stem(b);
  if(sa===sb)r=0.9;
  else{
    r=1-lev(sa,sb)/Math.max(sa.length,sb.length);
    if(Math.min(sa.length,sb.length)>=3&&(sa.includes(sb)||sb.includes(sa)))r=Math.max(r,0.75);
    if(Math.min(a.length,b.length)>=3&&(a.endsWith(b)||b.endsWith(a)))r=Math.max(r,0.72);
    r=r>=0.6?r*0.85:0;
  }
  if(SIMC.size>200000)SIMC.clear();SIMC.set(k,r);return r;
}
let FAT_BONUS=1.2,FAT_MIN=2.6,OPEN_MIN=2.0,OPEN_RATIO=1.2,G_MIN=4.5,G_MIN_FREE=3.5,G_RATIO=1.25;
function tune(o){({OPEN_MIN=OPEN_MIN,OPEN_RATIO=OPEN_RATIO,G_MIN=G_MIN,G_MIN_FREE=G_MIN_FREE,G_RATIO=G_RATIO}=o);}
const BASM=['بسم','الله','الرحمن','الرحيم'];
function makeTracker(AR){
  const N=AR.length, GW=[], VOF=[], VSTART=[], VLEN=[];
  AR.forEach((t,v)=>{VSTART.push(GW.length);const ws=t.split(' ');VLEN.push(ws.length);for(const w of ws){GW.push(w);VOF.push(v);}});
  const M=GW.length, FAT_END=VSTART[7]-1;
  const df=new Map();for(const w of GW)df.set(w,(df.get(w)||0)+1);
  const sdf=new Map();for(const w of GW){const s=stem(w);sdf.set(s,(sdf.get(s)||0)+1);}
  const wt=w=>{const d=df.get(w)||sdf.get(stem(w))||3;return 0.4+Math.min(1.6,Math.log10(M/d)/2.2);};
  // stem -> verses, for finding candidates from single rare words
  const sidx=new Map();
  for(let i=0;i<M;i++){const s=stem(GW[i]);let a=sidx.get(s);if(!a)sidx.set(s,a=[]);if(a[a.length-1]!==VOF[i])a.push(VOF[i]);}
  // surah openings: first two verses of each surah (Al-Fatiha: verses 2-3, after the basmala)
  const OPEN=[];{let v=0;for(const len of SURAH_LENS(AR,VSTART)){OPEN.push(v===0?1:v);v+=len;}}
  function align(q,a,b,out){
    a=Math.max(0,a);b=Math.min(M-1,b);if(b<a)return;
    const L=b-a+1,n=q.length;let prev=new Float32Array(L+1),cur=new Float32Array(L+1);
    const qw=q.map(wt);
    for(let i=1;i<=n;i++){
      cur[0]=0;
      for(let j=1;j<=L;j++){
        const s=sim(q[i-1],GW[a+j-1]);
        const m=s>0?prev[j-1]+qw[i-1]*s:prev[j-1]-0.6;
        cur[j]=Math.max(0,m,prev[j]-0.8,cur[j-1]-0.4);
      }
      if(i>=n-1)for(let j=1;j<=L;j++){const p=a+j-1,s=cur[j]-(i<n?0.8:0);if(s>(out.get(p)||0))out.set(p,s);}
      const t=prev;prev=cur;cur=t;
    }
  }
  function bestOf(sc,ok){let best=-1,bs=0,sec=0;for(const [p,s] of sc){if(ok&&!ok(p))continue;if(s>bs){if(best<0||Math.abs(p-best)>6)sec=bs;bs=s;best=p;}else if(s>sec&&Math.abs(p-best)>6)sec=s;}return {best,bs,sec};}
  const st={wp:-1,resume:-1,buf:[],miss:0,pend:-1,pendN:0,afterB:0,sinceB:[]};
  const verse=()=>st.wp<0?-1:VOF[st.wp];
  function isBasmalaTail(){
    const t=st.buf.slice(-5);let k=0;for(const w of t){if(k<4&&sim(w,BASM[k])>=0.75)k++;}
    return k>=3&&sim(t[t.length-1],'الرحيم')>=0.75;
  }
  function take(p){st.wp=p;st.miss=0;st.pend=-1;st.pendN=0;if(p>FAT_END)st.resume=p;}
  function push(words){
    if(!words.length)return verse();
    for(const w of words){
      st.buf.push(w);if(st.buf.length>24)st.buf=st.buf.slice(-24);
      if(st.afterB>0){st.sinceB.push(w);st.afterB--;}
      if(isBasmalaTail()){ // a new surah (or Al-Fatiha) is starting
        st.buf=[];st.sinceB=[];st.afterB=10;st.pend=-1;st.pendN=0;
      }
    }
    if(!st.buf.length)return verse();
    {const t=st.buf.slice(-3);if(t.length&&sim(t[t.length-1],'بسم')>=0.75)return verse();
     if(t.length>=2&&sim(t[t.length-2],'بسم')>=0.75&&sim(t[t.length-1],'الله')>=0.75)return verse();
     if(t.length>=3&&sim(t[0],'بسم')>=0.75&&sim(t[2],'الرحمن')>=0.75)return verse();}
    const q=st.buf.slice(-9);
    // 1) right after a basmala: match against the openings of every surah
    if(st.sinceB.length){
      const sc=new Map(),qq=st.sinceB.slice(-8);
      for(const v of OPEN)align(qq,VSTART[v]-1,VSTART[v]+VLEN[v]+(VLEN[v+1]||0)+1,sc);
      const g=bestOf(sc);
      if(g.best>=0&&g.bs>=OPEN_MIN&&g.bs>g.sec*OPEN_RATIO){take(g.best);st.sinceB=[];st.afterB=0;return verse();}
      if(st.afterB===0)st.sinceB=[];
    }
    // 2) follow the current place
    let lbs=0;
    if(st.wp>=0){
      const sc=new Map();
      if(st.wp>FAT_END)align(q,st.wp-25,st.wp+45,sc);
      align(q,VSTART[1],FAT_END,sc);
      if(st.resume>=0)align(q,st.resume-25,st.resume+90,sc);
      let lb=-1;
      for(const [p,s0] of sc){
        let s=s0;const d=p-st.wp;
        let near=st.wp>FAT_END&&d>=-3&&d<=30;
        if(st.resume>=0&&p>FAT_END){const r=p-st.resume;if(r>=-3&&r<=90)near=true;}
        if(p<=FAT_END)near=true;
        if(!near)s-=1.0;
        if(s>lbs){lbs=s;lb=p;}
      }
      if(lb>=0&&lbs>=2.4){st.wp=lb;st.miss=0;if(lb>FAT_END)st.resume=lb;}
      else if(++st.miss>14){st.wp=-1;st.miss=0;}
    }
    // 3) search everywhere, from rare words in what was heard
    const w=st.buf.slice(-12),c=new Map();
    for(const x of w){const a=sidx.get(stem(x));if(a&&a.length<250){const g=1/Math.sqrt(a.length);for(const v of a)c.set(v,(c.get(v)||0)+g);}}
    const top=[...c.entries()].sort((x,y)=>y[1]-x[1]).slice(0,30);
    const sc=new Map();for(const [v] of top)align(w,VSTART[v]-12,VSTART[v]+VLEN[v]+12,sc);
    // in salah every rakah opens with Al-Fatiha, so it wins ties with look-alike verses elsewhere
    {const fs=new Map();align(w,VSTART[1],FAT_END,fs);for(const [p,s] of fs){const b=s+FAT_BONUS;if(b>(sc.get(p)||0))sc.set(p,b);}}
    const g=bestOf(sc);
    if(st.wp<0&&g.best>=VSTART[1]&&g.best<=FAT_END&&g.bs>=FAT_MIN){take(g.best);return verse();}
    const locked=st.wp>=0&&st.miss===0;
    const far=st.wp<0||Math.abs(g.best-st.wp)>40;
    if(g.best>=0&&g.bs>=(locked?G_MIN:G_MIN_FREE)&&g.bs>g.sec*G_RATIO&&(!locked||(far&&g.best>FAT_END&&g.bs>lbs+2.5))){
      if(st.pend>=0&&g.best>=st.pend&&g.best-st.pend<20)st.pendN++;else st.pendN=1;st.pend=g.best;
      if(st.pendN>=2||g.bs>=8)take(g.best);
    }else if(locked)st.pend=-1;
    return verse();
  }
  function seek(v){st.wp=VSTART[v];st.resume=v>=7?VSTART[v]:-1;st.buf=[];st.miss=0;st.sinceB=[];st.afterB=0;}
  function reset(){st.wp=-1;st.buf=[];st.pend=-1;st.sinceB=[];st.afterB=0;}
  return {push,seek,reset,verse,state:st};
}
// surah lengths from the verse list: a surah starts where the text is preceded by the previous surah's end.
// The page passes SURAH globally; fall back to it here.
function SURAH_LENS(){return (typeof SURAH!=='undefined'?SURAH:globalThis.SURAH).map(s=>s[2]);}
export {normAr,makeTracker,stem,sim,tune};
