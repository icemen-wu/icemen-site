import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../assets/otto-rules-core.js';
import '../assets/otto-analysis-core.js';
import {handleOttoOperations} from '../auth-service/src/otto-operations.js';
import {AuthState} from '../auth-service/src/index.js';
const C=globalThis.OttoRulesCore,A=globalThis.OttoAnalysisCore;

test('rules aggregate a full period per entity; missing sales and clicks do not trigger waste',()=>{
 const rule=C.defaults()[0],rows=[{campaignId:'c',searchTerm:'term',matchType:'EXACT',cost:10,sales:0,clicks:8},{campaignId:'c',searchTerm:'term',matchType:'EXACT',cost:15,sales:0,clicks:8}];
 assert.equal(C.evaluate(rule,rows).length,1);assert.equal(C.evaluate(rule,rows)[0].metrics.cost,25);
 assert.equal(C.evaluate(rule,[...rows,{...rows[0],sales:null}]).length,0);
 assert.equal(C.evaluate(rule,[...rows,{...rows[0],clicks:null}]).length,0);
 assert.equal(C.evaluate(rule,[...rows,{...rows[0],sales:1}]).length,0);
 assert.equal(C.evaluate(rule,[...rows,{...rows[0],campaignId:'other',cost:5}]).length,1);
 assert.equal(C.evaluate({...rule,enabled:false},rows).length,0);
});
test('ACOS uses weighted period totals, keeps zero and unknown sales separate, and inventory preserves null',()=>{
 const rule=C.defaults()[1];
 assert.equal(C.evaluate(rule,[{campaignId:'c',cost:10,sales:5,clicks:2},{campaignId:'c',cost:30,sales:200,clicks:2}]).length,0);
 assert.equal(C.evaluate(rule,[{campaignId:'c',cost:40,sales:50,clicks:2}])[0].metrics.acos,80);
 assert.equal(C.evaluate(rule,[{campaignId:'c',cost:40,sales:0,clicks:2}]).length,0);
 assert.equal(C.evaluate(rule,[{campaignId:'c',cost:40,sales:null,clicks:2}]).length,0);
 assert.deepEqual(C.evaluate(C.defaults()[3],[{sku:'empty',quantity:0},{sku:'unknown',quantity:null}]).map(r=>r.sku),['empty']);
});
test('rule configuration validates ids, numeric bounds and names',()=>{
 assert.equal(C.validate(C.defaults()).length,4);
 assert.throws(()=>C.validate([C.defaults()[0],C.defaults()[0]]));
 assert.throws(()=>C.validate([{...C.defaults()[0],minCost:null}]));
 assert.throws(()=>C.validate([{...C.defaults()[1],acos:0}]));
 assert.throws(()=>C.validate([{...C.defaults()[0],minClicks:1.5}]));
});

function memory(){const map=new Map();return {map,get:async k=>Array.isArray(k)?new Map(k.filter(x=>map.has(x)).map(x=>[x,structuredClone(map.get(x))])):structuredClone(map.get(k)),put:async(k,v)=>map.set(k,structuredClone(v)),delete:async k=>map.delete(k),list:async({prefix,reverse,limit})=>new Map([...map].filter(([k])=>k.startsWith(prefix)).sort(([a],[b])=>reverse?b.localeCompare(a):a.localeCompare(b)).slice(0,limit||Infinity))};}
const invoke=(storage,input)=>handleOttoOperations(new Request('https://api.icemen.bond/api/otto/operations',input?{method:'POST',body:JSON.stringify(input)}:undefined),{storage},{readJson:r=>r.json(),json:d=>d,env:{}});
function cache(storage,type,rows,range,extra={}){const id=type,bytes=new TextEncoder().encode(JSON.stringify(rows)),prefix='otto-analysis:v1:';storage.map.set(prefix+'rows:'+id+':0',bytes);storage.map.set(prefix+'cache:'+type+':'+(type==='inventory'?'current':range.from+'_'+range.to),{type,schemaVersion:['campaign','keyword','product','orders'].includes(type)?3:2,updatedAt:new Date().toISOString(),complete:true,total:rows.length,desc:{id,count:1,bytes:bytes.length},range:type==='inventory'?null:range,...extra});}

test('shared API detects concurrent rule edits and keeps review transitions separate from API execution',async()=>{
 const storage=memory(),initial=await invoke(storage);assert.equal(initial.config.revision,0);
 const rules=initial.config.rules.map(r=>({...r,enabled:r.kind==='waste'}));await invoke(storage,{action:'saveRules',revision:0,rules});
 await assert.rejects(invoke(storage,{action:'saveRules',revision:0,rules}),e=>e.status===409);
 const range={from:A.availableRange().max,to:A.availableRange().max};cache(storage,'keyword',[{campaignId:'c',searchTerm:'test',cost:25,sales:0,clicks:20}],range);
 const original=globalThis.fetch;globalThis.fetch=async()=>{throw Error('No platform network request expected');};
 try{
  const first=await invoke(storage,{action:'run',...range});assert.equal(first.run.created,1);assert.equal(first.proposals[0].status,'pending');
  const second=await invoke(storage,{action:'run',...range});assert.equal(second.run.created,0);assert.equal(second.proposals.length,1);
  const id=first.proposals[0].id;
  await assert.rejects(invoke(storage,{action:'review',id,status:'manual_done',note:'done'}),e=>e.status===409);
  await invoke(storage,{action:'review',id,status:'approved'});
  await assert.rejects(invoke(storage,{action:'review',id,status:'manual_done'}),e=>e.status===400);
  const done=await invoke(storage,{action:'review',id,status:'manual_done',note:'已在 OTTO 后台核验'});assert.equal(done.proposals[0].status,'manual_done');assert.equal(done.executionMode,'manual');assert(done.journal.some(e=>e.action==='manual_done'));
  await assert.rejects(invoke(storage,{action:'review',id,status:'approved'}),e=>e.status===409);
 }finally{globalThis.fetch=original;}
});
test('failed, missing or partial snapshots are skipped instead of producing zero-sales suggestions',async()=>{
 const storage=memory(),rules=C.defaults().map(r=>({...r,enabled:r.kind==='waste'})),range={from:A.availableRange().max,to:A.availableRange().max};
 await invoke(storage,{action:'saveRules',revision:0,rules});
 let result=await invoke(storage,{action:'run',...range});assert.equal(result.run.created,0);assert.equal(result.run.warnings.length,1);
 cache(storage,'keyword',[{campaignId:'c',searchTerm:'test',cost:25,sales:0,clicks:20}],range,{complete:false});
 result=await invoke(storage,{action:'run',...range});assert.equal(result.run.created,0);
 await assert.rejects(invoke(storage,{action:'run',from:'2099-01-01',to:'2099-01-02'}),e=>e.status===400);
});
test('operations writes require a scoped short-lived credential; analytics links stay read-only',async()=>{
 const storage=memory();storage.map.set('auth',{schema:1,salt:'0'.repeat(32),hash:'0'.repeat(64),signingSecret:'1'.repeat(64),iterations:100000,passwordVersion:1});
 const ctx={storage,blockConcurrencyWhile:fn=>fn()},state=new AuthState(ctx,{});await state.ready;
 const session=(await state.makeToken()).token,analytics='analytics_'+'2'.repeat(64);storage.map.set('erp-analytics:page-access-v1',analytics);
 const call=(path,token,body)=>state.fetch(new Request('https://api.icemen.bond'+path,{method:body?'POST':'GET',headers:{Origin:'https://icemen.bond',Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}));
 assert.equal((await call('/api/otto/operations',analytics)).status,200);
 assert.equal((await call('/api/otto/operations',analytics,{action:'saveRules',revision:0,rules:C.defaults()})).status,401);
 assert.equal((await call('/api/otto/operations/access',analytics,{})).status,401);
 const response=await call('/api/otto/operations/access',session,{});assert.equal(response.status,200);const credential=await response.json();assert.match(credential.token,/^operations_[a-f0-9]{64}$/);
 assert.equal((await call('/api/otto/operations',credential.token,{action:'saveRules',revision:0,rules:C.defaults()})).status,200);
 assert.equal((await call('/api/session',credential.token)).status,401);
 const saved=storage.map.get('otto:operations:access');storage.map.set('otto:operations:access',{...saved,expiresAt:Date.now()-1});
 assert.equal((await call('/api/otto/operations',credential.token,{action:'saveRules',revision:1,rules:C.defaults()})).status,401);
 storage.map.set('otto:operations:access',{...saved,version:2});assert.equal((await call('/api/otto/operations',credential.token)).status,401);
});
