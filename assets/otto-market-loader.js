(function(root){
 'use strict';
 const VERSION='20261222-v4.1';
 function create(fetcher){
  const cache=new Map(),pendingReviews=new WeakMap();
  async function json(file){const r=await fetcher('./data/otto-market/'+file+'?v='+VERSION);if(!r.ok)throw Error('数据读取失败，请重试。');return r.json();}
  async function catalog(category){
   if(!['bikes','scooter','boxspring'].includes(category))throw Error('未知类目');
   if(!cache.has(category))cache.set(category,json(category+'-web.json').then(data=>{
    if(data.schema!=='otto-market-v1'||!data.snapshots?.length)throw Error('数据格式错误');
    const keys=data.meta.specDefinitions?.length?data.meta.specDefinitions.map(d=>Array.isArray(d)?d[0]:d.key):['batteryWh','batteryAh','batteryV','motorW','rangeKm','wheelInch','tireWidthInch','torqueNm','gears','maxLoadKg','frameHeightCm'];
    const empty=Object.freeze({values:[],source:'未取得',evidence:'',status:'缺少该商品参数证据'});
    for(const p of data.snapshots.at(-1).products){p.href=p.href||p.key;p.brand=p.brand||p.brandNorm;p.shortTitle=p.shortTitle||p.title.slice(0,130);p.parameters=p.parameters||[];p.specs=p.specs||{};for(const k of keys)p.specs[k]=p.specs[k]||empty;}
    data._reviewsLoaded=false;return data;
   }).catch(e=>{cache.delete(category);throw e;}));
   return cache.get(category);
  }
  async function reviews(data){
   if(data._reviewsLoaded)return data.reviews;
   if(!pendingReviews.has(data))pendingReviews.set(data,json(data.reviewFile).then(doc=>{
    if(doc.schema!=='otto-market-web-reviews-v1'||!Array.isArray(doc.reviews)||doc.reviews.length!==data.reviewRecordCount)throw Error('评论文件与商品清单不一致');
    data.reviews=doc.reviews;data._reviewsLoaded=true;return data.reviews;
   }).catch(e=>{pendingReviews.delete(data);throw e;}));
   return pendingReviews.get(data);
  }
  async function detail(data,key){if(!data._details)data._details=await json(data.detailFile);return data._details.entries[key]||{};}
  return {catalog,reviews,detail};
 }
 root.OttoMarketLoader={create,VERSION};
})(typeof window==='undefined'?globalThis:window);
