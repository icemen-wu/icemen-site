import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../assets/otto-market-core.js';
const C=globalThis.OttoMarketCore,data=JSON.parse(fs.readFileSync(new URL('../data/otto-market/catalog.json',import.meta.url),'utf8')),rows=data.snapshots[0].products;
test('missing numeric fields are excluded by active bounds; zero remains a real bound',()=>{
 assert.equal(C.inRange(null,'4.5',''),false);assert.equal(C.inRange(null,'',''),true);assert.equal(C.inRange(0,'','0'),true);assert.equal(C.inRange(1,'','0'),false);
 const found=C.filter(rows,{minRating:'4.5'});assert.ok(found.length>0&&found.length<rows.length);assert.ok(found.every(p=>p.rating>=4.5));assert.ok(C.filter(rows,{maxPrice:'1000'}).every(p=>p.analysisPrice!==null&&p.analysisPrice<=1000));
});
test('source cohort, normalized brands, prices and topic partition remain complete',()=>{
 assert.equal(rows.length,1394);assert.equal(new Set(rows.map(p=>p.key)).size,1394);const s=C.stats(rows);assert.equal(s.brands,116);assert.equal(s.prices,1369);assert.equal(s.median,1399);assert.equal(C.groups(rows,'topic').reduce((n,g)=>n+g.links,0),1394);assert.equal(C.groups(rows,'topic').length,7);assert.ok(rows.every(p=>p.tags.length&&p.tags.every(t=>t.evidence&&t.basis)));assert.equal(rows.filter(p=>!p.image).length,23);
});
test('multi-tag any/all and parameter filters stay aligned with current-cohort summaries',()=>{
 const tags=['电助力骑行','长续航'];const any=C.filter(rows,{tags,tagMode:'any'}),all=C.filter(rows,{tags,tagMode:'all'});assert.ok(all.length>0&&all.length<any.length);assert.ok(all.every(p=>tags.every(t=>p.tags.some(x=>x.label===t))));
 const filtered=C.filter(rows,{batteryWh:{min:600,max:750},wheelInch:{values:['28']},maxPrice:1500});assert.ok(filtered.length>0);assert.ok(filtered.every(p=>p.specs.batteryWh.values.some(v=>v>=600&&v<=750)&&p.specs.wheelInch.values.includes(28)&&p.analysisPrice<=1500));
 for(const t of C.tagStats(filtered))assert.equal(t.count,filtered.filter(p=>p.tags.some(x=>x.label===t.label)).length);
});
test('parameter extraction does not confuse assistance speed with range or tire width with wheel size',()=>{
 for(const p of rows){assert.ok(p.specs.wheelInch.values.every(v=>v>=12&&v<=36));if(/25\s*km\/h/i.test(p.title)&&!/(?:bis|Reichweite|\d[–-])\s*25\s*km\b(?!\/h)/i.test(p.title))assert.ok(!p.specs.rangeKm.values.includes(25),p.key);}
 assert.ok(rows.find(p=>/26\/27,5 Zoll/.test(p.title)).specs.wheelInch.values.includes(26));
});
test('period stocks take the last snapshot, missing stays missing, baseline has no growth',()=>{
 const p={...rows[0],key:'x',reviews:10,reviewCollectionKey:'verified-collection-a'};const snaps=[{date:'2026-01-01',products:[p]},{date:'2026-01-02',products:[{...p,reviews:12}]}],keys=new Set(['x']);
 assert.equal(C.trend(snaps,keys,'month','reviews')[0].value,12);assert.equal(C.trend(snaps,keys,'month','sales')[0].value,240);assert.equal(C.trend(snaps,keys,'day','salesDelta')[1].value,40);assert.equal(C.trend(snaps.slice(0,1),keys,'year','delta')[0].value,null);
 assert.equal(C.trend([{date:'2026-01-01',products:[{...p,reviews:null}]}],keys)[0].value,null);
 assert.equal(C.comparableDelta([p],[{...p,reviews:12,reviewCollectionKey:'other'}]).value,null);assert.equal(C.comparableDelta([p],[{...p,reviews:12,reviewCollectionKey:null}]).value,null);
});
test('review IDs and files retain real source identity; links beyond 1000 are accessible to sorting',()=>{
 assert.equal(new Set(data.reviews.map(r=>r.id)).size,data.reviews.length);if(data.meta.reviews){assert.equal(data.reviews.length,data.meta.reviews.uniqueIds);assert.equal(data.reviews.filter(r=>r.body).length,data.meta.reviews.bodies);assert.equal(data.reviewCoverage.length,1379);assert.equal(data.meta.reviews.attempted,1379);for(const [id,count,bodyCount] of [['S070Z0S0',814,695],['S01G5050',57,41]]){const c=data.reviewCoverage.find(c=>c.productId===id);assert.equal(c.records,count);assert.equal(c.publicCount,count);assert.equal(c.bodyCount,bodyCount);assert.equal(c.coverage,'complete');assert.equal(data.reviews.filter(r=>r.targetIds.includes(id)).length,count);}}else{assert.equal(data.reviews.length,653);assert.equal(data.reviews.filter(r=>r.body).length,440);}assert.ok(data.reviews.every(r=>r.id&&Number.isInteger(r.stars)&&r.stars>=1&&r.stars<=5&&r.sourceUrl));assert.equal(C.sortProducts(rows).slice(1000).length,394);
 for(const p of rows.filter(p=>p.image))assert.ok(fs.existsSync(new URL('../data/otto-market/images/'+p.image,import.meta.url)));
});
