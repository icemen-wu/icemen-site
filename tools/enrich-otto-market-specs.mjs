import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import '../assets/market-specs-core.js';
const args=process.argv.slice(2),opt=(name,fallback)=>args.includes(name)?args[args.indexOf(name)+1]:fallback;
const catalogPath=path.resolve(opt('--catalog','data/otto-market/catalog.json'));
const output=path.resolve(opt('--output','data/otto-market/spec-enrichment.json'));
const archive=path.resolve(opt('--archive',path.join(path.dirname(output),'private-detail-archive')));
const data=JSON.parse(await fs.readFile(catalogPath,'utf8')),products=data.snapshots.at(-1).products,S=globalThis.MarketSpecsCore;
const limit=Number(opt('--detail-limit','12')),ocrLimit=Number(opt('--ocr-limit','12'));
const entries=[],attempts=[],now=new Date().toISOString();let consecutiveFailures=0,ocr;
await fs.mkdir(archive,{recursive:true});
if(args.includes('--ocr-module')){
 const {createWorker}=createRequire(import.meta.url)(opt('--ocr-module'));
 ocr=await createWorker('eng',1,{cachePath:archive,logger:()=>{}});
}
for(const [index,p] of products.entries()){
 const raw=[p.title,p.cardText,...(p.parameters||[]).map(x=>x.label+': '+x.value)].filter(Boolean).join('\n');
 const specs=S.extract(raw,{source:'列表完整原文/参数',sourceUrl:p.href,observedAt:p.observedAt}),entry={key:p.key,specs};
 if(index<limit&&consecutiveFailures<3){
  const attemptedAt=new Date().toISOString(),id=createHash('sha256').update(p.key).digest('hex'),file=path.join(archive,id+'.html');
  try{
   const r=await fetch(p.href,{headers:{'User-Agent':'Mozilla/5.0','Accept-Language':'de-DE'},redirect:'follow',signal:AbortSignal.timeout(25000)}),bytes=Buffer.from(await r.arrayBuffer());
   await fs.writeFile(file,bytes);const parsed=S.fromHtml(bytes.toString('utf8'),p.href),success=r.ok&&!parsed.blocked&&parsed.text.length>30;
   const attempt={key:p.key,status:r.status,attemptedAt,sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,readable:success,reason:success?'结构化详情参数':parsed.blocked?'来源返回验证页':'详情页不可读或未提供结构化参数'};
   attempts.push(attempt);await fs.writeFile(file+'.json',JSON.stringify({...attempt,rawPath:file}));
   if(success){const details=S.extract(parsed.text,{source:'商品详情页结构化参数',sourceUrl:p.href,observedAt:attemptedAt});for(const [key,value] of Object.entries(details))if(!specs[key])specs[key]=value;consecutiveFailures=0;}
   else consecutiveFailures++;
  }catch(error){attempts.push({key:p.key,attemptedAt,readable:false,reason:error.message});consecutiveFailures++;}
 }
 if(ocr&&index<ocrLimit&&p.image){
  try{const file=path.join(path.dirname(catalogPath),'images',p.image),bytes=await fs.readFile(file),{data:result}=await ocr.recognize(bytes);entry.imageEvidence={image:p.image,sha256:createHash('sha256').update(bytes).digest('hex'),confidence:result.confidence,text:result.text.trim(),observedAt:now};entry.imageCandidates=S.extract(result.text,{source:'商品主图 OCR',sourceUrl:p.href,observedAt:now,image:true});}catch(error){entry.imageError=error.message;}
 }
 entry.specs=Object.fromEntries(Object.entries(entry.specs).filter(([k])=>!p.specs[k]?.values?.length));
 if(Object.keys(entry.specs).length||entry.imageEvidence||entry.imageError)entries.push(entry);
}
if(ocr)await ocr.terminate();
const merged=S.merge(products,entries),coverage={};
for(const key of Object.keys(products[0].specs))coverage[key]={before:products.filter(p=>p.specs[key]?.values.length).length,after:merged.filter(p=>p.specs[key]?.values.length).length};
const result={schema:'otto-market-spec-evidence-v1',snapshotDate:data.snapshots.at(-1).date,builtAt:now,meta:{coverage,detailAttempts:attempts.length,readableDetails:attempts.filter(a=>a.readable).length,detailBlocked:consecutiveFailures>=3,ocrAttempted:entries.filter(e=>e.imageEvidence||e.imageError).length,ocrCandidates:entries.filter(e=>Object.keys(e.imageCandidates||{}).length).length,note:'保留精确链接与来源原文；不计算未声明值，图片候选不自动当作确定参数。详情连续不可读后暂停，避免反复请求。'},attempts,entries};
await fs.writeFile(output,JSON.stringify(result));console.log(JSON.stringify(result.meta,null,2));
