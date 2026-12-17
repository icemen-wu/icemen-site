import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import '../assets/otto-market-core.js';
const C=globalThis.OttoMarketCore,args=process.argv.slice(2),option=n=>args[args.indexOf(n)+1];
for(const flag of ['--catalog','--review-data','--verification'])if(!args.includes(flag))throw Error('Required '+flag);
const file=option('--catalog'),raw=await fs.readFile(option('--review-data')),run=JSON.parse(raw),verification=JSON.parse(await fs.readFile(option('--verification'),'utf8')),data=JSON.parse(await fs.readFile(file,'utf8'));
const sha=crypto.createHash('sha256').update(raw).digest('hex');if(!verification.verified||verification.sourceSha256!==sha||verification.targets!==run.products.length)throw Error('Review raw verification does not match payload');
const products=data.snapshots.at(-1).products,ids=new Set(products.map(p=>p.productId));
if(run.products.length!==ids.size||run.products.some(p=>!ids.has(p.productId)||p.attempted!==true)||new Set(run.products.map(p=>p.productId)).size!==ids.size)throw Error('Full target attempt contract not satisfied');
const reviews=new Map(),coverage=[];
for(const target of run.products){
 coverage.push({productId:target.productId,publicCount:target.publicCount??null,records:target.records,bodyCount:target.bodyCount,status:target.status,coverage:target.coverage,attemptedAt:target.attemptedAt,completedAt:target.completedAt,collectionProductId:target.collectionProductId||null,offerId:target.offerId||'',pages:target.pages.length,pageCount:target.pageCount??null,paginationComplete:target.paginationComplete||false,errors:target.errors,sourceUrl:target.url,identityEvidence:target.identityEvidence||null});
 for(const item of target.items){
  const itemValue={...item,date:C.reviewDate(item),targetIds:[target.productId],targetKeys:target.targetKeys,insights:C.reviewInsights(item)};itemValue.themes=itemValue.insights.map(t=>t.topic);
  if(!reviews.has(item.id))reviews.set(item.id,itemValue);else{const old=reviews.get(item.id),targetIds=[...new Set([...old.targetIds,target.productId])],targetKeys=[...new Set([...old.targetKeys,...target.targetKeys])],same=old.body===item.body&&old.title===item.title&&old.stars===item.stars;if(!same){const versions=[...(old.versions||[]),{body:old.body,title:old.title,stars:old.stars,observedAt:old.observedAt,sourceUrl:old.sourceUrl}];if(item.observedAt>old.observedAt)reviews.set(item.id,{...itemValue,versions,targetIds,targetKeys});else Object.assign(old,{versions,targetIds,targetKeys});}else Object.assign(old,{targetIds,targetKeys});}
 }
 for(const p of products.filter(p=>p.productId===target.productId)){
  p.listReviewCount??=p.reviews;p.listRating??=p.rating;
  p.reviewCapture={publicCount:target.publicCount??null,records:target.records,bodyCount:target.bodyCount,coverage:target.coverage,sourceUrl:target.url,observedAt:target.completedAt};
  if(target.identityEvidence?.verified&&target.status==='observed'){
   if(Number.isInteger(target.publicCount))p.reviews=target.publicCount;
   if(typeof target.rating==='number'){p.rating=target.rating;p.ratingBasis='独立评论页均分（商品家族聚合），'+run.date;}
   p.reviewCountObservedAt=target.completedAt;p.reviewCollectionKey=[target.collectionProductId,target.offerId].join('|');
  }
 }
}
data.reviews=[...reviews.values()].sort((a,b)=>(b.date||'').localeCompare(a.date||'')||a.id.localeCompare(b.id));data.reviewCoverage=coverage;
data.meta.originalSourceReportReviewIds??=data.meta.sourceReviewIds;data.meta.originalSourceReportReviewBodies??=data.meta.sourceReviewBodies;
data.meta.sourceReviewIds=reviews.size;data.meta.sourceReviewBodies=data.reviews.filter(r=>r.body).length;
data.meta.reviews={date:run.date,startedAt:run.startedAt,completedAt:run.completedAt,targets:run.targets,attempted:run.attempted,complete:run.complete,partial:run.partial,failed:run.failed,uniqueIds:reviews.size,bodies:data.reviews.filter(r=>r.body).length,rawPages:verification.pages,sourceSha256:sha,baseline:true,note:'首次完整补采基线；历史发表评价不代表本次新发布。评论集合可能跨商品/变体聚合，汇总按平台评价编号去重。'};
if(run.textDecodingRepair){const {performedAt,sourceSha256,encoding,changedRecords,changedFields,rawPagesChecked}=run.textDecodingRepair;data.meta.reviews.textDecodingRepair={performedAt,sourceSha256,encoding,changedRecords,changedFields,rawPagesChecked,note:'由原始字节修正解码，保留原采集时间；不作为评论编辑事件。'};}
data.meta.builtAt=new Date().toISOString();data.meta.note='卖点与实际评论共同形成标签；评论主题不等于认可或已证实购买原因。';
// Persist all tags for non-JS exports; the UI rebuilds review-derived tags for each publication-date range.
data.snapshots.at(-1).products=C.enrichReviewTags(products,data.reviews);
await fs.writeFile(file,JSON.stringify(data));
await fs.writeFile(path.join(path.dirname(file),'review-coverage.json'),JSON.stringify({meta:data.meta.reviews,coverage},null,2));
console.log(JSON.stringify(data.meta.reviews));
