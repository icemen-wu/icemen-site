// Recover missing product images from verified, archived OTTO review-page sidebars.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
const option=(key,fallback)=>process.argv.includes(key)?process.argv[process.argv.indexOf(key)+1]:fallback;
const archive=option('--archive');if(!archive)throw Error('Provide the verified review collection --archive directory.');
const output=option('--output','data/otto-market/image-recovery.json'),imageDir=resolve('data/otto-market/images');
const data=JSON.parse(await readFile(option('--catalog','data/otto-market/catalog.json'),'utf8'));
const decode=text=>text.replace(/&#x([\da-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16))).replace(/&amp;/g,'&').replace(/&quot;/g,'"');
const sha=buffer=>createHash('sha256').update(buffer).digest('hex'),entries=[],unavailable=[];
await mkdir(imageDir,{recursive:true});
for(const p of data.snapshots.at(-1).products.filter(p=>!p.image)){
 try{
  const target=JSON.parse(await readFile(join(archive,'targets',p.productId+'.json'),'utf8')),page=target.pages.find(page=>page.page===1&&page.status===200);
  if(!target.identityEvidence?.verified||!page)throw Error('no_verified_review_page');
  const raw=gunzipSync(await readFile(join(archive,'raw',p.productId,'page-0001.html.gz')));
  if(sha(raw)!==page.sha256)throw Error('source_hash_mismatch');
  const html=raw.toString('utf8'),block=html.match(/<a[^>]*class="cr_sidebar__variation-image-link[\s\S]*?<\/a>/)?.[0];
  if(!block)throw Error('no_sidebar_image');
  const backlink=new URL(decode(block.match(/href="([^"]+)/)?.[1]||''),'https://www.otto.de'),imageUrl=new URL(decode(block.match(/<img[^>]*src="([^"]+)/)?.[1]||''));
  if(imageUrl.hostname!=='i.otto.de'||!/\/i\/otto\/[a-f\d-]{36}$/i.test(imageUrl.pathname))throw Error('not_product_image');
  const response=await fetch(imageUrl,{signal:AbortSignal.timeout(30000)});if(!response.ok)throw Error('image_http_'+response.status);
  const bytes=Buffer.from(await response.arrayBuffer()),type=response.headers.get('content-type')||'';
  if(!type.startsWith('image/')||bytes.length<1000)throw Error('invalid_image');
  const extension=type.includes('webp')?'webp':type.includes('png')?'png':'jpg',image='recovered-'+p.productId+'.'+extension;
  await writeFile(join(imageDir,image),bytes);
  entries.push({key:p.key,productId:p.productId,image,imageUrl:imageUrl.href,imageSha256:sha(bytes),imageVariantId:backlink.searchParams.get('variationId'),match:backlink.searchParams.get('variationId')===p.variationId?'exact':'family',backlink:backlink.href,sourceUrl:page.url,sourceSha256:page.sha256,observedAt:page.observedAt,downloadedAt:new Date().toISOString()});
  console.log(JSON.stringify({productId:p.productId,match:entries.at(-1).match,bytes:bytes.length}));
 }catch(error){unavailable.push({key:p.key,productId:p.productId,reason:error.message});}
}
const document={schema:'otto-market-image-recovery-v1',snapshotDate:data.snapshots.at(-1).date,entries,unavailable,meta:{generatedAt:new Date().toISOString(),recovered:entries.length,exact:entries.filter(e=>e.match==='exact').length,family:entries.filter(e=>e.match==='family').length,unavailable:unavailable.length}};
await writeFile(output,JSON.stringify(document));console.log(JSON.stringify(document.meta));
