import assert from 'node:assert/strict';
import {GitHubFiles} from '../auth-service/src/github.js';

const base='a'.repeat(40), created='b'.repeat(40), tree='c'.repeat(40);
const data=new Map(),storage={get:async key=>data.get(key),put:async value=>{for(const [key,item] of Object.entries(value))data.set(key,item);},delete:async keys=>{for(const key of keys)data.delete(key);}};
const github=new GitHubFiles(storage),modules=[{id:'one',name:'旧名称',path:'./one.html',description:'旧说明'},{id:'two',name:'第二张',path:'./two.html'}];
let savedNavigation;
github.connection=async()=>({token:'test'});
github.snapshot=async()=>({headSha:base,navigation:{modules}});
github.head=async()=>base;
github.api=async(_token,method,path,body)=>{
  if(method==='GET'&&path.includes('/git/commits/'))return {tree:{sha:tree}};
  if(method==='POST'&&path.endsWith('/git/blobs')){savedNavigation=JSON.parse(Buffer.from(body.content,'base64').toString('utf8'));return {sha:tree};}
  if(method==='POST'&&path.endsWith('/git/trees'))return {sha:tree};
  if(method==='POST'&&path.endsWith('/git/commits'))return {sha:created};
  if(method==='PATCH')return {};
  throw new Error('Unexpected GitHub request '+method+' '+path);
};
const request={moduleId:'one',name:'新名称',description:'新说明',size:{width:2,height:460},targetId:'two',after:true,expectedHead:base,requestId:'request-12345678'};
const result=await github.rename(request);
assert.equal(result.sha,created);
assert.deepEqual(savedNavigation.modules.map(item=>item.id),['two','one']);
assert.equal(savedNavigation.modules[1].name,'新名称');
assert.equal(savedNavigation.modules[1].description,'新说明');
assert.deepEqual(savedNavigation.modules[1].cardSize,{width:2,height:460});
assert.deepEqual(await github.rename(request),result);
await assert.rejects(()=>github.rename({...request,requestId:'invalid-size-123',size:{width:4,height:460}}),{code:'invalid_size'});
const flexible=await github.rename({...request,requestId:'flexible-size-123',size:{width:2,span:7,height:530}});
assert.deepEqual(flexible.module.cardSize,{width:2,span:7,height:530});
await assert.rejects(()=>github.rename({...request,requestId:'invalid-span-123',size:{width:2,span:13,height:460}}),{code:'invalid_size'});
console.log('PASS: tool card metadata, size and order are committed together with retry safety');
