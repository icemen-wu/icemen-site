(function(root){
 'use strict';
 const rules={
  batteryWh:[/(\d+(?:[.,]\d+)?)\s*Wh\b/gi,1,5000],
  batteryAh:[/(\d+(?:[.,]\d+)?)\s*Ah\b/gi,1,100],
  batteryV:[/(\d+(?:[.,]\d+)?)\s*V(?=\b|\d)(?![- ]?Brems)/gi,20,100],
  motorW:[/(\d+(?:[.,]\d+)?)\s*(?:Watt|W)\b/gi,20,5000],
  torqueNm:[/(\d+(?:[.,]\d+)?)\s*N\s*[·.]?\s*m\b/gi,5,300],
  rangeKm:[/(\d+(?:[.,]\d+)?)\s*km\b(?!\s*\/\s*h)/gi,5,500],
  wheelInch:[/(\d+(?:[.,]\d+)?)\s*(?:Zoll|inch|["″])/gi,12,36],
  tireWidthInch:[/(?:Reifenbreite|Tire\s*width)\s*:?\s*(\d+(?:[.,]\d+)?)\s*(?:Zoll|inch|["″])/gi,1,6],
  gears:[/(\d+)\s*-?\s*(?:Gang|Gänge|Gears)\b/gi,1,40],
  maxLoadKg:[/(?:zul(?:ässiges|ässige|\.)?\s*(?:Gesamtgewicht)?|Gesamtgewicht|Belastbarkeit|Traglast|max(?:imale)?\.?\s*(?:Belastung|Zuladung))\s*:?\s*(\d+(?:[.,]\d+)?)\s*kg\b/gi,20,500],
  frameHeightCm:[/(?:Rahmenhöhe|Frame\s*height)\s*:?\s*(\d+(?:[.,]\d+)?)\s*cm\b/gi,20,80]
 };
 function extract(text,{source='列表原始文字',sourceUrl='',observedAt='',image=false}={}){
  const specs={},clean=String(text||'').replace(/\u00a0/g,' ');
  for(const [field,[rx,min,max]]of Object.entries(rules)){
   const matches=[...clean.matchAll(rx)].filter(m=>{const n=Number(m[1].replace(',','.'));return n>=min&&n<=max;});
   if(!matches.length)continue;
   const values=[...new Set(matches.map(m=>Number(m[1].replace(',','.'))))];
   const evidence=[...new Set(matches.map(m=>clean.slice(Math.max(0,m.index-55),Math.min(clean.length,m.index+m[0].length+55)).trim()))].join('；');
   specs[field]={values,source,sourceUrl,observedAt,evidence,status:image?'图片文字识别，待人工核验':'页面明确声明，未做实测',reviewRequired:image};
  }
  // Never infer Wh from V×Ah, a wheel from 700C, or power from torque.
  return specs;
 }
 function merge(products,entries){
  const byKey=new Map((entries||[]).map(e=>[e.key,e]));
  return products.map(p=>{const extra=byKey.get(p.key);if(!extra)return p;const specs={...p.specs};
   for(const [k,e] of Object.entries(extra.specs||{})){
    if(!rules[k]||e.reviewRequired||!Array.isArray(e.values)||!e.evidence||!e.source)continue;
    const [,min,max]=rules[k],values=[...new Set(e.values.filter(v=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max))];
    if(!values.length)continue;
    if(!specs[k]?.values?.length)specs[k]={...e,values};
    else if(values.some(v=>!specs[k].values.includes(v)))specs[k]={...specs[k],additionalEvidence:[...(specs[k].additionalEvidence||[]),e],status:specs[k].status+'；补采值存在差异，保留原值待核验'};
   }
   return {...p,specs};
  });
 }
 function decode(text){return text.replace(/&(?:amp|quot|apos|lt|gt|nbsp);|&#(?:x[0-9a-f]+|\d+);/gi,m=>{const named={'&amp;':'&','&quot;':'"','&apos;':"'",'&lt;':'<','&gt;':'>','&nbsp;':' '};if(named[m])return named[m];const value=m.slice(2,-1);const code=value[0].toLowerCase()==='x'?parseInt(value.slice(1),16):Number(value);return code>0&&code<=0x10ffff?String.fromCodePoint(code):'';});}
 function fromHtml(html,url){
  if(/KPSDK|captcha|Access Denied|unusual traffic|Zugriff verweigert/i.test(html)&&html.length<20000)return {blocked:true,text:'',images:[]};
  const pieces=[],images=[];
  for(const m of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
   try{const walk=node=>{if(Array.isArray(node))return node.forEach(walk);if(!node||typeof node!=='object')return;if(node['@type']==='Product'||Array.isArray(node['@type'])&&node['@type'].includes('Product')){if(typeof node.name==='string')pieces.push(node.name);if(typeof node.description==='string')pieces.push(node.description);for(const p of node.additionalProperty||[])if(typeof p.name==='string'&&typeof p.value==='string')pieces.push(p.name+': '+p.value);for(const i of [node.image].flat())if(typeof i==='string')images.push(i);}if(node['@graph'])walk(node['@graph']);};walk(JSON.parse(m[1]));}catch{}
  }
  // Structured spec tables and definition lists only; exclude recommendations/prices/reviews.
  for(const m of html.matchAll(/<(table|dl)\b[^>]*>([\s\S]*?)<\/\1>/gi)){
   const text=decode(m[2].replace(/<\/(?:td|th|dt)>/gi,': ').replace(/<\/(?:tr|dd)>/gi,'\n').replace(/<[^>]*>/g,' ')).trim();
   if(/Akku|Motor|Drehmoment|Rahmenhöhe|Reichweite|Gesamtgewicht|Laufrad/i.test(text))pieces.push(text);
  }
  return {blocked:false,text:decode(pieces.join('\n').replace(/<[^>]*>/g,' ')),images:[...new Set(images)].filter(i=>{try{return new URL(i,url).protocol==='https:';}catch{return false;}})};
 }
 const api={extract,merge,fromHtml};root.MarketSpecsCore=api;if(typeof module==='object')module.exports=api;
})(globalThis);
