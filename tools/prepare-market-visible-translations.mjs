// Pretranslate the first visible page; the UI translates later pages on demand.
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import {translateReviewBatchFallback} from '../auth-service/src/market-translation.js';
const root='data/otto-market',sha=s=>crypto.createHash('sha256').update(s).digest('hex');
async function read(file,fallback){try{return JSON.parse(await fs.readFile(file,'utf8'));}catch{return fallback;}}
const products=await read(root+'/products-zh.json',{entries:{}}),cache=new Map();
const storage={get:async k=>cache.get(k),put:async(k,v)=>cache.set(k,v)};
for(const category of ['bikes','scooter','boxspring']){
 const data=await read(`${root}/${category==='bikes'?'catalog':category}.json`,null);
 const titles=[...new Set([...data.snapshots.at(-1).products].sort((a,b)=>(b.reviews??-1)-(a.reviews??-1)||a.key.localeCompare(b.key)).slice(0,30).map(p=>p.title))];
 const translations=await read(`${root}/${category==='bikes'?'reviews-zh':category+'-reviews-zh'}.json`,{schema:'otto-market-reviews-zh-v1',entries:{}});
 const jobs=titles.filter(t=>products.entries[sha(t)]?.source!==t).map(title=>({id:'title-'+sha(title).slice(0,24),title,body:'',product:true}));
 for(const r of [...data.reviews].sort((a,b)=>(b.date||'').localeCompare(a.date||'')||b.id.localeCompare(a.id)).slice(0,10)){
  if(!(r.title||r.body)?.trim())continue;
  const hash=sha(JSON.stringify([r.title||'',r.body||'']));
  if(translations.entries[r.id]?.sourceSha256!==hash)jobs.push({id:r.id,title:r.title||'',body:r.body||''});
 }
 for(let i=0;i<jobs.length;i+=6){
  const batch=jobs.slice(i,i+6);
  try{
   const result=await translateReviewBatchFallback({items:batch},storage);
   for(const tr of result.items){const job=batch.find(x=>x.id===tr.id);if(job.product)products.entries[sha(job.title)]={source:job.title,text:tr.title,sourceSha256:tr.sourceSha256,model:tr.model,translatedAt:tr.translatedAt};else translations.entries[tr.id]=tr;}
   await fs.writeFile(root+'/products-zh.json',JSON.stringify(products));
   await fs.writeFile(`${root}/${category==='bikes'?'reviews-zh':category+'-reviews-zh'}.json`,JSON.stringify(translations));
   console.log(category,Math.min(i+6,jobs.length)+'/'+jobs.length,'translated');
  }catch(e){
   console.log(category,'batch unavailable',e.code||e.message,'retrying individual records');
   for(const job of batch){try{
    const tr=(await translateReviewBatchFallback({items:[job]},storage)).items[0];
    if(job.product)products.entries[sha(job.title)]={source:job.title,text:tr.title,sourceSha256:tr.sourceSha256,model:tr.model,translatedAt:tr.translatedAt};else translations.entries[tr.id]=tr;
    await fs.writeFile(root+'/products-zh.json',JSON.stringify(products));
    await fs.writeFile(`${root}/${category==='bikes'?'reviews-zh':category+'-reviews-zh'}.json`,JSON.stringify(translations));
   }catch(error){console.log(category,job.id,'unavailable',error.code||error.message);}await new Promise(r=>setTimeout(r,3200));}
  }
  await new Promise(r=>setTimeout(r,3500));
 }
}
