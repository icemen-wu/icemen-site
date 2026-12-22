import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {pbkdf2Sync} from 'node:crypto';
import worker,{AuthState} from '../auth-service/src/index.js';
import {OttoKnowledgeState,normalizeArticle} from '../auth-service/src/otto-knowledge.js';
import {nativeArticleBody} from '../tools/otto-native-text.mjs';
import {nativeArticleLinks} from '../tools/otto-native-links.mjs';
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
test('source hyperlinks keep repeated inline labels separate from recommended articles',()=>{
 const tree='0 group (文章)\n 1 hyperlink (链接) here Value: https://account.otto.market/s/article/First\n 2 hyperlink (链接) here Value: https://account.otto.market/s/article/Second\n3 group (区域) Chatter Publisher\n4 text (标题) You might also be interested in these articles\n 5 hyperlink (链接) Next article Value: https://account.otto.market/s/article/Next\n6 group (页脚)';
 const links=nativeArticleLinks(tree,'Read here. Then here.');assert.deepEqual(links.map(l=>[l.kind,l.start]),[['inline',5],['inline',16],['related',undefined]]);
});
test('link translations align with saved Chinese, keep aliases local and reject stale updates',async()=>{
 const {obj}=setup({run:async()=>completion(JSON.stringify({links:[{index:0,nameZh:'退货说明',textZh:'退货说明',occurrence:0},{index:1,nameZh:'外部指南'}]}))});
 const body='Please read Returns for more information.',bodyZh='更多信息请阅读退货说明。',links=[{kind:'inline',name:'Returns',text:'Returns',start:12,url:doc.url},{kind:'related',name:'External guide',url:'https://example.test/guide'}];
 const d=await normalizeArticle({...doc,body,bodyZh,links});await obj.ingest({documents:[d]});const translated=await obj.translate(d.id);assert.equal(translated.done,true);assert.equal(translated.document.bodyZh,bodyZh);assert.equal(C.inlineRuns(translated.document,'zh').find(r=>r.link).text,'退货说明');assert.equal(C.relatedLinks(translated.document).length,1);
 assert.match(C.inlineHtml(translated.document,'zh'),/otto-knowledge\.html#url=/);assert.doesNotMatch(C.inlineHtml(translated.document,'zh'),/>Returns</);
 assert.equal((await call(obj,'/api/knowledge/links',{id:d.id,hash:'stale',links:[]})).status,409);const update=await call(obj,'/api/knowledge/links',{id:d.id,hash:d.hash,links:translated.document.links});assert.equal(update.status,200);assert.equal(obj.document(d.id).bodyZh,bodyZh);
});
test('a plain heading with matching words cannot consume a later source hyperlink',()=>{
 const body='Technical Requirements for Product Images\nOther requirements. See our Requirements for Product Images article.';
 const tree='0 group (文章)\n\t1 text (文本) Technical Requirements for Product Images\n\t2 text (文本) Other requirements. See our \n\t3 hyperlink (链接) Requirements for Product Images Value: https://account.otto.market/s/article/Images\n\t4 text (文本)  article.\n5 group (区域) Chatter Publisher';
 const links=nativeArticleLinks(tree,body);assert.equal(links.length,1);assert.equal(links[0].start,body.lastIndexOf('Requirements for Product Images'));
});
test('short source labels cannot be restored inside an unrelated English word',()=>{
 const body='Therefore check the template. Read here for instructions.';
 const links=nativeArticleLinks('0 group (文章)\n\t1 hyperlink (链接) here Value: https://account.otto.market/s/article/Instructions\n2 group (区域) Chatter Publisher',body);assert.equal(links[0].start,body.indexOf('here for'));
});
test('invalid AI link alignment cannot rewrite Chinese body or create a guessed hyperlink',async()=>{
 const {obj}=setup({run:async()=>completion(JSON.stringify({links:[{index:0,nameZh:'说明',textZh:'不存在的文字'}]}))});const d=await normalizeArticle({...doc,bodyZh:'请阅读退货说明。',links:[{kind:'inline',name:'refund',text:'refund',start:20,url:doc.url}]});await obj.ingest({documents:[d]});const r=await obj.translate(d.id);assert.equal(r.done,false);assert.equal(r.document.bodyZh,d.bodyZh);assert.equal(C.linkRange(r.document,r.document.links[0],'zh'),null);
});
test('repeated Chinese labels cannot give two different hyperlinks the same text range',async()=>{
 const {obj}=setup({run:async()=>completion(JSON.stringify({links:[{index:0,nameZh:'说明一',textZh:'这里',occurrence:0},{index:1,nameZh:'说明二',textZh:'这里',occurrence:0}]}))});
 const d=await normalizeArticle({...doc,body:'Read here first, then here again.',bodyZh:'先读这里，再读这里。',links:[{kind:'inline',name:'here',text:'here',start:5,url:doc.url},{kind:'inline',name:'here',text:'here',start:22,url:doc.url+'-second'}]});await obj.ingest({documents:[d]});const r=await obj.translate(d.id);assert.equal(r.done,false);assert.equal(C.inlineRuns(r.document,'zh').filter(x=>x.link).length,1);
 const duplicate={...r.document,links:r.document.links.map(l=>({...l,nameZh:'说明',textZh:'这里',startZh:2}))};assert.equal(C.linksTranslated(duplicate),false);
 const normalized=await normalizeArticle(duplicate);assert.equal(C.linkRange(normalized,normalized.links[1],'zh'),null);
 obj.env.AI.run=async()=>completion(JSON.stringify({links:[{index:1,nameZh:'说明二',textZh:'这里',occurrence:1}]}));const fixed=await obj.translate(d.id);assert.equal(fixed.done,true);assert.equal(C.inlineRuns(fixed.document,'zh').filter(x=>x.link).length,2);
});
test('native capture retains prose surrounding links, clauses and table cell relationships',()=>{
 const tree='0 group (文章)\n\t1 list item (列表项目) Further reasons appear in the Agreement, sections §14 and §15.\n\t\t2 hyperlink (链接) Agreement Value: https://account.otto.market/s/article/Agreement\n\t3 table (表格)\n\t\t4 data item (行)\n\t\t\t5 data item (项) Document\n\t\t\t6 data item (项) Allowed?\n\t\t7 data item (行)\n\t\t\t8 data item (项) Invoice\n\t\t\t9 data item (项) No\n\t10 image (图形) diagram\n11 group (区域) Chatter Publisher';
 const result=nativeArticleBody(tree);assert.match(result.body,/Further reasons.*§14 and §15/);assert.equal(result.body.match(/Agreement/g).length,1);assert.match(result.body,/Document \| Allowed\? \|\nInvoice \| No/);assert.equal(result.missingAssets,1);
});
test('Chinese translation aligns archived figures between equivalent paragraphs without changing body or bytes',async()=>{
 let requests=0;const {obj}=setup({run:async()=>{requests++;return completion(JSON.stringify({images:[{position:0,textZh:'图一。',side:'after'}]}));}});
 const d=await normalizeArticle({...doc,body:'Introduction.\nFigure one.\nConclusion.',bodyZh:'介绍。\n图一。\n结尾。',images:[{data:'data:image/png;base64,YQ==',placement:{original:{after:'Figure one.'}}}],links:[{kind:'related',name:'Untranslated optional link',url:doc.url}]});await obj.ingest({documents:[d]});
 assert.equal(C.translationComplete(obj.translationDocument(d.id)),false);const bodyOnly=await obj.translate(d.id,{includeLinks:false,includeImages:false});assert.equal(bodyOnly.done,true);assert.equal(requests,0);
 const r=await obj.translate(d.id,{includeLinks:false});assert.equal(r.done,true);assert.equal(requests,1);assert.equal(r.document.bodyZh,d.bodyZh);assert.equal(r.document.images[0].data,undefined);assert.deepEqual(C.contentBlocks(r.document,'zh').map(b=>b.type),['text','image','text']);assert.deepEqual(r.document.images[0].placement.zh,{after:'图一。'});
 const raw=JSON.parse(obj.rows('SELECT payload FROM images WHERE id=?',d.id)[0].payload);assert.equal(raw.data,d.images[0].data);assert.deepEqual(raw.placement.original,d.images[0].placement.original);
});
test('image alignment rejects reversed order, ambiguous anchors and stale source translations',async()=>{
 let release;const {obj}=setup({run:async()=>completion(JSON.stringify({images:[{position:0,textZh:'结束。',side:'after'},{position:1,textZh:'开始。',side:'after'}]}))});
 const d=await normalizeArticle({...doc,body:'Start paragraph.\nMiddle paragraph.\nEnd paragraph.',bodyZh:'开始。\n中间。\n结束。',images:[{data:'data:image/png;base64,YQ==',placement:{original:{after:'Start paragraph.'}}},{data:'data:image/png;base64,Yg==',placement:{original:{after:'Middle paragraph.'}}}]});await obj.ingest({documents:[d]});const reversed=await obj.translate(d.id);assert.equal(reversed.done,false);assert.equal(C.pendingImagePlacements(reversed.document).length,2);
 obj.env.AI.run=async()=>completion(JSON.stringify({images:[{position:0,textZh:'不存在',side:'after'}]}));assert.equal((await obj.translate(d.id)).done,false);
 obj.env.AI.run=async()=>completion(JSON.stringify({images:[{position:0,textZh:'开',side:'after'}]}));assert.equal(C.pendingImagePlacements((await obj.translate(d.id)).document).length,2,'a figure cannot split an existing Chinese sentence');
 obj.env.AI.run=()=>new Promise(r=>release=r);const pending=obj.translate(d.id);await obj.ingest({documents:[{...d,body:d.body+' Changed.'}]});release(completion(JSON.stringify({images:[{position:0,textZh:'开始。',side:'after'}]})));await assert.rejects(()=>pending,{code:'document_changed'});
});
test('article metadata excludes image bytes; images are fetched separately or embedded for export',async()=>{
 const {obj}=setup();const d=await normalizeArticle({...doc,images:[{alt:'diagram',data:'data:image/png;base64,YQ=='}]});await obj.ingest({documents:[d]});
 const metadata=await (await call(obj,'/api/knowledge?id='+d.id)).json();assert.deepEqual(metadata.document.images,[{alt:'diagram',position:0,available:true}]);assert.ok(!JSON.stringify(metadata).includes('base64'));
 const image=await call(obj,'/api/knowledge/image?id='+d.id+'&position=0');assert.equal(image.headers.get('Content-Type'),'image/png');assert.equal(await image.text(),'a');assert.equal(image.headers.get('Cache-Control'),'no-store');
 const exported=await (await call(obj,'/api/knowledge?id='+d.id+'&includeImages=1')).json();assert.equal(exported.document.images[0].data,d.images[0].data);
 assert.equal((await call(obj,'/api/knowledge/image?id='+d.id+'&position=-1')).status,400);assert.equal((await call(obj,'/api/knowledge/image?id='+d.id+'&position=1')).status,404);
});
test('image paragraph placement survives import, metadata reads and byte-inclusive downloads',async()=>{
 const {obj}=setup(),placement={original:{after:'Customers receive\n\n'},zh:{before:'\n结尾段落。'}};
 const d=await normalizeArticle({...doc,images:[{data:'data:image/png;base64,YQ==',placement}]});await obj.ingest({documents:[d]});
 for(const suffix of ['', '&includeImages=1']){
  const read=await (await call(obj,'/api/knowledge?id='+d.id+suffix)).json();assert.deepEqual(read.document.images[0].placement,placement);assert.equal(read.document.images[0].position,0);
 }
 const dirty=await normalizeArticle({...doc,images:[{placement:{original:{edge:'invalid',after:4},zh:{edge:'start'},script:'<script>'}}]});assert.deepEqual(dirty.images[0].placement,{zh:{edge:'start'}});
});
test('original attachments are available only after all chunks pass the complete file checksum',async()=>{
 const {obj}=setup(),content=Buffer.alloc(512*1024+21,65);content.write('%PDF-1.4\n');const sha=Buffer.from(await crypto.subtle.digest('SHA-256',content)).toString('hex'),id='file-'+sha.slice(0,24),file={url:'https://otto-prm.my.salesforce.com/sfc/p/#org/a/public/guide',filename:'原始指南.pdf',mime:'application/pdf',sha256:sha,bytes:content.length,chunks:2};
 const first=await call(obj,'/api/knowledge/import',{fileChunk:{file,position:0,data:content.subarray(0,512*1024).toString('base64')}});assert.equal(first.status,200);assert.equal((await first.json()).ready,false);assert.equal((await call(obj,'/api/knowledge?file='+id)).status,404);assert.deepEqual((await (await call(obj,'/api/knowledge?files=1')).json()).files,[]);
 const last=await call(obj,'/api/knowledge/import',{fileChunk:{file,position:1,data:content.subarray(512*1024).toString('base64')}});assert.equal(last.status,200);assert.equal((await last.json()).ready,true);
 const read=await call(obj,'/api/knowledge?file='+id);assert.equal(read.headers.get('Content-Type'),'application/pdf');assert.match(read.headers.get('Content-Disposition'),/filename\*=UTF-8/);assert.deepEqual(Buffer.from(await read.arrayBuffer()),content);assert.equal(read.headers.get('Cache-Control'),'no-store');
 const index=(await (await call(obj,'/api/knowledge?files=1')).json()).files;assert.equal(index.length,1);assert.equal(index[0].urls[0],file.url.replace('/sfc/p/#','/sfc/p/'));assert.equal(JSON.stringify(index).includes('base64'),false);
 const metadata=await (await call(obj,'/api/knowledge?file='+id+'&metadata=1')).json();assert.equal(metadata.file.filename,file.filename);assert.equal(metadata.file.bytes,content.length);
 C.registerFiles(index);assert.equal(C.fileForUrl(file.url).id,id);assert.match(C.linkHref(file.url),new RegExp('#file='+id));const linked={...doc,body:'Read PDF.',bodyZh:'阅读指南。',links:[{kind:'inline',name:'PDF',text:'PDF',start:5,nameZh:'指南',textZh:'指南',startZh:2,url:file.url}]};assert.match(C.inlineHtml(linked,'zh'),new RegExp('#file='+id));assert.match(C.htmlExport([linked],'zh'),new RegExp('#file='+id));assert.doesNotMatch(C.htmlExport([linked],'zh',{includeLinks:false}),/#file=/);C.registerFiles([]);
});
test('attachment imports reject corrupt data and authenticated or article source addresses',async()=>{
 const {obj}=setup(),file={url:'https://example.test/guide.pdf',filename:'guide.pdf',mime:'application/pdf',sha256:'a'.repeat(64),bytes:3,chunks:1};
 const corrupt=await call(obj,'/api/knowledge/import',{fileChunk:{file,position:0,data:'YWJj'}});assert.equal(corrupt.status,422);assert.equal((await call(obj,'/api/knowledge?file=file-'+file.sha256.slice(0,24))).status,404);
 for(const url of [doc.url,'https://example.test/guide.pdf?token=private','javascript:alert(1)']){const r=await call(obj,'/api/knowledge/import',{fileChunk:{file:{...file,url},position:0,data:'YWJj'}});assert.equal(r.status,400);}
 assert.equal((await call(obj,'/api/knowledge?file=invalid')).status,400);
});
test('a verified independent source can repair an incorrect alias without replacing the original article',async()=>{
 const {obj}=setup(),url=doc.url+'-independent';const original=await normalizeArticle({...doc,aliases:[url],bodyZh:'已核验的原文章译文。',images:[{data:'data:image/png;base64,YQ=='}]});await obj.ingest({documents:[original]});
 const independent=await normalizeArticle({...doc,url,title:'Independent source',body:'This is a separate source article with different guidance.'});
 await assert.rejects(()=>obj.ingest({documents:[independent],detachAliases:[doc.url]}),{code:'invalid_alias_repair'});
 await assert.rejects(()=>obj.ingest({documents:[original],detachAliases:[doc.url]}),{code:'canonical_alias_repair'});
 await obj.ingest({documents:[independent],detachAliases:[url]});assert.equal((await obj.status()).total,2);
 const read=await (await call(obj,'/api/knowledge?url='+encodeURIComponent(url))).json();assert.equal(read.document.id,independent.id);assert.equal(read.document.body,independent.body);
 const previous=obj.document(original.id);assert.equal(previous.body,original.body);assert.equal(previous.bodyZh,original.bodyZh);assert.equal(previous.aliases.includes(url),false);assert.equal(obj.rows('SELECT payload FROM images WHERE id=?',original.id).length,1);
});
test('adding archived images reduces known missing assets while preserving unresolved attachments',async()=>{
 const {obj}=setup();const d=await normalizeArticle({...doc,missingAssets:4,assetsVerified:false});await obj.ingest({documents:[d]});
 await obj.ingest({documents:[{...d,missingAssets:0,images:[{data:'data:image/png;base64,YQ=='}]}]});assert.equal(obj.document(d.id).missingAssets,3);
 await obj.ingest({documents:[{...d,missingAssets:0,images:[{data:'data:image/png;base64,YQ=='},{data:'data:image/png;base64,Yg=='}]}]});assert.equal(obj.document(d.id).missingAssets,2);
 await obj.ingest({documents:[{...d,missingAssets:0,images:[{data:'data:image/png;base64,YQ=='},{data:'data:image/png;base64,Yg=='}]}]});assert.equal(obj.document(d.id).missingAssets,2,'metadata refresh cannot erase unresolved materials');
 await obj.ingest({documents:[{...d,missingAssets:0,images:[]}]});assert.equal(obj.document(d.id).missingAssets,2,'partial recapture retains the saved image archive');
});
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

test('AI quota exhaustion preserves saved Chinese search and avoids repeated provider requests',async()=>{
 let requests=0;const {obj,store}=setup({run:async()=>{requests++;throw Error('4006: you have used up your daily free allocation of 10,000 neurons');}});
 await obj.ingest({documents:[doc,{...doc,url:doc.url+'-saved',title:'Saved return policy',body:doc.body+' Saved version.',titleZh:'退货规则',bodyZh:'客户退货后退还运费。'}]});
 const id=(await normalizeArticle(doc)).id;
 const response=await call(obj,'/api/knowledge/translate',{id});assert.equal(response.status,503);assert.equal((await response.json()).error,'translation_quota_exhausted');
 const results=await obj.query(new URL('https://test/?q='+encodeURIComponent('退货')));assert.ok(results.total>0);assert.match(results.translationWarning,/额度已用尽/);
 await assert.rejects(()=>obj.translate(id),{code:'translation_quota_exhausted'});assert.equal(requests,1);
 const saved=(await normalizeArticle({...doc,url:doc.url+'-saved'})).id;assert.equal((await obj.translate(saved)).done,true);
 await store.put('aiQuotaUntil',Date.now()-1);obj.env.AI.run=async()=>{requests++;return completion('已翻译');};
 await obj.translate(id);assert.equal((await obj.translate(id)).done,true);assert.equal(requests,3);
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
 for(const [path,method]of [['/api/knowledge','GET'],['/api/knowledge/image','GET'],['/api/knowledge/import','POST'],['/api/knowledge/links','POST'],['/api/knowledge/translate','POST']]){const r=await worker.fetch(new Request('https://api.icemen.bond'+path,{method,headers:{Origin:'https://icemen.bond','Content-Type':'application/json'},...(method==='POST'?{body:'{}'}:{})}),env);assert.equal(r.status,401);}
 assert.equal(forwarded,0);
 const publicAccess=await worker.fetch(new Request('https://api.icemen.bond/api/module-password/access',{method:'POST',headers:{Origin:'https://icemen.bond','Content-Type':'application/json'},body:JSON.stringify({moduleId:'otto-knowledge'})}),env);assert.equal(publicAccess.status,200);const {token:moduleToken}=await publicAccess.json();
 const publicRead=await worker.fetch(new Request('https://api.icemen.bond/api/knowledge',{headers:{Origin:'https://icemen.bond',Authorization:'Bearer '+moduleToken}}),env);assert.equal(publicRead.status,200);const publicWrite=await worker.fetch(new Request('https://api.icemen.bond/api/knowledge/import',{method:'POST',headers:{Origin:'https://icemen.bond',Authorization:'Bearer '+moduleToken,'Content-Type':'application/json'},body:'{}'}),env);assert.equal(publicWrite.status,403);
 const login=await worker.fetch(new Request('https://api.icemen.bond/api/login',{method:'POST',headers:{Origin:'https://icemen.bond','Content-Type':'application/json'},body:JSON.stringify({password})}),env);const {token}=await login.json();
 let release,started;const waiting=new Promise(r=>started=r);obj.env.OTTO_KNOWLEDGE.get=()=>({fetch:()=>{started();return new Promise(r=>release=r);}});
 const pending=worker.fetch(new Request('https://api.icemen.bond/api/knowledge/translate',{method:'POST',headers:{Origin:'https://icemen.bond','Content-Type':'application/json',Authorization:'Bearer '+token},body:'{}'}),env);await waiting;
 const session=await worker.fetch(new Request('https://api.icemen.bond/api/session',{headers:{Authorization:'Bearer '+token}}),env);assert.equal(session.status,200,'translation must not block workspace authentication');release(Response.json({ok:true}));await pending;
});
