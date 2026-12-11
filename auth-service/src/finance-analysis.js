import {mergeRows} from './analytics-cache.js';
const attributes=['model','brand','category','category_l1','category_l2','category_l3','developer','market','grade'];
export async function financeAnalysisRows(snapshot,set,{dates,getRows,getDay,metrics,fail}){
  if(set==='refunds'){
    if(snapshot.sets.refunds.status!=='complete')fail(409,'dataset_unavailable','当前日期的退款记录尚未完整缓存。');
    const [records,products]=await Promise.all([getRows(snapshot,'refunds'),getRows(snapshot,'products')]),catalog=new Map(products.map(row=>[row.group_name,row]));
    const rows=records.map(row=>({...row,...Object.fromEntries(attributes.map(key=>[key,catalog.get(row.sku)?.[key]||'']))}));
    return {rows,analysisNote:'产品属性按系统 SKU 精确关联当前区间财务产品资料；未匹配显示“未提供”。日期和小时保留 ERP 原始口径。'};
  }
  const base=set==='product_days'?'products':set==='platform_days'?'platforms':null;if(!base)return null;
  if(snapshot.sets[base].status!=='complete')fail(409,'dataset_unavailable','当前日期的'+(base==='products'?'SKU':'平台')+'财务尚未完整缓存。');
  const interval=await getRows(snapshot,base),catalog=new Map(interval.map(row=>[row.group_name,row])),collections=[],rows=[];
  for(const day of dates){
    const part=dates.length===1&&snapshot.range.from===day&&snapshot.range.to===day?snapshot:await getDay(day);
    if(!part||part.sets[base].status!=='complete')fail(409,'daily_analysis_unavailable','日期交叉分析缺少 '+day+' 的完整'+(base==='products'?' SKU':'平台')+'缓存，请更新当前区间后重试。');
    const records=await getRows(part,base);collections.push(records);
    for(const row of records)rows.push({...row,day,...(base==='products'?Object.fromEntries(attributes.map(key=>[key,catalog.get(row.group_name)?.[key]||''])):{})});
    if(rows.length>250000)fail(413,'analysis_too_large','当前日期交叉记录超过 25 万条，请缩小日期范围后分析。');
  }
  const merged=mergeRows(base,collections,metrics),expected=new Map(interval.map(r=>[r.group_name,r]));
  const consistent=merged.length===interval.length&&merged.every(row=>{const target=expected.get(row.group_name);return target&&metrics.every(key=>row[key]===target[key]||typeof row[key]==='number'&&typeof target[key]==='number'&&Math.abs(row[key]-target[key])<1e-7);});
  if(!consistent)fail(409,'analysis_version_mismatch','逐日缓存与当前区间版本不一致，请更新当前区间后再查看日期交叉分析。');
  return {rows,analysisNote:'按 ERP 发货日期的完整逐日'+(base==='products'?' SKU':'平台')+'缓存展开，已核对区间指标一致性。'+(base==='products'?'产品属性沿用当前区间资料。':'')};
}
