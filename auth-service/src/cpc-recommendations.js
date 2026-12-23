import {ottoFetch} from './otto-data.js';

// OTTO CPC Recommendations: per-SKU current bid suggestion, integers in EUR cents.
// 404 means "no recommendation for this SKU" and is not a failure.
const PREFIX='otto-analysis:v1:cpc:', OK_TTL=24*3600000, NONE_TTL=6*3600000, MAX_SKUS=25;
function fail(code,message,status=400){const e=new Error(message);e.code=code;e.status=status;throw e;}
const cents=v=>{const n=Number(v);return Number.isFinite(n)?n/100:null;};

export async function handleCpcRecommendations(input,ctx,{json,env}){
 const storage=ctx.storage;
 let skus=input.skus;
 if(typeof skus==='string')skus=skus.split(',');
 if(!Array.isArray(skus)||!skus.length)fail('invalid_skus','请提供需要查询出价建议的 SKU 列表。');
 skus=[...new Set(skus.map(s=>String(s).trim()).filter(Boolean))];
 if(!skus.length)fail('invalid_skus','SKU 列表为空。');
 if(skus.length>MAX_SKUS)fail('too_many_skus','每次最多查询 '+MAX_SKUS+' 个 SKU，请分批加载。',429);
 for(const sku of skus)if(sku.length>64)fail('invalid_skus','SKU 长度异常，未请求 OTTO。');
 const force=input.force===true,rows=[];let partial=false;
 for(const sku of skus){
  const key=PREFIX+sku;
  const cached=await storage.get(key);
  if(!force&&cached?.row&&Number.isFinite(cached.savedAt)&&Date.now()-cached.savedAt<(cached.row.status==='ok'?OK_TTL:NONE_TTL)){
   rows.push({...cached.row,cachedAt:new Date(cached.savedAt).toISOString()});continue;
  }
  try{
   const data=await ottoFetch(env,storage,'/v1/cpc-recommendations/recommendations/'+encodeURIComponent(sku),{},'advertising-services');
   const row={sku,status:'ok',lowerBound:cents(data?.lowerBound),recommendation:cents(data?.recommendation),upperBound:cents(data?.upperBound),currency:'EUR',rawUnit:'EUR_CENT'};
   if(row.recommendation===null){rows.push({sku,status:'error',message:'OTTO 返回结构未识别，未按无建议处理。'});continue;}
   await storage.put(key,{row,savedAt:Date.now()});rows.push(row);
  }catch(error){
   const msg=String(error?.message||'查询失败。');
   // Missing CPC permission or credentials affect every SKU; stop immediately.
   if(['otto_scope_denied','otto_credentials_missing'].includes(error?.code))throw error;
   if(/HTTP 404/.test(msg)){const row={sku,status:'none'};await storage.put(key,{row,savedAt:Date.now()});rows.push(row);continue;}
   rows.push({sku,status:'error',message:msg});
   if(['otto_rate_limited','otto_unreachable','otto_token_expired'].includes(error?.code)||/HTTP 503/.test(msg)){partial=true;break;}
  }
 }
 if(partial)for(const sku of skus.slice(rows.length))rows.push({sku,status:'pending'});
 return json({type:'cpc',label:'SKU 出价建议（CPC Recommendations）',scope:'advertising-services',rows,partial,message:partial?'OTTO 暂时限流或不可用；已保留本次结果，剩余 SKU 可稍后重新加载。':'',updatedAt:new Date().toISOString(),basis:'OTTO 逐 SKU 当前出价建议；原始整数欧分已 ÷100 换算为 EUR。建议出价不是实际点击成本。'});
}
