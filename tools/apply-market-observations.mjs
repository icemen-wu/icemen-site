import fs from 'node:fs/promises';
import crypto from 'node:crypto';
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
 for(const attempt of doc.attempts||[])if(attempt.category===category&&attempt.key){const p=products.find(p=>p.key===attempt.key);if(p){if(hash(await fs.readFile(attempt.sourcePath))!==attempt.sha256)throw Error('Price probe source mismatch');p.priceAttempt=attempt;if(p.price==null&&attempt.status==='challenge')p.priceCaveat='详情请求返回 HTTP '+attempt.httpStatus+' 验证响应，标价未核验；保留空值。';}}
 data.meta.observationRepair={prices:doc.entries.filter(e=>e.category===category&&e.price!==undefined).length,articles:doc.entries.filter(e=>e.category===category&&e.articleNumber).length,note:doc.note};
}
