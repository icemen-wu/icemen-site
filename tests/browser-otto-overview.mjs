import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url)),range={from:'2026-12-08',to:'2026-12-14'},errors=[];
const fixtures={
 campaign:[{date:'2026-12-08',campaignId:'c1',cost:35,sales:50,clicks:20,views:1000},{date:'2026-12-09',campaignId:'c1',cost:20,sales:0,clicks:18,views:900}],
 orders:[{date:'2026-12-08',orderId:'o1',status:'SENT',quantity:1,sales:100,currency:'EUR'},{date:'2026-12-09',orderId:'o2',status:'CANCELLED_BY_PARTNER',quantity:1,sales:80,currency:'EUR'}],
 inventory:[{sku:'LOW-1',quantity:3},{sku:'ZERO-1',quantity:0},{sku:'OK-1',quantity:60}]
};
const server=createServer(async(req,res)=>{try{const path=resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://local').pathname));const body=await readFile(path);res.writeHead(200,{'Content-Type':({'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.svg':'image/svg+xml'})[extname(path)]||'application/octet-stream'});res.end(body);}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
 const context=await browser.newContext({viewport:{width:1440,height:1050}});await context.addInitScript(()=>localStorage.setItem('icemen.analytics.page.access.v1','analytics_'+'0'.repeat(64)));
 await context.route('https://api.icemen.bond/**',async route=>{const req=route.request(),u=new URL(req.url()),type=u.searchParams.get('type');let result={configured:true};if(u.pathname==='/api/otto/analysis'){const rows=fixtures[type]||[];result={type,label:type,snapshot:{type,range,updatedAt:'2026-12-15T10:00:00Z',total:rows.length,complete:true,source:'QA fixtures',basis:'QA',rows},job:{status:'complete',stage:'complete',message:''}};}else if(u.pathname==='/api/otto/status')result={configured:true};else if(u.pathname==='/api/otto/ads/campaigns')result={data:{campaigns:[{campaignId:'c1',name:'测试活动',campaignType:'MANUAL',status:'ACTIVE'}]}};await route.fulfill({json:result,headers:{'Access-Control-Allow-Origin':'*'}});});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'/otto-dashboard.html',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.body.dataset.ready==='true');await page.waitForFunction(()=>document.querySelector('#overview-content .overview-insights'));
 assert.equal(await page.locator('#overview-content .overview-insights').count(),1);assert.match(await page.locator('#overview-content').innerText(),/运营数据分析/);assert.match(await page.locator('#overview-content').innerText(),/零库存 SKU|取消订单比例偏高/);
 const cards=await page.locator('#overview-content>.overview-grid>.analysis-card').count();assert.equal(cards,3);const gap=await page.locator('#overview-content>.overview-grid').evaluate(el=>getComputedStyle(el).gap);assert.equal(gap,'10px');
 const out=resolve(root,'workspace-layout-qa/otto-overview');await mkdir(out,{recursive:true});await page.screenshot({path:resolve(out,'desktop.png'),fullPage:false});await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:resolve(out,'mobile.png'),fullPage:false});assert.deepEqual(errors,[]);console.log(JSON.stringify({ok:true,cards,insights:true,gap,desktop:resolve(out,'desktop.png'),mobile:resolve(out,'mobile.png'),pageErrors:errors}));
}finally{await browser.close();await new Promise(r=>server.close(r));}
