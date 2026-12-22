import fs from 'node:fs/promises';
import crypto from 'node:crypto';
const root='data/otto-market',seed={};
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const products=JSON.parse(await fs.readFile(root+'/products-zh.json','utf8'));
for(const tr of Object.values(products.entries)){
 const hash=sha(JSON.stringify([tr.source,'']));
 if(tr.sourceSha256===hash)seed[hash]={title:tr.text,body:'',sourceSha256:hash,model:tr.model,translatedAt:tr.translatedAt};
}
for(const category of ['bikes','scooter','boxspring']){
 const data=JSON.parse(await fs.readFile(`${root}/${category==='bikes'?'catalog':category}.json`,'utf8'));
 const translations=JSON.parse(await fs.readFile(`${root}/${category==='bikes'?'reviews-zh':category+'-reviews-zh'}.json`,'utf8'));
 for(const r of data.reviews){const tr=translations.entries[r.id],hash=sha(JSON.stringify([r.title||'',r.body||'']));if(tr?.sourceSha256===hash)seed[hash]=tr;}
}
await fs.writeFile('auth-service/src/market-translations-seed.js','// Source-hash verified translations; originals are retained in the catalogs.\nexport default '+JSON.stringify(seed)+';\n');
console.log('Verified source translations:',Object.keys(seed).length);
