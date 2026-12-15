import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../assets/otto-analysis-core.js';
import '../assets/otto-overview.js';
const O=globalThis.OttoOverview,range={from:'2026-12-01',to:'2026-12-07'},now=new Date('2026-12-15T10:00:00Z');
const snapshot=(rows,type='campaign',extra={})=>({snapshot:{complete:true,rows,range:type==='inventory'?null:range,updatedAt:now.toISOString(),...extra}});
const ad=(cost,sales,id='c1')=>({campaignId:id,cost,sales,views:1000,clicks:20});
const order=(sku,status='SENT',quantity=1,extra={})=>({sku,status,quantity,sales:20,currency:'EUR',orderId:'o1',...extra});
const run=(sources,options={})=>O.analyze(sources,range,options,now),find=(r,id)=>r.items.find(x=>x.id===id);

test('ACOS uses period sums and waste requires zero sales across the entire campaign',()=>{
 const r=run({campaign:snapshot([ad(35,50),ad(20,0),ad(30,0,'c2')])});
 assert.match(find(r,'ad-acos').evidence,/170.0%/);
 assert.match(find(r,'ad-waste').evidence,/1 个活动/);assert.match(find(r,'ad-waste').evidence,/€30/);
 assert.doesNotMatch(find(r,'ad-waste').evidence,/c1/);
 assert.equal(find(run({campaign:snapshot([ad(10,200),ad(30,0)])}),'ad-waste'),undefined);
});
test('zero sales and missing money never imply normal ad efficiency',()=>{
 assert.equal(find(run({campaign:snapshot([ad(40,0)])}),'ad-no-sales').level,'high');
 const r=run({campaign:snapshot([ad(40,50),ad(10,null)])});
 assert(find(r,'ad-missing'));assert(!find(r,'ad-acos'));assert(!find(r,'ad-no-sales'));
});
test('missing, partial, empty and wrong-range snapshots produce data guidance',()=>{
 for(const source of [undefined,snapshot([], 'campaign',{complete:false}),snapshot([ad(20,40)],'campaign',{range:{from:'2026-11-01',to:'2026-11-07'}})]){
  const r=run({campaign:source});assert(find(r,'missing-campaign'));assert.match(r.lead,/补齐数据/);assert(!find(r,'ad-acos'));
 }
 const r=run({campaign:snapshot([]),orders:snapshot([],'orders'),inventory:snapshot([],'inventory')});
 assert(find(r,'ads-empty'));assert(find(r,'orders-empty'));assert(find(r,'stock-empty'));assert.doesNotMatch(r.items.map(x=>x.title).join(''),/库存充足|表现正常/);
});
test('cancellations count item records without pretending to be an order cancellation rate',()=>{
 const r=run({orders:snapshot([order('a'),order('b','CANCELLED_BY_PARTNER'),order('c','CANCELLATION_REQUESTED')],'orders')});
 assert.equal(r.orderSummary.orderCount,1);assert.match(find(r,'orders-cancel').evidence,/已取消 1 件（占全部商品记录 33.3%）/);
 assert.match(find(r,'orders-cancel').action,/不能当作订单取消率/);
});
test('mixed and unknown currency amounts are withheld while a single known currency is retained',()=>{
 for(const currencies of [['EUR','USD'],['',''],['EUR','']]){
  const r=run({orders:snapshot(currencies.map(currency=>order('a','SENT',1,{currency})),'orders')});assert.equal(r.orderSummary.sales,null);assert(find(r,'orders-currency'));
 }
 const r=run({orders:snapshot([order('a','SENT',1,{currency:'USD'})],'orders')});assert.equal(r.orderSummary.currency,'USD');assert.equal(r.orderSummary.sales,20);
});
test('inventory priority matches demand, excludes cancellations and preserves unknown quantities',()=>{
 const r=run({orders:snapshot([order('active'),order('cancelled','CANCELLED_BY_MARKETPLACE'),order('low','SENT',14)],'orders'),inventory:snapshot([{sku:'active',quantity:0},{sku:'dormant',quantity:0},{sku:'cancelled',quantity:0},{sku:'unknown',quantity:null},{sku:'low',quantity:4}],'inventory')});
 const issue=find(r,'stock-demand-zero');assert.match(issue.evidence,/1 个 SKU/);assert.match(issue.evidence,/active/);assert.doesNotMatch(issue.evidence,/dormant|cancelled|unknown/);
 assert.match(find(r,'stock-summary').evidence,/已知零库存 3 个/);assert.match(find(r,'stock-coverage').evidence,/约 2 天/);assert(find(r,'stock-missing'));
});
test('stale and failed sources retain complete data with explicit warnings',()=>{
 const r=run({campaign:{...snapshot([ad(80,100)]),job:{status:'error',message:'同步失败'}},inventory:snapshot([{sku:'a',quantity:1}],'inventory',{updatedAt:'2026-12-13T10:00:00Z'})});
 assert(find(r,'ad-acos'));assert(find(r,'refresh-campaign'));assert(find(r,'freshness-inventory'));assert.equal(r.meta[0].failed,true);
 assert(find(run({campaign:snapshot([ad(20,40)],'campaign',{updatedAt:'bad'})}),'freshness-campaign'));
 assert(find(run({campaign:{...snapshot([ad(20,40)]),job:{status:'running'}}}),'refresh-campaign'));
});
test('reference changes and new snapshots update conclusions',()=>{
 const sources={campaign:snapshot([ad(40,50)])};assert.equal(find(run(sources),'ad-acos').level,'high');assert.equal(find(run(sources,{acos:90}),'ad-acos').level,'info');
 assert(!find(run({campaign:snapshot([ad(10,100)])}),'ad-waste'));
 assert.equal(O.settings({acos:-1}).acos,40);assert.equal(O.settings(null).acos,40);
});
test('overdue dates use Germany calendar and invalid date strings do not throw',()=>{
 const r=run({orders:snapshot([order('a','PROCESSABLE',1,{expectedDelivery:'2026-12-14'}),order('b','PROCESSABLE',1,{expectedDelivery:'2026-99-99'})],'orders')});assert.match(find(r,'orders-overdue').evidence,/1 件/);
});
