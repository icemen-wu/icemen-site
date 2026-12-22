import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import {readProductEvidence} from './market-product-evidence.mjs';
import {applyApiPriceRepair} from './market-api-price-evidence.mjs';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
export async function applyObservations(data,category,file='data/otto-market/product-observations.json'){
 let doc;try{doc=JSON.parse(await fs.readFile(file,'utf8'));}catch(e){if(e.code==='ENOENT')return;throw e;}
 if(doc.schema!=='otto-market-observations-v1')throw Error('Unknown observations');
 const cache=new Map(),products=data.snapshots.at(-1).products;
 for(const entry of doc.entries.filter(e=>e.category===category)){
  const p=products.find(p=>p.key===entry.key&&p.productId===entry.productId&&(p.variationId||'')===(entry.variationId||''));
  if(!p)throw Error('Observation target mismatch');
  for(const field of ['price','articleNumber'])if(entry[field]!==undefined){
   const ev=entry[field+'Evidence'];if(!ev?.verified||!ev.sourceDate||!ev.sourcePath)throw Error('Observation lacks source identity');
   if(!cache.has(ev.sourcePath))cache.set(ev.sourcePath,await fs.readFile(ev.sourcePath));
   if(hash(cache.get(ev.sourcePath))!==ev.sourceSha256)throw Error('Observation source SHA mismatch');
   if(field==='price'){
    if(p.price!=null||ev.match!=='exact_href_and_card_variant'||!Number.isInteger(ev.priceCents)||entry.price!==ev.priceCents/100)throw Error('Invalid recovered price');
    if(ev.cardIndex!==undefined){const c=JSON.parse(cache.get(ev.sourcePath)).items[ev.cardIndex];if(c.href.split('#')[0]!==p.key||(c.variationId||'')!==(p.variationId||'')||c.priceCents!==ev.priceCents)throw Error('Archived card price mismatch');}
    p.price=p.analysisPrice=entry.price;p.priceCaveat=ev.source+' · '+ev.sourceDate+'（补录来源日期，非本次全量刷新）';
   }else{
    if(!/^[A-Z0-9]+$/.test(entry.articleNumber)||ev.match!=='exact_href_user_screenshot'||p.variationId)throw Error('Article evidence mismatch');
    p.articleNumber=entry.articleNumber;
   }
   p[field+'Evidence']=ev;
  }
 }
 for(const attempt of doc.attempts||[])if(attempt.category===category&&attempt.key){const p=products.find(p=>p.key===attempt.key);if(p){if(hash(await fs.readFile(attempt.sourcePath))!==attempt.sha256)throw Error('Price probe source mismatch');p.priceAttempt=attempt;if(p.price==null)p.priceCaveat=attempt.reason||(attempt.status==='challenge'?'详情请求返回 HTTP '+attempt.httpStatus+' 验证响应，标价未核验；保留空值。':p.priceCaveat);}}
 for(const p of products)if(p.price==null&&!p.priceAttempt)p.priceCaveat='列表采集未取得标价组件，尚待逐条详情核验；不代表商品页面没有标价。';
 let detailPrices=0,detailArticles=0;
 for(const source of doc.domCaptureSources||[]){
  const raw=await fs.readFile(source.path);if(hash(raw)!==source.sha256)throw Error('Product DOM capture SHA mismatch');
  const capture=JSON.parse(raw);if(!['otto-product-dom-capture-v1','otto-product-detail-dom-v2','otto-product-dom-capture-v2'].includes(capture.schema))throw Error('Unknown product capture');
  for(const r of capture.records||capture.items){
   if(r.captureEvidence){const e=r.captureEvidence,b=await fs.readFile(e.sourcePath);if(hash(b)!==e.sourceSha256)throw Error('Original product DOM SHA mismatch');const d=JSON.parse(b),original=(d.items||d.records)[e.recordIndex],copy={...r};delete copy.captureEvidence;if(JSON.stringify(original)!==JSON.stringify(copy))throw Error('Product DOM supplement differs from original capture');}
   const p=products.find(p=>p.key===(r.requestedHref||r.sourceHref).split('#')[0]);if(!p)continue;
   const values=readProductEvidence(r,p),evidence={verified:true,match:'exact_href_page_variant',source:'商品详情原始标价组件与 Product JSON-LD 一致',sourceDate:r.observedAt.slice(0,10),observedAt:r.observedAt,sourcePath:source.path,sourceSha256:source.sha256,sourceHref:r.sourceHref,selectedVariationId:r.selectedVariationId,pageProductId:r.productId,sourceMode:r.sourceMode};
   // Keep the immutable list observation date and original IDs. A new detail
   // observation has its own time and is not a new complete category snapshot.
   p.previousListedPrice=p.price;p.price=p.analysisPrice=values.price;p.priceType='variant';p.priceEvidence=evidence;p.priceObservedAt=r.observedAt;p.priceAttempt={attempted:true,status:'observed',observedAt:r.observedAt,sourceHref:r.sourceHref};
   p.priceCaveat='详情核验 '+r.observedAt.slice(0,10)+'；选中子变体 '+r.selectedVariationId+(new URL(p.key).searchParams.has('variationId')?'':'（原链接未指定 variationId，保留原链接）');
   p.articleNumber=values.articleNumber;p.articleNumberEvidence={...evidence,source:'商品描述区 Artikel-Nr. 完整分段文字'};
   p.listingArticleNumber=values.listingArticleNumber;p.selectedVariationIdEvidence=values.selectedVariationIdEvidence;p.pageProductId=values.pageProductId;
   detailPrices++;detailArticles++;
  }
 }
 data.meta.observationRepair={prices:doc.entries.filter(e=>e.category===category&&e.price!==undefined).length+detailPrices,articles:products.filter(p=>p.articleNumber).length,detailPrices,detailArticles,note:doc.note};
 await applyApiPriceRepair(data,category);
}
