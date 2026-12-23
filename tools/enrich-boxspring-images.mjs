import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';

const arg=(name,fallback)=>{const i=process.argv.indexOf(name);return i>=0?process.argv[i+1]||fallback:fallback;};
const root=arg('--root','data/otto-market');
const captureRoot=arg('--capture-root','D:/报告/.otto-full-capture');
const download=process.argv.includes('--download');
const sourceFile=path.join(root,'boxspring.json');
const webFile=path.join(root,'boxspring-web.json');
const detailFile=path.join(root,'boxspring-web-details.json');
const imageDir=path.join(root,'images');

const uuidFromUrl=url=>{try{const u=new URL(url);if(u.hostname!=='i.otto.de')return null;const m=u.pathname.match(/^\/i\/otto\/([a-f0-9-]{36})$/i);return m?m[1].toLowerCase():null;}catch{return null;}};
const canonical=url=>{const id=uuidFromUrl(url);return id?`https://i.otto.de/i/otto/${id}`:null;};
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const extension=(bytes,type='')=>{if(bytes[0]===0xff&&bytes[1]===0xd8)return 'jpg';if(bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP')return 'webp';if(bytes.subarray(0,4).toString()===Buffer.from([0x89,0x50,0x4e,0x47]).toString())return 'png';if(type.includes('webp'))return 'webp';if(type.includes('png'))return 'png';return 'jpg';};

const captureFiles=(await fs.readdir(captureRoot)).filter(f=>/^boxspring-page-\d+\.json$/.test(f));
const cards=new Map();
for(const file of captureFiles){
  const page=JSON.parse(await fs.readFile(path.join(captureRoot,file),'utf8'));
  for(const item of page.items||[]){
    const imageUrl=String(item.imageUrl||'');
    const id=uuidFromUrl(imageUrl);
    if(!item.href||!id)continue;
    const old=cards.get(item.href);
    if(!old||(!old.imageUrl&&imageUrl))cards.set(item.href,{href:item.href,imageUrl,uuid:id,page:page.page,sourceUrl:page.actualUrl||page.sourceUrl});
  }
}

const source=JSON.parse(await fs.readFile(sourceFile,'utf8'));
const web=JSON.parse(await fs.readFile(webFile,'utf8'));
const sourceProducts=source.snapshots.at(-1).products;
const webProducts=web.snapshots.at(-1).products;
const byKey=new Map(sourceProducts.map(p=>[p.key,p]));
const existingFiles=new Set((await fs.readdir(imageDir).catch(()=>[])).filter(f=>/^recovered-boxspring-[a-f0-9-]{36}\.(?:jpg|png|webp)$/i.test(f)));
await fs.mkdir(imageDir,{recursive:true});
const cache=new Map();
let candidates=0,filled=0,downloaded=0,failed=0,skippedExisting=0;
const recovered=[];

async function getLocal(card){
  if(cache.has(card.uuid))return cache.get(card.uuid);
  const filename=`recovered-boxspring-${card.uuid}.jpg`;
  const full=path.join(imageDir,filename);
  if(existingFiles.has(filename)){const bytes=await fs.readFile(full);const result={filename,sha256:hash(bytes),bytes:bytes.length};cache.set(card.uuid,result);skippedExisting++;return result;}
  if(!download)return null;
  try{
    const response=await fetch(card.imageUrl,{signal:AbortSignal.timeout(30000)});
    if(!response.ok)throw Error(`HTTP ${response.status}`);
    const bytes=Buffer.from(await response.arrayBuffer());
    if(bytes.length<1000)throw Error('image_too_small');
    const ext=extension(bytes,response.headers.get('content-type')||'');
    const actual=`recovered-boxspring-${card.uuid}.${ext}`;
    await fs.writeFile(path.join(imageDir,actual),bytes);
    const result={filename:actual,sha256:hash(bytes),bytes:bytes.length};cache.set(card.uuid,result);downloaded++;return result;
  }catch(error){failed++;return null;}
}

for(const p of sourceProducts){
  if(p.image||p.imageUrl)continue;
  const card=cards.get(p.key);if(!card)continue;candidates++;
  const local=await getLocal(card);if(!local)continue;
  const evidence={source:'OTTO类目列表卡片',sourceUrl:card.sourceUrl,cardHref:card.href,cardPage:card.page,imageUrl:card.imageUrl,uuid:card.uuid,match:'exact_href',observedAt:source.snapshots.at(-1).capturedAt};
  Object.assign(p,{image:local.filename,imageUrl:card.imageUrl,imageMatch:'card_exact',imageEvidence:evidence});filled++;
  recovered.push({key:p.key,productId:p.productId,image:local.filename,imageUrl:card.imageUrl,uuid:card.uuid,match:'card_exact',sourceUrl:card.sourceUrl,cardPage:card.page,observedAt:evidence.observedAt,sha256:local.sha256});
}
const sourceByKey=new Map(sourceProducts.map(p=>[p.key,p]));
for(const p of webProducts){
  const s=sourceByKey.get(p.key);if(!s)continue;
  if(s.imageMatch==='card_exact'&&s.image){p.image=s.image;p.imageUrl=s.imageUrl;p.imageMatch=s.imageMatch;p.imageEvidence=s.imageEvidence;}
  else if(!p.image&&!p.imageUrl&&s.image){p.image=s.image;p.imageUrl=s.imageUrl;p.imageMatch=s.imageMatch;p.imageEvidence=s.imageEvidence;}
}
for(const [key,e] of Object.entries((await fs.readFile(detailFile,'utf8').then(JSON.parse)).entries||{})){
  const s=sourceByKey.get(key.split('|').slice(1).join('|'));
  if(s?.imageEvidence)e.imageEvidence=s.imageEvidence;
}
for(const p of sourceProducts){
  if(p.imageEvidence?.source==='OTTO类目列表卡片'&&!recovered.some(x=>x.key===p.key))recovered.push({key:p.key,productId:p.productId,image:p.image,imageUrl:p.imageUrl,uuid:p.imageEvidence.uuid,match:'card_exact',sourceUrl:p.imageEvidence.sourceUrl,cardPage:p.imageEvidence.cardPage,observedAt:p.imageEvidence.observedAt});
}
source.meta.imageEnrichment={version:'20261223-v2',method:'严格按OTTO类目卡片href对应的主图UUID补充；不使用推荐/导航图',candidates,filled,downloaded,failed,skippedExisting};
web.meta.imageEnrichment=source.meta.imageEnrichment;
await fs.writeFile(sourceFile,JSON.stringify(source));
await fs.writeFile(webFile,JSON.stringify(web));
const details=JSON.parse(await fs.readFile(detailFile,'utf8'));
for(const [key,e] of Object.entries(details.entries||{})){const s=sourceByKey.get(key.split('|').slice(1).join('|'));if(s?.imageEvidence)e.imageEvidence=s.imageEvidence;}
await fs.writeFile(detailFile,JSON.stringify(details));
await fs.writeFile(path.join(root,'boxspring-card-image-recovery.json'),JSON.stringify({schema:'otto-boxspring-card-image-recovery-v1',entries:recovered,meta:{generatedAt:new Date().toISOString(),method:'OTTO类目卡片精确href对应主图',count:recovered.length}}));
console.log(JSON.stringify({captureFiles:captureFiles.length,cardCandidates:cards.size,candidates,filled,downloaded,failed,skippedExisting,sourceImages:sourceProducts.filter(p=>p.image||p.imageUrl).length,webImages:webProducts.filter(p=>p.image||p.imageUrl).length}));
