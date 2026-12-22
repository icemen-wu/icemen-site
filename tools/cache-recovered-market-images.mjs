import fs from 'node:fs/promises';
import crypto from 'node:crypto';
const root='data/otto-market',manifest=JSON.parse(await fs.readFile(root+'/boxspring-image-recovery.json','utf8'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),entries={},errors=[];
let previous={};try{previous=JSON.parse(await fs.readFile(root+'/boxspring-image-cache.json','utf8')).entries;}catch{}
const urls=[...new Set(manifest.entries.map(e=>e.imageUrl))];let index=0,done=0;
await fs.mkdir(root+'/images',{recursive:true});
async function worker(){while(index<urls.length){const url=urls[index++];try{
 const parsed=new URL(url);if(parsed.hostname!=='i.otto.de'||!/^\/i\/otto\/[a-f0-9-]{36}$/i.test(parsed.pathname))throw Error('invalid source image');
 const saved=previous[url];if(saved&&sha(await fs.readFile(root+'/images/'+saved.image))===saved.sha256){entries[url]=saved;done++;continue;}
 const response=await fetch(url,{signal:AbortSignal.timeout(20000)});if(!response.ok)throw Error('HTTP '+response.status);
 const bytes=Buffer.from(await response.arrayBuffer()),extension=bytes[0]===255&&bytes[1]===216?'jpg':bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP'?'webp':bytes.subarray(1,4).toString()==='PNG'?'png':null;if(!extension)throw Error('not an image');
 const image='recovered-boxspring-'+parsed.pathname.split('/').at(-1)+'.'+extension;
 await fs.writeFile(root+'/images/'+image,bytes);entries[url]={image,sha256:sha(bytes),bytes:bytes.length,sourceUrl:url,cachedAt:new Date().toISOString()};done++;
 }catch(e){errors.push({url,error:e.message});}
 if((done+errors.length)%50===0)console.log('Image cache',done,'/',urls.length,'errors',errors.length);
}}
await Promise.all([worker(),worker(),worker()]);
await fs.writeFile(root+'/boxspring-image-cache.json',JSON.stringify({schema:'otto-market-image-cache-v1',entries,errors}));
console.log(JSON.stringify({cached:done,unique:urls.length,errors:errors.length}));
