import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleOttoAnalysis,berlinDate} from '../auth-service/src/otto-analysis.js';
const P='otto-analysis:v1:',day=new Date(Date.parse(berlinDate())-86400000).toISOString().slice(0,10);
function store(){const map=new Map();return {map,get:async k=>structuredClone(map.get(k)),put:async(k,v)=>map.set(k,structuredClone(v)),delete:async k=>map.delete(k),list:async({prefix})=>new Map([...map].filter(([k])=>k.startsWith(prefix)))};}
const deps={json:Response.json,readJson:r=>r.json(),env:{OTTO_CLIENT_ID:'fixture',OTTO_CLIENT_SECRET:'fixture'}};
const input={type:'orders',from:day,to:day},jobKey=P+'job:orders:'+day+'_'+day;
const request=post=>post?new Request('https://fixture/api/otto/analysis',{method:'POST',body:JSON.stringify(input)}):new Request('https://fixture/api/otto/analysis?'+new URLSearchParams(input));
const order=n=>({salesOrderId:'internal-'+n,orderNumber:'order-'+n,orderDate:day+'T12:00:00Z',positionItems:[{positionItemId:'item-'+n,product:{sku:'sku-'+n},itemValueGrossPrice:{amount:10,currency:'EUR'}}]});
const token=()=>Response.json({access_token:'fixture',scope:'orders',expires_in:1800});

test('orders request 256 per page, follow safe cursors, and publish only after every page',async()=>{
 const original=globalThis.fetch,storage=store(),pages=[];
 globalThis.fetch=async url=>{const u=new URL(url);if(u.pathname==='/v1/token')return token();assert.equal(u.searchParams.get('limit'),'256');const page=+(u.searchParams.get('nextcursor')||0);pages.push(page);return Response.json({resources:[order(page)],links:page<8?[{rel:'next',href:'/v4/orders?nextcursor='+(page+1)+'&limit=50'}]:[]});};
 try{
  const first=await(await handleOttoAnalysis(request(true),{storage},deps)).json();assert.equal(first.job.pages,8);assert.equal(first.job.rowCount,8);assert.equal(first.job.nextPollMs,200);assert.equal(first.snapshot,null);
  storage.map.get(jobKey).checkedAt=0;
  const final=await(await handleOttoAnalysis(request(false),{storage},deps)).json();assert.equal(final.job.status,'complete');assert.equal(final.snapshot.total,9);assert.equal(new Set(final.snapshot.rows.map(r=>r.itemId)).size,9);assert.deepEqual(pages,[0,1,2,3,4,5,6,7,8]);assert.equal(storage.map.get(jobKey).parts.length,0);
 }finally{globalThis.fetch=original;}
});

test('rate limits retain completed pages and continue at the failed cursor',async()=>{
 const original=globalThis.fetch,storage=store(),pages=[];let limited=true;
 globalThis.fetch=async url=>{const u=new URL(url);if(u.pathname==='/v1/token')return token();const n=+(u.searchParams.get('nextcursor')||0);pages.push(n);if(n===1&&limited){limited=false;return Response.json({title:'rate limit'},{status:429});}return Response.json({resources:[order(n)],links:n===0?[{rel:'next',href:'/v4/orders?nextcursor=1'}]:[]});};
 try{
  const first=await(await handleOttoAnalysis(request(true),{storage},deps)).json();assert.equal(first.job.status,'running');assert.equal(first.job.pages,1);assert(first.job.nextPollMs>0);assert.equal(storage.map.get(jobKey).parts.length,1);
  await handleOttoAnalysis(request(false),{storage},deps);assert.deepEqual(pages,[0,1]);
  const job=storage.map.get(jobKey);job.retryAt=0;job.checkedAt=0;
  const final=await(await handleOttoAnalysis(request(false),{storage},deps)).json();assert.equal(final.job.status,'complete');assert.equal(final.snapshot.rows.length,2);assert.deepEqual(pages,[0,1,1]);
 }finally{globalThis.fetch=original;}
});

test('a complete covering interval answers contained dates without upstream calls and prunes old caches',async()=>{
 const original=globalThis.fetch,storage=store();let calls=0;
 globalThis.fetch=async()=>{calls++;throw new Error('unexpected OTTO request');};
 const previous=new Date(Date.parse(day)-86400000).toISOString().slice(0,10),rows=[{date:day,itemId:'keep',title:'UTF8 中文'.repeat(10000)},{date:previous,itemId:'exclude'}],bytes=new TextEncoder().encode(JSON.stringify(rows)),count=Math.ceil(bytes.length/55000);
 for(let i=0;i<count;i++)storage.map.set(P+'rows:cover:'+i,bytes.slice(i*55000,(i+1)*55000));
 storage.map.set(P+'cache:orders:'+previous+'_'+day,{type:'orders',range:{from:previous,to:day},schemaVersion:3,complete:true,updatedAt:new Date().toISOString(),total:2,desc:{id:'cover',count,bytes:bytes.length}});
 for(let i=0;i<45;i++)storage.map.set(P+'cache:old:'+i,{updatedAt:'2025-01-01T00:00:00Z',desc:{id:'empty-'+i,count:0,bytes:2}});
 try{const data=await(await handleOttoAnalysis(request(false),{storage},deps)).json();assert.equal(calls,0);assert.equal(data.snapshot.rows.length,1);assert.equal(data.snapshot.rows[0].title,rows[0].title);assert.equal(data.snapshot.range.from,day);assert.equal([...storage.map.keys()].filter(k=>k.startsWith(P+'cache:')).length,45);assert(storage.map.has(P+'cache:orders:'+previous+'_'+day));}
 finally{globalThis.fetch=original;}
});
