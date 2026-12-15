import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseCsv,normalizeReport,normalizeBusiness,berlinStart,reportConfig,handleOttoAnalysis} from '../auth-service/src/otto-analysis.js';
import '../assets/otto-analysis-core.js';
const C=globalThis.OttoAnalysisCore;

test('CSV accepts quotes, escaped delimiters, CRLF and preserves missing metrics',()=>{
 const csv='\ufeffKEYWORD,SEARCHTERM,TOTAL_VIEWS,TOTAL_CLICKS,TOTAL_COSTS,TOTAL_SALES\r\n"a,b","say ""hello""",100,3,2.5,\r\n';
 const rows=normalizeReport(parseCsv(csv));assert.equal(rows[0].keyword,'a,b');assert.equal(rows[0].searchTerm,'say "hello"');assert.equal(rows[0].cost,2.5);assert.equal(rows[0].sales,null);
 assert.throws(()=>parseCsv('a,b\n"unfinished'),e=>e.code==='invalid_csv');assert.throws(()=>normalizeReport([{TOTAL_VIEWS:'2'}]),e=>e.code==='report_columns_missing');
});
test('report configs group daily search terms including automatic campaigns without invalid grouping',()=>{
 const c=reportConfig('keyword');assert(c.columns.includes('CAMPAIGN_TYPE'));assert(c.groupBy.includes('SEARCHTERM'));assert(c.groupBy.includes('EVENT_DATE_CET'));assert(!c.groupBy.includes('CAMPAIGN_TYPE'));assert(!c.groupBy.includes('CAMPAIGN_ID'));
});
test('German midnight follows winter and summer offsets',()=>{
 assert.equal(berlinStart('2026-12-07'),'2026-12-06T23:00:00.000Z');assert.equal(berlinStart('2026-07-01'),'2026-06-30T22:00:00.000Z');
 assert.equal(Date.parse(berlinStart('2026-03-30'))-Date.parse(berlinStart('2026-03-29')),23*3600000);
});
test('orders retain the requested base fields and customer display name without address or contact details',()=>{
 const source=[{salesOrderId:'internal-order',orderNumber:'cbn429szr2',lastModifiedDate:'2026-12-08T12:00:00Z',orderDate:'2026-12-07T23:30:00Z',invoiceAddress:{firstName:'Test',lastName:'Customer',street:'PRIVATE',email:'PRIVATE',phoneNumber:'PRIVATE'},deliveryAddress:{firstName:'PRIVATE',street:'PRIVATE',countryCode:'DEU'},payment:{paymentMethod:'INVOICE'},positionItems:[{positionItemId:'item',fulfillmentStatus:'SENT',product:{sku:'sku',ean:'0012345678901',articleNumber:'S000003AXQU',vatRate:19,dimensions:[{displayName:'Farbe',type:'color',value:'schwarz'},{type:'size',value:'L'}]},itemValueGrossPrice:{amount:100,currency:'EUR'},itemValueReducedGrossPrice:{amount:90,currency:'EUR'}}]}];
 const rows=normalizeBusiness('orders',source);assert.equal(rows[0].quantity,1);assert.equal(rows[0].sales,90);assert.equal(rows[0].date,'2026-12-08');assert(!JSON.stringify(rows).includes('PRIVATE'));
 assert.equal(rows[0].orderId,'internal-order');assert.equal(rows[0].orderNumber,'cbn429szr2');assert.equal(rows[0].customerName,'Test Customer');assert.equal(rows[0].updatedAt,source[0].lastModifiedDate);assert.equal(rows[0].ean,'0012345678901');assert.equal(rows[0].ottoItemNumber,'S000003AXQU');assert.equal(rows[0].dimensions,'Farbe: schwarz · size: L');assert.equal(rows[0].vat,.19);
 assert.equal(normalizeBusiness('orders',[{salesOrderId:'internal-only',positionItems:[{positionItemId:'i',product:{sku:'sku'}}]}])[0].orderNumber,'');
});
test('receipts and price reductions retain separate financial amounts without repeating item totals',()=>{
 const receipts=normalizeBusiness('receipts',[{receiptNumber:'r',amountDue:{amount:119,currency:'EUR'},totals:[{gross:{amount:119},net:{amount:100},tax:{amount:19}}]}]);
 assert.equal(receipts[0].amount,119);assert.equal(receipts[0].netAmount,100);assert.equal(receipts[0].taxAmount,19);
 const changes=normalizeBusiness('reductions',[{positionItemId:'i',totalPriceReduction:{amount:30},priceReductions:[{priceReduction:{amount:10}},{priceReduction:{amount:20}}]}]);assert.equal(C.sum(changes,'amount'),30);
});
test('grouped rates use total numerators, order counts deduplicate, and missing values stay missing',()=>{
 const rows=[{sku:'A',orderId:'1',views:100,clicks:10,cost:5,sales:10,quantity:1},{sku:'A',orderId:'1',views:900,clicks:9,cost:15,sales:50,quantity:1}];
 const group=C.aggregate(rows,['sku'],['views','clicks','cost','sales','quantity'])[0];assert.equal(group.ctr,19/1000);assert.equal(group.cpc,20/19);assert.equal(group.roas,3);assert.equal(group.orderCount,1);
 assert.equal(C.sum([{cost:1},{cost:null}],'cost'),null);assert.equal(C.ratio(0,0),null);
 const selected=C.filterRows(rows,{sku:['A']});assert.equal(selected.length,2);assert.equal(C.filterMetrics([group],{cost:{min:21,max:''}}).length,0);
});
test('matrix only zeros absent combinations, downloads guard spreadsheet formulas',()=>{
 const rows=[{date:'2026-12-01',sku:'A',sales:null},{date:'2026-12-02',sku:'B',sales:2}];const matrix=C.matrix(rows,['sku'],'sales');assert.equal(matrix.rows[0]['2026-12-01'],null);assert.equal(matrix.rows[0]['2026-12-02'],0);
 assert(C.csv([{name:'=DANGEROUS()',sales:1}],[{key:'name',label:'名称'},{key:'sales',label:'金额'}]).includes("'=DANGEROUS()"));
 const rates=C.matrix([{date:'2026-12-01',sku:'A',views:100,clicks:10},{date:'2026-12-01',sku:'A',views:900,clicks:9},{date:'2026-12-02',sku:'B',views:100,clicks:1}],['sku'],'ctr','date',['views','clicks']);assert.equal(rates.rows[0]['2026-12-01'],19/1000);assert.equal(rates.rows[0]['2026-12-02'],null);
 assert.equal(C.matrix([{date:'2026-12-01',a:'a × b',b:'c',sales:1},{date:'2026-12-01',a:'a',b:'b × c',sales:2}],['a','b'],'sales').rows.length,2);
});
test('stock coverage uses grouped demand rather than summing coverage days',()=>{
 const rows=[{brand:'A',quantity:10,demandQuantity:7,periodDays:7},{brand:'A',quantity:20,demandQuantity:14,periodDays:7}];
 const group=C.aggregate(rows,['brand'],['quantity','demandQuantity'])[0];assert.equal(group.dailyDemand,3);assert.equal(group.coverageDays,10);
 assert.equal(C.rates({quantity:10,demandQuantity:0,periodDays:7}).coverageDays,null);
 assert.equal(C.aggregate([{x:'a'},{x:'a'}],['x'],['records'])[0].records,2);
});

test('metric filters retain original rows for global deduplication, weighted summary and matrix',()=>{
 const rows=[{sku:'A',orderId:'1',quantity:1,views:100,clicks:10,cost:5,sales:10,currency:'EUR',date:'2026-12-01'},{sku:'B',orderId:'1',quantity:1,views:900,clicks:9,cost:15,sales:50,currency:'EUR',date:'2026-12-01'},{sku:'C',orderId:'2',quantity:1,views:1,clicks:1,cost:1,sales:1,currency:'EUR',date:'2026-12-02'}];
 const a=C.analyze(rows,['sku'],['quantity','views','clicks','cost','sales'],{cost:{min:5,max:''}});
 assert.equal(a.rows.length,2);assert.equal(a.groups.length,2);assert.equal(a.totals.orderCount,1);assert.equal(a.totals.ctr,19/1000);assert.equal(a.totals.cpc,20/19);assert.equal(a.groups[0].costShare,.25);
 assert.deepEqual(C.matrix(a.rows,['sku'],'sales').dates,['2026-12-01']);
 const detail=C.analyze(rows,[],['quantity','sales'],{sales:{min:20,max:''}});assert.equal(detail.rows[0],rows[1]);assert.equal(detail.totals.sales,50);assert.equal(detail.groups[0].records,1);
 const empty=C.analyze(rows,['sku'],['sales'],{sales:{min:100,max:''}});assert.equal(empty.totals.sales,0);assert.equal(empty.totals.orderCount,0);assert.equal(empty.totals.ctr,null);
});

test('summary does not combine mixed or unspecified currencies and preserves missing amounts',()=>{
 const mixed=C.analyze([{sku:'a',currency:'EUR',sales:10},{sku:'b',currency:'USD',sales:20}],['sku','currency'],['sales']);assert.equal(mixed.totals.sales,null);assert.equal(mixed.groups[0].sales,10);
 assert.equal(C.analyze([{currency:'EUR',amount:1},{currency:'',amount:2}],[],['amount']).totals.amount,null);
 assert.equal(C.analyze([{currency:'EUR',amount:1},{currency:'EUR',amount:null}],[],['amount']).totals.amount,null);
});

test('date picker bounds use German yesterday and exactly 90 days across DST and month boundaries',()=>{
 const now=new Date('2026-12-14T01:00:00Z');assert.deepEqual(C.availableRange(now),{today:'2026-12-14',min:'2026-09-15',max:'2026-12-13'});
 assert(C.validRange({from:'2026-09-15',to:'2026-12-13'},now));assert(!C.validRange({from:'2026-09-14',to:'2026-12-13'},now));assert(!C.validRange({from:'2026-12-01',to:'2026-12-14'},now));assert(!C.validRange({from:'2026-12-12',to:'2026-12-01'},now));
 assert.equal(C.availableRange(new Date('2026-12-14T00:30:00+08:00')).max,'2026-12-12');assert.equal(C.availableRange(new Date('2026-03-30T00:30:00Z')).max,'2026-03-29');
});
test('invalid sources and future dates are rejected before requesting external services',async()=>{
 const map=new Map(),storage={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v),list:async()=>new Map()},deps={json:Response.json,env:{},readJson:r=>r.json()};
 await assert.rejects(handleOttoAnalysis(new Request('https://x/api/otto/analysis?type=unknown'),{storage},deps),e=>e.code==='invalid_source');
 await assert.rejects(handleOttoAnalysis(new Request('https://x/api/otto/analysis?type=orders&from=2099-01-01&to=2099-01-02'),{storage},deps),e=>e.code==='invalid_range');
});

test('order schema upgrades replace recent old caches without resetting other business sources',async()=>{
 const original=globalThis.fetch,map=new Map(),prefix='otto-analysis:v1:',to=C.availableRange().max,key='orders:'+to+'_'+to,oldBytes=new TextEncoder().encode(JSON.stringify([{orderId:'internal',itemId:'old'}]));
 map.set(prefix+'rows:old:0',oldBytes);map.set(prefix+'cache:'+key,{type:'orders',range:{from:to,to},schemaVersion:2,updatedAt:new Date().toISOString(),total:1,complete:true,desc:{id:'old',count:1,bytes:oldBytes.length}});map.set(prefix+'cache:catalog:current',{type:'catalog',schemaVersion:2,updatedAt:new Date().toISOString()});
 const storage={get:async k=>structuredClone(map.get(k)),put:async(k,v)=>map.set(k,structuredClone(v)),delete:async k=>map.delete(k),list:async({prefix})=>new Map([...map].filter(([k])=>k.startsWith(prefix)))};
 globalThis.fetch=async url=>String(url).endsWith('/v1/token')?Response.json({access_token:'private',expires_in:1800,scope:'orders'}):Response.json({resources:[{salesOrderId:'internal',orderNumber:'cbn429szr2',orderDate:to+'T12:00:00Z',positionItems:[{positionItemId:'new',product:{sku:'sku'},itemValueGrossPrice:{amount:10,currency:'EUR'}}]}],links:[]});
 try{const req=new Request('https://x/api/otto/analysis',{method:'POST',body:JSON.stringify({type:'orders',from:to,to})});const data=await(await handleOttoAnalysis(req,{storage},{readJson:r=>r.json(),json:Response.json,env:{OTTO_CLIENT_ID:'id',OTTO_CLIENT_SECRET:'secret'}})).json();assert.equal(data.snapshot.schemaVersion,3);assert.equal(data.snapshot.rows[0].orderNumber,'cbn429szr2');assert(!map.has(prefix+'rows:old:0'));assert.equal(map.get(prefix+'cache:catalog:current').schemaVersion,2);}
 finally{globalThis.fetch=original;}
});

test('report sync submits once, waits for READY, then publishes a complete chunked cache',async()=>{
 const original=globalThis.fetch,map=new Map();let submitted=0;
 const storage={get:async k=>structuredClone(map.get(k)),put:async(k,v)=>map.set(k,structuredClone(v)),delete:async k=>map.delete(k),list:async({prefix})=>new Map([...map].filter(([k])=>k.startsWith(prefix)))};
 const deps={json:Response.json,env:{OTTO_CLIENT_ID:'id',OTTO_CLIENT_SECRET:'private'},readJson:r=>r.json()};
 globalThis.fetch=async(url,init)=>{
  if(String(url).endsWith('/v1/token'))return Response.json({access_token:'private-token',expires_in:1800,scope:'advertising-services'});
  if(init.method==='POST'){submitted++;return Response.json({reportId:'report-1',status:'IN_PROGRESS'},{status:202});}
  if(String(url).includes('/status?'))return Response.json({status:'READY'});
  return new Response('EVENT_DATE_CET,CAMPAIGN_ID,KEYWORD,SEARCHTERM,MATCH_TYPE,CAMPAIGN_TYPE,TOTAL_VIEWS,TOTAL_CLICKS,TOTAL_COSTS,TOTAL_SALES,TOTAL_ORDERED_SKUS\n2026-12-07,campaign,,search,,AUTOMATIC,10,2,1,3,1\n');
 };
 try{
  const to=new Date(Date.now()-86400000).toISOString().slice(0,10),input={type:'keyword',from:to,to};
  const req=()=>new Request('https://api.icemen.bond/api/otto/analysis',{method:'POST',body:JSON.stringify(input)});
  const first=await(await handleOttoAnalysis(req(),{storage},deps)).json();assert.equal(first.job.status,'running');
  await handleOttoAnalysis(req(),{storage},deps);assert.equal(submitted,1);
  for(const [k,v]of map)if(k.includes('job:'))map.set(k,{...v,checkedAt:0});
  const complete=await(await handleOttoAnalysis(new Request('https://api.icemen.bond/api/otto/analysis?'+new URLSearchParams(input)),{storage},deps)).json();
  assert.equal(complete.snapshot.complete,true);assert.equal(complete.snapshot.total,1);assert.equal(complete.snapshot.rows[0].searchTerm,'search');assert.equal(submitted,1);assert(!JSON.stringify(complete).includes('private'));
 }finally{globalThis.fetch=original;}
});
