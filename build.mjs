// Builds public/index.html: downloads the Quran text (no diacritics) and The Clear Quran
// at build time, so the translation is not stored in this repository.
import fs from 'node:fs';
const B='https://raw.githubusercontent.com/fawazahmed0/quran-api/1';
const get=async u=>{const r=await fetch(u);if(!r.ok)throw new Error(u+' '+r.status);return r.json();};
const src=fs.readFileSync('matcher.js','utf8');
const {normAr}=await import('./matcher.js');
const [ar,en,info]=await Promise.all([get(B+'/editions/ara-quranspellednod.min.json'),get(B+'/editions/eng-mustafakhattaba.min.json'),get(B+'/info.min.json')]);
const AR=ar.quran.map(v=>normAr(v.text).join(' '));
const EN=en.quran.map(v=>v.text.trim());
const SURAH=info.chapters.map(c=>[c.name,c.englishname,c.verses.length]);
if(AR.length!==6236||EN.length!==6236||SURAH.reduce((a,s)=>a+s[2],0)!==6236)throw new Error('unexpected verse count');
const data=`const AR=${JSON.stringify(AR)};\nconst EN=${JSON.stringify(EN)};\nconst SURAH=${JSON.stringify(SURAH)};\n`.replace(/</g,'\\u003c');
const html=fs.readFileSync('template.html','utf8')
  .replace('/*MATCHER*/',()=>src.replace(/^export .*$/m,''))
  .replace('/*DATA*/',()=>data);
fs.mkdirSync('public',{recursive:true});fs.writeFileSync('public/index.html',html);
console.log('built public/index.html',html.length,'bytes');
