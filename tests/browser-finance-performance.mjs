import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,extname,sep} from 'node:path';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../',import.meta.url)),baseline=process.env.BENCHMARK_BASELINE==='1',count=Number(process.env.BENCHMARK_ROWS)||15000;
const server=createServer(async(req,res)=>{try{const name=new URL(req.url,'http://local').pathname.slice(1)||'data-panel.html',file=resolve(root,name);if(!file.startsWith(root.replace(/[\\/]$/,'')+sep))return res.writeHead(403).end();let body=await readFile(file);if(name==='data-panel.html')body=Buffer.from(body.toString().replace(/<script[^>]+analytics-page\.js[^>]*><\/script>/,''));res.setHeader('Content-Type',{'.js':'text/javascript','.css':'text/css','.html':'text/html'}[extname(file)]||'application/json');res.end(body);}catch(_){res.writeHead(404).end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
try{
  await page.goto(`http://127.0.0.1:${server.address().port}/data-panel.html`);
  const cdp=await page.context().newCDPSession(page);await cdp.send('Performance.enable');
  const before=(await cdp.send('Performance.getMetrics')).metrics;
  const result=await page.evaluate(async count=>{
    document.querySelector('#analytics-view').hidden=false;document.querySelector('#orders-view').hidden=true;document.querySelector('#finance-view').hidden=false;document.querySelector('#analytics-content').hidden=false;
    window.boundsReads=0;const original=Element.prototype.getBoundingClientRect;Element.prototype.getBoundingClientRect=function(){window.boundsReads++;return original.call(this);};
    const d=window.IcemenFinanceDimensions,rows=window.fixtureRows=Array.from({length:count},(_,i)=>({group_name:'SKU-'+String(i).padStart(5,'0')+(i===7000?'-'+'长名称'.repeat(60):''),model:'型号'+i%100,brand:'品牌'+i%10,category_l1:'品类'+i%5,category_l2:'二级'+i%15,category_l3:'三级'+i%30,market:'DE',developer:'运营'+i%20,grade:'A',...Object.fromEntries(Object.keys(d.baseMetrics).map(k=>[k,i+1]))}));
    const a=window.analysis=new window.IcemenFinanceAnalysis({request:async()=>({rows}),announce:()=>{},expire:()=>{}});a.range={from:'2026-12-04',to:'2026-12-13'};a.rangeKey='performance';
    const start=performance.now();await a.load();const duration=performance.now()-start;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    return {count,durationMs:Math.round(duration),boundsReads:window.boundsReads,resultCount:a.result.length,domRows:document.querySelectorAll('#finance-flex-table tbody tr').length,cells:document.querySelectorAll('#finance-flex-table td').length};
  },count);
  const after=(await cdp.send('Performance.getMetrics')).metrics;for(const name of ['LayoutDuration','RecalcStyleDuration'])result[name+'Ms']=Math.round((after.find(m=>m.name===name).value-before.find(m=>m.name===name).value)*1000);
  console.log(JSON.stringify({baseline,...result}));
  assert.equal(result.resultCount,count);
  if(!baseline){assert.ok(result.domRows<150,'The table must keep a bounded visible window');assert.ok(result.boundsReads<100,'Initial row handles must not force a layout for every SKU');assert.ok(result.durationMs<2500,'Large SKU table should become interactive promptly');}
  if(baseline)process.exitCode=0;
  else{
    const table=page.locator('#finance-flex-table'),scroll=table.locator('..');
    await scroll.evaluate(el=>el.scrollTop=el.scrollHeight/2);await page.waitForFunction(()=>Number(document.querySelector('#finance-flex-table tbody tr[aria-rowindex]')?.getAttribute('aria-rowindex'))>5000);
    assert.ok(await table.locator('tbody tr[aria-rowindex]').evaluateAll(rows=>rows.every(row=>Math.abs(row.getBoundingClientRect().height-parseFloat(row.style.height))<1)),'Mounted finance rows must match the scroll height model');
    await table.scrollIntoViewIfNeeded();await scroll.evaluate(el=>el.scrollTop=el.scrollHeight);await page.waitForFunction(()=>document.querySelector('#finance-flex-table tbody')?.textContent.includes('SKU-00000'));
    assert.ok(await table.locator('tbody tr').count()<150);
    const download=page.waitForEvent('download');await page.locator('#finance-flex-export').click();const file=await (await download).path(),csv=await readFile(file,'utf8');assert.equal(csv.split('\r\n').length,count+1);assert.match(csv,/SKU-14999/);assert.match(csv,/SKU-00000/);
    await page.locator('#finance-flex-dim1').selectOption('model');await page.waitForFunction(()=>window.analysis.result.length===100);assert.equal(await table.locator('tbody tr').count(),100);
    await page.locator('#finance-flex-dim1').selectOption('group_name');await page.waitForFunction(()=>window.analysis.result.length===15000);await scroll.evaluate(el=>el.scrollTop=0);await page.waitForFunction(()=>document.querySelector('#finance-flex-table tbody')?.textContent.includes('SKU-14999'));
    const controls=page.locator('[data-table-size="finance-flex-table"]');await controls.locator('[data-table-height]').fill('55');await controls.locator('[data-table-height]').press('Enter');await page.waitForFunction(()=>document.querySelector('#finance-flex-table tbody tr[data-row-key]')?.style.height==='55px');
    await controls.locator('[data-table-width]').fill('185');await controls.locator('[data-table-width]').press('Enter');await page.waitForFunction(()=>Array.from(document.querySelectorAll('#finance-flex-table col')).every(c=>c.style.width==='185px'));
    await scroll.evaluate(el=>el.scrollTop=el.scrollHeight);await page.waitForFunction(()=>document.querySelector('#finance-flex-table tbody')?.textContent.includes('SKU-00000'));assert.equal(await table.locator('tbody tr[data-row-key]').last().evaluate(el=>el.style.height),'55px');
    const last=table.locator('tbody tr[data-row-key]').last(),key=await last.getAttribute('data-row-key');await last.locator('.analysis-cell-resize-row').focus();await page.keyboard.press('ArrowDown');
    await page.waitForFunction(key=>JSON.parse(localStorage.getItem('icemen.analysis.table-sizes.v1'))['finance-flex-table:products:group_name'].rows[key]>55,key);
    await controls.locator('[data-table-autofit]').click();await page.waitForFunction(()=>document.querySelector('#finance-flex-table col')?.style.width==='1200px');assert.ok(await table.locator('tbody tr').count()<150);
    // Searches and calculations include records outside the mounted scroll window.
    const skuFilter=page.locator('[data-finance-filter="sku"]');await skuFilter.locator('summary').click();await skuFilter.locator('input[type="search"]').fill('14999 00000');await skuFilter.locator('input[value="SKU-14999"]').check();await skuFilter.locator('input[value="SKU-00000"]').check();await skuFilter.locator('summary').click();assert.equal(await table.locator('tbody tr').count(),2);
    assert.equal(await page.evaluate(()=>window.analysis.result.reduce((sum,row)=>sum+row.income_gross,0)),15001);await page.locator('#finance-flex-clear').click();assert.equal(await page.evaluate(()=>window.analysis.result.length),15000);
    // The secondary SKU details table must also avoid creating all rows at once.
    await page.evaluate(async()=>{const viewer=new window.IcemenAnalytics({request:async()=>({rows:window.fixtureRows,total:window.fixtureRows.length}),announce:()=>{},active:()=>false,expire:()=>{}});viewer.snapshot={daily:[],sets:{products:{status:'complete'}}};viewer.range={from:'2026-12-04',to:'2026-12-13'};viewer.set='products';await viewer.loadDetails();});
    assert.ok(await page.locator('#analytics-table tbody tr').count()<150);await page.locator('#analytics-table').locator('..').evaluate(el=>el.scrollTop=el.scrollHeight);await page.waitForFunction(()=>document.querySelector('#analytics-table tbody')?.textContent.includes('SKU-14999'));
    assert.ok(await page.locator('#analytics-table tbody tr[aria-rowindex]').evaluateAll(rows=>rows.every(row=>Math.abs(row.getBoundingClientRect().height-parseFloat(row.style.height))<1)),'Mounted details rows must match the scroll height model');
    assert.deepEqual(errors,[]);console.log('PASS: 15,000 SKU results, bounded DOM, full export/search/sums, first/last scroll, dimension switch, bulk sizes, row resize, full-data autofit and secondary details table.');
  }
}finally{await browser.close();await new Promise(r=>server.close(r));}
