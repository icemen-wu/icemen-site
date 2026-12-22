"""Read the public listing services used by OTTO's own published frontend.
No cookies, login, browser interception, or guessed product/variation identifiers.
Keep exact source URLs, response bytes, timestamps, hashes and per-target coverage.
"""
import argparse,concurrent.futures,datetime,hashlib,json,re,sys,time,urllib.parse,urllib.request,urllib.error
from pathlib import Path
ap=argparse.ArgumentParser();ap.add_argument('--work-dir',required=True);ap.add_argument('--workers',type=int,default=2);args=ap.parse_args()
sys.stdout.reconfigure(encoding='utf8')
root=Path('data/otto-market');work=Path(args.work_dir);rawdir=work/'raw';rawdir.mkdir(parents=True,exist_ok=True)
now=lambda:datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
exact=lambda s:str(s).split('#')[0]
base=lambda s:urllib.parse.urlsplit(s)._replace(query='',fragment='').geturl()
absolute=lambda s:urllib.parse.urljoin('https://www.otto.de',s)
sha=lambda b:hashlib.sha256(b).hexdigest()
headers={'Accept':'application/json','User-Agent':'Mozilla/5.0','crocotile-version':'2','otto-feature':'tilelist@RepTile-Dundee'}
def fetch(url,label,tile=False):
 started=now();request=urllib.request.Request(url,headers=headers if tile else {'Accept':'application/json','User-Agent':'Mozilla/5.0'})
 try:
  with urllib.request.urlopen(request,timeout=35) as r:raw=r.read();status=r.status;actual=r.url
 except urllib.error.HTTPError as r:raw=r.read();status=r.code;actual=r.url
 except Exception as e:return None,{'requestedUrl':url,'attemptedAt':started,'observedAt':now(),'status':'error','error':str(e)}
 file=rawdir/(label+'-'+sha(raw)[:16]+'.json')
 if file.exists():assert file.read_bytes()==raw
 else:
  with file.open('xb') as f:f.write(raw)
 evidence={'requestedUrl':url,'sourceUrl':actual,'attemptedAt':started,'observedAt':now(),'httpStatus':status,'sourcePath':str(file),'sourceSha256':sha(raw),'bytes':len(raw),'sourceMode':'public_OTTO_frontend_service','headers':headers if tile else {'Accept':'application/json'}}
 try:d=json.loads(raw) if status==200 else None
 except ValueError:d=None
 return d,evidence

targets=[];selectionPages=[]
for category in ['bikes','scooter','boxspring']:
 d=json.loads((root/(category+'-web.json')).read_text(encoding='utf8'))
 for p in d['snapshots'][-1]['products']:
  if p.get('price') is None:targets.append({'category':category,'key':p['key'],'productId':p['productId'],'variationId':p.get('variationId') or '', 'title':p['title'],'sourceDate':d['snapshots'][-1]['date']})
bykey={t['key']:t for t in targets};selected={}
for t in targets:
 v=urllib.parse.parse_qs(urllib.parse.urlsplit(t['key']).query).get('variationId',[t['variationId']])[0]
 if v:selected[t['key']]={'value':v,'kind':'explicit_URL_or_preserved_catalog_variation','catalogDate':t['sourceDate']}
# Rules were read from the two exact user-specified category pages' avContent DOM.
rules={'boxspring':'(und.(ist.sortiment.moebel).(sind.kategorien.betten.boxspringbetten).(~.(v.1)))'}
def selection_page(category,offset):
 query={'rule':rules[category],'intents':['ranked','context'],'ranked.offset':offset,'ranked.limit':120,'ranked.sortOrder':'topseller'}
 return fetch('https://www.otto.de/everglades/products?'+urllib.parse.urlencode(query,doseq=True),category+'-selection-'+str(offset))
def ingest(category,data,evidence):
 selectionPages.append(evidence)
 if not isinstance(data,dict) or data.get('rule')!=rules[category]:return 0
 ranked=next((x for x in data.get('intents',[]) if x.get('intent')=='ranked'),{})
 for index,p in enumerate(ranked.get('products',[])):
  key=absolute(p.get('variationPath',''));t=bykey.get(exact(key))
  if t and not t['variationId'] and t['productId']==p.get('id') and p.get('bestVariationId'):
   selected.setdefault(t['key'],{'value':p['bestVariationId'],'kind':'current_exact_category_product_card','productIndex':index,'rule':rules[category],**evidence})
 return ranked.get('count',0)
for category in rules:
 data,evidence=selection_page(category,0);count=ingest(category,data,evidence)
 print(json.dumps({'phase':'category-identity','category':category,'count':count,'resolved':len(selected),'time':now()}),flush=True)
 if count:
  with concurrent.futures.ThreadPoolExecutor(max_workers=min(2,args.workers)) as pool:
   def task(offset):
    value=selection_page(category,offset);time.sleep(.4);return value
   for i,(d,e) in enumerate(pool.map(task,range(120,min(count,24000),120)),1):
    ingest(category,d,e)
    if i%5==0:print(json.dumps({'phase':'category-identity','pages':i+1,'resolved':len(selected),'time':now()}),flush=True)
 # Save resolution before price requests; raw category pages are immutable.
 (work/'selection-progress.json').write_text(json.dumps({'targets':len(targets),'resolved':len(selected),'unresolved':len(targets)-len(selected),'updatedAt':now()}),encoding='utf8')

# If the current list no longer contains an exact link, an already-verified actual
# review sidebar may supply that link's observed variation. The new tile response
# must still identify that same exact product URL and variation; never infer an ID.
reviewSources=[]
for c in ['bikes','scooter','boxspring']:
 p=root/(c+'-review-repair.json')
 if p.exists():
  overlay=json.loads(p.read_text(encoding='utf8'))
  reviewSources.extend(overlay.get('sources',[overlay]))
for source in reversed(reviewSources):
 rp=Path(source['runPath']);vp=Path(source['verificationPath']);raw=rp.read_bytes();verified=json.loads(vp.read_text(encoding='utf8'))
 if not verified.get('verified') or verified['sourceSha256']!=sha(raw):raise ValueError('Review hint SHA mismatch')
 run=json.loads(raw)
 for t in run['products']:
  if not t.get('identityEvidence',{}).get('verified'):continue
  backlink=absolute(t['identityEvidence'].get('backlink',''));key=base(backlink);v=urllib.parse.parse_qs(urllib.parse.urlsplit(backlink).query).get('variationId',[None])[0]
  target=bykey.get(key)
  if target and target['productId']==t['productId'] and v:
   selected.setdefault(key,{'value':v,'kind':'verified_exact_review_sidebar_link','backlink':backlink,'reviewRunPath':str(rp),'reviewRunSha256':sha(raw),'observedAt':t['completedAt'],'rawPage':t['pages'][0]})
jobs={}
for t in targets:
 if t['key'] in selected:jobs.setdefault(selected[t['key']]['value'],[]).append(t)
ids=list(jobs);batches=[ids[i:i+24] for i in range(0,len(ids),24)];results=[];responses=[];started=now()
def batch(job):
 index,vs=job;url='https://www.otto.de/crocotile/tile/data?'+urllib.parse.urlencode({'variationIds':','.join(vs)})
 d,e=fetch(url,'prices-'+str(index),True);time.sleep(.4);return vs,d,e
with concurrent.futures.ThreadPoolExecutor(max_workers=max(1,min(2,args.workers))) as pool:
 for i,(vs,d,e) in enumerate(pool.map(batch,enumerate(batches))):
  responses.append(e);items={v.get('variationId'):(j,v) for j,v in enumerate(d) if isinstance(v,dict)} if isinstance(d,list) else {}
  for v in vs:
   for t in jobs[v]:
    item=items.get(v);record={**t,'attempted':True,'attemptedAt':e['attemptedAt'],'completedAt':e['observedAt'],'selectionEvidence':selected[t['key']],'responseEvidence':e,'status':'unavailable'}
    if item:record.update(responseIndex=item[0],status='returned')
    else:record['reason']=e.get('error') or ('HTTP '+str(e.get('httpStatus')) if e.get('httpStatus')!=200 else '接口未返回该变体；未判定无价/下架')
    results.append(record)
  if i%5==0 or i==len(batches)-1:
   (work/'progress.json').write_text(json.dumps({'targets':len(targets),'resolved':len(selected),'priceRequestsAttempted':len(results),'responses':len(responses),'batches':len(batches),'updatedAt':now()}),encoding='utf8')
   print(json.dumps({'phase':'prices','batchesCompleted':i+1,'totalBatches':len(batches),'targetsAttempted':len(results),'time':now()}),flush=True)
for t in targets:
 if t['key'] not in selected:results.append({**t,'attempted':False,'resolutionAttempted':True,'status':'identity_unresolved','reason':'未在当前类目卡片或已核验精确链接入口找到实际子变体；不能猜测变体取价'})
out={'schema':'otto-market-price-api-run-v1','startedAt':started,'completedAt':now(),'targets':len(targets),'priceRequestsAttempted':sum(x['attempted'] for x in results),'identityUnresolved':sum(not x['attempted'] for x in results),'selectionPages':selectionPages,'responses':responses,'products':results}
with (work/'prices-current.json').open('x',encoding='utf8') as f:json.dump(out,f,ensure_ascii=False)
print(json.dumps({k:v for k,v in out.items() if k not in ['products','selectionPages','responses']}),flush=True)
