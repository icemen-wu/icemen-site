import assert from 'node:assert/strict';
import {financeView} from '../auth-service/src/finance-filters.js';
const metrics=['income_gross','profit_gross','order_count'];
const product=(sku,model,income,profit=income)=>({group_name:sku,model,brand:'品牌',income_gross:income,profit_gross:profit,order_count:1});
const A={...product('A','甲',10,null),order_count:2},B=product('B','乙',20),refund=(id,sku,state)=>({id,sku,audit_state_text:state,ship_country:'DE',sale_account:'账号',first_refund_cause:'原因',order_refund_price_rmb:5});
const snapshot={id:'test',range:{from:'2026-12-01',to:'2026-12-02'},sets:Object.fromEntries(['daily','platforms','products','refunds'].map(k=>[k,{status:'complete'}])),totals:{income_gross:30,profit_gross:null,order_count:2},rows:{products:[A,B],platforms:[{group_name:'平台',income_gross:30,profit_gross:null,order_count:2}],refunds:[refund('1','A','已退款'),refund('2','B','已退款'),refund('3','A','取消')],daily:[]}};
const day=(id,amount)=>({id,sets:snapshot.sets,rows:{products:[product('A','旧属性',amount,null)],platforms:[],daily:[],refunds:[]}});
const days={'2026-12-01':day('day1',4),'2026-12-02':day('day2',6)};
const deps={metrics,dates:Object.keys(days),getRows:async(s,name)=>structuredClone(s.rows[name]),getDay:async d=>days[d]};
const selected=await financeView(snapshot,{model:['甲'],audit_state_text:['已退款']},deps);
assert.equal(selected.snapshot.totals.income_gross,10);assert.equal(selected.snapshot.totals.profit_gross,null);
assert.deepEqual(selected.rows.refunds.map(r=>r.id),['1']);
// Daily records use the chosen interval SKU set even if cached attributes differ.
assert.deepEqual(selected.rows.daily.map(r=>r.income_gross),[4,6]);assert.equal(selected.snapshot.sets.daily.status,'complete');
const multiple=await financeView(snapshot,{model:['甲','乙'],ship_country:['DE']},deps);assert.equal(multiple.snapshot.totals.income_gross,30);assert.equal(multiple.rows.refunds.length,3);
// A different cache version cannot masquerade as an exact trend for an interval.
const mismatch=await financeView(snapshot,{sku:['B']},deps);assert.equal(mismatch.snapshot.sets.daily.filterUnsupported,true);assert.equal(mismatch.rows.daily.length,0);assert.match(mismatch.snapshot.sets.daily.message,/版本不一致/);
const missing=await financeView(snapshot,{sku:['A']},{...deps,getDay:async()=>null});assert.equal(missing.snapshot.sets.daily.filterUnsupported,true);assert.equal(missing.snapshot.totals.income_gross,10);
assert.deepEqual(snapshot.rows.refunds.map(r=>r.id),['1','2','3']);assert.equal(snapshot.sets.daily.status,'complete');
console.log('Financial attribute/refund joins, multi-select AND/OR, nulls, cached-date consistency and immutable originals verified.');
