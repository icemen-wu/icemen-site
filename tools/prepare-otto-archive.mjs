// Converts already-read native accessibility captures into a private import package.
// This script does not control a browser, authenticate, or make network requests.
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {normalizeArticle} from '../auth-service/src/otto-knowledge.js';
import {nativeArticleBody} from './otto-native-text.mjs';
import {nativeArticleLinks} from './otto-native-links.mjs';
const input=resolve(process.argv[2]||''),output=resolve(process.argv[3]||join(input,'archive.json'));
if(!process.argv[2])throw Error('Usage: node tools/prepare-otto-archive.mjs <private capture directory> [output JSON]');
const categories=globalThis.OttoKnowledgeCore.categories.map(([en])=>en),captures=[];
for(const name of await readdir(input)){if(!name.endsWith('.json')||name==='links.json'||resolve(input,name)===output)continue;try{const value=JSON.parse(await readFile(join(input,name),'utf8'));if(value.tree)captures.push({name,...value});}catch{}}
const inventory=new Map();
for(const capture of captures){let category=capture.category||'';const documentUrl=capture.tree.match(/document \(文档\).*? Value: (https:\/\/account\.otto\.market\/s\/[^\s]+)/)?.[1];
 if(!documentUrl||documentUrl.includes('/s/article/'))continue;
 if(capture.name.startsWith('payments-directory'))category='OTTO Payments';
 for(const line of capture.tree.split('\n')){
  const text=line.match(/text \(文本\) (.*)$/)?.[1]?.trim();if(!capture.category&&categories.includes(text))category=text;
  const m=line.match(/hyperlink \(链接\) (.*?) Value: (https:\/\/account\.otto\.market\/s\/article\/[^\s#?]+)/);if(!m)continue;
  const previous=inventory.get(m[2]);inventory.set(m[2],{url:m[2],title:m[1],category:previous?.category||category,sources:[...new Set([...(previous?.sources||[]),documentUrl.includes('faq-overview')?'https://account.otto.market/s/faq-overview':'https://account.otto.market/s/helpdesk'])]});
 }
}
const docs=new Map(),skipped=[];
for(const capture of captures){const m=capture.tree.match(/document \(文档\) (.*?) Value: (https:\/\/account\.otto\.market\/s\/article\/[^\s#?]+) ID: RootWebArea/);if(!m)continue;
 if(m[1]==='Error'||capture.reason?.startsWith('Source page says:'))continue;
 const [,title,url]=m;let text=capture.document_text||'';
 if(!text.includes('Homepage'))text=capture.tree.match(/Document text: ```\n([\s\S]*?)\n```/)?.[1]||'';
 const crumb=text.indexOf('Homepage');const start=text.indexOf(title,crumb);
 const ends=['\nChatter Publisher','\nYou might also be interested in these articles','\nLegal Notes'].map(t=>text.indexOf(t,start+title.length)).filter(i=>i>=0);const end=ends.length?Math.min(...ends):-1;
 const native=nativeArticleBody(capture.tree);
 if((start<0||end<0)&&!native){skipped.push({file:capture.name,url,reason:'body boundaries not verified'});continue;}
 const body=(capture.bodyText||(start>=0&&end>=0?text.slice(start+title.length,end):native.body)).replace(/\ufffc/g,'').replace(/\n[ \t\u00a0]*\n/g,'\n\n').trim();
 if(body.length<12){skipped.push({file:capture.name,url,reason:'empty body'});continue;}
 const links=nativeArticleLinks(capture.tree,body);
 const normalizeTitle=t=>t.normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
 const matches=[...inventory.values()].filter(item=>item.url===url||item.url===capture.requestedUrl||normalizeTitle(item.title)===normalizeTitle(title));
 const missingImages=Math.max(0,(native?.missingAssets||0)-(capture.images||[]).filter(i=>i.data).length);
 const observedAlias=globalThis.OttoKnowledgeCore.articleUrl(capture.requestedUrl);
 const missingPaymentSamples=capture.name==='payment-fee.json'?Math.max(0,2-(capture.images||[]).filter(i=>i.data).length):0;
 const meta=inventory.get(url)||matches[0]||{};const doc=await normalizeArticle({url,title,body,aliases:[...new Set([...matches.map(item=>item.url),...(observedAlias?[observedAlias]:[])])],category:meta.category||capture.category||(capture.name==='payment-fee.json'?'OTTO Payments':'Uncategorized'),sources:matches.length?[...new Set(matches.flatMap(item=>item.sources))]:['https://account.otto.market/s/helpdesk'],capturedAt:capture.capturedAt,images:capture.images||[],missingAssets:Math.max(capture.missingAssets||0,missingImages,missingPaymentSamples),assetsVerified:capture.assetsVerified===true,language:capture.language||'en',links});
 const previous=docs.get(url),aliases=[...new Set([...(previous?.aliases||[]),...doc.aliases])];
 if(!previous||previous.capturedAt<doc.capturedAt)docs.set(url,{...doc,aliases});
 else previous.aliases=aliases;
}
const failedUrls=captures.filter(c=>c.reason?.startsWith('Source page says:')).map(c=>globalThis.OttoKnowledgeCore.articleUrl(c.url)).filter(Boolean);
const manifest={completed:false,capturedAt:new Date().toISOString(),discoveredUrls:[...new Set([...inventory.keys(),...docs.keys(),...[...docs.values()].flatMap(d=>d.links.map(l=>globalThis.OttoKnowledgeCore.articleUrl(l.url)).filter(Boolean))])],failedUrls:[...new Set(failedUrls)],inventoryComplete:{faq:captures.some(c=>c.name==='faq-overview-full.json'&&!/button \(按钮\) Show all/.test(c.tree)),helpdesk:false}};
try{
 const audit=JSON.parse(await readFile(join(input,'directory-completeness-audit.json'),'utf8'));
 if(audit.schema==='otto-directory-audit-v1'&&audit.complete===true&&audit.mainCategories===16&&audit.productSubcategories===4&&audit.records?.length===20&&new Set(audit.records.map(r=>r.name)).size===20){
  const checks=await Promise.all(audit.records.map(async r=>/^[a-z-]+-directory-full\.json$/.test(r.name)&&Array.isArray(r.uncovered)&&r.uncovered.length===0&&createHash('sha256').update(await readFile(join(input,r.name))).digest('hex')===r.sha256));
  manifest.inventoryComplete.helpdesk=checks.every(Boolean);
 }
}catch(error){if(error.code!=='ENOENT')throw error;}
let reviewed={},reviewedLinks={},reviewedTitles={};try{reviewed=JSON.parse(await readFile(join(input,'reviewed-translations.json'),'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
try{reviewedLinks=JSON.parse(await readFile(join(input,'reviewed-links.json'),'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
try{reviewedTitles=JSON.parse(await readFile(join(input,'reviewed-titles.json'),'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
for(const doc of docs.values()){const translated=reviewed[doc.id];if(translated?.hash===doc.hash&&typeof translated.titleZh==='string'&&typeof translated.bodyZh==='string'){doc.titleZh=translated.titleZh;doc.bodyZh=translated.bodyZh;}}
for(const doc of docs.values())if(!doc.titleZh&&typeof reviewedTitles[doc.url]==='string')doc.titleZh=reviewedTitles[doc.url].slice(0,500);
for(const doc of docs.values()){const saved=reviewedLinks[doc.id];if(saved?.hash!==doc.hash)continue;for(const [index,link]of doc.links.entries()){const same=p=>p?.kind===link.kind&&p.url===link.url&&p.name===link.name,candidates=saved.links.filter(same),old=same(saved.links[index])?saved.links[index]:candidates.length===1?candidates[0]:candidates.find(l=>l.start===link.start);if(!old)continue;if(old.nameZh)link.nameZh=old.nameZh;if(globalThis.OttoKnowledgeCore.linkRange(doc,old,'zh')){link.textZh=old.textZh;link.startZh=old.startZh;}}}
await writeFile(output,JSON.stringify({schema:'otto-knowledge-v1',documents:[...docs.values()],manifest},null,2));
const archivedUrls=new Set([...docs.values()].flatMap(doc=>[doc.url,...doc.aliases]));
await writeFile(join(input,'capture-progress.json'),JSON.stringify({documents:docs.size,discovered:manifest.discoveredUrls.length,missing:manifest.discoveredUrls.filter(u=>!archivedUrls.has(u)),skipped,inventoryComplete:manifest.inventoryComplete},null,2));
console.log(JSON.stringify({output,documents:docs.size,discovered:manifest.discoveredUrls.length,skipped,inventoryComplete:manifest.inventoryComplete},null,2));
