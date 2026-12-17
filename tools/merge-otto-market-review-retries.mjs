import fs from 'node:fs/promises';
import crypto from 'node:crypto';
const args=process.argv.slice(2),option=n=>args[args.indexOf(n)+1];for(const f of ['--primary','--retry','--output'])if(!args.includes(f))throw Error('Required '+f);
const sourceFiles=[option('--primary'),option('--retry')],runs=[];for(const file of sourceFiles){const bytes=await fs.readFile(file);runs.push({file,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),data:JSON.parse(bytes)});}
const primary=runs[0].data,retry=runs[1].data;if(primary.date!==retry.date)throw Error('Cannot treat another date as a current retry');
const targets=new Map(primary.products.map(p=>[p.productId,p]));
for(const p of retry.products){const old=targets.get(p.productId);if(!old||old.coverage==='complete'||p.attempted!==true||p.attemptedAt<=old.attemptedAt)throw Error('Retry must be a later attempt on an incomplete existing target');targets.set(p.productId,{...p,previousAttempts:[...(old.previousAttempts||[]),{...old,items:undefined}],targetKeys:old.targetKeys});}
const products=[...targets.values()],result={...primary,completedAt:[primary.completedAt,retry.completedAt].sort().at(-1),complete:products.filter(p=>p.coverage==='complete').length,partial:products.filter(p=>p.coverage==='partial').length,failed:products.filter(p=>p.coverage==='unavailable').length,products,inputs:runs.map(({file,sha256})=>({file,sha256}))};
await fs.writeFile(option('--output'),JSON.stringify(result),{flag:'wx'});console.log(JSON.stringify({targets:products.length,complete:result.complete,partial:result.partial,failed:result.failed,retried:retry.products.length}));
