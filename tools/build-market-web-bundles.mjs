// Immutable source catalogs stay intact; generate small display bundles separately.
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import {applyObservations} from './apply-market-observations.mjs';
import {applyReviewRepair} from './merge-verified-market-repair.mjs';
globalThis.window=globalThis;
await import('../assets/otto-market-core.js');
const C=globalThis.OttoMarketCore,root='data/otto-market',version='20261222-v7';
const pick=(o,fields)=>Object.fromEntries(fields.filter(k=>o[k]!==undefined).map(k=>[k,o[k]]));
const write=async(name,value)=>fs.writeFile(`${root}/${name}`,JSON.stringify(value));
let imageCache={entries:{}};try{imageCache=JSON.parse(await fs.readFile(`${root}/boxspring-image-cache.json`,'utf8'));}catch{}
for(const entry of Object.values(imageCache.entries)){if(!/^recovered-boxspring-[a-f0-9-]{36}\.(jpg|webp|png)$/i.test(entry.image)||crypto.createHash('sha256').update(await fs.readFile(`${root}/images/${entry.image}`)).digest('hex')!==entry.sha256)throw Error('Image cache SHA mismatch');}
for(const category of ['bikes','scooter','boxspring']){
 const file=category==='bikes'?'catalog':category;
 const data=JSON.parse(await fs.readFile(`${root}/${file}.json`,'utf8'));
 await applyObservations(data,category);await applyReviewRepair(data,category);
 const snapshot=data.snapshots.at(-1),sourceProducts=snapshot.products;
 const displayProducts=C.uniqueProducts(sourceProducts);
 let images={entries:[]};
 if(category==='boxspring'){
  images=JSON.parse(await fs.readFile(`${root}/boxspring-image-recovery.json`,'utf8'));
  try{const cardImages=JSON.parse(await fs.readFile(`${root}/boxspring-card-image-recovery.json`,'utf8'));const seen=new Set(images.entries.map(e=>e.key));images.entries=[...images.entries,...(cardImages.entries||[]).filter(e=>!seen.has(e.key))];}catch{}
 }
 const byKey=new Map(images.entries.map(e=>[e.key,e]));
 let translations={entries:{}};try{translations=JSON.parse(await fs.readFile(`${root}/products-zh.json`,'utf8'));}catch{}
 let reviewTranslations={entries:{}};try{reviewTranslations=JSON.parse(await fs.readFile(`${root}/${category==='bikes'?'reviews-zh':category+'-reviews-zh'}.json`,'utf8'));}catch{}
 const detail={},products=displayProducts.map(p=>{
  const x=pick(p,['id','key','productId','variationId','articleNumber','articleNumberEvidence','listingArticleNumber','selectedVariationIdEvidence','pageProductId','priceEvidence','priceObservedAt','previousListedPrice','priceAttempt','duplicateSourceIds','title','brandNorm','brandKnown','kind','category','topic','price','priceType','analysisPrice','priceCaveat','reviews','rating','ratingBasis','sellingPoints','differentiation','parameters','image','imageUrl','imageMatch','imageEvidence','reviewCollectionKey','observedAt','motor','frameMaterial','transmission','brakes']);
  // Raw response/selection payloads remain in immutable evidence runs. Deliver
  // only the provenance needed by the UI instead of duplicating them per card.
  if(p.priceEvidence)x.priceEvidence=pick(p.priceEvidence,['verified','match','source','sourceDate','observedAt','sourceHref','selectedVariationId','sourceSha256']);
  if(p.priceAttempt)x.priceAttempt=pick(p.priceAttempt,['attempted','resolutionAttempted','status','attemptedAt','observedAt','sourceHref','reason','httpStatus']);
  x.specs=Object.fromEntries(Object.entries(p.specs||{}).filter(([,s])=>s.values?.length).map(([k,s])=>[k,pick(s,['values','source','status'])]));
  x.tags=(p.baseTags||p.tags||[]).filter(t=>!t.reviewDerived&&!C.isReviewTag(t.label)&&!['页面标题可见卖点','标准箱床基础款'].includes(t.label));
  const key=crypto.createHash('sha256').update(p.title).digest('hex'),tr=translations.entries[key];
  if(tr?.source===p.title&&tr.text)x.titleZh=tr.text;
  if(byKey.has(p.key)){const e=byKey.get(p.key);x.imageUrl=e.imageUrl;x.imageMatch=e.match==='exact_variant'?'exact':e.match==='card_exact'?'card_exact':'product_default';if(imageCache.entries[e.imageUrl])x.image=imageCache.entries[e.imageUrl].image;}
  if(/^(BOXBETT|BOXSPRINGBETT|E-SCOOTER|BOXSPRING|POLSTERBETT)$/i.test(x.brandNorm)){x.brandNorm='品牌未取得';x.brandKnown=false;}
  const detailKey=p.id+'|'+p.key;
  detail[detailKey]=pick(p,['cardText','occurrences','sellingPointEvidence']);
  detail[detailKey].duplicateSourceRecords=sourceProducts.filter(s=>p.duplicateSourceIds.includes(s.id)).map(s=>pick(s,['id','key','variationId','occurrences']));
  detail[detailKey].specs=Object.fromEntries(Object.entries(p.specs||{}).filter(([,s])=>s.values?.length));
  if(byKey.has(p.key))detail[detailKey].imageEvidence=byKey.get(p.key);
  return x;
 });
 const reviewFields=['id','targetIds','productId','stars','title','body','city','date','dateText','seller','variant','author','observedAt','sourceUrl'];
 const reviews=(data.reviews||[]).map(r=>{
  const x={...pick(r,reviewFields),marketCategory:category};
  const entry=reviewTranslations.entries[r.id];
  if(entry?.sourceSha256===crypto.createHash('sha256').update(JSON.stringify([r.title||'',r.body||''])).digest('hex'))x.translationZh=entry;
  return x;
 });
 const coverage=(data.reviewCoverage||[]).map(c=>pick(c,['productId','attempted','coverage','records','captured','publicCount','bodyCount','reason','error','errors','status','attemptedAt','completedAt','pages','pageCount','lastAttempt']));
 const manifest={schema:'otto-market-v1',meta:{...data.meta,webBundleVersion:version,webSourceFile:file+'.json',displayDedup:{sourceRows:sourceProducts.length,uniqueLinks:products.length,duplicates:sourceProducts.length-products.length,rule:'完整href，仅忽略fragment；不同query保留'},imageRecovery:{added:images.entries.length,missing:products.filter(p=>!p.image&&!p.imageUrl).length}},snapshots:[{date:snapshot.date,capturedAt:snapshot.capturedAt,products}],reviews:[],reviewCoverage:coverage,reviewFile:`${category}-web-reviews.json`,detailFile:`${category}-web-details.json`,reviewRecordCount:reviews.length};
 await write(`${category}-web.json`,manifest);
 await write(`${category}-web-reviews.json`,{schema:'otto-market-web-reviews-v1',category,version,reviews});
 await write(`${category}-web-details.json`,{category,version,entries:detail});
 console.log(JSON.stringify({category,products:products.length,reviews:reviews.length,images:products.filter(p=>p.image||p.imageUrl).length,productBytes:JSON.stringify(manifest).length,reviewBytes:JSON.stringify(reviews).length}));
}
