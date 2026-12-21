import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import '../assets/otto-analysis-core.js';
const root=fileURLToPath(new URL('../',import.meta.url)),day=globalThis.OttoAnalysisCore.availableRange().max,errors=[];
const fixtures={campaign:[{date:day,campaignId:'c1',cost:35,sales:50,clicks:20,views:1000},{date:day,campaignId:'c1',cost:20,sales:0,clicks:18,views:900},{date:day,campaignId:'c2',cost:30,sales:0,clicks:10,views:1000}],orders:[{date:day,sku:'ZERO-1',itemId:'i1',orderId:'o1',status:'SENT',quantity:1,sales:100,currency:'EUR'},{date:day,sku:'LOW-1',itemId:'i2',orderId:'o2',status:'CANCELLED_BY_PARTNER',quantity:1,sales:80,currency:'EUR'}],inventory:[{sku:'LOW-1',quantity:3},{sku:'ZERO-1',quantity:0},{sku:'DORMANT',quantity:0},{sku:'OK-1',quantity:60}]};
const server=createServer(async(req,res)=>{try{const path=resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://local').pathname));if(!path.startsWith(root.endsWith(sep)?root:root+sep))throw Error();const body=await readFile(path);res.writeHead(200,{'Content-Type':({'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.svg':'image/svg+xml'})[extname(path)]||'application/octet-stream'});res.end(body);}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 const context=await browser.newContext({viewport:{width:1440,height:1050}});await context.addInitScript(()=>localStorage.setItem('icemen.analytics.page.access.v1','analytics_'+'0'.repeat(64)));
 await context.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());if(u.origin===base)return route.continue();if(u.origin!=='https://api.icemen.bond')return route.abort();const input=req.method()==='POST'?req.postDataJSON():Object.fromEntries(u.searchParams),type=input.type;let result={configured:true};
  if(u.pathname==='/api/otto/analysis'){const rows=fixtures[type]||[];result={type,label:type,snapshot:{type,schemaVersion:['campaign','keyword','product','orders'].includes(type)?3:2,range:type==='inventory'?null:{from:input.from,to:input.to},updatedAt:new Date().toISOString(),version:'qa-'+type,total:rows.length,complete:true,source:'QA fixtures',basis:'QA',rows},job:{status:'complete',stage:'complete',message:''}};}
  else if(u.pathname==='/api/otto/ads/campaigns')result={data:{campaigns:[{campaignId:'c1',name:'测试活动',campaignType:'MANUAL',status:'ACTIVE'},{campaignId:'c2',name:'待复核活动',status:'ACTIVE'}]}};
  await route.fulfill({json:result,headers:{'Access-Control-Allow-Origin':'*'}});
 });
 const out=resolve(root,'workspace-layout-qa/otto-overview');await mkdir(out,{recursive:true});const measured=[];
 for(const name of ['otto-dashboard.html','otto-operations.html']){
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'/'+name,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.body.dataset.ready==='true');
  await page.locator('[data-insight="stock-demand-zero"]').waitFor();await page.locator('[data-insight="ad-acos"]').waitFor();
  assert.match(await page.locator('[data-insight="ad-acos"]').innerText(),/170.0%/);assert.match(await page.locator('[data-insight="stock-demand-zero"]').innerText(),/ZERO-1/);assert.doesNotMatch(await page.locator('[data-insight="stock-demand-zero"]').innerText(),/DORMANT/);assert.equal(await page.locator('.overview-grid>.analysis-card').count(),3);
  const insights=await page.locator('.overview-insights').boundingBox(),kpi=await page.locator('.overview-grid>.analysis-card').first().boundingBox();assert(insights.y+insights.height<=kpi.y+1);
  const range=await page.locator('#range-form').boundingBox();assert(Math.abs(insights.y-range.y-range.height-4)<1,`${name} overview gap ${insights.y-range.y-range.height}`);
  await page.screenshot({path:resolve(out,name+'-desktop.png')});
  await page.locator('.overview-references summary').click();await page.locator('[name="acos"]').fill('200');await page.locator('#overview-settings button').click();assert.match(await page.locator('[data-insight="ad-acos"] strong').innerText(),/参考线内/);
  await page.reload();await page.locator('[data-insight="ad-acos"]').waitFor({state:'attached'});assert.equal(await page.locator('[name="acos"]').inputValue(),'200');
  await page.locator('.overview-references summary').click();await page.locator('[name="acos"]').fill('40');await page.locator('#overview-settings button').click();
  await page.setViewportSize({width:390,height:844});await page.locator('.overview-insights').evaluate(el=>{window.scrollTo(0,el.getBoundingClientRect().top+scrollY-12);document.getElementById('toast').hidden=true;});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:resolve(out,name+'-mobile.png')});
  await page.setViewportSize({width:1440,height:1050});await page.locator('[data-insight="ad-acos"] [data-go]').click();await page.waitForFunction(()=>document.querySelector('#analysis-filters')?.offsetHeight>0&&document.querySelector('#analysis-kpis strong')?.textContent!=='—');
  const filters=await page.locator('#analysis-filters').boundingBox(),combination=await page.locator('#analysis-combination').boundingBox(),gap=combination.y-filters.y-filters.height;assert(Math.abs(gap-4)<1,`${name} filter gap ${gap}`);measured.push({page:name,gap});
  if(name==='otto-dashboard.html'){
   await page.locator('[data-tab="overview"]').click();await page.locator('#otto-layout-toggle').click();await page.locator('.overview-insights .otto-layout-hide').click();await page.waitForFunction(()=>document.querySelector('.overview-insights').classList.contains('otto-layout-hidden'));await page.locator('#otto-layout-modules-top').click();await page.locator('[data-layout-module="overview:insights"]').check();await page.locator('#otto-layout-visibility-done').click();await page.locator('.overview-insights').waitFor();
   const before=await page.locator('.overview-insights').evaluate(el=>el.style.order);await page.locator('.overview-insights .otto-layout-move').focus();await page.keyboard.press('ArrowDown');assert.notEqual(await page.locator('.overview-insights').evaluate(el=>el.style.order),before);await page.locator('#otto-layout-toggle').click();
  }
  await page.close();
 }
 assert.deepEqual(errors,[]);console.log(JSON.stringify({ok:true,measured,pageErrors:errors,screenshots:out}));
}finally{await browser.close();await new Promise(r=>server.close(r));}
