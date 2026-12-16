import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {pbkdf2Sync} from 'node:crypto';
import worker,{AuthState} from '../auth-service/src/index.js';
import {OttoKnowledgeState,normalizeArticle} from '../auth-service/src/otto-knowledge.js';
const C=globalThis.OttoKnowledgeCore;
class Storage{
 values=new Map(); db=new DatabaseSync(':memory:');
 sql={exec:(sql,...params)=>{const s=this.db.prepare(sql);return {toArray:()=>s.all(...params)};}};
 async get(k){return structuredClone(this.values.get(k));}
 async put(k,v){this.values.set(k,structuredClone(v));}
 async list({prefix}){return new Map([...this.values].filter(([k])=>k.startsWith(prefix)));}
 async getAlarm(){return null;} async setAlarm(){}
 transactionSync(fn){this.db.exec('BEGIN');try{fn();this.db.exec('COMMIT');}catch(e){this.db.exec('ROLLBACK');throw e;}}
}
// Cloudflare executes SQL writes immediately; Node's prepared statements need an explicit run.
function storage(){const s=new Storage();s.sql.exec=(sql,...params)=>{const p=s.db.prepare(sql);if(!/^\s*(?:SELECT|WITH|PRAGMA)/i.test(sql)){p.run(...params);return {toArray:()=>[]};}return {toArray:()=>p.all(...params)};};return s;}
const completion=text=>({choices:[{finish_reason:'stop',message:{content:text}}]});
const source='https://account.otto.market/s/helpdesk',faq='https://account.otto.market/s/faq-overview';
const doc={url:'https://account.otto.market/s/article/Returns',title:'Return shipping cost refund',body:'Customers receive a refund of the shipping cost when all products are returned.',category:'Returns',sources:[source],images:[],capturedAt:'2026-12-16T00:00:00Z'};
function setup(ai){const store=storage(),obj=new OttoKnowledgeState({storage:store},{AI:ai});return {obj,store};}
async function call(obj,path,body){return obj.fetch(new Request('https://api.icemen.bond'+path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},...(body?{body:JSON.stringify(body)}:{})}));}
test('imports, aliases, Chinese search, complete coverage and translation invalidation',async()=>{
 let aiCalls=0;const {obj}=setup({run:async(model,input)=>{aiCalls++;assert.equal(model,'@cf/qwen/qwen3.8-27b');return completion(input.messages[0].content.includes('into English')?'return shipping cost refund':'中文译文 '+input.messages[1].content);}});
 await obj.ingest({documents:[doc],manifest:{completed:true,discoveredUrls:[doc.url,doc.url+'-alias']}});
 assert.equal((await obj.status()).coverage.complete,false);
 await obj.ingest({documents:[{...doc,url:doc.url+'-alias',sources:[faq]}],manifest:{completed:true,discoveredUrls:[doc.url,doc.url+'-alias']}});
 assert.equal((await obj.status()).total,1);assert.equal((await obj.status()).coverage.complete,true);
 assert.equal((await obj.query(new URL('https://test/?q='+encodeURIComponent('退货运费')))).total,1);
 assert.equal((await obj.query(new URL('https://test/?scope=faq'))).total,1);
 const id=(await normalizeArticle(doc)).id;
 assert.equal((await obj.translate(id)).done,false);assert.equal((await obj.translate(id)).done,true);
 const calls=aiCalls;await obj.translate(id);assert.equal(aiCalls,calls);
 await obj.ingest({documents:[doc]});assert.ok(obj.document(id).bodyZh);
 await obj.ingest({documents:[{...doc,body:doc.body+' Updated rule.'}]});assert.equal(obj.document(id).bodyZh,'');
 const alias=(await (await call(obj,'/api/knowledge?url='+encodeURIComponent(doc.url+'-alias'))).json()).document;assert.equal(alias.id,id);
 const fresh=new OttoKnowledgeState(obj.ctx,obj.env);assert.equal(fresh.document(id).body,doc.body+' Updated rule.');
});
test('partial translation resumes after failure, and changed source cannot receive stale translation',async()=>{
 let fail=true,release;const {obj}=setup({run:async()=>{if(fail)throw Error('offline');return completion('已翻译');}});await obj.ingest({documents:[doc]});const id=(await normalizeArticle(doc)).id;
 await assert.rejects(()=>obj.translate(id),{code:'translation_failed'});fail=false;await obj.translate(id);assert.equal((await obj.translate(id)).done,true);
 await obj.ingest({documents:[{...doc,body:doc.body+' Changed.'}]});obj.env.AI.run=()=>new Promise(r=>release=r);const translating=obj.translate(id);
 await obj.ingest({documents:[{...doc,body:doc.body+' Changed again.'}]});release(completion('过期译文'));await assert.rejects(()=>translating,{code:'document_changed'});assert.equal(obj.document(id).bodyZh,'');
});
test('invalid URLs, HTML injection, image persistence and truthful partial inventory',async()=>{
 for(const url of ['https://evil.example/s/article/foo','https://account.otto.market/s/article/foo?token=secret','https://account.otto.market/s/case/foo'])await assert.rejects(()=>normalizeArticle({...doc,url}));
 const {obj}=setup();const images=[{data:'data:image/png;base64,YQ==',alt:'image',url:'https://account.otto.market/a?session=secret'}];await obj.ingest({documents:[{...doc,images}],manifest:{completed:true,discoveredUrls:[doc.url]}});
 await obj.ingest({documents:[doc]});const id=(await normalizeArticle(doc)).id;assert.equal(obj.rows('SELECT payload FROM images WHERE id=?',id).length,1);
 await obj.ingest({documents:[doc],manifest:{completed:false,discoveredUrls:[doc.url+'-missing'],failedUrls:[doc.url+'-missing']}});assert.equal((await obj.status()).coverage.complete,false);assert.equal((await obj.status()).coverage.missing,1);
 const safe=C.htmlExport([{...doc,title:'<script>alert(1)</script>',body:'<img src=x onerror=alert(1)>',images:[{data:'https://external.example/track'}],links:[{name:'bad',url:'javascript:alert(1)'}]}]);assert.ok(!safe.includes('<script>'));assert.ok(!safe.includes('src="https:'));assert.ok(!safe.includes('javascript:'));
 assert.ok(C.chunks('First paragraph.\nSecond paragraph.').length===1);
 assert.ok(C.searchTerms('退货退款').includes('return'));
 assert.equal((await call(obj,'/api/knowledge/import',{documents:[{...doc,url:'bad'}]})).status,400);
});
test('translation rejects truncated output and omitted numeric rules before caching',async()=>{
 const {obj}=setup({run:async()=>({choices:[{finish_reason:'length',message:{content:'不完整译文'}}]})});
 await obj.ingest({documents:[doc]});const id=(await normalizeArticle(doc)).id;
 await assert.rejects(()=>obj.translate(id),{code:'translation_failed'});
 assert.equal(obj.rows('SELECT * FROM translations').length,0);
 const numbered={...doc,title:'Payment fee 2.7%',body:'The payment fee is 2.7% plus VAT. Payment is due after 14 or 21 days.'};
 await obj.ingest({documents:[numbered]});obj.env.AI.run=async()=>completion('支付费用');
 await assert.rejects(()=>obj.translate(id),{code:'translation_failed'});
 assert.equal(obj.rows('SELECT * FROM translations').length,0);
 obj.env.AI.run=async(model,input)=>completion(input.messages[1].content);
 await obj.translate(id);assert.equal((await obj.translate(id)).done,true);
 assert.ok(obj.document(id).bodyZh.includes('21'));
});
test('all knowledge routes require the existing workspace session',async()=>{
 const s=storage(),salt='ab'.repeat(16),password='Test-only-password';let forwarded=0;
 const obj=new AuthState({storage:s,blockConcurrencyWhile:fn=>fn()},{INITIAL_PASSWORD_SALT:salt,INITIAL_PASSWORD_HASH:pbkdf2Sync(password,Buffer.from(salt,'hex'),100000,32,'sha256').toString('hex'),OTTO_KNOWLEDGE:{idFromName:n=>n,get:()=>({fetch:async()=>{forwarded++;return Response.json({ok:true});}})}});
 const env={AUTH_STATE:{idFromName:n=>n,get:()=>obj}};
 for(const [path,method]of [['/api/knowledge','GET'],['/api/knowledge/import','POST'],['/api/knowledge/translate','POST']]){const r=await worker.fetch(new Request('https://api.icemen.bond'+path,{method,headers:{Origin:'https://icemen.bond','Content-Type':'application/json'},...(method==='POST'?{body:'{}'}:{})}),env);assert.equal(r.status,401);}
 assert.equal(forwarded,0);
 const login=await worker.fetch(new Request('https://api.icemen.bond/api/login',{method:'POST',headers:{Origin:'https://icemen.bond','Content-Type':'application/json'},body:JSON.stringify({password})}),env);const {token}=await login.json();
 let release,started;const waiting=new Promise(r=>started=r);obj.env.OTTO_KNOWLEDGE.get=()=>({fetch:()=>{started();return new Promise(r=>release=r);}});
 const pending=worker.fetch(new Request('https://api.icemen.bond/api/knowledge/translate',{method:'POST',headers:{Origin:'https://icemen.bond','Content-Type':'application/json',Authorization:'Bearer '+token},body:'{}'}),env);await waiting;
 const session=await worker.fetch(new Request('https://api.icemen.bond/api/session',{headers:{Authorization:'Bearer '+token}}),env);assert.equal(session.status,200,'translation must not block workspace authentication');release(Response.json({ok:true}));await pending;
});
