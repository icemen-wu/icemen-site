import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeReport,parseCsv,handleOttoAnalysis,berlinDate} from '../auth-service/src/otto-analysis.js';
import '../assets/otto-analysis-core.js';
const C=globalThis.OttoAnalysisCore,P='otto-analysis:v1:';
const day=new Date(Date.parse(berlinDate())-86400000).toISOString().slice(0,10);
function store(){const map=new Map();return {map,get:async k=>structuredClone(map.get(k)),put:async(k,v)=>map.set(k,structuredClone(v)),delete:async k=>map.delete(k),list:async({prefix})=>new Map([...map].filter(([k])=>k.startsWith(prefix)))};}
function seed(storage,type,rows,version=2){const bytes=new TextEncoder().encode(JSON.stringify(rows)),id=type+'-old';storage.map.set(P+'rows:'+id+':0',bytes);storage.map.set(P+'cache:'+type+':'+day+'_'+day,{type,range:{from:day,to:day},schemaVersion:version,updatedAt:'2026-12-01T10:00:00Z',total:rows.length,complete:true,desc:{id,count:1,bytes:bytes.length}});}
const deps={json:Response.json,readJson:r=>r.json(),env:{OTTO_CLIENT_ID:'fixture',OTTO_CLIENT_SECRET:'fixture'}};
const req=(type,extra={})=>new Request('https://fixture/api/otto/analysis?'+new URLSearchParams({type,from:day,to:day,...extra}));

test('official SPA monetary columns use EUR cents; counts and missing values retain their meaning',()=>{
 const rows=normalizeReport(parseCsv('EVENT_DATE_CET;CAMPAIGN_ID;TOTAL_VIEWS;TOTAL_CLICKS;TOTAL_COSTS;TOTAL_SALES;TOTAL_SALES_SELLER;TOTAL_ORDERED_SKUS\n2026-12-13;c1;11499;234;11286;29230;33155;4\n2026-12-13;c2;1;0;0;;;0\n2026-12-13;c3;2;1;"12,5";0;0;0\n'));
 assert.equal(rows[0].cost,112.86);assert.equal(rows[0].sales,292.30);assert.equal(rows[0].brandSales,331.55);assert.equal(rows[0].currency,'EUR');
 assert.equal(rows[0].views,11499);assert.equal(rows[0].clicks,234);assert.equal(rows[0].orderedSkus,4);
 assert.equal(rows[1].cost,0);assert.equal(rows[1].sales,null);assert.equal(rows[1].brandSales,null);assert.equal(rows[2].cost,.125);
 const totals=C.analyze(rows.slice(0,1),[],['cost','sales','views','clicks']).totals;
 assert.equal(totals.cpc,112.86/234);assert.equal(totals.roas,292.3/112.86);assert.equal(totals.acos,112.86/292.3);
 const combined=C.analyze([...rows.slice(0,1),{...rows[0],cost:10,clicks:1,sales:20}],[],['cost','sales','clicks']).totals;
 assert.equal(combined.cpc,122.86/235);
});

test('all three existing advertising caches migrate exactly once without new report submissions',async()=>{
 const original=globalThis.fetch,storage=store();let calls=0;
 globalThis.fetch=async()=>{calls++;throw new Error('must not request OTTO');};
 try{for(const type of ['campaign','keyword','product']){
  seed(storage,type,[{cost:11286,sales:29230,brandSales:33155,clicks:234,views:11499,orderedSkus:4},{cost:0,sales:null,brandSales:null}]);
  const first=await(await handleOttoAnalysis(req(type),{storage},deps)).json();
  assert.equal(first.snapshot.rows[0].cost,112.86);assert.equal(first.snapshot.rows[0].brandSales,331.55);assert.equal(first.snapshot.rows[1].sales,null);
  assert.equal(first.snapshot.schemaVersion,3);assert.equal(first.snapshot.currency,'EUR');assert.equal(first.snapshot.rawMonetaryUnit,'EUR_CENT');
  assert.equal(first.snapshot.updatedAt,'2026-12-01T10:00:00Z');assert(!storage.map.has(P+'rows:'+type+'-old:0'));
  const second=await(await handleOttoAnalysis(req(type),{storage},deps)).json();assert.equal(second.snapshot.rows[0].cost,112.86);assert.equal(second.snapshot.version,first.snapshot.version);
  const known=await(await handleOttoAnalysis(req(type,{knownSnapshot:first.snapshot.version}),{storage},deps)).json();assert.equal(known.snapshot.unchanged,true);assert.equal(known.snapshot.rows,undefined);
 }assert.equal(calls,0);}finally{globalThis.fetch=original;}
});

test('a pending legacy report finishes with correct amounts and no duplicate submission',async()=>{
 const original=globalThis.fetch,storage=store();let submitted=0;
 storage.map.set(P+'job:product:'+day+'_'+day,{version:2,id:'pending',type:'product',range:{from:day,to:day},stage:'report',status:'running',reportId:'existing-report',startedAt:new Date().toISOString(),parts:[]});
 globalThis.fetch=async(url,init)=>{
  if(String(url).endsWith('/v1/token'))return Response.json({access_token:'fixture',scope:'advertising-services',expires_in:1800});
  if(init.method==='POST'){submitted++;throw new Error('must reuse pending report');}
  if(String(url).includes('/status?'))return Response.json({status:'READY'});
  return new Response('EVENT_DATE_CET,SKU,CAMPAIGN_ID,TOTAL_VIEWS,TOTAL_CLICKS,TOTAL_COSTS,TOTAL_SALES,TOTAL_SALES_SELLER\n'+day+',sku,c,100,2,1234,5678,9012\n');
 };
 try{const data=await(await handleOttoAnalysis(req('product'),{storage},deps)).json();assert.equal(data.job.status,'complete');assert.equal(data.snapshot.rows[0].cost,12.34);assert.equal(data.snapshot.rows[0].sales,56.78);assert.equal(data.snapshot.rows[0].brandSales,90.12);assert.equal(data.snapshot.schemaVersion,3);assert.equal(submitted,0);}
 finally{globalThis.fetch=original;}
});

test('corrupt legacy advertising caches fail without publishing fabricated amounts',async()=>{
 const storage=store();seed(storage,'campaign',[{cost:100,sales:200}]);storage.map.delete(P+'rows:campaign-old:0');
 await assert.rejects(handleOttoAnalysis(req('campaign'),{storage},deps),e=>e.code==='cache_incomplete');
 assert.equal(storage.map.get(P+'cache:campaign:'+day+'_'+day).schemaVersion,2);
});
