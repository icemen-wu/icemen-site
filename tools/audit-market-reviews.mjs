import fs from 'node:fs/promises';
const root='data/otto-market',categories=[],failures=[],globalReviews=new Map();
const headers=['类目','产品名称','商品族ID','原变体ID','原始完整链接','评论状态','公开计数','已采条数','正文数','实际尝试时刻','失败原因','评论入口'];
const csv=rows=>'\ufeff'+[headers,...rows].map(row=>row.map(v=>{let s=String(v??'');if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}).join(',')).join('\r\n');
for(const [category,label] of [['bikes','自行车'],['scooter','滑板车'],['boxspring','箱床']]){
 const d=JSON.parse(await fs.readFile(`${root}/${category}-web.json`)),r=JSON.parse(await fs.readFile(`${root}/${d.reviewFile}`)).reviews,ps=d.snapshots.at(-1).products,coverage=d.reviewCoverage,rows=[];
 for(const item of r){const old=globalReviews.get(item.id);if(!old||(!old.body&&item.body))globalReviews.set(item.id,item);}
 for(const c of coverage.filter(c=>c.coverage!=='complete'))for(const p of ps.filter(p=>p.productId===c.productId))rows.push([label,p.title,p.productId,p.variationId,p.key,c.coverage,c.publicCount,c.records??c.captured,c.bodyCount,c.lastAttempt?.attemptedAt||c.attemptedAt,(c.lastAttempt?.errors||c.errors||[c.reason||c.error||'未取得完整证据']).join('；'),'https://www.otto.de/kundenbewertungen/'+p.productId.replace(/^C/,'')+'/?sort=byDate']);
 await fs.writeFile(`${root}/${category}-incomplete-reviews.csv`,csv(rows));failures.push(...rows);
 categories.push({category,label,links:ps.length,families:coverage.length,attempted:coverage.filter(c=>c.attempted!==false&&c.coverage!=='unattempted').length,complete:coverage.filter(c=>c.coverage==='complete').length,partial:coverage.filter(c=>c.coverage==='partial').length,failed:coverage.filter(c=>c.coverage==='unavailable').length,uniqueReviews:r.length,bodies:r.filter(r=>r.body).length,missingLinks:rows.length});
}
await fs.writeFile(`${root}/all-incomplete-reviews.csv`,csv(failures));
const report={generatedAt:new Date().toISOString(),scope:'已保存有效采集及本轮补采合并覆盖；不表示全部记录均于今日刷新。完整指当次实采分页与当时公开计数一致。',categories,globalUniqueReviews:globalReviews.size,globalBodies:[...globalReviews.values()].filter(r=>r.body).length};
await fs.writeFile(`${root}/review-audit.json`,JSON.stringify(report,null,2));console.log(JSON.stringify(report));
