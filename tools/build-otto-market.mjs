import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const args=process.argv.slice(2),option=name=>args[args.indexOf(name)+1];
if(!args.includes('--source')||!args.includes('--output'))throw Error('Pass --source prepared.json --output site/data/otto-market');
const source=path.resolve(option('--source')),out=path.resolve(option('--output'));
try{const current=JSON.parse(await fs.readFile(path.join(out,'catalog.json'),'utf8'));if(current.meta?.reviews&&!args.includes('--review-data'))throw Error('Existing verified reviews require explicit --review-data and --verification; refusing to replace with old homepage samples.');}catch(error){if(error.code!=='ENOENT')throw error;}
if(args.includes('--review-data')&&!args.includes('--verification'))throw Error('Pass --verification for the exact review payload.');
const rawText=await fs.readFile(source,'utf8'),raw=JSON.parse(rawText),date=raw.report.collectedAt.slice(0,10);
await fs.mkdir(path.join(out,'images'),{recursive:true});
const categoryReasons={城市自行车:['城市日常出行','列表车型：Cityrad'],山地自行车:['山地骑行定位','列表车型：Mountainbike'],旅行自行车:['长途与旅行定位','列表车型：Trekking'],折叠自行车:['便携与收纳','列表车型：折叠车'],货运自行车:['载物与运输','列表车型：货运车'],三轮自行车:['三轮结构','列表车型：三轮车'],宽胎自行车:['宽胎骑行','列表车型：宽胎车'],公路与砾石自行车:['公路与砾石骑行','列表车型：公路/砾石车'],高速电助力车:['高速电助力定位','列表车型：S-Pedelec']};
const featureNames={'长续航声明':'长续航','大容量电池声明':'大容量电池','中高扭矩声明':'较高扭矩','品牌传动部件':'品牌传动部件','前置电机':'前置电机','后置电机':'后置电机','中置电机':'中置电机','低跨点':'上下车便利','折叠收纳':'便携与收纳','宽胎':'宽胎骑行','全避震':'全避震配置','液压制动':'液压制动','扭矩传感器':'扭矩传感器','应用与连接':'应用与连接','货运与载物':'载物与运输','可拆卸电池':'电池可拆卸','皮带传动':'皮带传动'};
function topic(c){if(c==='城市自行车')return '城市通勤';if(c==='山地自行车'||c==='宽胎自行车')return '山地与宽胎';if(c==='旅行自行车')return '旅行与长途';if(c==='折叠自行车')return '折叠与便携';if(['货运自行车','三轮自行车'].includes(c))return '货运与三轮';if(c==='公路与砾石自行车')return '公路与砾石';return '其他整车';}
const products=[];
function parameters(p){
 const title=p.fullTitle||p.title||'',card=(p.parameters||[]),num=s=>Number(Number(s.replace(',','.')).toFixed(6));
 const extract=(text,rx)=>[...new Set([...text.matchAll(rx)].map(m=>num(m[1])).filter(n=>Number.isFinite(n)&&n>0))];
 const spec=(label,rx)=>{const explicit=card.filter(x=>new RegExp(label,'i').test(x.label)).map(x=>x.value).join('；'),evidence=explicit||title;return {values:extract(evidence,rx),source:explicit?'列表参数':'列表标题',evidence,status:explicit?'当前卡片声明':'标题声明，子变体配置未独立核验'};};
 const result={batteryWh:spec('Akkuleistung|Akkukapazität',/(\d+(?:[.,]\d+)?)\s*Wh\b/gi),batteryAh:spec('Akkukapazität',/(\d+(?:[.,]\d+)?)\s*Ah\b/gi),batteryV:spec('Akkuspannung',/\b(\d+(?:[.,]\d+)?)\s*V(?=\b|\d)(?!-Brems)/gi),motorW:spec('Motorleistung',/(\d+(?:[.,]\d+)?)\s*(?:Watt|W)\b/gi),rangeKm:spec('Reichweite',/(\d+(?:[.,]\d+)?)\s*km\b(?!\s*\/\s*h)/gi),torqueNm:spec('Drehmoment',/(\d+(?:[.,]\d+)?)\s*N\s*[·.]?\s*m\b/gi),wheelInch:spec('Radgröße|Laufrad|Reifengröße',/(\d+(?:[.,]\d+)?)\s*-?\s*(?:Zoll|inch|["″])/gi),tireWidthInch:{values:[],source:'列表标题',evidence:title,status:'标题声明，子变体配置未独立核验'}};
 result.batteryV.values=result.batteryV.values.filter(v=>v>=20&&v<=100);
 if(result.motorW.source==='列表标题')result.motorW.values=result.motorW.values.filter(v=>!result.batteryWh.values.includes(v)||new RegExp(String(v)+'\\s*(?:Watt|W)\\s*(?:Nenn|Spitzen|Motor|Heckmotor|Frontmotor|Mittelmotor)','i').test(title));
 const size=[...title.matchAll(/\b(\d{2}(?:[.,]\d+)?)\s*["″]?\s*[x×*]\s*(\d(?:[.,]\d+)?)\s*(?:Zoll|inch|["″])?/gi)];
 for(const m of size){const wheel=num(m[1]),width=num(m[2]);if(wheel>=12&&wheel<=36&&width>=1&&width<=6){result.wheelInch.values.push(wheel);result.tireWidthInch.values.push(width);}}
 for(const m of title.matchAll(/\b(\d{2}(?:[.,]\d+)?)\s*\/\s*(\d{2}(?:[.,]\d+)?)\s*(?:Zoll|inch|["″])/gi))result.wheelInch.values.push(num(m[1]),num(m[2]));
 for(const m of title.matchAll(/\b(\d(?:[.,]\d+)?)\s*(?:Zoll|inch|["″])\s*(?:Breitreifen|breit|Fat)/gi))result.tireWidthInch.values.push(num(m[1]));
 const frameDimensions=[...title.matchAll(/\b\d{2}\s*["″]\s*[x×]\s*(\d{2}(?:[.,]\d+)?)\s*["″]/gi)].map(m=>num(m[1]));
 result.wheelInch.values=[...new Set(result.wheelInch.values)].filter(v=>v>=12&&v<=36&&!frameDimensions.includes(v));
 result.tireWidthInch.values=[...new Set(result.tireWidthInch.values)].filter(v=>v>0);
 result.gears=spec('Gänge',/(\d+)\s*(?:Gang|Gänge)?/gi);if(result.gears.source==='列表标题')result.gears.values=extract(title,/(\d+)\s*-?\s*Gang/gi);result.gears.values=result.gears.values.filter(v=>v<=40);
 result.maxLoadKg=spec('Gesamtgewicht|Belastbarkeit',/(\d+(?:[.,]\d+)?)\s*kg\b/gi);
 if(result.maxLoadKg.source==='列表标题')result.maxLoadKg.values=extract(title,/(?:max\.?\s*(?:(?:Belastung|Traglast)\s*)?|Belastbarkeit\s*:?\s*|Gesamtgewicht\s*:?\s*)(\d+(?:[.,]\d+)?)\s*kg\b/gi);
 result.frameHeightCm=spec('Rahmenhöhe',/(\d+(?:[.,]\d+)?)\s*cm\b/gi);if(result.frameHeightCm.source==='列表标题')result.frameHeightCm.values=[];
 return result;
}
for(const p of raw.products.filter(p=>p.isBicycle)){
 const href=p.variantHref||p.href,key=href.split('#')[0],tagMap=new Map();
 const add=(label,evidence,basis='列表卖点推断')=>{if(!tagMap.has(label))tagMap.set(label,{label,basis,evidence});};
 if(p.kind==='电动')add('电助力骑行','列表标题与车型归类：电动','车型归类推断');
 if(p.kind==='非电动')add('人力骑行','列表标题与车型归类：非电动','车型归类推断');
 const reason=categoryReasons[p.category];if(reason)add(reason[0],reason[1],'车型归类推断');
 for(const f of p.features||[])add(featureNames[f]||f,[p.fullTitle,p.differentiation].filter(Boolean).join('；'));
 if(!tagMap.size)add('骑行用途待细分',p.fullTitle||p.title,'信息不足，需详情核实');
 let image='';if(p.imagePath){image=path.basename(p.imagePath);await fs.copyFile(p.imagePath,path.join(out,'images',image));}
 products.push({id:p.rowId,key,productId:p.productId,variationId:p.variationId||'',href,title:p.fullTitle||p.title,shortTitle:p.title,brand:p.brand,brandNorm:p.brandNorm,brandKnown:p.brandNorm!=='品牌未取得',kind:p.kind,category:p.category,topic:topic(p.category),price:p.price??null,analysisPrice:p.analysisPrice??null,priceCaveat:p.priceCaveat||'',reviews:p.reviewCount??null,rating:p.ratingDisplay??null,ratingBasis:p.ratingBasis||'',sellingPoints:p.sellingPoints||'',differentiation:p.differentiation||'',battery:p.battery||'',range:p.range||'',motor:p.motor||'',torque:p.torque||'',parameters:p.parameters||[],specs:parameters(p),cardText:p.text||'',features:p.features||[],tags:[...tagMap.values()],image,sourceUrl:p.sourceUrl,observedAt:p.observedAt,reviewCoverage:p.reviewCoverage||'未采集正文',reviewSource:p.exactRatingSource||'',reviewCollectionKey:null,aliases:p.aliases||[],occurrences:p.occurrences||[]});
}
for(const p of products){
 p.tags=p.tags.filter(t=>t.label!=='品牌传动部件');
 const component=p.title.match(/\b(?:Shimano|SRAM|Enviolo|Rohloff)\b/ig);
 const componentNames=[...new Set((component||[]).map(n=>n.toLowerCase()))].map(key=>({shimano:'Shimano',sram:'SRAM',enviolo:'Enviolo',rohloff:'Rohloff'}[key]));
 const transmissionKnown=/Gang|Schalt|Nexus|Tourney|Kett|Deore|GRX|Ultegra|Altus|Acera|Alivio|Cues|Enviolo|Rohloff|(?:Shimano|SRAM)[\s-]*\d|Speed/i.test(p.title);
 for(const name of componentNames)p.tags.push({label:name+(transmissionKnown?' 变速组件声明':' 组件声明（类型未核实）'),basis:'列表标题声明；组件型号按原文，未做实物核验',evidence:p.title});
 p.sellingPoints=p.sellingPoints.replace(/品牌传动部件/g,componentNames.length?componentNames.join(' / ')+(transmissionKnown?' 变速组件声明':' 组件声明（类型未核实）'):'组件品牌未核实');
 const value=rx=>p.parameters.filter(x=>rx.test(x.label)).map(x=>x.value).join(' / ')||'未取得';
 p.frameMaterial=value(/^Rahmen$/i);p.transmission=value(/^Schaltung$/i);
 if(p.frameMaterial==='未取得'){const m=p.title.match(/Aluminiumrahmen|Alurahmen|Alu-Rahmen|Stahlrahmen|Carbonrahmen|Carbon-Rahmen/i);if(m)p.frameMaterial=m[0]+'（标题声明）';}
 if(p.transmission==='未取得'){const m=p.title.match(/Kettenschaltung|Nabenschaltung|Riemenantrieb|Riemenschaltung/ig);if(m)p.transmission=[...new Set(m)].join(' / ')+'（标题声明）';}
 p.brakes=[...new Set((p.title.match(/(?:hydraulische[nr]?\s+)?Scheibenbremsen?|V-Bremsen?|Rücktrittbremsen?|Hydraulikbremsen?/ig)||[]))].join(' / ')||'未取得';
 p.differentiation=p.differentiation.replace(/(?:续航|Reichweite)[^；;。]*25\s*km\s*\/\s*h[^；;。]*/gi,'助力速度声明 25 km/h');
}
const ids=new Set(products.map(p=>p.productId)),reviews=raw.reviews.filter(r=>(r.targetIds||[]).some(id=>ids.has(id))).map(r=>({id:r.id,productId:r.productId,targetIds:r.targetIds,title:r.title||'',body:r.body||'',stars:r.stars,dateText:r.dateText,author:r.author,seller:r.seller,variant:r.variant,themes:r.themes||[],cnSummary:r.cnSummary,sourceUrl:r.sourceUrl,observedAt:r.observedAt}));
const data={schema:'otto-market-v1',meta:{asOf:date,source:'https://www.otto.de/fahrraeder/e-bikes/',builtAt:new Date().toISOString(),sourceSha256:crypto.createHash('sha256').update(rawText).digest('hex'),sourcePages:14,detailStatus:'3 次详情探针返回 OTTO 错误页；详情未全量采集',sourceReviewIds:raw.report.reviewIds,sourceReviewBodies:raw.report.reviewBodies,note:'此入口中的非电动车来自相关推荐，不代表完整非电动市场。购买理由标签为页面卖点/车型推断，未经购买动机调查证实。'},snapshots:[{date,capturedAt:raw.report.collectedAt,products}],reviews,reviewCoverage:raw.reviewCoverage.filter(x=>ids.has(x.productId)).map(({target,...x})=>x)};
await fs.writeFile(path.join(out,'catalog.json'),JSON.stringify(data));
if(args.includes('--review-data'))execFileSync(process.execPath,[fileURLToPath(new URL('./integrate-otto-market-reviews.mjs',import.meta.url)),'--catalog',path.join(out,'catalog.json'),'--review-data',option('--review-data'),'--verification',option('--verification')],{stdio:'inherit'});
const finalData=args.includes('--review-data')?JSON.parse(await fs.readFile(path.join(out,'catalog.json'),'utf8')):data;
console.log(JSON.stringify({date,products:products.length,brands:new Set(products.filter(p=>p.brandKnown).map(p=>p.brandNorm)).size,images:products.filter(p=>p.image).length,reviews:finalData.reviews.length,bodies:finalData.reviews.filter(r=>r.body).length,tags:new Set(finalData.snapshots.at(-1).products.flatMap(p=>p.tags.map(t=>t.label))).size}));
