// Never combine independent ERP aggregates into invented platform × SKU rows.
export const FINANCE_FILTERS={sku:'系统 SKU',model:'型号',brand:'品牌',category:'品类',developer:'开发人员',market:'产品市场',grade:'产品等级',platform:'销售平台',sale_account:'销售账号（退款）',ship_country:'订单国家（退款）',audit_state_text:'处理状态（退款）',first_refund_cause:'一级退款原因',second_refund_cause:'二级退款原因'};
const productKeys=['sku','model','brand','category','developer','market','grade'];
const refundKeys=['sale_account','ship_country','audit_state_text','first_refund_cause','second_refund_cause'];
const value=v=>v===null||v===undefined||v===''?'未提供':String(v);
export function parseFinanceFilters(params,fail){
  const raw=params.get('filters');if(!raw)return {};
  let filters;try{filters=JSON.parse(raw);}catch(_){fail(400,'invalid_filters','筛选条件格式无效。');}
  if(!filters||typeof filters!=='object'||Array.isArray(filters))fail(400,'invalid_filters','筛选条件格式无效。');
  const result={};for(const [key,values]of Object.entries(filters)){
    if(!Object.hasOwn(FINANCE_FILTERS,key)||!Array.isArray(values)||values.length>100||values.some(v=>typeof v!=='string'||v.length>200))fail(400,'invalid_filters','请选择有效的财务筛选条件，每项最多 100 个值。');
    if(values.length)result[key]=[...new Set(values)];
  }return result;
}
export async function financeView(snapshot,filters,{getRows,getDay,dates,metrics,includeOptions=false}){
  const sets={...snapshot.sets},rows={};await Promise.all(['daily','platforms','products','refunds'].map(async name=>{rows[name]=await getRows(snapshot,name);}));
  const options={};if(includeOptions){for(const key of Object.keys(FINANCE_FILTERS)){const values=key==='sku'?[...rows.products.map(r=>r.group_name),...rows.refunds.map(r=>r.sku)]:key==='platform'?rows.platforms.map(r=>r.group_name):refundKeys.includes(key)?rows.refunds.map(r=>r[key]):rows.products.map(r=>r[key]);options[key]=[...new Set(values.map(value))].sort((a,b)=>a.localeCompare(b,'zh-CN',{numeric:true}));}}
  if(!Object.keys(filters).length)return {snapshot,rows,options};
  const messages=[],productActive=productKeys.some(k=>filters[k]?.length),platformActive=!!filters.platform?.length;
  const matches=(row,keys,read=(r,k)=>r[k])=>keys.every(k=>!filters[k]?.length||filters[k].includes(value(read(row,k))));
  const productMatch=row=>matches(row,productKeys,(r,k)=>k==='sku'?r.group_name:r[k]);
  const sum=records=>Object.fromEntries(metrics.map(key=>[key,records.some(r=>r[key]===null||r[key]===undefined)?null:records.reduce((n,r)=>n+r[key],0)]));
  const unavailable=(name,message)=>{sets[name]={...sets[name],status:'unavailable',receipt:null,message,filterUnsupported:true};rows[name]=[];messages.push(message);};
  let totals=snapshot.totals,totalsBasis='ERP 日报',totalsMessage='';
  if(productActive&&platformActive){totals=Object.fromEntries(metrics.map(k=>[k,null]));totalsMessage='当前缓存没有平台 × SKU/产品属性交叉财务明细，无法准确计算此组合。请分别筛选平台或产品属性。';for(const name of ['daily','platforms','products'])unavailable(name,totalsMessage);}
  else if(productActive||platformActive){
    const source=productActive?'products':'platforms';totalsBasis=productActive?'SKU 财务汇总（订单数为 SKU 口径累加）':'平台财务汇总';
    rows[source]=rows[source].filter(productActive?productMatch:r=>filters.platform.includes(value(r.group_name)));
    totals=sets[source].status==='complete'?sum(rows[source]):Object.fromEntries(metrics.map(k=>[k,null]));
    if(sets[source].status!=='complete')totalsMessage='当前日期的'+(productActive?'SKU':'平台')+'财务明细尚未完整缓存，筛选汇总暂不可用。';
    unavailable(productActive?'platforms':'products',productActive?'平台汇总缺少 SKU/产品属性交叉明细，无法按当前产品条件筛选。':'SKU 汇总缺少平台交叉明细，无法按当前平台条件筛选。');
    // Rebuild filtered dates only from complete daily aggregates of the same source.
    const selectedSkus=new Set(rows.products.map(r=>r.group_name)),daily=[];let complete=true;
    for(const day of dates){const part=dates.length===1&&snapshot.range.from===day&&snapshot.range.to===day?snapshot:await getDay(day);if(!part||part.sets[source].status!=='complete'){complete=false;break;}const records=(await getRows(part,source)).filter(productActive?r=>selectedSkus.has(r.group_name):r=>filters.platform.includes(value(r.group_name)));daily.push({group_name:day,...sum(records)});}
    const dayTotals=complete?sum(daily):null,consistent=complete&&metrics.every(key=>dayTotals[key]===totals[key]||typeof dayTotals[key]==='number'&&typeof totals[key]==='number'&&Math.abs(dayTotals[key]-totals[key])<1e-7);
    if(consistent){rows.daily=daily;sets.daily={...sets.daily,status:'complete',receipt:{complete:true,total:daily.length},message:'按逐日'+(productActive?'SKU':'平台')+'缓存重新汇总'};}else unavailable('daily',complete?'逐日缓存与当前区间版本不一致，暂不展示筛选趋势；当前区间汇总仍可查看。':'此筛选的日期趋势需要完整逐日'+(productActive?'SKU':'平台')+'缓存；当前区间汇总仍可查看。');
  }
  // Refund attributes can be joined by exact system SKU; refund-only conditions
  // do not redefine financial income/profit, which use a different ERP date basis.
  if(platformActive)unavailable('refunds','退款记录未提供可核验的平台关联，无法按销售平台筛选退款。');
  else{
    const attributes=new Map((await getRows(snapshot,'products')).map(r=>[value(r.group_name),r]));
    if(productKeys.some(k=>k!=='sku'&&filters[k]?.length)&&snapshot.sets.products.status!=='complete')unavailable('refunds','缺少完整 SKU 属性资料，无法按产品属性筛选退款。');
    else rows.refunds=rows.refunds.filter(r=>matches(r,refundKeys)&&matches(r,productKeys,(r,k)=>k==='sku'?r.sku:attributes.get(value(r.sku))?.[k]));
  }
  for(const name of ['daily','platforms','products','refunds'])if(sets[name].status==='complete')sets[name]={...sets[name],receipt:{...sets[name].receipt,total:rows[name].length}};
  const group=(key)=>{const groups=new Map();for(const row of rows.refunds){const name=value(row[key]);if(!groups.has(name))groups.set(name,{name,count:0,amount:0});const g=groups.get(name);g.count++;g.amount=g.amount===null||row.order_refund_price_rmb===null?null:g.amount+row.order_refund_price_rmb;}return [...groups.values()].sort((a,b)=>b.count-a.count);};
  const filtered={...snapshot,id:snapshot.id+':filters:'+JSON.stringify(filters),rows,sets,totals,totalsBasis,totalsMessage,filterMessages:[...new Set(messages)],syncNeeded:Object.values(snapshot.sets).some(s=>s.status!=='complete'),refundGroups:sets.refunds.status==='complete'?{status:group('audit_state_text'),cause:group('first_refund_cause'),account:group('sale_account')}:null};
  return {snapshot:filtered,rows,options};
}
