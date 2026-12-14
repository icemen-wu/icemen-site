// Business snapshots stay in the authenticated Durable Object, never in Pages.
import {datesIn,mergeRows} from './analytics-cache.js';
import {handleOrders,pollOrders,orderHeartbeat,ordersBridge,readCachedOrderRows} from './orders-data.js';
import {parseFinanceFilters,financeView} from './finance-filters.js';
import {financeAnalysisRows} from './finance-analysis.js';
const PREFIX='erp-analytics:', PROFILE='workspace-profile-v1', CHUNK=60000;
const DATASETS=['daily','platforms','products','refunds'];
const ACCESS_KEY=PREFIX+'page-access-v1';
export async function hasAnalyticsAccess(request,storage){
  const token=(request.headers.get('Authorization')||'').replace(/^Bearer /,'');
  if(!/^analytics_[a-f0-9]{64}$/.test(token))return false;
  const saved=await storage.get(ACCESS_KEY);if(!saved)return false;
  let difference=token.length^saved.length;for(let n=0;n<token.length;n++)difference|=token.charCodeAt(n)^saved.charCodeAt(n);
  return difference===0;
}
export const METRICS=['income_gross','income_sales_gross','refund_income_gross','profit_gross','sales_profit_gross','product_profit_gross','advertising_fee_gross','purchase_gross','commission_gross','head_way_ship_fee','overseas_warehouse_ship','order_qty','order_count'];
const REFUND_TEXT=['id','sku','apply_time','refund_time','audit_state_text','first_refund_cause','second_refund_cause','sale_account','ship_country'];
function text(v,max=160){return typeof v==='string'?v.slice(0,max):'';}
export function numeric(v){if(v===null||v===undefined||v==='')return null;if(typeof v==='string'){v=v.replace(/,/g,'').trim();if(!/^-?\d+(?:\.\d+)?$/.test(v))return null;}return typeof v==='number'||typeof v==='string'?Number.isFinite(Number(v))?Number(v):null:null;}
export function rangeOf(value,fail){
  const from=value?.from,to=value?.to,valid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
  if(!valid(from)||!valid(to)||from>to||(Date.parse(to)-Date.parse(from))/86400000>89)fail(400,'invalid_range','请选择不超过 90 天的有效日期区间。');
  return {from,to,key:from+'_'+to};
}
export function defaultRange(now=Date.now()){
  const today=new Date(now+8*3600000).toISOString().slice(0,10),end=Date.parse(today+'T00:00:00Z')-86400000;
  return {from:new Date(end-9*86400000).toISOString().slice(0,10),to:new Date(end).toISOString().slice(0,10)};
}
function sum(rows,key){return rows.some(r=>r[key]===null)?null:rows.reduce((n,r)=>n+r[key],0);}
function totals(rows){return Object.fromEntries(METRICS.map(k=>[k,sum(rows,k)]));}
export function csvCell(value){const s=value===null||value===undefined?'':String(value),safe=typeof value==='number'?s:/^[\s\u0000-\u001f]*[=+@-]/.test(s)?"'"+s:s;return '"'+safe.replace(/"/g,'""')+'"';}
const csvLabels={group_name:'分组',income_gross:'销售收入_ERP原值',income_sales_gross:'净销售收入_ERP原值',refund_income_gross:'退款收入调整_ERP原值',profit_gross:'利润_ERP原值',sales_profit_gross:'销售利润_ERP原值',product_profit_gross:'产品利润_ERP原值',advertising_fee_gross:'广告费用_ERP原值',purchase_gross:'采购费用_ERP原值',commission_gross:'佣金_ERP原值',head_way_ship_fee:'头程费用_ERP原值',overseas_warehouse_ship:'海外仓发货费用_ERP原值',order_qty:'销量_件',order_count:'订单数',id:'退款记录ID',sku:'SKU',apply_time:'退款申请时间',refund_time:'退款处理时间',audit_state_text:'退款状态',first_refund_cause:'一级原因',second_refund_cause:'二级原因',sale_account:'销售账号',ship_country:'国家',order_refund_price_rmb:'申请退款金额_RMB'};
function normalizeSet(name,set,range,fail){
  if(!set||set.status!=='complete')return {status:'unavailable',message:text(set?.message||'ERP 未返回经完整性校验的数据。',240),rows:[],receipt:null};
  const limit=name==='refunds'?50000:name==='products'?15000:2000;
  if(!Array.isArray(set.rows)||set.rows.length>limit||set.receipt?.total!==set.rows.length||set.receipt?.complete!==true)fail(400,'incomplete_dataset','同步数据未通过完整性校验。');
  const seen=new Set();
  const rows=set.rows.map(row=>{
    if(!row||typeof row!=='object')fail(400,'invalid_dataset','同步数据格式无效。');
    let result;
    if(name==='refunds'){
      result=Object.fromEntries(REFUND_TEXT.map(k=>[k,text(row[k],k.includes('cause')?200:100)]));result.order_refund_price_rmb=numeric(row.order_refund_price_rmb);
      if(!result.id||result.apply_time.slice(0,10)<range.from||result.apply_time.slice(0,10)>range.to)fail(400,'wrong_data_scope','退款数据日期或记录标识不符。');
    }else{
      result={group_name:text(row.group_name),...Object.fromEntries(METRICS.map(k=>[k,numeric(row[k])]))};
      if(name==='products')for(const key of ['category','category_l1','category_l2','category_l3','brand','model','developer','market','grade'])result[key]=text(row[key],100);
      if(!result.group_name||/汇总/.test(result.group_name))fail(400,'summary_in_details','同步明细中含有汇总行。');
      if(name==='daily'&&(!/^\d{4}-\d{2}-\d{2}$/.test(result.group_name)||result.group_name<range.from||result.group_name>range.to))fail(400,'wrong_data_scope','销售数据日期范围不符。');
    }
    const id=name==='refunds'?result.id:result.group_name;if(seen.has(id))fail(400,'duplicate_rows','同步数据存在重复记录。');seen.add(id);return result;
  });
  return {status:'complete',rows,receipt:{complete:true,total:rows.length,summaryRowsRemoved:Math.max(0,Number(set.receipt.summaryRowsRemoved)||0)},fetchedAt:new Date().toISOString()};
}
function groupRefunds(rows,key){
  const groups=new Map();for(const row of rows){const name=row[key]||'未填写';let g=groups.get(name);if(!g){g={name,count:0,amount:0};groups.set(name,g);}g.count++;if(row.order_refund_price_rmb===null)g.amount=null;else if(g.amount!==null)g.amount+=row.order_refund_price_rmb;}
  return [...groups.values()].sort((a,b)=>b.count-a.count);
}
async function writeSet(storage,id,name,rows){
  const bytes=new TextEncoder().encode(JSON.stringify(rows)),count=Math.ceil(bytes.length/CHUNK);
  for(let n=0;n<count;n++)await storage.put(PREFIX+'data:'+id+':'+name+':'+n,bytes.slice(n*CHUNK,(n+1)*CHUNK));
  return {count,bytes:bytes.length};
}
async function readSet(storage,snapshot,name){
  if(snapshot.rows)return snapshot.rows[name]||[];
  const descriptor=snapshot.sets[name];if(descriptor.status!=='complete')return [];
  const buffers=[];for(let n=0;n<descriptor.chunks.count;n++){const b=await storage.get(PREFIX+'data:'+snapshot.id+':'+name+':'+n);if(!(b instanceof Uint8Array))throw new Error('Snapshot incomplete');buffers.push(b);}
  const bytes=new Uint8Array(descriptor.chunks.bytes);let offset=0;for(const b of buffers){bytes.set(b,offset);offset+=b.length;}return JSON.parse(new TextDecoder().decode(bytes));
}
async function removeSnapshot(storage,s){for(const name of DATASETS)for(let n=0;n<(s.sets[name].chunks?.count||0);n++)await storage.delete(PREFIX+'data:'+s.id+':'+name+':'+n);}
async function connectorStatus(storage){const s=await storage.get(PREFIX+'connector');return {online:!!s&&Date.now()-s.lastSeen<120000,lastSeen:s?.lastSeen?new Date(s.lastSeen).toISOString():null};}
async function queueJob(storage,range){
  const key=PREFIX+'job:'+range.key,old=await storage.get(key);
  if(old&&((old.status==='running'&&old.leaseUntil>Date.now())||(old.status==='queued'&&Date.now()-old.createdAt<30*60000)))return old;
  const job={id:crypto.randomUUID(),range:{from:range.from,to:range.to},key:range.key,status:'queued',createdAt:Date.now(),attempts:0};await storage.put(key,job);return job;
}
function snapshotOf(id,range,sets){return {id,range:{from:range.from,to:range.to},updatedAt:new Date().toISOString(),source:'ERP MCP · 数据经营周报(新)',currency:'ERP_REPORT',basis:'发货日期；库存类型 1、2；金额按 ERP 经营周报原值。退款订单按申请日期。',sets,totals:null,refundGroups:null};}
function summarize(snapshot,rows){snapshot.rows=rows;snapshot.totals=totals(rows.daily);snapshot.refundGroups=snapshot.sets.refunds.status==='complete'?{status:groupRefunds(rows.refunds,'audit_state_text'),cause:groupRefunds(rows.refunds,'first_refund_cause'),account:groupRefunds(rows.refunds,'sale_account')}:null;return snapshot;}
async function resolveSnapshot(storage,range){
  const exact=await storage.get(PREFIX+'snapshot:'+range.key);
  if(exact&&exact.metadataVersion===3&&DATASETS.every(name=>exact.sets[name].status==='complete'))return exact;
  const days=datesIn(range),parts=await Promise.all(days.map(day=>storage.get(PREFIX+'day:'+day)));
  if(exact&&DATASETS.every(name=>exact.sets[name].status==='complete')&&!parts.every(part=>part?.metadataVersion===3))return exact;
  if(parts.every(Boolean)){
    const sets={},rows={};
    for(const name of DATASETS){
      const complete=parts.every(part=>part.sets[name].status==='complete');
      rows[name]=complete?mergeRows(name,await Promise.all(parts.map(part=>readSet(storage,part,name))),METRICS):[];
      sets[name]={status:complete?'complete':'unavailable',receipt:complete?{complete:true,total:rows[name].length,summaryRowsRemoved:0}:null,message:complete?'逐日缓存汇总':'部分日期尚未取得该维度的完整数据。',fetchedAt:parts.map(part=>part.updatedAt).sort()[0]};
    }
    const snapshot=snapshotOf('days:'+parts.map(part=>part.id).join(','),range,sets);snapshot.updatedAt=parts.map(part=>part.updatedAt).sort()[0];snapshot.cacheMode='daily';snapshot.metadataVersion=Math.min(...parts.map(part=>part.metadataVersion||1));
    return summarize(snapshot,rows);
  }
  if(exact)return exact;
  const containing=[...(await storage.list({prefix:PREFIX+'snapshot:'})).values()].filter(s=>s.range.from<=range.from&&s.range.to>=range.to).sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt))[0];
  if(!containing)return null;
  const rows={daily:(await readSet(storage,containing,'daily')).filter(row=>row.group_name>=range.from&&row.group_name<=range.to),refunds:containing.sets.refunds.status==='complete'?(await readSet(storage,containing,'refunds')).filter(row=>row.apply_time.slice(0,10)>=range.from&&row.apply_time.slice(0,10)<=range.to):[],platforms:[],products:[]},sets={};
  for(const name of DATASETS){const complete=['daily','refunds'].includes(name)&&containing.sets[name].status==='complete';sets[name]={...containing.sets[name],chunks:undefined,status:complete?'complete':'unavailable',receipt:complete?{complete:true,total:rows[name].length,summaryRowsRemoved:0}:null,message:complete?'已缓存数据按日期筛选':'该维度仍为区间汇总，需要补齐逐日缓存。'};}
  return summarize({...containing,id:containing.id+':'+range.key,range:{from:range.from,to:range.to},sets,cacheMode:'interval-slice'},rows);
}
function publicSnapshot(snapshot){const {rows,...meta}=snapshot;return {...meta,sets:Object.fromEntries(DATASETS.map(name=>{const {chunks,...set}=snapshot.sets[name];return [name,set];}))};}
export async function handleWorkspaceData(request,ctx,{readJson,fail,json,env}){
  const storage=ctx.storage,url=new URL(request.url),path=url.pathname;
  if(path==='/api/analytics/access'){
    let token=await storage.get(ACCESS_KEY);
    if(!token){token='analytics_'+Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');await storage.put(ACCESS_KEY,token);}
    return json({token});
  }
  if(path==='/api/workspace/profile'){
    const current=await storage.get(PROFILE)||{name:'ICEMEN 工作台',avatar:null,revision:0};
    if(request.method==='GET')return json({profile:current});
    const body=await readJson(request);
    if(body.baseRevision!==current.revision)fail(409,'revision_conflict','名称或头像已在其他设备更新，请重新打开编辑。');
    const name=text(body.name,41).trim();if(!name||name.length>40||/[\u0000-\u001f\u007f]/.test(name))fail(400,'invalid_name','名称需要 1–40 个字符。');
    const avatar=body.avatar;
    if(avatar!==null){
      if(typeof avatar!=='string'||avatar.length>60000||!/^data:image\/(?:png|jpeg|webp);base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(avatar))fail(400,'invalid_avatar','请重新选择头像图片。');
      const b=Uint8Array.from(atob(avatar.split(',')[1]),c=>c.charCodeAt(0));
      if(!(b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71)&&!(b[0]===255&&b[1]===216&&b[2]===255)&&!(String.fromCharCode(...b.slice(0,4))==='RIFF'&&String.fromCharCode(...b.slice(8,12))==='WEBP'))fail(400,'invalid_avatar','头像图片内容无效。');
    }
    const profile={name,avatar,revision:current.revision+1};await storage.put(PROFILE,profile);return json({profile});
  }
  if(path.startsWith('/api/analytics/bridge/')){
    const auth=request.headers.get('Authorization')||'';
    const digest=async v=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)));
    const expected=await digest('Bearer '+(env.ERP_BRIDGE_KEY||'')),actual=await digest(auth);let diff=0;for(let i=0;i<actual.length;i++)diff|=actual[i]^expected[i];
    if(!env.ERP_BRIDGE_KEY||diff)fail(401,'bridge_unauthorized','同步连接器未授权。');
    const body=await readJson(request);await storage.put(PREFIX+'connector',{lastSeen:Date.now()});
    if(path.endsWith('/poll')){
      // The installed connector may request a metadata repair for cached dates
      // after upgrading its catalog schema, without needing a website session.
      if(body.refreshRange)await queueJob(storage,rangeOf(body.refreshRange,fail));
      if(body.refreshDefault===true){const range=rangeOf(defaultRange(),fail),snapshot=await storage.get(PREFIX+'snapshot:'+range.key),old=await storage.get(PREFIX+'job:'+range.key);if((!snapshot||snapshot.metadataVersion!==3||Date.now()-Date.parse(snapshot.updatedAt)>30*60000)&&(!old||old.status==='complete'||Date.now()-old.createdAt>30*60000))await queueJob(storage,range);}
      const jobs=[...(await storage.list({prefix:PREFIX+'job:'})).values()].sort((a,b)=>a.createdAt-b.createdAt);
      for(const job of jobs){
        if(job.status==='running'&&job.leaseUntil>Date.now())continue;
        if(!['queued','running'].includes(job.status))continue;
        if(job.attempts>=3){job.status='failed';job.message='同步连接中断，请重新同步。';await storage.put(PREFIX+'job:'+job.key,job);continue;}
        job.status='running';job.attempts++;job.leaseUntil=Date.now()+20*60000;await storage.put(PREFIX+'job:'+job.key,job);return json({job:{id:job.id,range:job.range,lease:job.attempts}});
      }
      // Refresh the smaller financial snapshot before a potentially long order
      // backfill; otherwise an order refresh can starve financial metadata.
      return json({job:await pollOrders(storage,body.refreshDefault===true)});
    }
    if(path.endsWith('/heartbeat')){
      if(body.kind==='orders')return json(await orderHeartbeat(storage,body));
      const range=rangeOf(body.range,fail),job=await storage.get(PREFIX+'job:'+range.key);if(job?.id===body.id&&job.status==='running'&&job.attempts===body.lease){job.leaseUntil=Date.now()+20*60000;await storage.put(PREFIX+'job:'+range.key,job);}return json({ok:true});
    }
    if(path.endsWith('/orders-day')||path.endsWith('/orders-result'))return ordersBridge(request,storage,body,{fail,json});
    const range=rangeOf(body.range,fail),job=await storage.get(PREFIX+'job:'+range.key);
    if(!job||job.id!==body.id||job.attempts!==body.lease)fail(409,'stale_job','同步任务已被替换。');
    if(path.endsWith('/day')){
      if(job.status!=='running')fail(409,'stale_job','同步任务已结束。');
      const dayRange=rangeOf({from:body.day,to:body.day},fail);
      if(body.day<range.from||body.day>range.to)fail(400,'wrong_data_scope','逐日缓存超出任务日期。');
      const sets=Object.fromEntries(DATASETS.map(name=>[name,normalizeSet(name,body.datasets?.[name],dayRange,fail)]));
      if(sets.daily.status!=='complete')fail(400,'incomplete_dataset','当天销售未通过完整性校验。');
      const snapshot=snapshotOf(crypto.randomUUID(),dayRange,{});snapshot.metadataVersion=[2,3].includes(body.metadataVersion)?body.metadataVersion:1;
      if(typeof body.fetchedAt==='string'&&Number.isFinite(Date.parse(body.fetchedAt))&&Date.parse(body.fetchedAt)<=Date.now()+300000)snapshot.updatedAt=new Date(body.fetchedAt).toISOString();
      for(const name of DATASETS){const {rows,...meta}=sets[name];snapshot.sets[name]={...meta,fetchedAt:snapshot.updatedAt,...(sets[name].status==='complete'?{chunks:await writeSet(storage,snapshot.id,name,rows)}:{})};}
      const old=await storage.get(PREFIX+'day:'+body.day);await storage.put(PREFIX+'day:'+body.day,snapshot);if(old)await removeSnapshot(storage,old);
      const completed=new Set(job.completedDays||[]);completed.add(body.day);job.completedDays=[...completed];job.totalDays=datesIn(range).length;job.leaseUntil=Date.now()+20*60000;await storage.put(PREFIX+'job:'+range.key,job);
      const cached=[...(await storage.list({prefix:PREFIX+'day:'})).entries()].sort(([a],[b])=>b.localeCompare(a));for(const [key,value]of cached.slice(90)){await storage.delete(key);await removeSnapshot(storage,value);}
      return json({ok:true,completedDays:completed.size,totalDays:job.totalDays});
    }
    if(job.status==='complete')return json({ok:true});
    if(job.status!=='running')fail(409,'stale_job','同步任务已结束。');
    if(body.error){job.status='failed';job.message='ERP 数据读取失败，已保留上次同步的数据。';await storage.put(PREFIX+'job:'+range.key,job);return json({ok:true});}
    const sets=Object.fromEntries(DATASETS.map(n=>[n,normalizeSet(n,body.datasets?.[n],range,fail)]));
    if(sets.daily.status!=='complete'){job.status='failed';job.message='经营周报未返回完整数据，已保留上次同步结果。';await storage.put(PREFIX+'job:'+range.key,job);return json({ok:true});}
    const snapshot={id:job.id,metadataVersion:[2,3].includes(body.metadataVersion)?body.metadataVersion:1,range:{from:range.from,to:range.to},updatedAt:new Date().toISOString(),source:'ERP MCP · 数据经营周报(新)',currency:'ERP_REPORT',basis:'发货日期；库存类型 1、2；金额按 ERP 经营周报原值。退款订单按申请日期。',sets:{},totals:totals(sets.daily.rows),refundGroups:sets.refunds.status==='complete'?{status:groupRefunds(sets.refunds.rows,'audit_state_text'),cause:groupRefunds(sets.refunds.rows,'first_refund_cause'),account:groupRefunds(sets.refunds.rows,'sale_account')}:null};
    for(const name of DATASETS){const set=sets[name],{rows,...meta}=set;snapshot.sets[name]={...meta,...(set.status==='complete'?{chunks:await writeSet(storage,job.id,name,rows)}:{})};}
    const old=await storage.get(PREFIX+'snapshot:'+range.key);await storage.put(PREFIX+'snapshot:'+range.key,snapshot);job.status='complete';job.completedAt=Date.now();await storage.put(PREFIX+'job:'+range.key,job);
    if(old&&old.id!==snapshot.id)await removeSnapshot(storage,old);
    const cached=[...(await storage.list({prefix:PREFIX+'snapshot:'})).entries()].sort((a,b)=>Date.parse(b[1].updatedAt)-Date.parse(a[1].updatedAt));
    for(const [key,s]of cached.slice(6)){await storage.delete(key);await removeSnapshot(storage,s);}
    for(const [key,j]of await storage.list({prefix:PREFIX+'job:'}))if(!['queued','running'].includes(j.status)&&Date.now()-j.createdAt>7*86400000)await storage.delete(key);
    return json({ok:true});
  }
  if(path==='/api/analytics/orders'||path.startsWith('/api/analytics/orders/'))return handleOrders(request,storage,{fail,json,readJson});
  const range=rangeOf(request.method==='POST'?await readJson(request):Object.fromEntries(url.searchParams),fail);
  if(path==='/api/analytics/sync'){
    if(!env.ERP_BRIDGE_KEY)fail(503,'connector_unconfigured','同步连接器尚未配置。');
    const jobs=[...(await storage.list({prefix:PREFIX+'job:'})).values()];if(jobs.filter(j=>['queued','running'].includes(j.status)&&Date.now()-j.createdAt<30*60000).length>=12&&!jobs.some(j=>j.key===range.key&&['queued','running'].includes(j.status)))fail(429,'queue_full','待同步区间较多，请稍后重试。');
    return json({job:await queueJob(storage,range),connector:await connectorStatus(storage)});
  }
  let snapshot=await resolveSnapshot(storage,range);const job=await storage.get(PREFIX+'job:'+range.key),filters=parseFinanceFilters(url.searchParams,fail);let view;
  if(snapshot&&(path==='/api/analytics'||Object.keys(filters).length)){
    const cache=new Map(),getRows=async(part,name)=>{const key=part.id+':'+name;if(!cache.has(key))cache.set(key,readSet(storage,part,name));return cache.get(key);};
    view=await financeView(snapshot,filters,{getRows,getDay:day=>storage.get(PREFIX+'day:'+day),dates:datesIn(range),metrics:METRICS,includeOptions:path==='/api/analytics'});snapshot=view.snapshot;
  }
  if(path==='/api/analytics'){
    const latest=!snapshot?[...(await storage.list({prefix:PREFIX+'snapshot:'})).values()].sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt))[0]:null;
    return json({snapshot:snapshot?{...publicSnapshot(snapshot),daily:view.rows.daily,platforms:view.rows.platforms}:null,filterOptions:view?.options||{},latestRange:latest?latest.range:null,job:job||null,connector:await connectorStatus(storage)});
  }
  if(!snapshot)fail(404,'snapshot_missing','这个日期区间还没有同步数据。');
  const set=url.searchParams.get('set');
  if(path==='/api/analytics/data'&&url.searchParams.get('analysis')==='1'&&set==='order_sales'){
    const orders=await readCachedOrderRows(storage,range,fail),rows=[];
    for(const order of orders.rows)for(const item of order.items||[]){rows.push({day:order.ship_time.slice(0,10),order_id:order.id,sale_account:order.store,platform:order.platform,source:order.source,country:order.country,seller:order.seller,department:order.department,order_status:order.order_status,shipping_status:order.shipping_status,paid:order.paid,sku:item.sku,channel_sku:item.channel_sku,model:item.model,brand:item.brand,category:item.category,category_l1:item.category_l1,category_l2:item.category_l2,category_l3:item.category_l3,developer:item.developer,market:item.market,grade:item.grade,income_gross:item.amount,order_qty:item.quantity});
      if(rows.length>250000)fail(413,'analysis_too_large','发货订单商品超过 25 万条，请缩小日期范围。');}
    return json({rows,analysisNote:'按中国自然日的发货订单商品明细统计，金额为 RMB；订单数按内部订单 ID 去重。利润、费用和退款不作推算。与按付款日期的订单分析口径不同。',total:rows.length,fetchedAt:orders.updatedAt});
  }
  if(path==='/api/analytics/data'&&url.searchParams.get('analysis')==='1'&&['refunds','product_days','platform_days'].includes(set)){
    const analysis=await financeAnalysisRows(snapshot,set,{dates:datesIn(range),getRows:readSet.bind(null,storage),getDay:day=>storage.get(PREFIX+'day:'+day),metrics:METRICS,fail});
    return json({...analysis,total:analysis.rows.length,fetchedAt:snapshot.updatedAt});
  }
  if(!DATASETS.includes(set))fail(400,'invalid_dataset','请选择有效的数据明细。');
  if(snapshot.sets[set].status!=='complete')fail(409,'dataset_unavailable',snapshot.sets[set].message||'该明细未通过完整性校验，请重新同步。');
  let rows=await readSet(storage,snapshot,set);const query=text(url.searchParams.get('q'),100).trim().toLocaleLowerCase();if(query)rows=rows.filter(row=>Object.values(row).some(v=>String(v??'').toLocaleLowerCase().includes(query)));
  const allowedSort=set==='refunds'?[...REFUND_TEXT,'order_refund_price_rmb']:['group_name',...METRICS],sort=url.searchParams.get('sort'),metric=allowedSort.includes(sort)?sort:set==='refunds'?'apply_time':set==='daily'?'group_name':'income_gross',ascending=url.searchParams.get('order')==='asc';
  rows.sort((a,b)=>a[metric]===null||a[metric]===undefined?b[metric]===null||b[metric]===undefined?0:1:b[metric]===null||b[metric]===undefined?-1:(ascending?1:-1)*(typeof a[metric]==='number'&&typeof b[metric]==='number'?a[metric]-b[metric]:String(a[metric]).localeCompare(String(b[metric]),'zh-CN',{numeric:true}))||String(a.group_name||a.id).localeCompare(String(b.group_name||b.id)));
  if(path==='/api/analytics/export'){
    const fields=set==='refunds'?[...REFUND_TEXT,'order_refund_price_rmb']:['group_name',...METRICS],csv='\ufeff'+[fields.map(f=>csvCell(csvLabels[f])).join(','),...rows.map(row=>fields.map(f=>csvCell(row[f])).join(','))].join('\r\n');
    const headers=new Headers(json({}).headers);headers.set('Content-Type','text/csv; charset=utf-8');headers.set('Content-Disposition','attachment; filename="erp-'+set+'-'+range.key+'.csv"');return new Response(csv,{headers});
  }
  const page=Math.max(1,Math.min(1000,Math.trunc(Number(url.searchParams.get('page')))||1)),size=50;
  return json({rows:url.searchParams.get('all')==='1'?rows:rows.slice((page-1)*size,page*size),total:rows.length,page,pageSize:size,fetchedAt:snapshot.sets[set].fetchedAt});
}
