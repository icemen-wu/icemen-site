// Merge verified retry observations into a separate display overlay. Source catalogs stay immutable.
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
export function mergeRepair(data,run){
 const products=data.snapshots.at(-1).products,known=new Set(products.map(p=>p.productId)),reviews=new Map(data.reviews.map(r=>[r.id,structuredClone(r)])),coverage=new Map(data.reviewCoverage.map(c=>[c.productId,structuredClone(c)]));
 let added=0;const oldIds=new Set(reviews.keys());
 for(const t of run.products){
  if(!known.has(t.productId)||t.attempted!==true)throw Error('Invalid repair target');
  const prior=coverage.get(t.productId),verified=t.identityEvidence?.verified===true;
  if(t.coverage==='complete'&&!verified)throw Error('Complete retry lacks identity');
  const observation={productId:t.productId,publicCount:t.publicCount??null,records:t.records,bodyCount:t.bodyCount,status:t.status,coverage:t.coverage,attempted:true,attemptedAt:t.attemptedAt,completedAt:t.completedAt,collectionProductId:t.collectionProductId,offerId:t.offerId,pages:t.pages.length,pageCount:t.pageCount??null,paginationComplete:t.paginationComplete||false,errors:t.errors,sourceUrl:t.url,identityEvidence:t.identityEvidence};
  // A failed or shorter retry never erases a better prior capture. Its actual failure remains visible.
  const sameCollection=!prior?.collectionProductId||prior.collectionProductId===t.collectionProductId&&String(prior.offerId||'')===String(t.offerId||'');
  const accept=verified&&(t.coverage==='complete'||!prior||sameCollection&&t.records>=(prior.records||0));
  if(!accept){if(prior)prior.lastAttempt=observation;else coverage.set(t.productId,observation);continue;}
  coverage.set(t.productId,{...observation,previousCapture:prior?{records:prior.records,coverage:prior.coverage,completedAt:prior.completedAt}:null});
  if(t.coverage==='complete'||!sameCollection){for(const [id,r] of reviews){r.targetIds=(r.targetIds||[]).filter(x=>x!==t.productId);if(!r.targetIds.length)reviews.delete(id);}}
  for(const item of t.items){
   const old=reviews.get(item.id),ids=[...new Set([...(old?.targetIds||[]),t.productId])],value={...old,...item,targetIds:ids};
   if(old&&(old.body!==item.body||old.title!==item.title||old.stars!==item.stars))value.versions=[...(old.versions||[]),{body:old.body,title:old.title,stars:old.stars,observedAt:old.observedAt,sourceUrl:old.sourceUrl}];
   reviews.set(item.id,value);if(!oldIds.has(item.id)){oldIds.add(item.id);added++;}
  }
  for(const p of products.filter(p=>p.productId===t.productId)){if(Number.isInteger(t.publicCount))p.reviews=t.publicCount;if(typeof t.rating==='number'){p.rating=t.rating;p.ratingBasis='独立评论页均分（商品家族聚合），'+run.date;}p.reviewCollectionKey=[t.collectionProductId,t.offerId||''].join('|');}
 }
 data.reviews=[...reviews.values()].sort((a,b)=>(b.date||'').localeCompare(a.date||'')||a.id.localeCompare(b.id));data.reviewCoverage=[...coverage.values()];
 const c=data.reviewCoverage,repairTargets=(data.meta.reviews?.repairTargets||0)+(run.archiveRevalidation?0:run.products.length),archiveRevalidated=(data.meta.reviews?.archiveRevalidated||0)+(run.archiveRevalidation?run.products.length:0);data.meta.reviews={...data.meta.reviews,date:run.archiveRevalidation?data.meta.reviews?.date:run.date,targets:known.size,attempted:c.filter(c=>c.attempted!==false).length,complete:c.filter(c=>c.coverage==='complete').length,partial:c.filter(c=>c.coverage==='partial').length,failed:c.filter(c=>c.coverage==='unavailable').length,uniqueIds:data.reviews.length,bodies:data.reviews.filter(r=>r.body).length,repairTargets,archiveRevalidated,repairNewlyObserved:(data.meta.reviews?.repairNewlyObserved||0)+added,note:'覆盖汇总包含留存成功记录，本次补采 '+repairTargets+' 个家族，另有 '+archiveRevalidated+' 个留存零评价页面重新核验；各条保留真实采集时刻。补齐的历史评价不是本日新发布。'};
 data.meta.reviews.lastRepairRun={date:run.date,startedAt:run.startedAt,completedAt:run.completedAt,targets:run.targets??run.products.length,attempted:run.attempted??run.products.length,notAttempted:run.notAttempted??0,complete:run.complete??run.products.filter(t=>t.coverage==='complete').length,partial:run.partial??run.products.filter(t=>t.coverage==='partial').length,failed:run.failed??run.products.filter(t=>t.coverage==='unavailable').length,stoppedForTransportFailure:run.stoppedForTransportFailure===true,archiveRevalidation:run.archiveRevalidation===true};
 return data;
}
export async function applyReviewRepair(data,category){
 let overlay;try{overlay=JSON.parse(await fs.readFile(`data/otto-market/${category}-review-repair.json`,'utf8'));}catch(e){if(e.code==='ENOENT')return;throw e;}
 for(const source of overlay.sources||[overlay]){
  const raw=await fs.readFile(source.runPath),run=JSON.parse(raw),v=JSON.parse(await fs.readFile(source.verificationPath,'utf8'));
  if(!v.verified||hash(raw)!==v.sourceSha256||v.targets!==run.products.length)throw Error('Review repair verification mismatch');
  mergeRepair(data,run);
 }
 return data;
}
