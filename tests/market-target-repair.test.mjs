import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window=globalThis;
await import('../assets/otto-market-core.js');
import {mergeRepair} from '../tools/merge-verified-market-repair.mjs';
const C=OttoMarketCore;
const products=[{id:'1',key:'https://x/p/a/?variationId=X',href:'https://x/p/a/?variationId=X',productId:'a',variationId:'X',articleNumber:'2483130336',title:'Scooter ABE',brandNorm:'SCO',category:'电动',tags:[],specs:{}},{id:'2',key:'https://x/p/b/',href:'https://x/p/b/',productId:'b',articleNumber:'B123',title:'Stuhl',brandNorm:'ABE',category:'椅子',tags:[],specs:{}}];
test('missing-price filter distinguishes missing values from a numeric price and keeps report state',()=>{
 const ps=products.map((p,i)=>({...p,price:i?null:619.99}));
 assert.deepEqual(C.filter(ps,{priceStatus:'missing'}).map(p=>p.id),['2']);
 assert.deepEqual(C.filter(ps,{priceStatus:'known'}).map(p=>p.id),['1']);
 assert.equal(C.filter([{...ps[0],price:0}],{priceStatus:'known'}).length,1);
 assert.equal(C.reportState({filters:{priceStatus:'missing'}}).filters.priceStatus,'missing');
});
test('object search applies OR keywords, suggestions and selected objects at all levels',()=>{
 const options=C.trendOptions(products,[],'product');
 assert.equal(C.resolveTargets(options,'sco abe').length,2);
 assert.equal(C.resolveTargets(options,'248 313 033 6')[0].value,products[0].key);
 assert.equal(C.resolveTargets(options,'unknown').length,0);
 assert.equal(C.resolveTargets(options,'',[products[1].key])[0].value,products[1].key);
 assert.equal(C.resolveTargets(options,'2483130336',[products[1].key]).length,2);
 const reviews=[{id:'r1',targetIds:['a'],city:'Berlin',stars:5},{id:'r2',targetIds:['b'],city:'Hamburg',stars:5}];
 for(const level of ['brandNorm','category','city']){
  const os=C.trendOptions(products,reviews,level),q=level==='city'?'ber ham':level==='brandNorm'?'sco abe':'电动 椅子';
  assert.equal(C.resolveTargets(os,q).length,2);assert.equal(C.resolveTargets(os,'no match').length,0);
 }
});
test('Artikel-Nr filter never substitutes a family or URL variation id',()=>{
 assert.equal(C.filter(products,{articleNumber:'2483130336'})[0].id,'1');
 assert.equal(C.filter(products,{articleNumber:'248 313 033 6'})[0].id,'1');
 assert.equal(C.filter(products,{articleNumber:'2483130336 B123'}).length,2);
 const numeric=[products[0],{...products[1],articleNumber:'1987654321'}];
 assert.equal(C.filter(numeric,{articleNumber:'2483130336 1987654321'}).length,2);
 assert.equal(C.resolveTargets(C.trendOptions(numeric,[],'product'),'2483130336 1987654321').length,2);
 assert.equal(C.filter(products,{articleNumber:'X'}).length,0);
 assert.equal(C.filter(products,{q:'2483130336'}).length,1);
});
test('display dedup ignores fragments only, preserving query variants, case, order and lineage',()=>{
 const p=products[0],r=C.uniqueProducts([p,{...p,id:'duplicate',href:p.href+'#info'},{...p,id:'other',href:p.href.replace('=X','=x')}]);
 assert.equal(r.length,2);assert.deepEqual(r[0].duplicateSourceIds,['1','duplicate']);assert.equal(r[1].id,'other');assert.equal(p.duplicateSourceIds,undefined);
});
test('failed retries preserve old reviews and coverage; complete repair replaces only target association',()=>{
 const source={meta:{reviews:{}},snapshots:[{products:structuredClone(products)}],reviews:[{id:'r1',targetIds:['a','b'],body:'original',stars:1},{id:'r2',targetIds:['a'],body:'keep',stars:5}],reviewCoverage:[{productId:'a',coverage:'partial',records:2,publicCount:3,collectionProductId:'a',offerId:''}]};
 const fail={productId:'a',attempted:true,coverage:'unavailable',status:'error',items:[],records:0,pages:[],errors:['HTTP 429']};
 const d=mergeRepair(structuredClone(source),{date:'2026-12-22',products:[fail]});assert.equal(d.reviews.length,2);assert.equal(d.reviewCoverage[0].records,2);assert.equal(d.reviewCoverage[0].lastAttempt.errors[0],'HTTP 429');
 const success={...fail,status:'observed',coverage:'complete',identityEvidence:{verified:true},collectionProductId:'a',offerId:'',records:1,publicCount:1,rating:4,items:[{id:'r3',targetIds:['a'],stars:4,body:'new'}]};
 const r=mergeRepair(structuredClone(source),{date:'2026-12-22',products:[success]});assert.deepEqual(r.reviews.find(r=>r.id==='r1').targetIds,['b']);assert.ok(!r.reviews.some(r=>r.id==='r2'));assert.equal(r.reviews.find(r=>r.id==='r3').body,'new');assert.equal(source.reviews.length,2);
});
