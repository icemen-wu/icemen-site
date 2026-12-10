import assert from 'node:assert/strict';
import {pbkdf2Sync} from 'node:crypto';
import worker,{AuthState} from '../auth-service/src/index.js';
class Storage{values=new Map();async get(k){return structuredClone(this.values.get(k));}async put(k,v){this.values.set(k,structuredClone(v));}async delete(k){this.values.delete(k);}async list({prefix}){return new Map([...this.values].filter(([k])=>k.startsWith(prefix)).map(([k,v])=>[k,structuredClone(v)]));}async getAlarm(){return null;}async setAlarm(){}async transaction(fn){return fn(this);}}
const storage=new Storage(),salt='ab'.repeat(16),password='Fixture-only',key='fixture-orders-bridge',state=new AuthState({storage,blockConcurrencyWhile:fn=>fn()},{ERP_BRIDGE_KEY:key,INITIAL_PASSWORD_SALT:salt,INITIAL_PASSWORD_HASH:pbkdf2Sync(password,Buffer.from(salt,'hex'),100000,32,'sha256').toString('hex')}),env={AUTH_STATE:{idFromName:n=>n,get:()=>state}};
async function api(path,body,token){return worker.fetch(new Request('https://api.icemen.bond'+path,{method:body?'POST':'GET',headers:{Origin:'https://icemen.bond','Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})}),env);}
async function ok(path,body,token){const r=await api(path,body,token);assert.equal(r.status,200,await r.clone().text());return r.json();}
const session=(await ok('/api/login',{password})).token,page=(await ok('/api/analytics/access',{},session)).token;
assert.equal((await api('/api/analytics/orders?from=2026-12-08&to=2026-12-08')).status,401);
assert.equal((await api('/api/analytics/orders/export?from=2026-12-08&to=2026-12-08')).status,401);
assert.equal((await api('/api/analytics/bridge/orders-day',{},page)).status,401);
assert.equal((await api('/api/analytics/orders?from=2026-12-08&to=2026-12-08&zone=UTC',undefined,page)).status,400);
const query='?from=2026-12-08&to=2026-12-08&zone=Europe%2FBerlin&basis=pay_time&dimension=store%2Bchannel_sku';
assert.equal((await ok('/api/analytics/orders'+query,undefined,page)).ready,false);
await ok('/api/analytics/orders/sync',{from:'2026-12-08',to:'2026-12-08',zone:'Europe/Berlin',force:true},page);
const job=(await ok('/api/analytics/bridge/poll',{},key)).job;assert.equal(job.kind,'orders');assert.equal(job.force,true);assert.deepEqual(job.range,{from:'2026-12-08',to:'2026-12-09'});
const make=(day,basis,n)=>({id:day,pay_time:day+' 07:30:00',create_time:day+' 07:30:00',ship_time:day+' 07:30:00',store:'甲',platform:'来源 #90',country:'DE',seller:'甲',department:'组',paid:'1',order_status:'0',shipping_status:'2',amount:n,originalAmount:n,currency:'RMB',items:[{sku:'sku',channel_sku:'channel',name:'测试商品',model:'M',brand:'B',category:'C',quantity:1,amount:n}]});
for(const day of ['2026-12-08','2026-12-09'])for(const basis of ['pay_time','create_time','ship_time']){const rows=[make(day,basis,100)];await ok('/api/analytics/bridge/orders-day',{...job,day,basis,orders:{status:'complete',rows,receipt:{complete:true,total:1}}},key);}
await ok('/api/analytics/bridge/orders-result',job,key);
const r=await ok('/api/analytics/orders'+query,undefined,page);assert.equal(r.ready,true);assert.equal(r.totals.orderCount,1);assert.equal(r.totals.amount,100);assert.equal(r.groups[0].values.channel_sku,'channel');assert.equal(r.job.status,'complete');
const csv=await (await api('/api/analytics/orders/export'+query+'&kind=details',undefined,page)).text();assert.match(csv,/渠道SKU/);assert.match(csv,/channel/);assert.equal(csv.split('\r\n').length,2);
assert.equal((await ok('/api/analytics/orders'+query+'&channel_sku=absent',undefined,page)).totals.orderCount,0);
assert.equal((await api('/api/analytics/orders'+query.replace('store%2Bchannel_sku','unknown'),undefined,page)).status,400);
const matrixResult=await ok('/api/analytics/orders'+query+'&matrix=1',undefined,page);
assert.deepEqual(matrixResult.matrix.dates,['2026-12-08']);assert.equal(matrixResult.matrix.rows[0].days['2026-12-08'].amount,100);
const matrixCSV=await (await api('/api/analytics/orders/export'+query+'&kind=matrix&matrixMetric=quantity',undefined,page)).text();
assert.match(matrixCSV,/2026-12-08/);assert.match(matrixCSV,/区间合计/);assert.equal(matrixCSV.split('\r\n').length,2);
await ok('/api/analytics/orders/sync',{from:'2026-12-08',to:'2026-12-08',zone:'Europe/Berlin',force:true},page);
const job2=(await ok('/api/analytics/bridge/poll',{},key)).job;
const many=Array.from({length:83},(_,i)=>({...make('2026-12-08','pay_time',i),id:'row-'+i,store:'店铺 '+String(i).padStart(3,'0')}));
await ok('/api/analytics/bridge/orders-day',{...job2,day:'2026-12-08',basis:'pay_time',orders:{status:'complete',rows:many,receipt:{complete:true,total:many.length}}},key);
const allQuery=query.replace('store%2Bchannel_sku','store');
assert.equal((await ok('/api/analytics/orders'+allQuery,undefined,page)).groups.length,50);
const all=await ok('/api/analytics/orders'+allQuery+'&all=1&metric=name&order=asc',undefined,page);
assert.equal(all.groups.length,83);assert.equal(all.groups[0].name,'店铺 000');assert.equal(all.groups.at(-1).name,'店铺 082');
console.log('Protected order endpoints, missing coverage, adjacent China day for Berlin, three bases, bridge scope, cross dimensions and CSV verified.');
