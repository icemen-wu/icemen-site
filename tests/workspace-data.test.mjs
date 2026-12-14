import assert from 'node:assert/strict';
import {pbkdf2Sync} from 'node:crypto';
import worker,{AuthState} from '../auth-service/src/index.js';
import {METRICS,defaultRange,numeric,rangeOf,csvCell} from '../auth-service/src/workspace-data.js';
class Storage{
  values=new Map();alarm=null;
  async get(k){return structuredClone(this.values.get(k));}
  async put(k,v){this.values.set(k,structuredClone(v));}
  async delete(k){for(const key of Array.isArray(k)?k:[k])this.values.delete(key);}
  async list({prefix}){return new Map([...this.values].filter(([k])=>k.startsWith(prefix)).map(([k,v])=>[k,structuredClone(v)]));}
  async transaction(fn){const old=structuredClone(this.values);try{return await fn(this);}catch(e){this.values=old;throw e;}}
  async getAlarm(){return this.alarm;}async setAlarm(t){this.alarm=t;}
}
const salt='ab'.repeat(16),password='Fixture-only-password',storage=new Storage(),secrets={INITIAL_PASSWORD_SALT:salt,INITIAL_PASSWORD_HASH:pbkdf2Sync(password,Buffer.from(salt,'hex'),100000,32,'sha256').toString('hex'),ERP_BRIDGE_KEY:'test-only-connector-key'};
let state=new AuthState({storage,blockConcurrencyWhile:fn=>fn()},secrets);
const env={AUTH_STATE:{idFromName:n=>n,get:()=>state}};
async function api(path,body,token){return worker.fetch(new Request('https://api.icemen.bond'+path,{method:body?'POST':'GET',headers:{Origin:'https://icemen.bond','Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})}),env);}
async function ok(path,body,token){const r=await api(path,body,token);assert.equal(r.status,200,await r.clone().text());return r.json();}
const token=(await ok('/api/login',{password})).token,key=secrets.ERP_BRIDGE_KEY;
for(const path of ['/api/analytics?from=2026-12-01&to=2026-12-07','/api/analytics/data?from=2026-12-01&to=2026-12-07&set=daily','/api/analytics/export?from=2026-12-01&to=2026-12-07&set=refunds','/api/workspace/profile']){
  assert.equal((await api(path)).status,401);assert.equal((await api(path,undefined,key)).status,401);
}
assert.equal((await api('/api/analytics/bridge/poll',{},token)).status,401);
assert.equal((await api('/api/analytics/access',{})).status,401);
assert.equal((await api('/api/analytics/access',{},key)).status,401);
const pageToken=(await ok('/api/analytics/access',{},token)).token;
assert.match(pageToken,/^analytics_[a-f0-9]{64}$/);
assert.equal((await ok('/api/analytics/access',{},token)).token,pageToken);
for(const [path,body] of [['/api/workspace/profile'],['/api/cards'],['/api/files'],['/api/github/status'],['/api/session'],['/api/analytics/access',{}],['/api/analytics/bridge/poll',{}],['/api/password',{}]]){
  assert.equal((await api(path,body,pageToken)).status,401,'A page link must not authorize '+path);
}
assert.equal((await api('/api/analytics?from=2026-12-01&to=2026-12-07',undefined,pageToken.slice(0,-1)+(pageToken.endsWith('0')?'1':'0'))).status,401);
assert.equal((await ok('/api/workspace/profile',undefined,token)).profile.revision,0);
assert.equal((await ok('/api/workspace/profile',{baseRevision:0,name:'我的运营工作台',avatar:null},token)).profile.revision,1);
assert.equal((await api('/api/workspace/profile',{baseRevision:0,name:'旧值',avatar:null},token)).status,409);
assert.equal((await api('/api/workspace/profile',{baseRevision:1,name:'',avatar:null},token)).status,400);
assert.equal((await api('/api/workspace/profile',{baseRevision:1,name:'测试',avatar:'data:image/png;base64,AAAA'},token)).status,400);
state=new AuthState({storage,blockConcurrencyWhile:fn=>fn()},secrets);
assert.equal((await ok('/api/workspace/profile',undefined,token)).profile.name,'我的运营工作台');
const from='2026-12-01',to='2026-12-07',range={from,to},suffix='?from='+from+'&to='+to;
assert.equal((await api('/api/analytics/sync',{from:'2026-02-30',to},token)).status,400);
assert.equal((await api('/api/analytics/sync',{from:'2026-01-01',to},token)).status,400);
const job=(await ok('/api/analytics/sync',range,token)).job;
assert.equal((await ok('/api/analytics/sync',range,token)).job.id,job.id);
const lease=(await ok('/api/analytics/bridge/poll',{},key)).job;
assert.equal(lease.id,job.id);assert.equal((await ok('/api/analytics/bridge/poll',{},key)).job,null);
const row=(name,n=10)=>({group_name:name,...Object.fromEntries(METRICS.map(k=>[k,n])),refund_income_gross:-2,profit_gross:-1,advertising_fee_gross:-3});
const set=rows=>({status:'complete',rows,receipt:{complete:true,total:rows.length,summaryRowsRemoved:1}});
const refund={id:'r1',sku:'sku1',apply_time:'2026-12-02 12:00:00',refund_time:'2026-12-08 12:00:00',audit_state_text:'已退款',first_refund_cause:'物流原因',second_refund_cause:'超时',sale_account:'=UNTRUSTED()',ship_country:'DE',order_refund_price_rmb:'123.45'};
const datasets={daily:set([row(from),{...row(to,20),order_count:'***'}]),platforms:set([row('平台 A')]),products:set(Array.from({length:620},(_,i)=>row('SKU '+i,i))),refunds:set([refund,{...refund,id:'r2',audit_state_text:'取消该申请',order_refund_price_rmb:''}])};
assert.equal((await api('/api/analytics/bridge/result',{...lease,datasets:{...datasets,daily:set([row(from),row(from)])}},key)).status,400);
assert.equal((await api('/api/analytics/bridge/result',{...lease,datasets:{...datasets,daily:set([row('2026-11-01')])}},key)).status,400);
assert.equal((await api('/api/analytics/bridge/result',{...lease,datasets:{...datasets,daily:{...datasets.daily,receipt:{complete:true,total:3}}}},key)).status,400);
await ok('/api/analytics/bridge/result',{...lease,datasets},key);
await ok('/api/analytics/bridge/result',{...lease,datasets},key); // Idempotent completion.
const data=await ok('/api/analytics'+suffix,undefined,token);
assert.equal((await ok('/api/analytics'+suffix,undefined,pageToken)).snapshot.id,data.snapshot.id);
assert.equal((await ok('/api/analytics/data'+suffix+'&set=refunds',undefined,pageToken)).total,2);
assert.match(await (await api('/api/analytics/export'+suffix+'&set=refunds',undefined,pageToken)).text(),/退款申请时间/);
assert.equal(data.snapshot.totals.income_gross,30);assert.equal(data.snapshot.totals.order_count,null);assert.equal(data.snapshot.totals.refund_income_gross,-4);
assert.equal(data.snapshot.refundGroups.status.length,2);assert.equal(data.snapshot.refundGroups.cause[0].amount,null);assert.equal(data.snapshot.sets.products.receipt.total,620);assert.equal(data.snapshot.sets.products.chunks,undefined);
assert.equal((await ok('/api/analytics/data'+suffix+'&set=products&page=2&sort=profit_gross&order=asc',undefined,token)).rows.length,50);
assert.equal((await ok('/api/analytics/data'+suffix+'&set=products&all=1',undefined,token)).rows.length,620);
assert.equal((await ok('/api/analytics/data'+suffix+'&set=refunds&sort=audit_state_text&order=desc',undefined,pageToken)).rows[0].audit_state_text,'已退款');
assert.equal((await ok('/api/analytics/data'+suffix+'&set=products&q=SKU%20619',undefined,token)).total,1);
const csv=await (await api('/api/analytics/export'+suffix+'&set=refunds',undefined,token)).text();assert.match(csv,/'=UNTRUSTED/);assert.match(csv,/退款申请时间/);assert.doesNotMatch(csv,/email|client_user_account/);
const exportAll=await (await api('/api/analytics/export'+suffix+'&set=products',undefined,token)).text();assert.equal(exportAll.split('\r\n').length,621);
// An incomplete refresh must never replace a valid snapshot with zeros.
const second=(await ok('/api/analytics/sync',range,token)).job,next=(await ok('/api/analytics/bridge/poll',{},key)).job;assert.equal(next.id,second.id);
assert.equal((await ok('/api/analytics/sync',range,pageToken)).job.id,second.id);
await ok('/api/analytics/bridge/result',{...next,datasets:{daily:{status:'unavailable'}}},key);
const after=await ok('/api/analytics'+suffix,undefined,token);assert.equal(after.snapshot.id,data.snapshot.id);assert.equal(after.job.status,'failed');
// After a date rollover, offline devices can still open the last synchronized range.
const fallback=await ok('/api/analytics?from=2026-12-02&to=2026-12-08',undefined,token);
assert.equal(fallback.snapshot,null);assert.deepEqual(fallback.latestRange,range);
// Long-running ERP reads keep their job while a live heartbeat owns the lease.
const longJob=(await ok('/api/analytics/sync',range,token)).job;
const longLease=(await ok('/api/analytics/bridge/poll',{},key)).job;
const longKey='erp-analytics:job:'+from+'_'+to;
const savedJob=await storage.get(longKey);savedJob.createdAt=Date.now()-40*60000;await storage.put(longKey,savedJob);
await ok('/api/analytics/bridge/heartbeat',longLease,key);
assert.equal((await ok('/api/analytics/sync',range,token)).job.id,longJob.id);
assert.equal((await ok('/api/analytics/bridge/poll',{},key)).job,null);
assert.equal(numeric('1,230.40'),1230.4);assert.equal(numeric('***'),null);assert.equal(numeric(''),null);assert.equal(csvCell(' +FORMULA'),"\"' +FORMULA\"");assert.equal(csvCell(-3),'"-3"');
assert.deepEqual(defaultRange(Date.parse('2026-12-08T04:00:00Z')),{from:'2026-11-28',to:'2026-12-07'});
// Existing broad snapshots answer contained daily/refund queries without ERP I/O.
const sliced=await ok('/api/analytics?from=2026-12-01&to=2026-12-02',undefined,pageToken);
assert.equal(sliced.snapshot.totals.income_gross,10);assert.equal(sliced.snapshot.daily.length,1);
assert.equal(sliced.snapshot.sets.platforms.status,'unavailable');assert.equal(sliced.snapshot.sets.refunds.receipt.total,2);
const smallRange={from:'2026-12-02',to:'2026-12-03'};
await ok('/api/analytics/sync',smallRange,pageToken);let dayJob=(await ok('/api/analytics/bridge/poll',{},key)).job;
assert.deepEqual(dayJob.range,smallRange);
const dailySet=(day,value)=>({daily:set([row(day,value)]),platforms:set([row('平台 A',value)]),products:set([{...row('SKU daily',value),model:'型号甲',category_l1:'一级品类',category_l2:'二级品类',category_l3:'三级品类',brand:'品牌甲',order_count:day.endsWith('02')?null:2}]),refunds:set([{...refund,id:'day-'+day,apply_time:day+' 12:00:00'}])});
assert.equal((await api('/api/analytics/bridge/day',{...dayJob,day:'2026-12-04',datasets:dailySet('2026-12-04',99)},key)).status,400);
// An old exact snapshot must yield to refreshed day caches with category names.
const oldDays=[dailySet(smallRange.from,3),dailySet(smallRange.to,7)],oldProducts=oldDays.map(d=>d.products.rows[0]);
const oldCombined={...oldProducts[0],...Object.fromEntries(METRICS.map(k=>[k,oldProducts.reduce((sum,r)=>sum+Number(r[k]),0)])),category_l1:'旧缓存品类',category_l2:'',category_l3:''};
await ok('/api/analytics/bridge/result',{...dayJob,metadataVersion:2,datasets:{daily:set(oldDays.flatMap(d=>d.daily.rows)),platforms:set([]),products:set([oldCombined]),refunds:set([])}},key);
await ok('/api/analytics/sync',smallRange,pageToken);dayJob=(await ok('/api/analytics/bridge/poll',{},key)).job;
await ok('/api/analytics/bridge/day',{...dayJob,metadataVersion:3,day:smallRange.from,datasets:dailySet(smallRange.from,3)},key);
await ok('/api/analytics/bridge/day',{...dayJob,metadataVersion:3,day:smallRange.to,datasets:dailySet(smallRange.to,7)},key);
const cached=await ok('/api/analytics?from=2026-12-02&to=2026-12-03',undefined,pageToken);
assert.equal(cached.snapshot.cacheMode,'daily');assert.equal(cached.snapshot.totals.income_gross,10);assert.equal(cached.snapshot.platforms[0].income_gross,10);
assert.equal(cached.snapshot.rows,undefined);assert.equal(cached.job.completedDays.length,2);
const cachedProducts=await ok('/api/analytics/data?from=2026-12-02&to=2026-12-03&set=products',undefined,pageToken);
assert.equal(cachedProducts.total,1);assert.equal(cachedProducts.rows[0].income_gross,10);assert.equal(cachedProducts.rows[0].order_count,null);assert.equal(cachedProducts.rows[0].model,'型号甲');assert.equal(cachedProducts.rows[0].brand,'品牌甲');
const single=await ok('/api/analytics?from=2026-12-03&to=2026-12-03',undefined,pageToken);assert.equal(single.snapshot.totals.income_gross,7);assert.equal(single.snapshot.sets.refunds.receipt.total,1);
assert.match(await (await api('/api/analytics/export?from=2026-12-02&to=2026-12-03&set=products',undefined,pageToken)).text(),/SKU daily/);
assert.equal((await api('/api/analytics/bridge/day',{...dayJob,metadataVersion:3,day:smallRange.to,datasets:{daily:{status:'unavailable'}}},key)).status,400);
assert.equal((await ok('/api/analytics?from=2026-12-03&to=2026-12-03',undefined,pageToken)).snapshot.totals.income_gross,7);
// Financial filters use the same predicates for overview, details and CSV.
const financeRange='?from=2026-12-02&to=2026-12-03',filterQuery=filters=>'&filters='+encodeURIComponent(JSON.stringify(filters));
const dateAnalysis=await ok('/api/analytics/data'+financeRange+'&set=product_days&analysis=1',undefined,pageToken);
assert.equal(dateAnalysis.rows.length,2);assert.deepEqual(dateAnalysis.rows.map(r=>r.income_gross),[3,7]);assert.deepEqual(dateAnalysis.rows.map(r=>r.day),['2026-12-02','2026-12-03']);assert.equal(dateAnalysis.rows[0].model,'型号甲');assert.equal(dateAnalysis.rows[0].category_l3,'三级品类');
const platformDates=await ok('/api/analytics/data'+financeRange+'&set=platform_days&analysis=1',undefined,pageToken);assert.equal(platformDates.rows.length,2);assert.equal(platformDates.rows[0].group_name,'平台 A');
assert.equal((await api('/api/analytics/data'+financeRange+'&set=product_days&analysis=1')).status,401);
assert.equal((await api('/api/analytics/data'+financeRange+'&set=product_days',undefined,pageToken)).status,400);
const enrichedRefunds=await ok('/api/analytics/data'+suffix+'&set=refunds&analysis=1',undefined,pageToken);assert.equal(enrichedRefunds.total,2);assert.equal(enrichedRefunds.rows[0].model,'');assert.equal(enrichedRefunds.rows[0].order_refund_price_rmb,123.45);
assert.deepEqual(cached.filterOptions.model,['型号甲']);assert.ok(cached.filterOptions.sku.includes('SKU daily'));
const productFiltered=await ok('/api/analytics'+financeRange+filterQuery({model:['型号甲'],brand:['品牌甲']}),undefined,pageToken);
assert.equal(productFiltered.snapshot.totals.income_gross,10);assert.equal(productFiltered.snapshot.totals.order_count,null);
assert.deepEqual(productFiltered.snapshot.daily.map(r=>r.income_gross),[3,7]);
assert.equal(productFiltered.snapshot.sets.platforms.filterUnsupported,true);assert.equal(productFiltered.snapshot.syncNeeded,false);
assert.equal(productFiltered.snapshot.rows,undefined);assert.equal(productFiltered.snapshot.sets.products.chunks,undefined);
const financeProducts=await ok('/api/analytics/data'+financeRange+'&set=products&all=1'+filterQuery({model:['型号甲'],brand:['品牌甲']}),undefined,pageToken);
assert.equal(financeProducts.total,1);assert.equal(financeProducts.rows[0].income_gross,10);assert.equal(financeProducts.rows[0].category_l1,'一级品类');
const noMatch=await ok('/api/analytics'+financeRange+filterQuery({model:['不存在']}),undefined,pageToken);assert.equal(noMatch.snapshot.totals.income_gross,0);assert.deepEqual(noMatch.snapshot.daily.map(r=>r.income_gross),[0,0]);
assert.equal((await ok('/api/analytics/data'+financeRange+'&set=products'+filterQuery({model:['不存在']}),undefined,pageToken)).total,0);
const platformFiltered=await ok('/api/analytics'+financeRange+filterQuery({platform:['平台 A']}),undefined,pageToken);assert.equal(platformFiltered.snapshot.totals.income_gross,10);assert.equal(platformFiltered.snapshot.sets.products.filterUnsupported,true);assert.equal(platformFiltered.snapshot.refundGroups,null);
const unsupported=await ok('/api/analytics'+financeRange+filterQuery({platform:['平台 A'],model:['型号甲']}),undefined,pageToken);assert.equal(unsupported.snapshot.totals.income_gross,null);assert.match(unsupported.snapshot.totalsMessage,/平台 × SKU/);
assert.equal((await api('/api/analytics/export'+financeRange+'&set=products'+filterQuery({platform:['平台 A']}),undefined,pageToken)).status,409);
const refundFiltered=await ok('/api/analytics'+suffix+filterQuery({audit_state_text:['已退款'],ship_country:['DE']}),undefined,pageToken);assert.equal(refundFiltered.snapshot.refundGroups.cause[0].count,1);assert.equal(refundFiltered.snapshot.totals.income_gross,30);
assert.equal((await ok('/api/analytics/data'+suffix+'&set=refunds'+filterQuery({audit_state_text:['已退款'],ship_country:['DE']}),undefined,pageToken)).total,1);
const financeCsv=await (await api('/api/analytics/export'+suffix+'&set=refunds'+filterQuery({audit_state_text:['已退款']}),undefined,pageToken)).text();assert.equal(financeCsv.split('\r\n').length,2);assert.doesNotMatch(financeCsv,/取消该申请/);
assert.equal((await api('/api/analytics'+financeRange+'&filters=bad',undefined,pageToken)).status,400);
assert.equal((await api('/api/analytics'+financeRange+filterQuery({unknown:['x']}),undefined,pageToken)).status,400);
assert.equal((await api('/api/analytics'+financeRange+filterQuery({model:Array(101).fill('x')}),undefined,pageToken)).status,400);
console.log('Workspace data: protected snapshots, precise finance filters, consistent exports, nulls, unsupported cross dimensions and stale-snapshot preservation passed.');
assert.equal((await api('/api/analytics/bridge/poll',{refreshRange:{from:'bad',to:'bad'}},key)).status,400);
const repairedRange={from:'2026-11-25',to:'2026-11-26'};
assert.equal((await api('/api/analytics/bridge/poll',{refreshRange:repairedRange},pageToken)).status,401);
assert.deepEqual((await ok('/api/analytics/bridge/poll',{refreshRange:repairedRange},key)).job.range,repairedRange);
