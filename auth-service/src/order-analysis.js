// Order-level statistics use real instants; calendar days depend on the selected zone.
export const BASES=['pay_time','create_time','ship_time'];
export const ZONES=['Asia/Shanghai','Europe/Berlin'];
export const DIMENSIONS={day:'日期',hour:'小时',weekday:'星期',currency:'原币种',store:'销售账号 / 店铺',platform:'销售平台',source:'订单来源编码',country:'订单国家',seller:'销售人员',department:'销售组 / 部门',category:'产品品类',brand:'品牌',model:'型号',sku:'系统 SKU',channel_sku:'渠道 SKU',sku_country:'SKU × 国家',developer:'产品开发人员',market:'产品市场',grade:'产品等级',order_status:'订单状态',shipping_status:'发货状态',paid:'支付状态'};
export const FILTERS=['store','platform','source','country','seller','department','category','brand','model','sku','channel_sku','developer','market','grade','order_status','shipping_status','paid','currency'];
const itemFields=new Set(['category','brand','model','sku','channel_sku','developer','market','grade']),formatters=new Map();
export function calendarDate(ms,zone){if(!formatters.has(zone))formatters.set(zone,new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}));const p=Object.fromEntries(formatters.get(zone).formatToParts(new Date(ms)).map(p=>[p.type,p.value]));return p.year+'-'+p.month+'-'+p.day;}
export function midnight(date,zone){
  const target=Date.parse(date+'T00:00:00Z');let candidate=target;
  for(let n=0;n<3;n++){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(candidate)).map(p=>[p.type,p.value]));const wall=Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`);candidate+=target-wall;}
  return candidate;
}
export function nextDate(date,n=1){return new Date(Date.parse(date+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);}
export function timeWindow(range,zone){return {start:midnight(range.from,zone),end:midnight(nextDate(range.to),zone)};}
export function chinaDays(range,zone){const w=timeWindow(range,zone),days=[];for(let d=calendarDate(w.start,'Asia/Shanghai'),end=calendarDate(w.end-1,'Asia/Shanghai');d<=end;d=nextDate(d))days.push(d);return days;}
export function erpInstant(value){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)||value.startsWith('0000'))return null;const v=Date.parse(value.replace(' ','T')+'+08:00');return Number.isFinite(v)?v:null;}
const number=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
const round=v=>v===null?null:Math.round((v+Number.EPSILON)*100)/100;
const value=(v)=>v?String(v):'未提供';
function matches(v,selected){return !selected?.length||selected.includes(value(v));}
function selectedItems(order,filters){return order.items.filter(item=>[...itemFields].every(key=>matches(item[key],filters[key])));}
function matchesOrder(order,filters){return FILTERS.filter(key=>!itemFields.has(key)).every(key=>matches(order[key],filters[key])||key==='platform'&&filters[key]?.includes('来源 #'+order.source));}
function addNumber(target,key,v){if(v===null)target[key]=null;else if(target[key]!==null)target[key]+=v;}
function fresh(name,key=name,values={}){return {name,key,values,orders:new Set(),amount:0,itemAmount:0,quantity:0,sku:new Set(),stores:new Set()};}
function add(target,order,items,amount){target.orders.add(order.id);target.stores.add(order.store);addNumber(target,'amount',amount);for(const item of items){addNumber(target,'itemAmount',item.amount);addNumber(target,'quantity',item.quantity);if(item.sku)target.sku.add(item.sku);}}
function finish(group){return {name:group.name,key:group.key,values:group.values,orderCount:group.orders.size,amount:round(group.amount),itemAmount:round(group.itemAmount),quantity:group.quantity,skuCount:group.sku.size,storeCount:group.stores.size};}
export function analyzeOrders(orders,query){
  const {range,zone,basis,filters={},dimension='day'}=query,w=timeWindow(range,zone),scoped=orders.filter(o=>{const instant=erpInstant(o[basis]);return instant!==null&&instant>=w.start&&instant<w.end;});
  const options=Object.fromEntries(FILTERS.map(key=>[key,[...new Set(scoped.flatMap(o=>itemFields.has(key)?o.items.map(item=>value(item[key])):[value(o[key])]))].sort((a,b)=>a.localeCompare(b,'zh-CN'))]));
  const total=fresh('合计'),groups=new Map(),daily=new Map(),detail=[],clockFormatter=new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}),weekdayFormatter=new Intl.DateTimeFormat('zh-CN',{timeZone:zone,weekday:'long'}),hourFormatter=new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',hourCycle:'h23'}),dims=dimension.split('+').flatMap(d=>d==='sku_country'?['sku','country']:[d]),productGrouped=dims.some(d=>itemFields.has(d));
  for(let day=range.from;day<=range.to;day=nextDate(day))daily.set(day,fresh(day));
  for(const order of scoped){
    if(!matchesOrder(order,filters))continue;const items=selectedItems(order,filters);if(!items.length&&[...itemFields].some(key=>filters[key]?.length))continue;
    const stamp=erpInstant(order[basis]),day=calendarDate(stamp,zone);add(total,order,items,order.amount);add(daily.get(day),order,items,order.amount);
    const valuesFor=item=>Object.fromEntries(dims.map(d=>[d,d==='day'?day:d==='hour'?hourFormatter.format(stamp)+':00':d==='weekday'?weekdayFormatter.format(stamp):value(itemFields.has(d)?item[d]:order[d])]));
    const groupItems=new Map();for(const item of productGrouped?items:[{}]){const values=valuesFor(item),key=JSON.stringify(values);if(!groupItems.has(key))groupItems.set(key,{values,items:[]});groupItems.get(key).items.push(item);}
    for(const [key,part]of groupItems){if(!groups.has(key))groups.set(key,{...fresh(Object.values(part.values).join(' / '),key,part.values),days:new Map()});const list=productGrouped?part.items:items;let amount=order.amount;if(productGrouped){amount=0;for(const item of list)amount=amount===null||item.amount===null?null:amount+item.amount;}const group=groups.get(key);add(group,order,list,amount);if(query.matrix){if(!group.days.has(day))group.days.set(day,fresh(day));add(group.days.get(day),order,list,amount);}}
    for(const [index,item]of (items.length?items:[{}]).entries())detail.push({id:order.id,time:order[basis],localTime:day+' '+clockFormatter.format(stamp),timezone:zone,instant:new Date(stamp).toISOString(),day,store:order.store,platform:order.platform,country:order.country,seller:order.seller,department:order.department,order_status:order.order_status,shipping_status:order.shipping_status,paid:order.paid,orderAmount:index===0?order.amount:null,currency:order.currency,originalAmount:index===0?order.originalAmount:null,...item});
  }
  const totals=finish(total),days=Object.fromEntries([...daily].map(([day,row])=>[day,finish(row)]));
  return {totals:{...totals,averageOrderAmount:totals.orderCount&&totals.amount!==null?round(totals.amount/totals.orderCount):null,dailyOrderAverage:totals.orderCount/daily.size,dailySalesAverage:totals.amount===null?null:round(totals.amount/daily.size)},options,trend:Object.values(days),groups:[...groups.values()].map(finish),...(query.matrix?{matrix:{dates:[...daily.keys()],rows:[...groups.values()].map(g=>({key:g.key,name:g.name,total:finish(g),days:Object.fromEntries([...g.days].map(([day,v])=>[day,finish(v)]))}))}}:{}),detail};
}
export function normalizeOrders(payload,day,basis,fail){
  if(payload?.status!=='complete'||payload.receipt?.complete!==true||!Array.isArray(payload.rows)||payload.rows.length>20000||payload.receipt.total!==payload.rows.length)fail(400,'incomplete_orders','订单明细未通过完整性校验。');
  const seen=new Set(),s=(v,n=100)=>typeof v==='string'?v.slice(0,n):'',numeric=v=>number(v);
  return payload.rows.map(row=>{
    const out={id:s(row.id)};if(!out.id||seen.has(out.id))fail(400,'duplicate_orders','订单标识缺失或重复。');seen.add(out.id);
    for(const key of BASES)out[key]=s(row[key],19);
    if(erpInstant(out[basis])===null||out[basis].slice(0,10)!==day)fail(400,'wrong_order_scope','订单时间不在同步日期内。');
    for(const key of ['store','platform','source','country','seller','department','order_status','shipping_status','paid','currency'])out[key]=s(row[key]);
    out.source=s(row.source)||(/^来源 #(.+)$/.exec(out.platform)?.[1]||'');
    out.amount=numeric(row.amount);out.originalAmount=numeric(row.originalAmount);
    if(!Array.isArray(row.items)||row.items.length>200)fail(400,'invalid_order_items','订单商品明细无效。');
    out.items=row.items.map(item=>({...Object.fromEntries(['sku','channel_sku','category','category_l1','category_l2','category_l3','brand','model','developer','market','grade'].map(key=>[key,s(item[key])])),name:s(item.name,180),quantity:numeric(item.quantity),amount:numeric(item.amount)}));
    return out;
  });
}
