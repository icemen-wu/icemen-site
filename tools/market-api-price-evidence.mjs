import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import {gunzipSync} from 'node:zlib';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const exact=s=>String(s||'').split('#')[0];
const abs=s=>new URL(s,'https://www.otto.de').href;
const base=s=>{const u=new URL(s);u.search='';u.hash='';return u.href;};
const family=s=>new URL(s).pathname.match(/-([A-Za-z0-9]+)\/?$/)?.[1]?.replace(/^C/,'');
export const decodeHref=s=>String(s||'').replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt);/gi,(m,n)=>n[0]==='#'?String.fromCodePoint(n[1].toLowerCase()==='x'?parseInt(n.slice(2),16):Number(n.slice(1))):({amp:'&',quot:'"',apos:"'",lt:'<',gt:'>'}[n.toLowerCase()]));
export function parseApiEuro(value){
 if(typeof value==='number')return Number.isFinite(value)&&value>0?value:null;
 const s=String(value??'').trim();
 if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{2}$/.test(s))return null;
 const n=Number(s.replaceAll('.','').replace(',','.'));return n>0&&Number.isFinite(n)?n:null;
}
export function readApiPrice(item,target,selection){
 if(!selection?.value||item?.variationId!==selection.value)throw Error('API selected variation mismatch');
 const wanted=new URL(target.key).searchParams.get('variationId')||target.variationId;
 if(wanted&&wanted!==item.variationId)throw Error('API target variation mismatch');
 const canonical=abs(item.canonicalLink||''),detail=abs(item.detailPageLink||'');
 if(base(canonical)!==base(detail))throw Error('API canonical/detail path conflict');
 const exactPath=base(canonical)===base(target.key);
 // OTTO can rename the SEO slug while keeping the actual family and SKU.
 // Require both original and returned path IDs, the catalog family, and the
 // explicitly preserved target variant to agree; never follow a new family.
 if(!exactPath&&!(wanted&&family(target.key)&&family(target.key)===family(canonical)&&family(target.key)===String(target.productId||family(target.key)).replace(/^C/,'')))throw Error('API exact product path mismatch');
 const link=new URL(abs(item.detailPageLink));
 if(link.searchParams.get('variationId')!==item.variationId)throw Error('API detail link does not identify returned variant');
 const selected=Object.entries(item.colors||{}).filter(([,v])=>v.selected===true).map(([id])=>id);
 if(selected.length&&!(selected.length===1&&selected[0]===item.variationId))throw Error('API selected color conflicts with variant');
 const price=parseApiEuro(item.price?.retailPrice);
 if(price===null)throw Error('API has no valid retail price');
 return {price,priceType:item.price.isStartingPrice===true?'starting':'variant',selectedVariationId:item.variationId,availability:item.availability?.state||'unknown',identityMatch:exactPath?'exact_canonical_path_and_actual_variant':'same_family_and_actual_variant_renamed_SEO_path',canonicalSourceHref:canonical};
}
export async function validateApiPriceRun(runPath){
 const raw=await fs.readFile(runPath),run=JSON.parse(raw),cache=new Map();
 if(run.schema!=='otto-market-price-api-run-v1')throw Error('Unknown price run');
 const read=async(e)=>{
  if(!e?.sourcePath||!e.sourceSha256)throw Error('Missing API raw evidence');
  if(!cache.has(e.sourcePath))cache.set(e.sourcePath,await fs.readFile(e.sourcePath));
  const b=cache.get(e.sourcePath);if(sha(b)!==e.sourceSha256)throw Error('API raw SHA mismatch');return JSON.parse(b);
 };
 const entries=[],failures=[];
 for(const t of run.products){
  if(!t.attempted||t.status!=='returned'){failures.push(t);continue;}
  try{
   const response=await read(t.responseEvidence);
   if(t.responseEvidence.httpStatus!==200)throw Error('Non-200 price response');
   const item=response[t.responseIndex],selection=t.selectionEvidence;
   const values=readApiPrice(item,t,selection);
   if(selection.kind==='current_exact_category_product_card'){
    const page=await read(selection),ranked=page.intents.find(x=>x.intent==='ranked'),p=ranked.products[selection.productIndex];
    if(page.rule!==selection.rule||p.id!==t.productId||p.bestVariationId!==selection.value||exact(abs(p.variationPath))!==exact(t.key))throw Error('Current category selection mismatch');
   }else if(selection.kind==='verified_exact_review_sidebar_link'){
    const rr=await fs.readFile(selection.reviewRunPath);if(sha(rr)!==selection.reviewRunSha256)throw Error('Review hint run SHA mismatch');
    const page=selection.rawPage,html=gunzipSync(await fs.readFile(page.rawPath));if(sha(html)!==page.sha256)throw Error('Review hint raw SHA mismatch');
    const anchor=html.toString('utf8').match(/<a\b[^>]*class="[^"]*js_cr_sidebar__headline-link[^"]*"[^>]*>/)?.[0];
    const href=decodeHref(anchor?.match(/href="([^"]*)"/)?.[1]);
    if(!href||abs(href)!==selection.backlink||base(selection.backlink)!==exact(t.key)||new URL(selection.backlink).searchParams.get('variationId')!==selection.value)throw Error('Review sidebar exact link mismatch');
   }else if(selection.kind!=='explicit_URL_or_preserved_catalog_variation')throw Error('Unsupported variation selection');
   entries.push({...t,...values});
  }catch(e){failures.push({...t,status:'identity_or_price_unverified',reason:e.message});}
 }
 return {verified:true,sourceSha256:sha(raw),runPath,completedAt:run.completedAt,targets:run.products.length,attempted:run.priceRequestsAttempted,observed:entries.length,startingPrices:entries.filter(x=>x.priceType==='starting').length,missing:failures.length,entries,failures};
}
export async function applyApiPriceRepair(data,category,file='data/otto-market/price-api-repair.json'){
 let overlay;try{overlay=JSON.parse(await fs.readFile(file,'utf8'));}catch(e){if(e.code==='ENOENT')return;throw e;}
 const products=data.snapshots.at(-1).products;
 const runs=[];
 for(const source of overlay.sources){
  const verified=await validateApiPriceRun(source.runPath),proof=JSON.parse(await fs.readFile(source.verificationPath,'utf8'));
  if(!proof.verified||proof.sourceSha256!==verified.sourceSha256||proof.observed!==verified.observed)throw Error('Price run verification mismatch');
  let observed=0;
  for(const e of verified.entries.filter(x=>x.category===category)){
   const p=products.find(p=>p.key===e.key&&p.productId===e.productId&&(p.variationId||'')===(e.variationId||''));if(!p)throw Error('Price repair target drift');
   // Fill missing values only; do not replace a newer identified detail price.
   if(p.price!=null)continue;
   p.price=e.price;p.analysisPrice=e.priceType==='starting'?null:e.price;p.priceType=e.priceType;p.priceObservedAt=e.responseEvidence.observedAt;
   p.priceEvidence={verified:true,match:e.identityMatch,source:'OTTO类目页面公开卡片数据 retailPrice',sourceDate:p.priceObservedAt.slice(0,10),...e.responseEvidence,sourceHref:e.key,canonicalSourceHref:e.canonicalSourceHref,selectedVariationId:e.selectedVariationId,selectionEvidence:e.selectionEvidence,responseIndex:e.responseIndex};
   p.selectedVariationIdEvidence={verified:true,value:e.selectedVariationId,sourceHref:e.key,observedAt:p.priceObservedAt,source:'公开卡片返回的实际子变体',selectionKind:e.selectionEvidence.kind};
   p.priceAttempt={attempted:true,status:'observed',attemptedAt:e.attemptedAt,observedAt:p.priceObservedAt,sourceHref:e.key};
   p.priceCaveat=(e.priceType==='starting'?'页面起售价；未确认该子变体固定价，未纳入可比价格统计。':'该子变体卡片标价。')+'采集 '+p.priceObservedAt.slice(0,10)+'；子变体 '+e.selectedVariationId+(e.variationId?'':'（原链接未指定子变体，保留原链接；变体选择来源 '+e.selectionEvidence.kind+'）');observed++;
  }
  for(const e of verified.failures.filter(x=>x.category===category)){
   const p=products.find(p=>p.key===e.key);if(!p||p.price!=null)continue;
   if(Date.parse(p.priceAttempt?.observedAt||p.priceAttempt?.savedAt||0)>Date.parse(e.completedAt||verified.completedAt||0))continue;
   p.priceAttempt={attempted:e.attempted===true,resolutionAttempted:e.resolutionAttempted===true,status:e.status,attemptedAt:e.attemptedAt,observedAt:e.completedAt,sourceHref:e.key,responseEvidence:e.responseEvidence,reason:e.reason};
   p.priceCaveat=e.reason||'卡片标价尚未核验；不代表商品无价。';
  }
  runs.push({runPath:source.runPath,sourceSha256:verified.sourceSha256,observed,attempted:verified.entries.concat(verified.failures).filter(x=>x.category===category&&x.attempted).length,missing:verified.failures.filter(x=>x.category===category).length});
 }
 data.meta.priceApiRepair={runs,observed:runs.reduce((n,r)=>n+r.observed,0),remainingMissing:products.filter(p=>p.price==null).length,note:'仅补齐缺价；独立价格采集时刻不替代原列表日期，起售价单独标注。'};
}
if(process.argv[1]?.endsWith('market-api-price-evidence.mjs')&&process.argv[2]){
 const result=await validateApiPriceRun(process.argv[2]);
 if(process.argv[3])await fs.writeFile(process.argv[3],JSON.stringify({...result,entries:undefined},null,2),{flag:'wx'});
 console.log(JSON.stringify({...result,entries:undefined,failures:undefined}));
}
