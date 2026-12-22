import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {applyObservations} from './apply-market-observations.mjs';
import {applyReviewRepair} from './merge-verified-market-repair.mjs';
globalThis.window=globalThis;
await import('../assets/otto-market-core.js');
const root='data/otto-market',report=[],sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const pick=(o,keys)=>Object.fromEntries(keys.filter(k=>o[k]!==undefined).map(k=>[k,o[k]]));
for(const category of ['bikes','scooter','boxspring']){
 const sourceFile=`${root}/${category==='bikes'?'catalog':category}.json`,webFile=`${root}/${category}-web.json`;
 const source=JSON.parse(await fs.readFile(sourceFile,'utf8')),web=JSON.parse(await fs.readFile(webFile,'utf8'));
 const sourceSha256=sha(await fs.readFile(sourceFile));await applyObservations(source,category);await applyReviewRepair(source,category);
 const reviews=JSON.parse(await fs.readFile(`${root}/${web.reviewFile}`,'utf8')).reviews;
 const details=JSON.parse(await fs.readFile(`${root}/${web.detailFile}`,'utf8')).entries;
 const products=web.snapshots.at(-1).products,old=OttoMarketCore.uniqueProducts(source.snapshots.at(-1).products);
 assert.equal(products.length,old.length);assert.equal(reviews.length,source.reviews.length);
 assert.equal(new Set(products.map(p=>p.key)).size,products.length);
 for(let i=0;i<products.length;i++){
  for(const k of ['key','id','productId','variationId','articleNumber','articleNumberEvidence','listingArticleNumber','selectedVariationIdEvidence','pageProductId','priceObservedAt','previousListedPrice','priceCaveat','duplicateSourceIds','title','price','priceType','analysisPrice','rating','reviews'])assert.deepEqual(products[i][k],old[i][k],category+' '+k);
  if(old[i].priceEvidence)assert.deepEqual(products[i].priceEvidence,pick(old[i].priceEvidence,['verified','match','source','sourceDate','observedAt','sourceHref','selectedVariationId','sourceSha256']));
  if(old[i].priceAttempt)assert.deepEqual(products[i].priceAttempt,pick(old[i].priceAttempt,['attempted','resolutionAttempted','status','attemptedAt','observedAt','sourceHref','reason','httpStatus']));
  for(const [k,s]of Object.entries(old[i].specs||{}))assert.deepEqual(products[i].specs[k]?.values||[],s.values||[],category+' '+k);
  assert.equal(details[products[i].id+'|'+products[i].key].cardText,old[i].cardText);
 }
 const fields=['id','targetIds','productId','stars','title','body','city','date','dateText','seller','variant','author','observedAt','sourceUrl'];
 for(let i=0;i<reviews.length;i++)for(const k of fields)assert.deepEqual(reviews[i][k],source.reviews[i][k],category+' review '+k);
 const labels=[...new Set(reviews.flatMap(r=>OttoMarketCore.reviewLabels(r)))];
 if(category==='boxspring')assert.ok(!labels.some(t=>/刹车|骑行|电池与续航/.test(t)));
 let translations=0;for(const r of reviews)if(r.translationZh){assert.equal(r.translationZh.sourceSha256,sha(JSON.stringify([r.title||'',r.body||''])));translations++;}
 const first30=[...products].sort((a,b)=>(b.reviews??-1)-(a.reviews??-1)||a.key.localeCompare(b.key)).slice(0,30);assert.ok(first30.every(p=>p.titleZh));
 report.push({category,products:products.length,dedup:web.meta.displayDedup,priceRecovered:web.meta.observationRepair?.prices,articleNumbers:products.filter(p=>p.articleNumber).length,reviews:reviews.length,reviewBodies:reviews.filter(r=>r.body).length,reviewCoverage:source.meta.reviews,images:products.filter(p=>p.image||p.imageUrl).length,missingImages:products.filter(p=>!p.image&&!p.imageUrl).length,pretranslatedTitles:products.filter(p=>p.titleZh).length,pretranslatedReviews:translations,sourceSha256,sourceBytes:(await fs.stat(sourceFile)).size,initialBytes:(await fs.stat(webFile)).size,labels});
}
const html=await fs.readFile('otto-market.html','utf8');assert.ok(html.includes('assets/otto-market.js?v=20261222-v7'));assert.ok(!html.includes('otto-market-module-0131dba.js'));
console.log(JSON.stringify({verifiedAt:new Date().toISOString(),categories:report},null,2));
