import fs from 'node:fs/promises';
const root='data/otto-market',headers=['类目','产品名称','品牌','Artikel-Nr.完整编号','原商品族ID','原variationId','本次页面选中variationId','列表内部编号（非完整Artikel-Nr.）','原始完整链接','标价状态','原因','详情实际尝试时刻','产品资料来源日期'];
const csv=rows=>'\ufeff'+[headers,...rows].map(row=>row.map(v=>{let s=String(v??'');if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}).join(',')).join('\r\n');
const all=[],summary=[];
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
for(const [category,label]of [['bikes','自行车'],['scooter','滑板车'],['boxspring','箱床']]){
 const data=JSON.parse(await fs.readFile(`${root}/${category}-web.json`,'utf8')),snapshot=data.snapshots.at(-1),products=snapshot.products,missing=products.filter(p=>typeof p.price!=='number'||!Number.isFinite(p.price));
 const rows=missing.map(p=>[label,p.title,p.brandNorm,p.articleNumber,p.productId,p.variationId,p.selectedVariationIdEvidence?.value,p.listingArticleNumber,p.key,'缺失，非0',p.priceCaveat||'未取得可核验标价；尚待逐条详情补采',p.priceAttempt?.attemptedAt||p.priceAttempt?.observedAt||p.priceAttempt?.savedAt||'',snapshot.date]);
 await fs.writeFile(`${root}/${category}-missing-prices.csv`,csv(rows));all.push(...rows);
 summary.push({category,label,links:products.length,priced:products.length-missing.length,missingPrices:missing.length,articleNumbers:products.filter(p=>p.articleNumber).length,detailObservedOnAuditDate:products.filter(p=>p.priceObservedAt&&new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(p.priceObservedAt))===today).length,firstMissing:missing.slice(0,5).map(p=>({title:p.title,key:p.key,productId:p.productId,variationId:p.variationId,reason:p.priceCaveat})),sourceDate:snapshot.date});
}
await fs.writeFile(`${root}/all-missing-prices.csv`,csv(all));
const report={generatedAt:new Date().toISOString(),auditDate:today,timeZone:'Asia/Shanghai',scope:'当前已保存类目链接的缺价核对，不代表本次全市场重新抓取',categories:summary,totalMissing:all.length};
await fs.writeFile(`${root}/price-audit.json`,JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
