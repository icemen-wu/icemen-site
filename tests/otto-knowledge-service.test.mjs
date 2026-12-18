import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../auth-service/src/knowledge-worker.js';
test('independent knowledge service validates the existing workspace session before forwarding',async()=>{
 let calls=0;const env={AUTH_SERVICE:{fetch:async r=>{assert.equal(new URL(r.url).pathname,'/api/session');assert.equal(r.headers.get('Authorization'),'Bearer fixture');return new Response(null,{status:200});}},OTTO_KNOWLEDGE:{idFromName:n=>n,get:()=>({fetch:async()=>{calls++;return Response.json({document:{title:'Saved article'}});}})}};
 for(const path of ['/api/knowledge','/api/knowledge/image','/api/knowledge/links'])assert.equal((await worker.fetch(new Request('https://api.icemen.bond'+path,{method:path.endsWith('links')?'POST':'GET'}),env)).status,401);
 assert.equal(calls,0);const good=await worker.fetch(new Request('https://api.icemen.bond/api/knowledge?id=doc',{headers:{Origin:'https://icemen.bond',Authorization:'Bearer fixture'}}),env);assert.equal(good.status,200);assert.equal(good.headers.get('X-OTTO-Knowledge-Version'),'inline-links-v1');assert.equal(calls,1);
 env.AUTH_SERVICE.fetch=async()=>new Response(null,{status:401});assert.equal((await worker.fetch(new Request('https://api.icemen.bond/api/knowledge',{headers:{Authorization:'Bearer expired'}}),env)).status,401);assert.equal(calls,1);
 env.AUTH_SERVICE.fetch=async()=>{throw Error('offline');};assert.equal((await worker.fetch(new Request('https://api.icemen.bond/api/knowledge',{headers:{Authorization:'Bearer fixture'}}),env)).status,503);assert.equal(calls,1);
 const denied=await worker.fetch(new Request('https://api.icemen.bond/api/knowledge',{headers:{Origin:'https://untrusted.test',Authorization:'Bearer fixture'}}),env);assert.equal(denied.status,403);
});
