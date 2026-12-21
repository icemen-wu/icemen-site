import test from 'node:test';
import assert from 'node:assert/strict';
import '../assets/otto-market-core.js';
import '../assets/market-specs-core.js';
import '../assets/market-review-translator.js';
import {translateReviewBatch,validReviewTranslation} from '../auth-service/src/market-translation.js';
import {pbkdf2Sync,createHash} from 'node:crypto';
import worker,{AuthState} from '../auth-service/src/index.js';
const C=globalThis.OttoMarketCore,S=globalThis.MarketSpecsCore;
const products=[{productId:'a',key:'a',tags:[{label:'长续航',basis:'页面声明',evidence:'80 km'}],specs:{}},{productId:'b',key:'b',tags:[],specs:{}}];
const reviews=[{id:'1',targetIds:['a','b'],stars:1,body:'Der Akku ist kaputt.',title:'',city:'Berlin',date:'2026-01-01'},
 {id:'2',targetIds:['a'],stars:5,body:'Schöne Farbe. Gute Qualität.',title:'',city:'Hamburg',date:'2026-01-02'},
 {id:'3',targetIds:['b'],stars:5,body:'',title:'',date:'2026-01-02'}];
test('review topics count unique review ids, never link duplication or duplicated sentiment labels',()=>{
 const enriched=C.enrichDisplayTags(products,[...reviews,reviews[0]]);
 const stats=C.reviewTagStats([...reviews,reviews[0]],enriched);
 const battery=stats.find(t=>t.label==='评论标签·电池与续航');assert.equal(battery.count,1);assert.equal(battery.denominator,3);assert.equal(battery.share,1/3);
 assert.deepEqual(C.reviewLabels(reviews[2]),['评论标签·只评分无评论']);
 assert.ok(C.displayTags(enriched[0],'page').every(t=>!t.reviewDerived));
 assert.ok(C.displayTags(enriched[0],'review').every(t=>t.reviewDerived));
 assert.ok(C.displayTags(enriched[0]).every(t=>!t.label.startsWith('评论关注')&&!t.label.startsWith('评论认可')));
 const counts=C.displayTags(enriched[0],'review').map(t=>t.count);assert.deepEqual(counts,[...counts].sort((a,b)=>b-a));
});
test('tag clicks constrain actual review records with AND/OR, dates, stars and cities together',()=>{
 const f={tags:['评论标签·电池与续航'],cities:['Berlin']};
 assert.deepEqual(C.reviewFilter(reviews,products,f).map(r=>r.id),['1']);
 assert.equal(C.reviewFilter(reviews,products,{...f,stars:'high'}).length,0);
 assert.equal(C.reviewFilter(reviews,products,{...f,from:'2026-01-02'}).length,0);
 assert.deepEqual(C.reviewFilter(reviews,products,{cities:['城市未提供']}).map(r=>r.id),['3']);
 assert.deepEqual(C.reviewFilter(reviews,products,{tags:['评论标签·外观与颜色','评论标签·质量与耐用'],tagMode:'all'}).map(r=>r.id),['2']);
 assert.equal(C.reviewTrend(reviews,products,'month','reviews',f)[0].count,1);
 assert.equal(C.reviewCityStats(reviews,products,f)[0].city,'Berlin');
});
test('report payload drops derived id sets, preserves exact filters and round-trips percent and Unicode',()=>{
 const state={date:'2026-12-16',filters:{q:'50% Akku 电池',bodyProducts:Array.from({length:1500},(_,i)=>'product-'+i),minPrice:'',brandNorm:['A'],batteryWh:{min:'600',max:'',values:[]}},reviewFilters:{tags:['评论标签·电池与续航'],cities:['Berlin']}};
 const hash=C.reportHash(state),read=C.parseReportState(hash);assert.ok(hash.length<1500);assert.equal(read.filters.q,'50% Akku 电池');assert.equal(read.filters.bodyProducts,undefined);assert.deepEqual(read.reviewFilters,state.reviewFilters);assert.equal(read.filters.batteryWh.min,'600');
 assert.equal(C.parseReportState('','?state='+encodeURIComponent(JSON.stringify(state))).filters.q,state.filters.q);
 assert.throws(()=>C.parseReportState('#state=oops'),/无法读取/);
});
test('parameter extraction uses explicit units and keeps OCR candidates and conflicting variants unverified',()=>{
 const text='Motorleistung: 40 Nm\nAkku: 36V 13 Ah, 468 Wh\nMotor: 250W\nReichweite: 80 km. Unterstützung: 25 km/h\nGewicht: 24 kg\nGesamtgewicht: 120 kg\nRahmenhöhe: 48 cm';
 const e=S.extract(text);assert.deepEqual(e.torqueNm.values,[40]);assert.deepEqual(e.motorW.values,[250]);assert.deepEqual(e.batteryV.values,[36]);assert.deepEqual(e.rangeKm.values,[80]);assert.deepEqual(e.maxLoadKg.values,[120]);
 assert.equal(S.extract('Akku 36V 13Ah').batteryWh,undefined);
 assert.equal(S.merge(products,[{key:'a',specs:e}])[0].specs.torqueNm.values[0],40);
 assert.equal(S.merge(products,[{key:'a',specs:S.extract('250 W',{image:true})}])[0].specs.motorW,undefined);
 assert.equal(S.fromHtml('<html><script>KPSDK</script></html>','https://www.otto.de').blocked,true);
 const parsed=S.fromHtml('<script type="application/ld+json">{"@type":"Product","name":"Bike","additionalProperty":[{"name":"Drehmoment","value":"70 Nm"}]}</script><p>Recommended bike 200 Nm</p>','https://www.otto.de/p/bike-123/');assert.deepEqual(S.extract(parsed.text).torqueNm.values,[70]);
});
class Storage{values=new Map();async get(k){return structuredClone(this.values.get(k));}async put(k,v){this.values.set(k,structuredClone(v));}}
const completion=items=>({choices:[{finish_reason:'stop',message:{content:JSON.stringify({items})}}]});
test('batch translation uses one generation, reuses individual caches and refuses missing/altered review text',async()=>{
 const s=new Storage(),items=[{id:'a',title:'Gut',body:'Der Akku hält 50 km.'},{id:'b',title:'',body:'Nicht 100 km.'}];let calls=0;
 const ai={run:async()=>{calls++;return completion([{id:'a',title:'很好',body:'电池续航 50 km。'},{id:'b',title:'',body:'不是 100 km。'}]);}};
 const first=await translateReviewBatch({items},s,ai);assert.equal(calls,1);assert.equal(first.items.length,2);assert.equal((await translateReviewBatch({items},s,ai)).items[0].cached,true);assert.equal(calls,1);
 await assert.rejects(()=>translateReviewBatch({items},new Storage(),{run:async()=>completion([{id:'a',title:'很好',body:'电池很好。'}])}),{code:'translation_failed'});
 await assert.rejects(()=>translateReviewBatch({items},new Storage(),{run:async()=>completion([{id:'a',title:'很好',body:'50 km'},{id:'b',title:'',body:'100 km'}])}),{code:'translation_failed'});
 await assert.rejects(()=>translateReviewBatch({items:[items[0],items[0]]},s,ai),{code:'invalid_review'});
});
test('client translator prioritizes visible reviews, caches by complete source and queues new reviews automatically',async()=>{
 let batches=[];const storage={value:new Map(),getItem(k){return this.value.get(k);},setItem(k,v){this.value.set(k,v);}};
 const t=new globalThis.MarketReviewTranslator({storage,delay:1,request:async items=>{batches.push(items.map(r=>r.id));return {items:items.map(r=>({...r,title:'中文'+r.title,body:'中文'+r.body}))};}});
 t.enqueue(reviews.slice(0,1));t.setEnabled(true);
 await new Promise(r=>setTimeout(r,10));assert.equal(t.get(reviews[0]).body,'中文'+reviews[0].body);
 t.enqueue(reviews.slice(1));await new Promise(r=>setTimeout(r,10));assert.ok(t.get(reviews[1]));assert.equal(batches.length,2);assert.equal(t.get({...reviews[0],body:'changed'}),null);
 t.setEnabled(false);const other=new globalThis.MarketReviewTranslator({storage,request:async()=>assert.fail('cache should suffice')});assert.ok(other.get(reviews[0]));
});

test('batch route requires an existing session and releases the auth queue while generation runs',async()=>{
 const storage=new Storage(),salt='ab'.repeat(16),password='local-test-only';let release,start;
 const started=new Promise(r=>start=r),obj=new AuthState({storage,blockConcurrencyWhile:fn=>fn()},{INITIAL_PASSWORD_SALT:salt,INITIAL_PASSWORD_HASH:pbkdf2Sync(password,Buffer.from(salt,'hex'),100000,32,'sha256').toString('hex'),AI:{run:()=>{start();return new Promise(r=>release=r);}}}),env={AUTH_STATE:{idFromName:n=>n,get:()=>obj}};
 const call=(path,body,token)=>worker.fetch(new Request('https://api.icemen.bond'+path,{method:body?'POST':'GET',headers:{Origin:'https://icemen.bond','Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})}),env);
 const body={items:[{id:'one',title:'Gut',body:'Sehr gut.'}]};
 assert.equal((await call('/api/market/translate-batch',body)).status,401);
 const {token}=await(await call('/api/login',{password})).json();const pending=call('/api/market/translate-batch',body,token);await started;
 assert.equal((await call('/api/session',null,token)).status,200);
 release(completion([{id:'one',title:'很好',body:'非常好。'}]));const response=await pending;assert.equal(response.status,200);assert.equal((await response.json()).items[0].body,'非常好。');
});

test('numeric-only titles do not reject a correctly translated batch',async()=>{
 const result=await translateReviewBatch({items:[{id:'numeric-title',title:'1/10',body:'Nicht 100 km.'}]},new Storage(),{run:async()=>completion([{id:'numeric-title',title:'1/10',body:'不是 100 km。'}])});
 assert.equal(result.items[0].title,'1/10');assert.equal(validReviewTranslation('1/10','1/10'),true);assert.equal(validReviewTranslation('1/10','很好'),false);assert.equal(validReviewTranslation('Nicht 100 km.','100 km'),false);
});

test('published translations are ready before clicking and stale original text never reuses them',async()=>{
 const r={id:'preloaded',title:'1/10',body:'Nicht 100 km.'},source=JSON.stringify([r.title,r.body]);
 const entry={title:'1/10',body:'不是 100 km。',sourceSha256:createHash('sha256').update(source).digest('hex')};let requests=0;
 const t=new globalThis.MarketReviewTranslator({storage:null,request:async()=>{requests++;throw Error('network unavailable');}});
 assert.equal(await t.preload([r],{schema:'otto-market-reviews-zh-v1',entries:{preloaded:entry}}),1);
 t.setEnabled(true);t.enqueue([r]);assert.equal(t.get(r).body,entry.body);assert.equal(requests,0);assert.equal(t.get({...r,body:'Changed original text'}),null);
 assert.equal(await t.preload([{...r,body:'Changed original text'}],{schema:'otto-market-reviews-zh-v1',entries:{preloaded:entry}}),0);t.setEnabled(false);
});

test('recovered images match exact keys, preserve primary images and mark family reference pictures',()=>{
 const ps=[{key:'a',productId:'a',image:''},{key:'b',productId:'b',image:'original.jpg'},{key:'c',productId:'c',image:''}];
 const merged=C.mergeImages(ps,{schema:'otto-market-image-recovery-v1',entries:[{key:'a',productId:'a',image:'recovered-a.jpg',match:'family'},{key:'b',productId:'b',image:'recovered-b.jpg'},{key:'c',productId:'wrong-product',image:'recovered-c.jpg'}]});
 assert.equal(merged[0].imageMatch,'family');assert.equal(merged[1].image,'original.jpg');assert.equal(merged[2].image,'');
});
