import assert from 'node:assert/strict';
import {handleCards,cleanupCards} from '../auth-service/src/cards.js';
class Storage{
  constructor(){this.values=new Map();this.alarm=null;}
  async get(key){return Array.isArray(key)?new Map(key.filter(k=>this.values.has(k)).map(k=>[k,this.values.get(k)])):this.values.get(key);}
  async put(key,value){if(typeof key==='string')this.values.set(key,value);else for(const [k,v]of Object.entries(key))this.values.set(k,v);}
  async delete(key){for(const k of Array.isArray(key)?key:[key])this.values.delete(k);}
  async list({prefix}){return new Map([...this.values].filter(([k])=>k.startsWith(prefix)));}
  async transaction(fn){const before=new Map(this.values);try{return await fn(this);}catch(e){this.values=before;throw e;}}
  async getAlarm(){return this.alarm;}
  async setAlarm(t){this.alarm=t;}
}
const store=new Storage(),ctx={storage:store};
const fail=(status,code,message)=>{const e=new Error(message);Object.assign(e,{status,code});throw e;};
const json=x=>new Response(JSON.stringify(x),{headers:{'Content-Type':'application/json'}});
async function call(path,body){const request=new Request('https://api.icemen.bond'+path,{method:body?'POST':'GET'});return handleCards(request,ctx,{readJson:async()=>body,fail,json});}
async function data(path,body){const r=await call(path,body);assert.equal(r.status,200);return r.headers.get('Content-Type')==='application/json'?r.json():r.arrayBuffer();}
const id='00000000-0000-4000-8000-000000000001',assetId='00000000-0000-4000-8000-000000000002';
const rid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const note={id,baseRevision:0,requestId:rid(3),kind:'note',title:'跨设备文案',description:'测试',body:'第一行\n第二行'};
assert.equal((await data('/api/cards')).items.length,0);
assert.equal((await data('/api/cards/save',note)).item.revision,1);
assert.equal((await data('/api/cards/save',note)).item.revision,1);
await assert.rejects(()=>call('/api/cards/save',{...note,requestId:rid(4),body:'旧版覆盖'}),{status:409,code:'revision_conflict'});
assert.equal((await data('/api/cards/item?id='+id)).item.body,'第一行\n第二行');
let deleted=await data('/api/cards/delete',{id,baseRevision:1,requestId:rid(5)});
assert.ok(deleted.item.deletedAt);assert.equal((await data('/api/cards')).items.length,1);
assert.equal((await data('/api/cards/restore',{id,baseRevision:2,requestId:rid(6)})).item.deletedAt,undefined);
const bytes=new TextEncoder().encode('file contents');
const start=await data('/api/cards/asset/start',{id:assetId,cardId:id,filename:'test.txt',size:bytes.length});
assert.equal(start.received,0);
const chunk={id:assetId,offset:0,contentBase64:Buffer.from(bytes).toString('base64')};
assert.equal((await data('/api/cards/asset/chunk',chunk)).ready,true);
assert.equal((await data('/api/cards/asset/chunk',chunk)).received,bytes.length);
const file=await data('/api/cards/save',{id,baseRevision:3,requestId:rid(7),kind:'file',title:'云端附件',description:'',assetId});
assert.equal(file.item.asset.filename,'test.txt');
assert.equal(Buffer.from(await data('/api/cards/asset?cardId='+id+'&id='+assetId)).toString(),'file contents');
const largeId=rid(10),largeCard=rid(11),largeBytes=Buffer.alloc(1024*1024+17,0x5a);
await data('/api/cards/asset/start',{id:largeId,cardId:largeCard,filename:'part.bin',size:largeBytes.length});
await data('/api/cards/asset/chunk',{id:largeId,offset:0,contentBase64:largeBytes.subarray(0,1024*1024).toString('base64')});
await data('/api/cards/asset/chunk',{id:largeId,offset:1024*1024,contentBase64:largeBytes.subarray(1024*1024).toString('base64')});
await data('/api/cards/save',{id:largeCard,baseRevision:0,requestId:rid(12),kind:'file',title:'分块文件',description:'',assetId:largeId});
assert.deepEqual(Buffer.from(await data('/api/cards/asset?cardId='+largeCard+'&id='+largeId)),largeBytes);
await data('/api/cards/delete',{id,baseRevision:4,requestId:rid(8)});
await assert.rejects(()=>call('/api/cards/asset?cardId='+id+'&id='+assetId),{status:404});
await data('/api/cards/restore',{id,baseRevision:5,requestId:rid(9)});
assert.equal(Buffer.from(await data('/api/cards/asset?cardId='+id+'&id='+assetId)).toString(),'file contents');
await cleanupCards(store);
assert.ok(store.values.has('workspace-asset:'+assetId));
const grouped=await data('/api/cards/save',{id:rid(20),baseRevision:0,requestId:rid(21),kind:'link',title:'XFuture',description:'',group:'XFuture',url:'https://example.com'});
assert.equal(grouped.item.group,'XFuture');
const organized=await data('/api/cards/organize',{id:rid(20),baseRevision:1,requestId:rid(22),favorite:true,position:12});
assert.equal(organized.item.favorite,true);assert.equal(organized.item.position,12);
await assert.rejects(()=>call('/api/cards/organize',{id:rid(20),baseRevision:1,requestId:rid(23),group:'其他'}),{status:409,code:'revision_conflict'});
const renamed=await data('/api/cards/organize',{id:rid(20),baseRevision:2,requestId:rid(24),group:'新分组'});
assert.equal(renamed.item.group,'新分组');
const edited=await data('/api/cards/save',{id:rid(20),baseRevision:3,requestId:rid(25),kind:'link',title:'新名称',description:'',group:'新分组',url:'https://example.com'});
assert.equal(edited.item.favorite,true);assert.equal(edited.item.position,12);
const titleOnly=await data('/api/cards/organize',{id:rid(20),baseRevision:4,requestId:rid(26),title:'自定义卡片名称'});
assert.equal(titleOnly.item.title,'自定义卡片名称');assert.equal(titleOnly.item.url,'https://example.com/');
await assert.rejects(()=>call('/api/cards/organize',{id:rid(20),baseRevision:5,requestId:rid(27),title:'   '}),{status:400,code:'invalid_field'});
console.log('PASS: card roundtrip, stale edit, idempotency, multi-chunk attachment, soft delete and restore');
