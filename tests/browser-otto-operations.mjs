import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,extname} from 'node:path';
import assert from 'node:assert/strict';
import {handleOttoOperations} from '../auth-service/src/otto-operations.js';
import {handleOttoAnalysis} from '../auth-service/src/otto-analysis.js';
import '../assets/otto-analysis-core.js';
const root=fileURLToPath(new URL('../',import.meta.url)),map=new Map(),errors=[],access='analytics_'+'0'.repeat(64),range=globalThis.OttoAnalysisCore.availableRange();
const storage={get:async k=>Array.isArray(k)?new Map(k.filter(x=>map.has(x)).map(x=>[x,structuredClone(map.get(x))])):structuredClone(map.get(k)),put:async(k,v)=>map.set(k,structuredClone(v)),delete:async k=>map.delete(k),list:async({prefix,reverse,limit})=>new Map([...map].filter(([k])=>k.startsWith(prefix)).sort(([a],[b])=>reverse?b.localeCompare(a):a.localeCompare(b)).slice(0,limit||Infinity))};
const rows={campaign:[{date:range.max,campaignId:'c1',cost:50,sales:60,clicks:30,views:1000},{date:range.max,campaignId:'c2',cost:30,sales:300,clicks:50,views:1000}],keyword:[{date:range.max,campaignId:'c1',searchTerm:'electric scooter',matchType:'EXACT',cost:30,sales:0,clicks:20,views:1000}],inventory:[{sku:'SKU-LOW',quantity:3},{sku:'SKU-OK',quantity:80}],orders:[{date:range.max,sku:'SKU-LOW',itemId:'i1',orderId:'o1',orderNumber:'QA-1',quantity:1,sales:100,grossSales:100,currency:'EUR',status:'SENT'}],catalog:[{sku:'SKU-LOW',title:'测试商品',brand:'Test',category:'Test'}]};
function ensureCache(type,from,to){const snapshot=['inventory','catalog','marketplace','delivery','returns','reductions','warehouses','warehouseWrite','shippingProfiles'].includes(type),key=type+':'+(snapshot?'current':from+'_'+to),prefix='otto-analysis:v1:';if(map.has(prefix+'cache:'+key))return;const values=rows[type]||[],bytes=new TextEncoder().encode(JSON.stringify(values));map.set(prefix+'rows:'+key+':0',bytes);map.set(prefix+'cache:'+key,{type,schemaVersion:['campaign','keyword','product','orders'].includes(type)?3:2,range:snapshot?null:{from,to},updatedAt:new Date().toISOString(),complete:true,total:values.length,source:'OTTO test fixtures',basis:'QA',desc:{id:key,count:1,bytes:bytes.length}});}
const server=createServer(async(req,res)=>{try{const path=resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://local').pathname.replace(/^\/$/,'/index.html')));if(!path.startsWith(root))throw Error();const content=await readFile(path);res.writeHead(200,{'Content-Type':({'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp'})[extname(path)]||'application/octet-stream'});res.end(content);}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 const context=await browser.newContext({viewport:{width:1512,height:1000},acceptDownloads:true});
 await context.addInitScript(value=>{if(!location.protocol.startsWith('http'))return;localStorage.setItem('icemen.analytics.page.access.v1',value);sessionStorage.setItem('icemen.navigation.access',JSON.stringify({token:'test-session',until:Date.now()+86400000}));localStorage.setItem('icemen.navigation.layout','grid');},access);
 await context.route('https://api.icemen.bond/**',async route=>{
  const req=route.request(),u=new URL(req.url()),body=req.method()==='POST'?req.postDataJSON():undefined;let result={ok:true};
  try{
   if(u.pathname==='/api/otto/analysis'){const input=body||Object.fromEntries(u.searchParams);ensureCache(input.type,input.from,input.to);result=await handleOttoAnalysis(new Request(req.url(),body?{method:'POST',body:JSON.stringify(body)}:undefined),{storage},{readJson:r=>r.json(),json:d=>d,env:{}});}
   else if(u.pathname==='/api/otto/operations')result=await handleOttoOperations(new Request(req.url(),body?{method:'POST',body:JSON.stringify(body)}:undefined),{storage},{readJson:r=>r.json(),json:d=>d,env:{}});
   else if(u.pathname==='/api/otto/status')result={configured:true};
   else if(u.pathname==='/api/otto/ads/campaigns')result={data:{campaigns:[{campaignId:'c1',name:'Scooter | 高 ACOS',status:'ACTIVE'},{campaignId:'c2',name:'Scooter | 高效率',status:'ACTIVE'}]}};
   else if(u.pathname==='/api/analytics/access')result={token:access};
   else if(u.pathname==='/api/otto/operations/access')result={token:'operations_'+'1'.repeat(64),expiresAt:Date.now()+28800000};
   else if(u.pathname==='/api/session')result={ok:true,expiresAt:Date.now()+86400000};
   else if(u.pathname==='/api/workspace/profile')result={profile:{name:'ICEMEN 工作台',avatar:null,revision:0}};
   else if(u.pathname==='/api/github/status')result={configured:false};
   else if(u.pathname==='/api/cards')result={cards:[],modules:[]};
   await route.fulfill({json:result,headers:{'Access-Control-Allow-Origin':'*'}});
  }catch(e){await route.fulfill({status:e.status||500,json:{message:e.message,error:e.code},headers:{'Access-Control-Allow-Origin':'*'}});}
 });
 context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
 const home=await context.newPage();await home.goto(base+'/#tools');await home.locator('.file-title').filter({hasText:'OTTO 智能运营'}).waitFor();
 const popup=context.waitForEvent('page');await home.locator('.file-title').filter({hasText:'OTTO 智能运营'}).click();const page=await popup;await page.waitForFunction(()=>document.body.dataset.ready==='true');assert(page.url().includes('/otto-operations.html'));assert.equal(await page.evaluate(()=>window.opener===null),true);
 assert.equal(await page.locator('#primary-tabs button').count(),5);assert.equal(await page.locator('#business-tabs button').count(),12);assert.equal(await page.locator('#operations-tabs button').count(),4);
 await page.locator('[data-tab="rules"]').click();await page.locator('#ops-run').waitFor();assert.equal(await page.locator('.ops-rule').count(),4);await page.locator('[data-edit="waste"]').click();await page.locator('#rule-form [name="minCost"]').fill('25');await page.locator('#rule-form button[type="submit"]').click();await page.locator('#operations-dialog').waitFor({state:'hidden'});
 await page.locator('#ops-run').click();await page.waitForFunction(()=>document.querySelector('#operations-message').textContent.includes('检查完成'));assert.match(await page.locator('#operations-message').innerText(),/新增 4 条/);
 const out=resolve(root,'workspace-layout-qa/otto-operations');await mkdir(out,{recursive:true});await page.screenshot({path:resolve(out,'rules-desktop.png')});
 await page.locator('[data-tab="review"]').click();assert.equal(await page.locator('[data-proposal]').count(),4);await page.locator('[data-proposal]').first().click();await page.locator('[data-decision="approved"]').click();await page.locator('#operations-dialog').waitFor({state:'hidden'});await page.locator('#proposal-status').selectOption('approved');await page.locator('[data-proposal]').first().click();await page.locator('[data-decision="manual_done"]').click();assert.match(await page.locator('#proposal-error').innerText(),/请填写/);await page.locator('#proposal-note').fill('QA：已在 OTTO 后台手工核验');await page.locator('[data-decision="manual_done"]').click();await page.locator('#operations-dialog').waitFor({state:'hidden'});await page.locator('#proposal-status').selectOption('manual_done');assert.equal(await page.locator('[data-proposal]').count(),1);
 const download=page.waitForEvent('download');await page.locator('#proposal-export').click();assert.match((await download).suggestedFilename(),/\.csv$/);
 await page.locator('[data-tab="journal"]').click();assert.match(await page.locator('#operations-content').innerText(),/记录手工处理/);
 await page.locator('[data-tab="keywords"]').click();await page.locator('#analysis-table tbody tr').waitFor();assert.equal(await page.locator('#operations-content').isVisible(),false);assert.equal(await page.locator('#analysis-content').isVisible(),true);
 await page.locator('[data-tab="help"]').click();assert.equal(await page.locator('#range-form').isVisible(),false);assert.match(await page.locator('.ops-help').innerText(),/不能直接映射/);
 await page.setViewportSize({width:390,height:844});for(const tab of ['rules','review','keywords','help']){await page.locator(`[data-tab="${tab}"]`).click();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),tab+' mobile width');}await page.screenshot({path:resolve(out,'help-mobile.png')});
 await page.setViewportSize({width:1512,height:1000});await page.locator('[data-tab="rules"]').click();await page.reload();await page.waitForFunction(()=>document.body.dataset.ready==='true');await page.locator('[data-tab="rules"]').click();await page.locator('#ops-run').waitFor();assert.match(await page.locator('.ops-rule').first().innerText(),/25/);
 await page.locator('#ops-run').click();await page.waitForFunction(()=>document.querySelector('#operations-message').textContent.includes('检查完成'));assert.match(await page.locator('#operations-message').innerText(),/新增 0 条/);
 await page.goto(base+'/otto-dashboard.html');await page.waitForFunction(()=>document.body.dataset.ready==='true');assert.equal(await page.locator('#primary-tabs button').count(),5);assert.equal(await page.locator('#business-tabs button').count(),12);assert.equal(await page.locator('#operations-tabs').count(),0);
 assert.deepEqual(errors,[]);console.log(JSON.stringify({ok:true,checks:['new-tab tool entry','existing analysis preserved','21 navigation entries','shared rule editing','real rule API against fixture caches','four recommendations','review transitions and mandatory note','CSV export','journal','mobile widths','reload persistence','duplicate suppression'],screenshots:out,pageErrors:errors}));
}finally{await browser.close();await new Promise(r=>server.close(r));}
