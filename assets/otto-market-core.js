(function(root){
 'use strict';
 const numeric=v=>typeof v==='number'&&Number.isFinite(v);
 const bound=v=>v===null||v===undefined||String(v).trim()===''?null:Number(v);
 function inRange(value,min,max){min=bound(min);max=bound(max);if(min===null&&max===null)return true;return numeric(value)&&(min===null||value>=min)&&(max===null||value<=max);}
 const median=a=>{const b=a.filter(numeric).sort((x,y)=>x-y),n=b.length;return n?(b[Math.floor((n-1)/2)]+b[Math.floor(n/2)])/2:null;};
 const unique=a=>[...new Set(a)];
 function filter(products,f={}){
  const words=(f.q||'').toLowerCase().trim().split(/\s+/).filter(Boolean);
  return products.filter(p=>{
   const text=[p.title,p.brandNorm,p.productId,p.variationId,p.href,...(p.aliases||[]),p.sellingPoints,p.differentiation,...p.tags.map(t=>t.label)].join(' ').toLowerCase();
   if(!words.every(w=>text.includes(w)))return false;
   for(const field of ['kind','topic','category','brandNorm','motor'])if(f[field]?.length&&!f[field].includes(p[field]))return false;
   if(f.id&&p.key!==f.id)return false;
   if(!inRange(p.analysisPrice,f.minPrice,f.maxPrice)||!inRange(p.reviews,f.minReviews,f.maxReviews)||!inRange(p.rating,f.minRating,f.maxRating))return false;
   for(const spec of ['batteryWh','batteryAh','batteryV','motorW','rangeKm','torqueNm','wheelInch','tireWidthInch']){
    const values=p.specs?.[spec]?.values||[],range=f[spec]||{};
    if((bound(range.min)!==null||bound(range.max)!==null)&&!values.some(v=>inRange(v,range.min,range.max)))return false;
    if(range.values?.length&&!values.some(v=>range.values.includes(String(v))))return false;
   }
   if(f.reviewStatus==='known'&&!numeric(p.reviews)||f.reviewStatus==='missing'&&numeric(p.reviews))return false;
   if(f.bodyStatus==='yes'&&!f.bodyProducts?.has(p.productId)||f.bodyStatus==='no'&&f.bodyProducts?.has(p.productId))return false;
   if(f.imageStatus==='yes'&&!p.image||f.imageStatus==='no'&&p.image)return false;
   const tags=p.tags.map(t=>t.label);if(f.tags?.length&&!(f.tagMode==='all'?f.tags.every(t=>tags.includes(t)):f.tags.some(t=>tags.includes(t))))return false;
   return true;
  });
 }
 function stats(products){
  const prices=products.map(p=>p.analysisPrice).filter(numeric),counts=products.filter(p=>numeric(p.reviews));
  return {links:products.length,families:unique(products.map(p=>p.productId)).length,brands:unique(products.filter(p=>p.brandKnown).map(p=>p.brandNorm)).length,categories:unique(products.map(p=>p.category)).length,prices:prices.length,min:prices.length?Math.min(...prices):null,max:prices.length?Math.max(...prices):null,median:median(prices),reviewCoverage:counts.length,reviews:counts.length?counts.reduce((s,p)=>s+p.reviews,0):null,ratingCoverage:products.filter(p=>numeric(p.rating)).length};
 }
 function groups(products,field){return unique(products.map(p=>p[field])).map(label=>{const rows=products.filter(p=>p[field]===label);return {label,...stats(rows),tags:tagStats(rows).slice(0,4)};}).sort((a,b)=>b.links-a.links||a.label.localeCompare(b.label,'zh'));}
 function tagStats(products){const labels=unique(products.flatMap(p=>p.tags.map(t=>t.label)));return labels.map(label=>{const rows=products.filter(p=>p.tags.some(t=>t.label===label));return {label,count:rows.length,share:products.length?rows.length/products.length:0,...stats(rows)};}).sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label,'zh'));}
 function stock(rows){const known=rows.filter(p=>numeric(p.reviews));return {links:rows.length,coverage:known.length,value:known.length?known.reduce((s,p)=>s+p.reviews,0):null};}
 function comparableDelta(before,after){
  const previous=new Map(before.map(p=>[p.key,p]));let count=0,sum=0,declines=0;
  for(const p of after){const old=previous.get(p.key);if(!old||!numeric(p.reviews)||!numeric(old.reviews)||!p.reviewCollectionKey||old.reviewCollectionKey!==p.reviewCollectionKey)continue;count++;const d=p.reviews-old.reviews;if(d<0)declines++;sum+=d;}
  return {value:count?sum:null,comparable:count,declines};
 }
 function trend(snapshots,keys,period='day',metric='reviews'){
  const dates=[...snapshots].sort((a,b)=>a.date.localeCompare(b.date)),groups=new Map();
  for(let i=0;i<dates.length;i++){
   const s=dates[i],rows=s.products.filter(p=>keys.has(p.key)),key=period==='month'?s.date.slice(0,7):period==='year'?s.date.slice(0,4):s.date;
   if(!groups.has(key))groups.set(key,{period:key,endDate:s.date,startDate:s.date,firstRows:rows,rows,days:0});
   const group=groups.get(key);group.rows=rows;group.endDate=s.date;group.days++;
  }
  const points=[...groups.values()];return points.map((g,i)=>{const s=stock(g.rows),isDelta=metric==='delta'||metric==='salesDelta',before=i?points[i-1].rows:g.days>1?g.firstRows:null,fromDate=i?points[i-1].endDate:g.days>1?g.startDate:null,d=before?comparableDelta(before,g.rows):{value:null,comparable:0,declines:0};return {period:g.period,endDate:g.endDate,fromDate,days:g.days,coverage:s.coverage,links:s.links,comparable:d.comparable,declines:d.declines,value:isDelta?(d.value===null?null:d.value*(metric==='salesDelta'?20:1)):(s.value===null?null:s.value*(metric==='sales'?20:1))};});
 }
 function sortProducts(rows,field='reviews',direction=-1){return [...rows].sort((a,b)=>{const x=a[field],y=b[field];if(x==null)return y==null?a.key.localeCompare(b.key):1;if(y==null)return -1;return (numeric(x)&&numeric(y)?x-y:String(x).localeCompare(String(y),'zh'))*direction||a.key.localeCompare(b.key);});}
 const api={numeric,inRange,median,filter,stats,groups,tagStats,trend,comparableDelta,sortProducts};
 root.OttoMarketCore=api;if(typeof module==='object')module.exports=api;
})(globalThis);
