import assert from 'node:assert/strict';
import {analyzeOrders,timeWindow,chinaDays,normalizeOrders} from '../auth-service/src/order-analysis.js';
const winter=timeWindow({from:'2026-12-08',to:'2026-12-08'},'Europe/Berlin');
assert.equal(new Date(winter.start).toISOString(),'2026-12-07T23:00:00.000Z');
assert.equal(new Date(winter.end).toISOString(),'2026-12-08T23:00:00.000Z');
assert.deepEqual(chinaDays({from:'2026-12-08',to:'2026-12-08'},'Europe/Berlin'),['2026-12-08','2026-12-09']);
for(const [day,hours]of [['2026-03-29',23],['2026-10-25',25],['2026-07-09',24]]){const w=timeWindow({from:day,to:day},'Europe/Berlin');assert.equal((w.end-w.start)/3600000,hours);}
const item=(sku,channel,amount,quantity=1)=>({sku,channel_sku:channel,amount,quantity,model:'M1',brand:'品牌甲',category:'滑板车',market:'DE',grade:'B',developer:'开发甲'});
const row=(id,time,items,amount=100)=>({id,pay_time:time,create_time:time,ship_time:time,amount,originalAmount:amount/7,currency:'EUR',store:'店铺甲',platform:'来源 #90',country:'DE',seller:'甲',department:'OTTO组',order_status:'0',shipping_status:'2',paid:'1',items});
const rows=[row('a','2026-12-08 06:59:59',[item('A','CH-A',50),item('B','CH-B',50)]),row('b','2026-12-08 07:00:00',[item('A','CH-A',40,2),item('B','CH-B',60)]),row('c','2026-12-09 06:59:59',[item('A','CH-A',null)],null),row('d','2026-12-09 07:00:00',[item('A','CH-A',20)])];
const query={range:{from:'2026-12-08',to:'2026-12-08'},zone:'Europe/Berlin',basis:'pay_time',dimension:'store+channel_sku',filters:{}};
let result=analyzeOrders(rows,query);assert.equal(result.totals.orderCount,2);assert.equal(result.totals.quantity,4);assert.equal(result.totals.amount,null);assert.equal(result.groups.length,2);assert.equal(result.groups.find(g=>g.values.channel_sku==='CH-A').orderCount,2);
result=analyzeOrders(rows,{...query,filters:{channel_sku:['CH-B']}});assert.equal(result.totals.orderCount,1);assert.equal(result.totals.amount,100);assert.equal(result.totals.itemAmount,60);assert.equal(result.groups[0].amount,60);assert.equal(result.trend[0].orderCount,1);
result=analyzeOrders(rows,{...query,zone:'Asia/Shanghai'});assert.equal(result.totals.orderCount,2);assert.equal(result.totals.amount,200);
result=analyzeOrders(rows,{...query,dimension:'market+brand+model',filters:{store:['店铺甲'],brand:['品牌甲'],model:['M1'],country:['DE']}});assert.equal(result.groups.length,1);assert.equal(result.groups[0].orderCount,2);
assert.equal(analyzeOrders(rows,{...query,filters:{store:['不存在']}}).totals.orderCount,0);
const safe=normalizeOrders({status:'complete',receipt:{complete:true,total:1},rows:[{...rows[1],email:'never-persist',items:[{...rows[1].items[0],buyer:'never-persist'}]}]},'2026-12-08','pay_time',(s,c,m)=>{throw new Error(m);});
assert.ok(!JSON.stringify(safe).includes('never-persist'));
console.log('Real day boundaries, 23/25-hour DST days, channel-SKU filters, cross dimensions, distinct orders, null propagation and field allowlists verified.');
