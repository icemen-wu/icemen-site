// Optional build-time translator for public review text. Never called by the visitor's browser.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {validReviewTranslation} from '../auth-service/src/market-translation.js';
const option=(key,fallback)=>process.argv.includes(key)?process.argv[process.argv.indexOf(key)+1]:fallback;
const output=option('--output','data/otto-market/reviews-zh.json'),checkpoint=option('--checkpoint');
if(!checkpoint)throw Error('Provide an external --checkpoint path.');
const data=JSON.parse(await readFile(option('--catalog','data/otto-market/catalog.json'),'utf8'));
let document={schema:'otto-market-reviews-zh-v1',entries:{}};try{document=JSON.parse(await readFile(output,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
const sha=text=>createHash('sha256').update(text).digest('hex'),source=r=>JSON.stringify([r.title||'',r.body||'']);
const reviews=data.reviews.filter(r=>(r.title||r.body||'').trim()),complete=r=>document.entries[r.id]?.sourceSha256===sha(source(r));
const fields=new Map();let translated={};try{translated=JSON.parse(await readFile(checkpoint,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
for(const r of reviews)if(!complete(r))for(const text of [r.title,r.body]){
 if(!text.trim())continue;
 // Short parts keep translations aligned and prevent long inputs from being truncated.
 for(let i=0;i<text.length;){let end=Math.min(i+1800,text.length);if(end<text.length){const cut=Math.max(text.lastIndexOf('\n',end),text.lastIndexOf('. ',end));if(cut>i+600)end=cut+1;}const part=text.slice(i,end);i=end;fields.set(sha(part),part);}
}
let queue=Promise.resolve();const saveCheckpoint=()=>queue=queue.then(()=>writeFile(checkpoint,JSON.stringify(translated)));
const jobs=[...fields].filter(([hash])=>!translated[hash]),batches=[];
for(let i=0;i<jobs.length;){const batch=[];let length=0;while(i<jobs.length&&batch.length<25&&(length+jobs[i][1].length<3200||!batch.length)){batch.push(jobs[i++]);length+=batch.at(-1)[1].length+40;}batches.push(batch);}
let next=0,failed=0,stopped=false;
async function run(batch,attempt=0){
 if(stopped)return;
 const protectedNumbers=new Map();
 const text=batch.map(([hash,source],i)=>'ZXQSECTION'+String(i).padStart(4,'0')+'QXZ\n'+source.replace(/\d+(?:[.,]\d+)*/g,n=>{const key='ZXQNUMBER'+String(protectedNumbers.size).padStart(5,'0')+'QXZ';protectedNumbers.set(key,n);return key;})).join('\n');
 try{
  const response=await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=de&tl=zh-CN&dt=t',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({q:text}),signal:AbortSignal.timeout(45000)});
  if(response.status===429){if(attempt<2){console.log('Provider rate limit: pausing before retry.');await new Promise(r=>setTimeout(r,60000));return run(batch,attempt+1);}stopped=true;throw Error('provider_rate_limit');}if(!response.ok)throw Error('provider_'+response.status);
  const result=await response.json();let output=result[0].map(row=>row[0]||'').join('');
  for(const [key,number] of protectedNumbers)output=output.replaceAll(key,number);
  const parts=[...output.matchAll(/ZXQSECTION(\d{4})QXZ\s*([\s\S]*?)(?=ZXQSECTION\d{4}QXZ|$)/g)];
  if(parts.length!==batch.length)throw Error('missing_section');
  for(let i=0;i<batch.length;i++){const [hash,original]=batch[i],part=parts.find(p=>Number(p[1])===i)?.[2]?.trim();if(!part||/ZXQ(?:NUMBER|SECTION)/.test(part)||!validReviewTranslation(original,part)){
    if(!/\p{L}/u.test(original)){translated[hash]=original;continue;}
    if(batch.length>1&&attempt<2){await run([[hash,original]],attempt+1);continue;}
    // A title consisting solely of a brand/model can legitimately remain unchanged.
    if(part===original.trim()&&original.length<60&&/^[\p{Lu}\d\s.,+\-/!⭐★👍🚲]+$/u.test(original)){translated[hash]=part;continue;}
    failed++;continue;
   }translated[hash]=part;}
 }catch(error){if(!stopped&&attempt<2){if(batch.length>1){const mid=Math.ceil(batch.length/2);await run(batch.slice(0,mid),attempt+1);await run(batch.slice(mid),attempt+1);}else await run(batch,attempt+1);}else failed+=batch.length;}
}
console.log(JSON.stringify({missingReviews:reviews.filter(r=>!complete(r)).length,fields:jobs.length,batches:batches.length}));
await Promise.all(Array.from({length:Math.max(1,Math.min(3,Number(option('--concurrency','1'))))},async()=>{while(next<batches.length&&!stopped){const i=next++;await run(batches[i]);await saveCheckpoint();console.log(JSON.stringify({batch:i+1,total:batches.length,fields:Object.keys(translated).length,failed}));await new Promise(r=>setTimeout(r,Number(option('--delay-ms','2200'))));}}));
await queue;
function get(text){if(!text.trim())return '';let result='';for(let i=0;i<text.length;){let end=Math.min(i+1800,text.length);if(end<text.length){const cut=Math.max(text.lastIndexOf('\n',end),text.lastIndexOf('. ',end));if(cut>i+600)end=cut+1;}const part=text.slice(i,end);i=end;const t=translated[sha(part)];if(t===undefined)return null;result+=(result?'\n':'')+t;}return result;}
for(const r of reviews)if(!complete(r)){const title=get(r.title),body=get(r.body);if(title!==null&&body!==null)document.entries[r.id]={sourceSha256:sha(source(r)),title,body,model:'Google Translate',translatedAt:new Date().toISOString()};}
document.meta={...document.meta,generatedAt:new Date().toISOString(),models:[...new Set(Object.values(document.entries).map(e=>e.model))],total:reviews.length,translated:reviews.filter(complete).length};
await writeFile(output,JSON.stringify(document));console.log(JSON.stringify(document.meta));if(document.meta.translated!==reviews.length)process.exitCode=2;
