import {ottoFetch,checkOttoScope} from './otto-data.js';
import {handleCpcRecommendations} from './cpc-recommendations.js';

const PREFIX='otto-analysis:v1:', CHUNK=55000;
// 历史日期的广告日报与订单明细在当天内基本不再变动；放宽覆盖复用窗口，避免切换区间时重复向 OTTO 提交报表。
const REUSE_MS=6*3600*1000, RECENT_MS=30*60000;
// SPA Reporting specifies EUR cents for all monetary columns, including seller sales.
const AD_MONEY=['cost','sales','brandSales'];
function centsToEuros(v){const n=number(v);return n===null?null:n/100;}
const metrics=['TOTAL_VIEWS','TOTAL_CLICKS','TOTAL_COSTS','TOTAL_SALES','TOTAL_ORDERED_SKUS'];
export const SOURCES={
 campaign:{label:'广告活动报表',scope:'advertising-services',report:'campaign'},
 keyword:{label:'关键词与搜索词报表',scope:'advertising-services',report:'keyword'},
 product:{label:'SKU 广告报表',scope:'advertising-services',report:'product'},
 orders:{label:'订单明细',scope:'orders',path:'/v4/orders',basis:'下单时间（德国自然日）'},
 catalog:{label:'产品资料',scope:'products',path:'/v5/products',snapshot:true},
 marketplace:{label:'商品上架状态',scope:'products',path:'/v5/products/marketplace-status',snapshot:true},
 inventory:{label:'可售库存',scope:'availability',path:'/v1/availability/quantities',snapshot:true},
 delivery:{label:'配送信息',scope:'availability',path:'/v1/availability/product-delivery-information',snapshot:true},
 shipments:{label:'发货包裹',scope:'shipments',path:'/v1/shipments',basis:'包裹创建时间'},
 returns:{label:'退货处理',scope:'returns',path:'/v3/returns',snapshot:true,basis:'退货当前处理状态（页面按最近事件日期筛选）'},
 returnShipments:{label:'退件物流',scope:'shipments',path:'/v1/return-shipments',basis:'退件创建时间/状态更新时间'},
 receipts:{label:'财务收据',scope:'receipts',path:'/v3/receipts',basis:'单据生成时间（德国自然日）'},
 reductions:{label:'售后减价',scope:'price-reduction',path:'/v1/price-reductions',snapshot:true,basis:'售后减价历史记录（页面按创建日期筛选）'},
 warehouses:{label:'退货仓库读取',scope:'returns-warehouse-read',path:'/v2/returns-warehouse/addresses',snapshot:true},
 warehouseWrite:{label:'退货仓库写入权限',scope:'returns-warehouse-write',capability:true,snapshot:true},
 shippingProfiles:{label:'配送模板',scope:'shipping-profiles',path:'/v1/shipping-profiles',snapshot:true},
};
function fail(code,message,status=400){const e=new Error(message);e.code=code;e.status=status;throw e;}
function date(value){return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;}
export function berlinDate(value=Date.now()){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));}
export function berlinStart(day){
 const utc=Date.parse(day+'T00:00:00Z');let guess=utc;
 const f=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Berlin',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});
 for(let n=0;n<3;n++){const p=Object.fromEntries(f.formatToParts(new Date(guess)).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));const local=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);guess+=utc-local;}
 return new Date(guess).toISOString();
}
function rangeOf(v){
 const today=berlinDate(),to=v.to||new Date(Date.parse(today)-86400000).toISOString().slice(0,10),from=v.from||new Date(Date.parse(to)-6*86400000).toISOString().slice(0,10);
 if(!date(from)||!date(to)||from>to||to>=today||Date.parse(to)-Date.parse(from)>89*86400000||Date.parse(from)<Date.parse(today)-90*86400000)fail('invalid_range','请选择最近 90 天内、不含今天的有效日期。');
 return {from,to};
}
export function parseCsv(text){
 text=text.replace(/^\uFEFF/,'');const first=text.split(/\r?\n/,1)[0]; const sep=(first.match(/;/g)||[]).length>(first.match(/,/g)||[]).length?';':',';
 let row=[],cell='',quoted=false;const rows=[];
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else if(!quoted&&cell==='')quoted=true;else if(quoted)quoted=false;else fail('invalid_csv','报表 CSV 引号无效。',502);}else if(c===sep&&!quoted){row.push(cell);cell='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(x=>x!==''))rows.push(row);row=[];cell='';}else cell+=c;}
 if(quoted)fail('invalid_csv','报表 CSV 不完整。',502);if(cell!==''||row.length){row.push(cell);rows.push(row);}
 if(!rows.length)return [];const header=rows.shift().map(x=>x.trim().toUpperCase());
 if(new Set(header).size!==header.length)fail('invalid_csv','报表列名重复。',502);
 return rows.map(r=>{if(r.length!==header.length)fail('invalid_csv','报表行列不完整。',502);return Object.fromEntries(header.map((h,i)=>[h,r[i]]));});
}
export function reportConfig(type){
 const dims=type==='campaign'?['CAMPAIGN_ID','EVENT_DATE_CET']:type==='product'?['CAMPAIGN_ID','SKU','EVENT_DATE_CET']:['CAMPAIGN_ID','CAMPAIGN_TYPE','KEYWORD','SEARCHTERM','MATCH_TYPE','EVENT_DATE_CET'];
 return {columns:[...dims,...metrics,...(type==='product'?['TOTAL_SALES_SELLER']:[])],groupBy:dims.filter(x=>!['CAMPAIGN_ID','CAMPAIGN_TYPE'].includes(x)),format:'CSV'};
}
function number(v){if(v===null||v===undefined||v==='')return null;const n=typeof v==='string'?Number(v.replace(',','.')):v;return typeof n==='number'&&Number.isFinite(n)?n:null;}
const text=v=>typeof v==='string'?v.slice(0,500):typeof v==='number'?String(v):'';
function get(o,...paths){for(const path of paths){const v=path.split('.').reduce((v,k)=>v?.[k],o);if(v!==undefined&&v!==null)return v;}return null;}
function value(v){if(v&&typeof v==='object')return number(v.amount??v.value);return number(v);}
function status(v){return text(v?.status??v?.state??v);}
function latestState(r){return [...(r.states||[])].sort((a,b)=>String(b.occurredOn).localeCompare(String(a.occurredOn)))[0]||r.status;}
function totalValue(totals,field){if(!Array.isArray(totals)||!totals.length)return null;const vals=totals.map(t=>money(t[field]));return vals.some(v=>v===null)?null:vals.reduce((a,b)=>a+b,0);}
export function normalizeReport(rows){
 return rows.map(r=>{
   for(const required of ['TOTAL_VIEWS','TOTAL_CLICKS','TOTAL_COSTS','TOTAL_SALES'])if(!Object.hasOwn(r,required))fail('report_columns_missing','报表缺少必要指标，未按零统计。',502);
   const result={date:r.EVENT_DATE_CET||'',campaignId:r.CAMPAIGN_ID||'',campaignType:r.CAMPAIGN_TYPE||'',sku:r.SKU||'',keyword:r.KEYWORD||'',searchTerm:r.SEARCHTERM||'',matchType:r.MATCH_TYPE||''};
   for(const [a,b]of [['views','TOTAL_VIEWS'],['clicks','TOTAL_CLICKS'],['cost','TOTAL_COSTS'],['sales','TOTAL_SALES'],['orderedSkus','TOTAL_ORDERED_SKUS'],['brandSales','TOTAL_SALES_SELLER']])result[a]=AD_MONEY.includes(a)?centsToEuros(r[b]):number(r[b]);
   result.currency='EUR';
   return result;
 });
}
function money(o){return value(o);}
// Keep explicit business fields and the requested customer display name; never persist street/contact details.
export function normalizeBusiness(type,rows){
 const result=[];
 for(const r of rows){
   if(type==='orders'){
     const orderId=text(get(r,'salesOrderId','orderId')),orderedAt=text(get(r,'orderDate','createdAt')),customer=r.invoiceAddress||{};
     const items=get(r,'positionItems','items');if(!Array.isArray(items))fail('order_items_missing','订单接口没有返回商品行，未使用整单金额替代 SKU 销售。',502);
     for(const item of items){const price=get(item,'itemValueReducedGrossPrice','itemValueGrossPrice','grossPrice','price','product.price');result.push({orderId,orderNumber:text(r.orderNumber),updatedAt:text(r.lastModifiedDate),lifecycleChangedAt:text(get(r,'orderLifecycleInformation.lifecycleChangeDate')),customerName:[text(customer.firstName),text(customer.lastName)].filter(Boolean).join(' '),itemId:text(get(item,'positionItemId','salesOrderPositionItemId')),date:orderedAt?berlinDate(orderedAt):'',orderedAt,sku:text(get(item,'product.sku','sku')),ean:text(get(item,'product.ean')),ottoItemNumber:text(get(item,'product.articleNumber')),dimensions:Array.isArray(item.product?.dimensions)?item.product.dimensions.map(d=>[text(d.displayName||d.type),text(d.value)].filter(Boolean).join(': ')).join(' · '):'',title:text(get(item,'product.productTitle','product.title','title')),country:text(get(r,'deliveryAddress.countryCode')),paymentMethod:text(get(r,'payment.paymentMethod')),status:status(get(item,'fulfillmentStatus','status')),deliveryType:text(get(item,'deliveryType','product.deliveryType')),quantity:1,sales:money(price),grossSales:money(item.itemValueGrossPrice),discount:money(item.itemValueDiscount),currency:text(get(price,'currency')||get(item,'currency')),vat:number(get(item,'product.vatRate'))===null?number(get(item,'vatRate','taxRate')):number(get(item,'product.vatRate'))/100,cancelReason:text(get(item,'cancellationReason')),cancelledAt:text(item.cancellationDate),returnedAt:text(item.returnedDate),returnAcceptedByMarketplace:typeof item.returnAcceptedByMarketplace==='boolean'?item.returnAcceptedByMarketplace:null,dealId:text(item.dealId),dealName:text(item.dealName),expectedDelivery:text(get(item,'expectedDeliveryDate','expectedDeliveryDateFrom')),sentDate:text(item.sentDate),processableDate:text(item.processableDate)});}
   }else if(type==='catalog'){
     const description=r.productDescription||{};
     result.push({sku:text(r.sku),ean:text(r.ean),productReference:text(r.productReference),moin:text(r.moin),title:text(get(r,'productDescription.productLine','productDescription.productName','productTitle','title')),brand:text(get(r,'productDescription.brand','productDescription.brandId','brandId','brand')),category:text(get(r,'productDescription.category','category')),salesPrice:money(get(r,'pricing.standardPrice','pricing.price','price')),salePrice:money(get(r,'pricing.sale.salePrice','pricing.salePrice')),saleStart:text(get(r,'pricing.sale.startDate')),saleEnd:text(get(r,'pricing.sale.endDate')),currency:text(get(r,'pricing.standardPrice.currency','pricing.currency','price.currency')),active:r.active===undefined?'':String(r.active),attributeCount:Array.isArray(description.attributes)?description.attributes.length:0});
   }else if(type==='marketplace')result.push({sku:text(r.sku),status:status(get(r,'marketplaceStatus','status')),moin:text(get(r,'moin','marketplaceProductId')),errorCode:text(get(r,'errors.0.code','errors.0.title')),errorCount:Array.isArray(r.errors)?r.errors.length:0});
   else if(type==='inventory')result.push({sku:text(r.sku),quantity:number(r.quantity),updatedAt:text(get(r,'lastModified','updatedAt'))});
   else if(type==='delivery')result.push({sku:text(r.sku),shippingProfileId:text(r.shippingProfileId),processingTime:text(r.processingTime)});
   else if(type==='shipments'||type==='returnShipments'){const created=get(r,'creationDate','createdAt');result.push({id:text(get(r,'shipmentId','returnShipmentId')),date:created?berlinDate(created):'',createdAt:text(created),carrier:text(get(r,'trackingKey.carrier','carrier')),status:status(latestState(r)),lastStateAt:text(latestState(r)?.occurredOn),itemCount:Array.isArray(r.positionItems)?r.positionItems.length:Array.isArray(r.returnPositionItems)?r.returnPositionItems.length:null});}
   else if(type==='returns'){const occurred=get(r,'occurredTime','announcedDate','lastModified','createdAt');result.push({orderId:text(get(r,'salesOrderId')),itemId:text(get(r,'positionItemId','salesOrderPositionItemId')),sku:text(get(r,'sku','product.sku')),status:status(get(r,'returnState','state','status')),condition:text(get(r,'details.condition','condition')),reason:text(get(r,'details.reason','acceptanceReason','rejectionReason','reason')),date:occurred?berlinDate(occurred):'',updatedAt:text(occurred)});}
   else if(type==='receipts'){const created=get(r,'creationDate','createdAt','receiptDate');result.push({id:text(get(r,'receiptNumber')),date:created?berlinDate(created):'',type:text(get(r,'receiptType','type')),orderId:text(get(r,'salesOrderId')),amount:money(get(r,'amountDue','totals.grossAmount','totalAmount','totalGrossAmount','grossAmount')),netAmount:totalValue(r.totals,'net'),taxAmount:totalValue(r.totals,'tax'),grossAmount:totalValue(r.totals,'gross'),currency:text(get(r,'amountDue.currency','currency','totals.currency','totalAmount.currency')),shipmentId:text(get(r,'shipmentId','shipment.shipmentId')),paymentMethod:text(get(r,'payment.paymentMethod')),refundType:text(r.refundType),linkedReceipt:text(r.linkedReceiptNumber)});}
   else if(type==='reductions'){const changes=Array.isArray(r.priceReductions)?r.priceReductions:[r];for(const change of changes)result.push({id:text(get(change,'priceReductionId','id')),orderId:text(r.salesOrderId),itemId:text(get(r,'positionItemId','salesOrderPositionItemId')),status:status(get(change,'state','status')),amount:money(get(change,'priceReduction','amount','priceReductionAmount')),invoiceAmount:money(r.invoicePrice),totalReduction:money(r.totalPriceReduction),currency:text(get(change,'priceReduction.currency','currency','amount.currency')),date:get(change,'creationDateTime','creationDate','createdAt')?berlinDate(get(change,'creationDateTime','creationDate','createdAt')):'',receiptNumber:text(change.receiptNumber)});}
   else if(type==='warehouses')result.push({id:text(get(r,'returnAddressId','id')),name:text(get(r,'returnRecipient','address.companyName','address.name','companyName','name')),country:text(get(r,'returnCountry','address.country','country')),city:text(get(r,'returnCity','address.city','city')),warehouseType:text(r.returnWarehouseType),carrierCount:Array.isArray(r.carriers)?r.carriers.length:null,carriers:Array.isArray(r.carriers)?r.carriers.map(c=>text(c.carrier||c.name)).join(', '):''});
   else if(type==='shippingProfiles')result.push({id:text(get(r,'shippingProfileId','id')),name:text(get(r,'shippingProfileName','name')),deliveryType:text(r.deliveryType),processingTime:text(get(r,'defaultProcessingTime')),deliveryTime:text(get(r,'deliveryTime','transportTime')),cutoff:text(r.orderCutoff),workingDays:Array.isArray(r.workingDays)?r.workingDays.join(', '):'',country:text(r.country)});
 }
 return result;
}
function listRows(data,type){
 if(Array.isArray(data))return data;
 for(const key of ['resources','results','positionItems','marketPlaceStatus','productVariations','variations','products','quantities','receipts','returns','shipments','addresses','shippingProfiles','priceReductions','items'])if(Array.isArray(data?.[key]))return data[key];
 if(data?.resources&&typeof data.resources==='object'){
  const entries=Object.entries(data.resources);if(entries.every(([,v])=>typeof v==='number'))return entries.map(([sku,quantity])=>({sku,quantity}));
  for(const v of Object.values(data.resources))if(Array.isArray(v))return v;
 }
 if(data?._embedded)for(const v of Object.values(data._embedded))if(Array.isArray(v))return v;
 fail('unrecognized_list',`${SOURCES[type].label}返回结构未识别，未作为空数据处理。`,502);
}
function initialPath(type,range){
 const def=SOURCES[type],p=new URLSearchParams();
 if(type==='orders'){p.set('fromOrderDate',berlinStart(range.from));p.set('toOrderDate',berlinStart(new Date(Date.parse(range.to)+86400000).toISOString().slice(0,10)));p.set('orderColumnType','ORDER_DATE');p.set('limit','256');}
 else if(type==='receipts'){p.set('receiptTypes','PURCHASE,PARTIAL_REFUND,REFUND');p.set('from',new Date(Date.parse(range.from)-86400000).toISOString().slice(0,10));p.set('to',new Date(Date.parse(range.to)+86400000).toISOString().slice(0,10));p.set('limit','100');}
 else if(type==='shipments'||type==='returnShipments'){p.set('datefrom',berlinStart(range.from));p.set('limit','100');}
 else if(type==='returns')p.set('limit','100');
 else if(['catalog','marketplace'].includes(type)){p.set('page','0');p.set('limit','100');}
 return def.path+(p.size?'?'+p:'');
}
function nextPath(data,current,def,rawRows){
 const href=data._links?.next?.href||(Array.isArray(data.links)?data.links.find(l=>l.rel==='next')?.href:data.links?.rel==='next'?data.links.href:null);
 if(href){const u=new URL(href,'https://api.otto.market');if(u.origin!=='https://api.otto.market'||u.username||u.password||u.pathname.replace(/\/$/,'')!==def.path)fail('invalid_next','分页链接不在指定接口内。',502);if(def===SOURCES.orders)u.searchParams.set('limit','256');return u.pathname+u.search;}
 const total=number(data.total??data.totalCount),u=new URL(current,'https://api.otto.market');
 if(total!==null&&u.searchParams.has('page')){const page=+u.searchParams.get('page'),limit=+u.searchParams.get('limit');if((page+1)*limit<total){u.searchParams.set('page',page+1);return u.pathname+u.search;}}
 if(u.searchParams.has('page')&&rawRows.length===+u.searchParams.get('limit')&&total===null){u.searchParams.set('page',+u.searchParams.get('page')+1);return u.pathname+u.search;}
 return null;
}
async function writeRows(storage,id,rows){const bytes=new TextEncoder().encode(JSON.stringify(rows)),count=Math.ceil(bytes.length/CHUNK);for(let start=0;start<count;start+=8)await Promise.all(Array.from({length:Math.min(8,count-start)},(_,j)=>{const i=start+j;return storage.put(PREFIX+'rows:'+id+':'+i,bytes.slice(i*CHUNK,(i+1)*CHUNK));}));return {id,count,bytes:bytes.length};}
async function readRows(storage,desc){const bytes=new Uint8Array(desc.bytes);for(let start=0;start<desc.count;start+=8){const chunks=await Promise.all(Array.from({length:Math.min(8,desc.count-start)},(_,j)=>storage.get(PREFIX+'rows:'+desc.id+':'+(start+j))));for(let j=0;j<chunks.length;j++){const b=chunks[j],at=(start+j)*CHUNK;if(!(b instanceof Uint8Array)||b.length!==Math.min(CHUNK,desc.bytes-at))fail('cache_incomplete','缓存不完整，请重新更新。',502);bytes.set(b,at);}}return JSON.parse(new TextDecoder().decode(bytes));}
async function removeRows(storage,desc){if(desc)for(let i=0;i<desc.count;i++)await storage.delete(PREFIX+'rows:'+desc.id+':'+i);}
async function pruneCaches(storage,keepKey){
 const caches=[...(await storage.list({prefix:PREFIX+'cache:'})).entries()].sort((a,b)=>a[1].updatedAt.localeCompare(b[1].updatedAt));
 const isSnap=c=>SOURCES[c.type]?.snapshot;
 let remove=caches.length-45;
 for(const [key,c]of caches){if(key===keepKey||isSnap(c))continue;if(remove>0){await removeRows(storage,c.desc);await storage.delete(key);remove--;}}
}
function shape(value,depth=0){if(depth>4||value===null)return typeof value;if(Array.isArray(value))return {array:value.length,fields:value.length?shape(value[0],depth+1):null};if(typeof value==='object')return Object.fromEntries(Object.entries(value).slice(0,50).map(([k,v])=>[k,shape(v,depth+1)]));return typeof value;}
function publicJob(job){return job?{status:job.status,stage:job.stage,message:job.message||'',pages:job.pages||0,rowCount:job.rowCount||0,startedAt:job.startedAt,updatedAt:job.updatedAt,code:job.code||null,fieldSchema:job.fieldSchema,nextPollMs:Math.max(200,Math.min(60000,(job.retryAt||0)-Date.now())),...(!job.retryAt&&job.stage!=='pages'?{nextPollMs:2800}:{})}:null;}

export async function handleOttoAnalysis(request,ctx,{readJson,json,env}){
 const storage=ctx.storage,url=new URL(request.url),input=request.method==='POST'?await readJson(request):Object.fromEntries(url.searchParams);
 if(input.type==='cpc')return handleCpcRecommendations(input,ctx,{json,env});
 const type=input.type,def=SOURCES[type];
 if(!def)fail('invalid_source','请选择有效 OTTO 数据来源。');
 const schemaVersion=type==='orders'||def.report?3:2,range=rangeOf(input),key=type+':'+(def.snapshot?'current':range.from+'_'+range.to),cacheKey=PREFIX+'cache:'+key,jobKey=PREFIX+'job:'+key;
 let cache=await storage.get(cacheKey),job=await storage.get(jobKey);
 // Old complete reports contain cents. Migrate once without consuming another report request.
 if(def.report&&cache?.complete&&(cache.schemaVersion||1)<3){
  const rows=(await readRows(storage,cache.desc)).map(row=>{const next={...row,currency:'EUR'};for(const field of AD_MONEY)next[field]=centsToEuros(row[field]);return next;});
  const old=cache.desc;cache={...cache,schemaVersion:3,currency:'EUR',monetaryUnit:'EUR',rawMonetaryUnit:'EUR_CENT',desc:await writeRows(storage,crypto.randomUUID(),rows)};
  await storage.put(cacheKey,cache);await removeRows(storage,old);
 }
 // Pending reports are still raw upstream CSV, so they can finish using the new normalizer.
 if(def.report&&job?.status==='running'&&(job.version||1)<3){job.version=3;await storage.put(jobKey,job);}
 // A fresh complete superset interval can answer any contained interval without
 // refetching OTTO. This applies to orders and SPA reports. Report generation is
 // the slowest part of the dashboard, so switching between 7/30/90 day views
 // should reuse an already completed report whenever possible.
 if((type==='orders'||def.report)&&!cache&&input.force!==true){
  const candidates=[...(await storage.list({prefix:PREFIX+'cache:'+type+':'})).values()].filter(c=>c.complete&&c.schemaVersion===schemaVersion&&c.range?.from<=range.from&&c.range?.to>=range.to&&Date.now()-Date.parse(c.updatedAt)<REUSE_MS).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  if(candidates.length){const covering=candidates[0],rows=(await readRows(storage,covering.desc)).filter(r=>r.date>=range.from&&r.date<=range.to);cache={...covering,range,total:rows.length,desc:await writeRows(storage,crypto.randomUUID(),rows)};await storage.put(cacheKey,cache);await pruneCaches(storage,cacheKey);}
 }
 const api=(path,options={},asText=false)=>ottoFetch(env,storage,path,options,def.scope,asText);
 if(request.method==='POST'){
  const active=job&&job.version===schemaVersion&&job.status==='running'&&Date.now()-Date.parse(job.startedAt)<RECENT_MS;
  const reusable=type==='orders'||def.report;
  const recent=cache&&cache.schemaVersion===schemaVersion&&Date.now()-Date.parse(cache.updatedAt)<(reusable?REUSE_MS:RECENT_MS);
  if(!active&&(!recent||input.force===true)){
   const jobs=await storage.list({prefix:PREFIX+'job:'});
   if([...jobs.values()].filter(j=>j.status==='running'&&Date.now()-Date.parse(j.startedAt)<30*60000).length>=16)fail('too_many_jobs','同步任务较多，请稍后更新。',429);
   for(const part of job?.parts||[])await removeRows(storage,part);
   job={version:schemaVersion,id:crypto.randomUUID(),type,range,status:'running',stage:def.capability?'capability':def.report?'submit':'pages',next:def.report||def.capability?null:initialPath(type,range),pages:0,rowCount:0,parts:[],seen:[],startedAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
   await storage.put(jobKey,job);
  }
 }
 if(job?.status==='running'&&job.version!==schemaVersion){job={...job,status:'error',code:'schema_changed',message:'基础字段已更新，请重新同步以补齐数据。'};await storage.put(jobKey,job);}
 if(job?.status==='running'&&Date.now()>=(job.retryAt||0)&&(!job.checkedAt||Date.now()-job.checkedAt>=(job.stage==='pages'?150:2000))){
  try{
   job.checkedAt=Date.now();
   if(Date.now()-Date.parse(job.startedAt)>30*60000)fail('sync_timeout','同步任务超时，请重新更新。',502);
   if(job.stage==='capability'){
    await checkOttoScope(env,storage,def.scope);
    const rows=[{capability:'退货仓库地址与承运商维护',scope:def.scope,enabled:'已授权',mode:'仅检查权限，未执行新增、更新或删除'}];
    cache={type,range:null,updatedAt:new Date().toISOString(),total:1,complete:true,desc:await writeRows(storage,job.id,rows),source:'OTTO Market API · 权限检查',basis:'当前授权范围（未进行写入操作）'};job.status='complete';job.stage='complete';job.rowCount=1;
   }else if(job.stage==='submit'){
    // Persist the stage first; an ambiguous submission is never blindly retried.
    job.stage='submitting';await storage.put(jobKey,job);
    const data=await api('/v1/spa-reporting/'+def.report+'-performance',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'ICEMEN '+type+' '+range.from+' '+range.to,fromDate:range.from,toDate:range.to,configuration:reportConfig(type)})});
    if(!data?.reportId)fail('report_id_missing','OTTO 未返回报表编号。',502);job.reportId=String(data.reportId);job.stage='report';
   }else if(job.stage==='submitting')fail('report_submission_unknown','报表提交结果未确认，已停止重复提交。请稍后重新更新。',502);
   else if(job.stage==='report'){
    const state=await api('/v1/spa-reporting/'+def.report+'-performance/status?reportId='+encodeURIComponent(job.reportId));
    if(state.status==='FAILED')fail('report_failed','OTTO 报表生成失败，请重新更新。',502);
    if(state.status==='READY'){
     const csv=await api('/v1/spa-reporting/reports/download?reportId='+encodeURIComponent(job.reportId),{headers:{Accept:'text/csv'}},true);
     const rows=normalizeReport(parseCsv(csv));
     if(rows.length>150000)fail('too_many_rows','报表超过 15 万行，请缩小区间。',502);
     const desc=await writeRows(storage,job.id,rows);cache={type,range,updatedAt:new Date().toISOString(),total:rows.length,complete:true,desc,source:'OTTO Market API · '+def.label,basis:'广告事件日期 · Europe/Berlin',currency:'EUR',monetaryUnit:'EUR',rawMonetaryUnit:'EUR_CENT'};
     job.status='complete';job.rowCount=rows.length;job.stage='complete';
    }else if(!['IN_PROGRESS','PENDING'].includes(state.status))fail('report_status_unknown','OTTO 返回未知报表状态，未下载。',502);
   }else if(job.stage==='pages'){
    const deadline=Date.now()+8000;
    for(let batch=0;batch<8&&job.next&&(batch===0||Date.now()<deadline);batch++){
    if(job.pages>=2000||job.seen.includes(job.next))fail('pagination_incomplete','分页过多或重复，请缩小区间。',502);
    if(type==='orders'){const next=new URL(job.next,'https://api.otto.market');next.searchParams.set('limit','256');job.next=next.pathname+next.search;}
    const data=await api(job.next);job.fieldSchema=shape(data);job.retryCount=0;delete job.retryAt;job.message='';
    const raw=listRows(data,type),rows=normalizeBusiness(type,raw);
    if(type==='warehouses')for(let i=0;i<rows.length;i++){
      const id=rows[i].id;if(id){const carriers=await api(def.path+'/'+encodeURIComponent(id)+'/carriers');const list=listRows(carriers,type);rows[i].carrierCount=list.length;rows[i].carriers=list.map(c=>text(get(c,'carrier.name','returnCarrier','carrier','name','carrierName'))).join(', ');}
    }
    const desc=await writeRows(storage,job.id+':'+job.pages,rows);job.parts.push(desc);job.seen.push(job.next);job.pages++;job.rowCount+=rows.length;
    if(job.rowCount>150000)fail('too_many_rows','数据超过 15 万行，请缩小区间。',502);
    job.next=nextPath(data,job.next,def,raw);
    if(!job.next){
     const all=[];for(let start=0;start<job.parts.length;start+=4){const chunks=await Promise.all(job.parts.slice(start,start+4).map(part=>readRows(storage,part)));for(const rows of chunks)for(const row of rows)all.push(row);}
     const identity=['catalog','marketplace','inventory','delivery'].includes(type)?'sku':type==='orders'?'itemId':['receipts','shipments','returnShipments','warehouses','shippingProfiles'].includes(type)?'id':null;
     if(identity){const seen=new Set();for(const row of all){if(!row[identity]||seen.has(row[identity]))fail('duplicate_records','数据分页中存在重复或缺少标识，未发布不完整缓存，请重新更新。',502);seen.add(row[identity]);}}
     // Date filters on snapshot endpoints have no historical meaning; label those explicitly.
     let bounded=all;
     if(type==='orders')bounded=all.filter(r=>r.date>=range.from&&r.date<=range.to);
     if(['shipments','returnShipments','receipts'].includes(type))bounded=all.filter(r=>!r.date||r.date>=range.from&&r.date<=range.to);
     cache={type,range:def.snapshot?null:range,updatedAt:new Date().toISOString(),total:bounded.length,complete:true,desc:await writeRows(storage,job.id,bounded),source:'OTTO Market API · '+def.label,basis:def.snapshot?def.basis||'当前快照（不代表历史日期库存/状态）':def.basis,currency:type==='orders'?'逐行 currency':'API 原值'};
     job.status='complete';job.stage='complete';for(const part of job.parts)await removeRows(storage,part);job.parts=[];
    }
    }
   }
   if(job.status==='complete'){
    cache.schemaVersion=schemaVersion;const old=await storage.get(cacheKey);await storage.put(cacheKey,cache);if(old?.desc?.id!==cache.desc.id)await removeRows(storage,old?.desc);
    await pruneCaches(storage,cacheKey);
   }
  }catch(error){
   if(job.stage==='pages'&&['otto_rate_limited','otto_unreachable','otto_token_expired'].includes(error.code)&&(job.retryCount||0)<4){job.retryCount=(job.retryCount||0)+1;job.retryAt=Date.now()+Math.min(60000,5000*2**(job.retryCount-1));job.message='OTTO 暂时限流或连接中断，已保留读取进度，稍后自动续读。';}
   else{job.status='error';job.code=typeof error.code==='string'?error.code:'otto_sync_error';job.message=error.code?error.message:'同步中断，已保留上次完整数据。';if(job.parts)for(const part of job.parts)await removeRows(storage,part);job.parts=[];}
  }
  job.updatedAt=new Date().toISOString();await storage.put(jobKey,job);
 }
 // 等待新报表生成期间，先把同类型最近一份完整数据回给前端占位，避免整页空白；
 // basis 明确标注这不是当前区间，前端据此提示“继续显示上次完整数据”。
 let fallback=null;
 if(!cache){
  const recent=[...(await storage.list({prefix:PREFIX+'cache:'+type+':'})).values()].filter(c=>c.complete).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))[0];
  if(recent&&recent.desc){const rows=await readRows(storage,recent.desc);fallback={type:recent.type,fallback:true,version:recent.desc.id,schemaVersion:recent.schemaVersion||1,range:recent.range,updatedAt:recent.updatedAt,total:recent.total,complete:recent.complete,source:recent.source,basis:'等待新报表期间显示的上次完整数据（非当前区间）',currency:recent.currency,...(def.report?{monetaryUnit:recent.monetaryUnit,rawMonetaryUnit:recent.rawMonetaryUnit}:{}),rows};}
 }
 return json({type,label:def.label,scope:def.scope,job:publicJob(job),snapshot:cache?{type:cache.type,version:cache.desc.id,schemaVersion:cache.schemaVersion||1,range:cache.range,updatedAt:cache.updatedAt,total:cache.total,complete:cache.complete,source:cache.source,basis:cache.basis,currency:cache.currency,...(def.report?{monetaryUnit:cache.monetaryUnit,rawMonetaryUnit:cache.rawMonetaryUnit}:{}),...(input.knownSnapshot===cache.desc.id?{unchanged:true}:{rows:await readRows(storage,cache.desc)})}:fallback});
}
