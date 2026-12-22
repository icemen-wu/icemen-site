import test from 'node:test';
import assert from 'node:assert/strict';
import {pbkdf2Sync} from 'node:crypto';
import '../assets/otto-market-core.js';
import {translateReview} from '../auth-service/src/market-translation.js';
import worker,{AuthState} from '../auth-service/src/index.js';
const C=globalThis.OttoMarketCore,products=[{productId:'a',tags:[{label:'页面卖点',evidence:'actual',basis:'标题'}]},{productId:'b',tags:[]}];
const reviews=[{id:'1',targetIds:['a','b'],date:'2025-01-01',observedAt:'2026-12-17',stars:1,body:'Der Akku ist kaputt.',title:''},{id:'2',targetIds:['a'],dateText:'03.01.2025',observedAt:'2026-12-17',stars:5,body:'Der Sattel ist sehr bequem.',title:''},{id:'3',targetIds:['b'],date:'2025-02-01',stars:3,body:'',title:''},{id:'4',targetIds:['b'],stars:5,body:'',title:''}];
test('publication date filters exclude unknown dates, deduplicate shared collections and preserve actual stars',()=>{
 const f={from:'2025-01-01',to:'2025-01-03'};assert.deepEqual(C.reviewFilter([...reviews,reviews[0]],products,f).map(r=>r.id),['1','2']);assert.equal(C.reviewFilter(reviews,products,{...f,stars:'low'}).length,1);assert.equal(C.reviewFilter(reviews,products,{from:'2026-12-17'}).length,0);
 const day=C.reviewTrend(reviews,products,'day','reviews',f);assert.deepEqual(day.map(x=>[x.period,x.value]),[['2025-01-01',1],['2025-01-02',0],['2025-01-03',1]]);assert.equal(C.reviewTrend(reviews,products,'month','sales')[0].value,40);assert.equal(C.reviewTrend(reviews,products,'year')[0].value,3);assert.equal(C.reviewTrend(reviews,products.slice(1),'year')[0].value,2);
});
test('reviewer cities filter and rank use the real OTTO city field',()=>{
 const ps=[{productId:'a'},{productId:'b'}],rs=[{id:'1',targetIds:['a'],city:'Berlin',stars:5,body:'Gut',date:'2025-01-01'},{id:'2',targetIds:['a'],city:'Hamburg',stars:2,body:'',date:'2025-01-02'},{id:'3',targetIds:['b'],city:null,stars:4,body:'Ja',date:'2025-01-03'}];
 assert.deepEqual(C.reviewFilter(rs,ps,{cities:['Berlin']}).map(r=>r.id),['1']);
 assert.deepEqual(C.reviewCityStats(rs,ps).map(x=>[x.city,x.count]),[['Berlin',1],['Hamburg',1],['城市未提供',1]]);
 assert.equal(C.reviewCityStats(rs,ps)[0].estimatedSales,20);
});
test('review concern is not automatically a positive reason, and tags react to publication dates',()=>{
 const negative=C.reviewInsights(reviews[0]);assert.equal(negative.find(i=>i.topic==='电池与续航').reason,'');assert.equal(negative.find(i=>i.topic==='电池与续航').sentiment,'负面表述');assert.equal(C.reviewInsights({...reviews[0],stars:5})[0].reason,'');
 const positive=C.reviewInsights(reviews[1]);assert.equal(positive.find(i=>i.topic==='舒适与适配').reason,'评论认可·舒适与适配');
 const rows=C.enrichReviewTags(products,reviews,{to:'2025-01-01'});assert.ok(rows[0].tags.some(t=>t.label==='评论关注·电池与续航'));assert.ok(!rows[0].tags.some(t=>t.label==='评论认可·舒适与适配'));assert.ok(rows[0].tags.some(t=>t.label==='页面卖点'));assert.ok(!C.enrichReviewTags(rows,reviews,{from:'2025-02-01'})[0].tags.some(t=>t.reviewDerived));assert.deepEqual(C.reviewInsights(reviews[2]),[]);
 const qualified=C.reviewInsights({id:'x',body:'Gute Qualität der Verarbeitung, die Leistung ist nicht nur gut sondern super.'});assert.equal(qualified.find(i=>i.topic==='质量与耐用').sentiment,'正面表述');
 const assembly=C.reviewInsights({id:'assembly',body:'Es ist gut verpackt angekommen und das zusammenbauen war für uns kein Peoblem.'});assert.ok(assembly.every(i=>i.sentiment==='正面表述'));
 assert.equal(C.reviewInsights({id:'assembly2',body:'Der Aufbau war problemlos.'}).find(i=>i.topic==='装配与说明').sentiment,'正面表述');
 assert.equal(C.reviewInsights({id:'bad',body:'Die Lieferung war schnell, aber der Akku war schnell kaputt.'}).find(i=>i.topic==='电池与续航').sentiment,'负面表述');
});
class Storage{values=new Map();async get(k){return structuredClone(this.values.get(k));}async put(k,v){this.values.set(k,structuredClone(v));}}
const completion=text=>({choices:[{finish_reason:'stop',message:{content:text}}]});
test('translation preserves full content, uses content-based cache and invalidates edits',async()=>{
 const storage=new Storage();let calls=0;const ai={run:async(model,input)=>{calls++;return completion('中文 '+input.messages[1].content);}},r={id:'review-id',title:'Sehr gut',body:'Der Akku hält 50 km.\nNicht 100 km.'};
 const first=await translateReview(r,storage,ai);assert.match(first.body,/50 km/);assert.match(first.body,/Nicht 100/);assert.equal(first.cached,false);assert.equal((await translateReview({...r,id:'another-id'},storage,ai)).cached,true);assert.equal(calls,2);
 await translateReview({...r,body:r.body+' Geändert.'},storage,ai);assert.equal(calls,4);await assert.rejects(()=>translateReview({...r,body:'a'.repeat(20001)},storage,ai),{code:'review_too_large'});
});
test('incomplete/omitted numeric translations are not cached; quota failures remain explicit',async()=>{
 const s=new Storage(),r={id:'x',title:'',body:'Der Akku hält 50 km.'};await assert.rejects(()=>translateReview(r,s,{run:async()=>completion('很好')}),{code:'translation_failed'});assert.ok(![...s.values.keys()].some(k=>/^market:translation:[a-f0-9]{64}$/.test(k)));
 await assert.rejects(()=>translateReview(r,s,{run:async()=>({choices:[{finish_reason:'length',message:{content:'50'}}]})}),{code:'translation_failed'});
 let calls=0;const ai={run:async()=>{calls++;throw Error('4006: daily free allocation of 10,000 neurons used up');}};await assert.rejects(()=>translateReview(r,s,ai),{code:'translation_quota'});await assert.rejects(()=>translateReview(r,s,ai),{code:'translation_quota'});assert.equal(calls,1);
});
test('translation requires a real workspace session and does not block session checks',async()=>{
 const storage=new Storage(),salt='ab'.repeat(16),password='test-local-only';let release,start;const started=new Promise(r=>start=r);
 const obj=new AuthState({storage,blockConcurrencyWhile:fn=>fn()},{INITIAL_PASSWORD_SALT:salt,INITIAL_PASSWORD_HASH:pbkdf2Sync(password,Buffer.from(salt,'hex'),100000,32,'sha256').toString('hex'),AI:{run:()=>{start();return new Promise(r=>release=r);}}}),env={AUTH_STATE:{idFromName:n=>n,get:()=>obj}};
 const call=(path,body,token)=>worker.fetch(new Request('https://api.icemen.bond'+path,{method:body?'POST':'GET',headers:{Origin:'https://icemen.bond','Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})}),env);
 const uncached='Ein eindeutiger Testtext zur nicht blockierenden Sitzungsprüfung.';
 assert.equal((await call('/api/market/translate',{id:'x',title:'',body:uncached})).status,401);const {token}=await (await call('/api/login',{password})).json();const pending=call('/api/market/translate',{id:'x',title:'',body:uncached},token);await started;assert.equal((await call('/api/session',null,token)).status,200);release(completion('很好'));assert.equal((await pending).status,200);
});
