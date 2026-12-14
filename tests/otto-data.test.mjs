import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleOtto} from '../auth-service/src/otto-data.js';

test('reads all campaign pages with media negotiation and keeps credentials server side',async()=>{
 const map=new Map(),calls=[],original=globalThis.fetch;
 const storage={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v),delete:async k=>map.delete(k)};
 globalThis.fetch=async(url,init)=>{
   calls.push(String(url));
   if(String(url).endsWith('/v1/token'))return Response.json({access_token:'private-token',expires_in:1800});
   assert.equal(new Headers(init.headers).get('Accept'),'*/*');
   return Response.json(String(url).includes('cursor=next')?{campaigns:[{campaignId:'second'}]}:{campaigns:[{campaignId:'first'}],_links:{next:{href:'https://api.otto.market/v1/sponsored-product-ads/campaigns?cursor=next'}}});
 };
 try{
   const result=await handleOtto(new Request('https://api.icemen.bond/api/otto/ads/campaigns'),{storage},{env:{OTTO_CLIENT_ID:'id',OTTO_CLIENT_SECRET:'private-secret'},json:Response.json});
   const data=await result.json();assert.equal(data.data.total,2);assert.equal(data.data.complete,true);assert.equal(calls.length,3);assert(!JSON.stringify(data).includes('private-'));
 }finally{globalThis.fetch=original;}
});

test('does not forward the bearer token to an untrusted pagination host',async()=>{
 const map=new Map([['otto-market:access-token',{accessToken:'private-token',expiresAt:Date.now()+300000}]]),original=globalThis.fetch;
 globalThis.fetch=async()=>Response.json({campaigns:[],_links:{next:{href:'https://example.com/campaigns'}}});
 try{await assert.rejects(handleOtto(new Request('https://api.icemen.bond/api/otto/ads/campaigns'),{storage:{get:async k=>map.get(k)}},{env:{OTTO_CLIENT_ID:'id',OTTO_CLIENT_SECRET:'private-secret'},json:Response.json}),e=>e.code==='otto_invalid_next');}finally{globalThis.fetch=original;}
});
