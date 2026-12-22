import test from 'node:test';
import assert from 'node:assert/strict';
import {pbkdf2Sync,webcrypto} from 'node:crypto';
globalThis.window=globalThis;globalThis.crypto??=webcrypto;
await import('../assets/otto-market-core.js');
await import('../assets/otto-market-loader.js');
const {translateReviewBatchFallback}=await import('../auth-service/src/market-translation.js');
const {default:worker,AuthState}=await import('../auth-service/src/index.js');
const C=globalThis.OttoMarketCore;

test('bed topics use bed semantics; substrings and cached bicycle labels cannot leak',()=>{
 const r={id:'bed',marketCategory:'boxspring',stars:2,body:'Der Eingang ist eng. Der Topper ist weich. Das Bett knarrt. Die Lieferung kam gut an.',insights:[{topic:'刹车与变速',label:'评论关注·刹车与变速'}]};
 const labels=C.reviewLabels(r);assert.ok(labels.includes('评论标签·床垫与硬度'));assert.ok(labels.includes('评论标签·顶垫与床垫移位'));assert.ok(labels.includes('评论标签·床架稳固与异响'));
 assert.ok(!labels.some(l=>/刹车|骑行|电池/.test(l)));
 assert.ok(!C.reviewLabels({id:'bike',body:'Der Eingang ist zu eng.'}).some(l=>/刹车/.test(l)));
 r.marketCategory='bikes';r.body='Der Akku ist kaputt.';assert.ok(C.reviewLabels(r).includes('评论标签·电池与续航'));
});
test('image filter recognizes URL images without a downloaded filename',()=>{
 const p={tags:[],specs:{},image:'',imageUrl:'https://i.otto.de/i/otto/example'};
 assert.equal(C.filter([p],{imageStatus:'yes'}).length,1);assert.equal(C.filter([p],{imageStatus:'no'}).length,0);
});
test('catalog and reviews load separately and repeat switching reuses requests',async()=>{
 const calls=[],loader=OttoMarketLoader.create(async url=>{calls.push(url);return {ok:true,json:async()=>url.includes('web-reviews')?{schema:'otto-market-web-reviews-v1',reviews:[{id:'r'}]}:{schema:'otto-market-v1',meta:{specDefinitions:[['bedWidthCm','床宽','cm']]},snapshots:[{products:[{key:'url',title:'bed',specs:{}}]}],reviewFile:'boxspring-web-reviews.json',reviewRecordCount:1,reviews:[]}};});
 const data=await loader.catalog('boxspring');assert.equal(calls.length,1);assert.equal(data._reviewsLoaded,false);assert.deepEqual(data.snapshots[0].products[0].specs.bedWidthCm.values,[]);
 await Promise.all([loader.reviews(data),loader.reviews(data)]);assert.equal(calls.length,2);assert.equal(data._reviewsLoaded,true);assert.equal(await loader.catalog('boxspring'),data);assert.equal(calls.length,2);
});
class Storage {m=new Map();async get(k){return structuredClone(this.m.get(k));}async put(k,v){this.m.set(k,structuredClone(v));}}
test('fallback translation preserves numbers, caches source hashes and refuses incomplete output',async()=>{
 const storage=new Storage(),input={items:[{id:'x',title:'',body:'Nach 3 Tagen kaputt, 12,5 cm.'}]};let calls=0;
 const fetcher=async url=>{calls++;const q=new URL(url).searchParams.get('q');return {ok:true,json:async()=>[[['中文 '+q]]]};};
 const result=await translateReviewBatchFallback(input,storage,fetcher);assert.match(result.items[0].body,/3/);assert.match(result.items[0].body,/12,5/);assert.equal(result.items[0].model,'Google Translate');
 await translateReviewBatchFallback(input,storage,fetcher);assert.equal(calls,1);
 const empty=new Storage();await assert.rejects(()=>translateReviewBatchFallback(input,empty,async()=>({ok:true,json:async()=>[[['没有数字的中文']]]})),{code:'translation_failed'});assert.ok(![...empty.m.keys()].some(k=>/^market:translation:[a-f0-9]{64}$/.test(k)));
});
test('module translation requires that module token when protected and keeps workbench API private',async()=>{
 const storage=new Storage(),salt='ab'.repeat(16),obj=new AuthState({storage,blockConcurrencyWhile:f=>f()},{INITIAL_PASSWORD_SALT:salt,INITIAL_PASSWORD_HASH:pbkdf2Sync('test-only',Buffer.from(salt,'hex'),100000,32,'sha256').toString('hex'),AI:{run:async()=>({choices:[{finish_reason:'stop',message:{content:JSON.stringify({items:[{id:'x',title:'很好',body:''}]})}}]})}});
 await obj.ready;await storage.put('workspace-module-passwords',{revision:5,items:{'otto-category-monitor':{protected:true}}});
 const env={AUTH_STATE:{idFromName:n=>n,get:()=>obj}},call=(path,body)=>worker.fetch(new Request('https://api.icemen.bond'+path,{method:'POST',headers:{Origin:'https://icemen.bond','Content-Type':'application/json'},body:JSON.stringify(body)}),env),items=[{id:'x',title:'Gut',body:''}];
 assert.equal((await call('/api/market/module-translate-batch',{moduleId:'otto-category-monitor',items})).status,401);
 assert.equal((await call('/api/market/module-translate-batch',{moduleId:'other',items})).status,403);
 const token=await obj.makeModuleToken('otto-category-monitor',5);assert.equal((await call('/api/market/module-translate-batch',{moduleId:'otto-category-monitor',moduleToken:token,items})).status,200);
 assert.equal((await call('/api/market/translate-batch',{items})).status,401);
});
