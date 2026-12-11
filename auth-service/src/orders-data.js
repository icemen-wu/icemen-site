import {BASES,ZONES,DIMENSIONS,FILTERS,chinaDays,analyzeOrders,normalizeOrders,calendarDate,nextDate,timeWindow} from './order-analysis.js';
import {rangeOf,defaultRange,csvCell} from './workspace-data.js';
const P='erp-orders:',CHUNK=60000;
async function readRows(storage,meta){const bytes=new Uint8Array(meta.bytes);let offset=0;for(let n=0;n<meta.chunks;n++){const part=await storage.get(P+'data:'+meta.id+':'+n);if(!(part instanceof Uint8Array))throw new Error('Missing order cache');bytes.set(part,offset);offset+=part.length;}return JSON.parse(new TextDecoder().decode(bytes));}
export async function readCachedOrderRows(storage,range,fail){
  const days=chinaDays(range,'Asia/Shanghai'),metas=await Promise.all(days.map(day=>storage.get(P+'day:ship_time:'+day)));
  const missing=days.filter((_,i)=>!metas[i]);if(missing.length)fail(409,'orders_unavailable','缺少 '+missing.length+' 个发货日期的完整订单缓存，请先在订单明细分析中更新当前区间。');
  const rows=(await Promise.all(metas.map(meta=>readRows(storage,meta)))).flat();
  if(new Set(rows.map(row=>row.id)).size!==rows.length)fail(503,'duplicate_orders','发货订单缓存存在重复，请重新同步。');
  return {rows,updatedAt:metas.map(meta=>meta.updatedAt).sort()[0]};
}
async function removeRows(storage,meta){for(let n=0;n<meta.chunks;n++)await storage.delete(P+'data:'+meta.id+':'+n);}
const jobKey=range=>P+'job:'+range.from+'_'+range.to;
async function queue(storage,range,force=false){const key=jobKey(range),old=await storage.get(key);if(old&&(old.status==='queued'||old.status==='running'&&old.leaseUntil>Date.now())){if(force&&old.status==='queued'){old.force=true;await storage.put(key,old);}return old;}
  const jobs=[...(await storage.list({prefix:P+'job:'})).values()].filter(j=>j.status==='queued'||j.status==='running');if(jobs.length>=12)throw new Error('Order queue full');
  const job={kind:'orders',force,key:range.from+'_'+range.to,id:crypto.randomUUID(),range,status:'queued',createdAt:Date.now(),attempts:0};await storage.put(key,job);return job;
}
export async function pollOrders(storage,refresh){
  if(refresh){const range=defaultRange();range.to=nextDate(range.to);const first=await storage.get(P+'day:pay_time:'+range.from),last=await storage.get(P+'day:pay_time:'+range.to),old=await storage.get(jobKey(range));if((!first||!last||first.metadataVersion!==2||last.metadataVersion!==2||Date.now()-Date.parse(last.updatedAt)>15*60000)&&(!old||!['queued','running'].includes(old.status)))await queue(storage,range);}
  const jobs=[...(await storage.list({prefix:P+'job:'})).values()].sort((a,b)=>a.createdAt-b.createdAt);
  for(const job of jobs){if(job.status==='running'&&job.leaseUntil>Date.now()||!['running','queued'].includes(job.status))continue;if(job.attempts>=3){job.status='failed';job.message='订单同步中断，请重试。';await storage.put(jobKey(job.range),job);continue;}job.status='running';job.attempts++;job.leaseUntil=Date.now()+20*60000;await storage.put(jobKey(job.range),job);return {id:job.id,kind:'orders',force:job.force===true,range:job.range,lease:job.attempts};}return null;
}
export async function orderHeartbeat(storage,body){const job=await storage.get(jobKey(body.range));if(job?.id===body.id&&job.status==='running'&&job.attempts===body.lease){job.leaseUntil=Date.now()+20*60000;await storage.put(jobKey(job.range),job);}return {ok:true};}
export async function ordersBridge(request,storage,body,{fail,json}){
  const range=rangeOf(body.range,fail),job=await storage.get(jobKey(range));if(!job||job.id!==body.id||job.attempts!==body.lease)fail(409,'stale_job','订单同步任务已被替换。');
  if(request.url.includes('/orders-result')){if(job.status==='complete')return json({ok:true});if(job.status!=='running')fail(409,'stale_job','订单同步任务已结束。');const expected=chinaDays(range,'Asia/Shanghai').length*BASES.length,complete=!body.error&&(job.completedParts?.length||0)===expected;job.status=complete?'complete':'failed';job.message=complete?'订单明细同步完成。':'部分订单日期未同步完成，已保留有效缓存。';job.completedAt=Date.now();await storage.put(jobKey(range),job);return json({ok:true});}
  if(job.status!=='running')fail(409,'stale_job','订单同步任务已结束。');
  const day=rangeOf({from:body.day,to:body.day},fail).from,basis=body.basis;if(!BASES.includes(basis)||day<range.from||day>range.to)fail(400,'wrong_order_scope','订单同步日期或时间口径无效。');
  const rows=normalizeOrders(body.orders,day,basis,fail),bytes=new TextEncoder().encode(JSON.stringify(rows)),id=crypto.randomUUID(),count=Math.ceil(bytes.length/CHUNK),meta={id,day,basis,metadataVersion:body.metadataVersion===2?2:1,count:rows.length,bytes:bytes.length,chunks:count,updatedAt:new Date().toISOString()};
  if(typeof body.fetchedAt==='string'&&Number.isFinite(Date.parse(body.fetchedAt))&&Date.parse(body.fetchedAt)<=Date.now()+300000)meta.updatedAt=new Date(body.fetchedAt).toISOString();
  for(let n=0;n<count;n++)await storage.put(P+'data:'+id+':'+n,bytes.slice(n*CHUNK,(n+1)*CHUNK));
  const key=P+'day:'+basis+':'+day,old=await storage.get(key);await storage.put(key,meta);if(old)await removeRows(storage,old);
  job.completedParts=[...new Set([...(job.completedParts||[]),basis+':'+day])];job.totalParts=chinaDays(range,'Asia/Shanghai').length*BASES.length;job.leaseUntil=Date.now()+20*60000;await storage.put(jobKey(range),job);
  const caches=[...(await storage.list({prefix:P+'day:'+basis+':'})).entries()].sort(([a],[b])=>b.localeCompare(a));for(const [key,value]of caches.slice(92)){await storage.delete(key);await removeRows(storage,value);}
  return json({ok:true});
}
function queryOf(url,fail){const range=rangeOf(Object.fromEntries(url.searchParams),fail),zone=url.searchParams.get('zone')||'Asia/Shanghai',basis=url.searchParams.get('basis')||'pay_time',dimension=url.searchParams.get('dimension')||'day',dims=dimension.split('+');if(!ZONES.includes(zone)||!BASES.includes(basis)||dims.length>3||new Set(dims).size!==dims.length||dims.some(d=>!Object.hasOwn(DIMENSIONS,d)))fail(400,'invalid_analysis','统计时区、时间或分析维度无效。');const filters={};for(const key of FILTERS){const values=url.searchParams.getAll(key);if(values.length>100||values.some(v=>v.length>180))fail(400,'invalid_filter','筛选值过多或过长。');if(values.length)filters[key]=values;}return {range,zone,basis,dimension,filters,matrix:url.searchParams.get("matrix")==="1"||url.searchParams.get("kind")==="matrix"};}
export async function handleOrders(request,storage,{fail,json,readJson}){
  const url=new URL(request.url);
  if(url.pathname.endsWith('/sync')){const body=await readJson(request),range=rangeOf(body,fail),zone=body.zone||'Asia/Shanghai';if(!ZONES.includes(zone))fail(400,'invalid_timezone','统计时区无效。');const days=chinaDays(range,zone),job=await queue(storage,{from:days[0],to:days.at(-1)},body.force===true);return json({job});}
  const query=queryOf(url,fail),days=chinaDays(query.range,query.zone),metas=await Promise.all(days.map(day=>storage.get(P+'day:'+query.basis+':'+day))),missing=days.filter((_,i)=>!metas[i]);
  const jobs=[...(await storage.list({prefix:P+'job:'})).values()].filter(job=>job.range.from<=days[0]&&job.range.to>=days.at(-1)).sort((a,b)=>b.createdAt-a.createdAt),job=jobs[0]||null;
  const window=timeWindow(query.range,query.zone),scope={...query,start:new Date(window.start).toISOString(),end:new Date(window.end).toISOString()};
  const connectorMeta=await storage.get('erp-analytics:connector'),connector={online:!!connectorMeta&&Date.now()-connectorMeta.lastSeen<120000};
  if(missing.length){if(url.pathname.endsWith('/export'))fail(409,'orders_not_cached','所选日期的订单尚未完整同步，暂不能下载。');return json({ready:false,missingDays:missing,scope,job,connector});}
  const rows=(await Promise.all(metas.map(meta=>readRows(storage,meta)))).flat().map(row=>({...row,source:row.source||(/^来源 #(.+)$/.exec(row.platform)?.[1]||'')}));if(new Set(rows.map(r=>r.id)).size!==rows.length)fail(503,'duplicate_orders','订单缓存存在重复，请重新同步。');
  const analysis=analyzeOrders(rows,query),metric=['name','amount','quantity','orderCount','itemAmount','skuCount','storeCount'].includes(url.searchParams.get('metric'))?url.searchParams.get('metric'):'amount',asc=url.searchParams.get('order')==='asc';
  analysis.groups.sort((a,b)=>a[metric]===null?b[metric]===null?0:1:b[metric]===null?-1:(asc?1:-1)*(metric==='name'?a.name.localeCompare(b.name,'zh-CN',{numeric:true}):a[metric]-b[metric])||a.name.localeCompare(b.name));
  const updatedAt=metas.map(meta=>meta.updatedAt).sort()[0],currentDay=calendarDate(Date.now(),'Asia/Shanghai'),includesToday=days.includes(currentDay),data={ready:true,scope,updatedAt,includesToday,job,connector,totals:analysis.totals,options:analysis.options,trend:analysis.trend,groups:analysis.groups,groupCount:analysis.groups.length,...(analysis.matrix?{matrix:analysis.matrix}:{})};
  if(url.pathname.endsWith('/export')){
    const matrix=url.searchParams.get('kind')==='matrix',matrixMetric=['amount','quantity','orderCount','itemAmount'].includes(url.searchParams.get('matrixMetric'))?url.searchParams.get('matrixMetric'):'quantity';
    const detail=url.searchParams.get('kind')==='details',fields=matrix?[['name','分析维度'],...analysis.matrix.dates.map(day=>[day,day]),['total','区间合计']]:detail?[['id','内部订单ID'],['day','统计日期'],['localTime','时间_统计时区'],['timezone','统计时区'],['instant','时间_UTC'],['time','时间_中国'],['store','店铺'],['platform','销售平台'],['source','订单来源编码'],['country','国家'],['seller','销售人员'],['department','销售组_部门'],['sku','系统SKU'],['channel_sku','渠道SKU'],['name','产品名称'],['model','型号'],['category','品类'],['brand','品牌'],['developer','开发人员'],['quantity','数量'],['amount','商品销售额_RMB'],['orderAmount','整单金额_RMB_每单首行'],['currency','原币种'],['originalAmount','原币整单金额_每单首行']]:[['name',query.dimension.split('+').map(d=>DIMENSIONS[d]).join(' × ')],['amount',query.dimension.split('+').some(d=>['sku','channel_sku','model','category','brand','developer','market','grade','sku_country'].includes(d))?'商品销售额_RMB':'订单金额_RMB'],['quantity','销量'],['orderCount','去重订单数'],['skuCount','SKU数'],['storeCount','店铺数']];
    const exportRows=matrix?analysis.matrix.rows.map(row=>({name:row.name,...Object.fromEntries(analysis.matrix.dates.map(day=>[day,row.days[day]?row.days[day][matrixMetric]:0])),total:row.total[matrixMetric]})):detail?analysis.detail:analysis.groups;if(matrix){const sort=['name','total',...analysis.matrix.dates].includes(url.searchParams.get('matrixSort'))?url.searchParams.get('matrixSort'):'total',direction=url.searchParams.get('matrixOrder')==='asc'?1:-1;exportRows.sort((a,b)=>a[sort]===null?b[sort]===null?0:1:b[sort]===null?-1:direction*(sort==='name'?a.name.localeCompare(b.name,'zh-CN',{numeric:true}):a[sort]-b[sort])||a.name.localeCompare(b.name));}const csv='\ufeff'+[fields.map(([,label])=>csvCell(label)).join(','),...exportRows.map(row=>fields.map(([key])=>csvCell(row[key])).join(','))].join('\r\n'),headers=new Headers(json({}).headers);headers.set('Content-Type','text/csv; charset=utf-8');headers.set('Content-Disposition','attachment; filename="orders-'+query.range.from+'-'+query.range.to+'.csv"');return new Response(csv,{headers});
  }
  const page=Math.max(1,Math.trunc(Number(url.searchParams.get('page')))||1),pageSize=50;return json({...data,groups:url.searchParams.get("all")==="1"?analysis.groups:analysis.groups.slice((page-1)*pageSize,page*pageSize),page,pageSize});
}
