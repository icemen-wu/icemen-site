"""Checkpoint public German text translations; preserve source hashes and raw responses.
Use the existing public Google Translate fallback, with two bounded workers.
Does not alter catalogs, original text, review IDs, or product identities.
"""
import argparse,concurrent.futures,datetime,hashlib,json,re,sys,threading,time,urllib.parse,urllib.request
from pathlib import Path
ap=argparse.ArgumentParser();ap.add_argument('--work-dir',required=True);ap.add_argument('--max-batches',type=int,default=0);args=ap.parse_args()
sys.stdout.reconfigure(encoding='utf-8');root=Path('data/otto-market');work=Path(args.work_dir);work.mkdir(parents=True,exist_ok=True)
sha=lambda s:hashlib.sha256(s.encode('utf8')).hexdigest()
now=lambda:datetime.datetime.now(datetime.timezone.utc).isoformat()
compact=lambda x:json.dumps(x,ensure_ascii=False,separators=(',',':'))
def load(p,default):return json.loads(p.read_text(encoding='utf8')) if p.exists() else default
def save(p,value):
 temp=p.with_suffix(p.suffix+'.tmp');temp.write_text(compact(value),encoding='utf8');temp.replace(p)
sources={c:load(root/(c+'-web-reviews.json'),{})['reviews'] for c in ['bikes','scooter','boxspring']}
docs={c:load(root/(('reviews-zh' if c=='bikes' else c+'-reviews-zh')+'.json'),{'schema':'otto-market-reviews-zh-v1','entries':{}}) for c in sources}
products=load(root/'products-zh.json',{'entries':{}})
titles=list(dict.fromkeys(p['title'] for c in sources for p in load(root/(c+'-web.json'),{})['snapshots'][-1]['products']))
cache=load(work/'fields.json',{})
# Exact text reuse keeps every cached source hash intact. Never reuse merely by ID.
for c,rs in sources.items():
 for r in rs:
  e=docs[c]['entries'].get(r['id']);src=compact([r.get('title') or '',r.get('body') or ''])
  if e and e.get('sourceSha256')==sha(src):
   for k in ['title','body']:
    if r.get(k) and e.get(k):cache.setdefault(sha(r[k]),{'source':r[k],'text':e[k],'model':e.get('model','saved verified translation'),'translatedAt':e.get('translatedAt')})
for e in products['entries'].values():
 if e.get('source') and e.get('text'):cache.setdefault(sha(e['source']),{'source':e['source'],'text':e['text'],'model':e.get('model','saved translation'),'translatedAt':e.get('translatedAt')})
def parts(s):
 out=[]
 while s:
  end=min(1300,len(s))
  if end<len(s):
   cut=s.rfind('. ',500,end)
   if cut!=-1:end=cut+1
  out.append(s[:end]);s=s[end:]
 return out
fields={}
for c,rs in sources.items():
 for r in rs:
  for k in ['title','body']:
   for s in parts(r.get(k) or ''):fields.setdefault(sha(s),s)
for t in titles:
 for s in parts(t):fields.setdefault(sha(s),s)
jobs=[(h,s) for h,s in fields.items() if cache.get(h,{}).get('source')!=s]
# Complete the actual newest visible reviews first, including their entire body.
# Sorting only by text length otherwise fills headings while leaving bodies empty.
priority={}
for rs in sources.values():
 for r in sorted(rs,key=lambda r:r.get('date') or '',reverse=True)[:100]:
  for k in ['title','body']:
   for s in parts(r.get(k) or ''):priority.setdefault(sha(s),len(priority))
jobs.sort(key=lambda v:(0,priority[v[0]]) if v[0] in priority else (1,len(v[1])));batches=[];batch=[];size=0
for item in jobs:
 if batch and (len(batch)>=20 or size+len(item[1])+40>3000):batches.append(batch);batch=[];size=0
 batch.append(item);size+=len(item[1])+40
if batch:batches.append(batch)
stop=threading.Event();started=now();errors=[];completed=0;last_flush=0
def plain(s):return not re.search(r'[^\W\d_]',s,re.UNICODE)
def valid(s,t):
 nums=lambda v:re.findall(r'\d+(?:[.,]\d+)*',v)
 return bool(t.strip()) and nums(s)==nums(t) and (plain(s) or bool(re.search('[\u3400-\u9fff]',t))) and len(t)>=min(20,len(s)*.1)
def request(batch):
 if stop.is_set():return []
 tokens={}
 def protect(m):
  k='ZXQNUMBER'+str(len(tokens)).zfill(5)+'QXZ';tokens[k]=m[0];return k
 text='\n'.join('ZXQSECTION'+str(i).zfill(4)+'QXZ\n'+re.sub(r'\d+(?:[.,]\d+)*',protect,s) for i,(_,s) in enumerate(batch))
 url='https://translate.google.com/translate_a/single?'+urllib.parse.urlencode({'client':'gtx','sl':'de','tl':'zh-CN','dt':'t','q':text})
 try:
  request=urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'})
  with urllib.request.urlopen(request,timeout=25) as response:raw=response.read();status=response.status
  digest=hashlib.sha256(raw).hexdigest();raw_path=work/(digest+'.response.json')
  if not raw_path.exists():raw_path.write_bytes(raw)
  output=''.join(row[0] or '' for row in json.loads(raw)[0])
  for k,n in tokens.items():output=output.replace(k,n)
  sections={int(i):s.strip() for i,s in re.findall(r'ZXQSECTION(\d{4})QXZ\s*([\s\S]*?)(?=ZXQSECTION\d{4}QXZ|$)',output)}
  values=[]
  for i,(h,s) in enumerate(batch):
   t=sections.get(i,'')
   if plain(s):t=s
   if valid(s,t):values.append((h,{'source':s,'text':t,'model':'Google Translate','translatedAt':now(),'responseSha256':digest}))
   else:errors.append({'fieldSha256':h,'reason':'translation validation failed'})
  time.sleep(1.8);return values
 except Exception as e:
  errors.append({'reason':str(e),'fields':len(batch)})
  if getattr(e,'code',0) in (403,429) or sum('fields' in e for e in errors)>8:stop.set()
  return []
def translated(s):
 if not s:return ''
 ps=parts(s);es=[cache.get(sha(p)) for p in ps]
 return '\n'.join(e['text'] for e in es) if all(e and e.get('source')==p for p,e in zip(ps,es)) else None
def flush():
 stats={}
 for c,rs in sources.items():
  count=0
  for r in rs:
   title=translated(r.get('title') or '');body=translated(r.get('body') or '')
   source_hash=sha(compact([r.get('title') or '',r.get('body') or '']))
   prior=docs[c]['entries'].get(r['id'])
   if prior and prior.get('sourceSha256')==source_hash:
    count+=bool(r.get('title') or r.get('body'));continue
   if (r.get('title') or r.get('body')) and title is not None and body is not None:
    refs=[cache[sha(s)] for k in ['title','body'] for s in parts(r.get(k) or '')]
    docs[c]['entries'][r['id']]={'sourceSha256':source_hash,'title':title,'body':body,'model':'exact source translation cache','translatedAt':now(),'sourceModels':list(dict.fromkeys(e.get('model') for e in refs)),'sourceTranslatedAt':list(dict.fromkeys(e.get('translatedAt') for e in refs)),'responseSha256s':list(dict.fromkeys(e.get('responseSha256') for e in refs if e.get('responseSha256')))};count+=1
  stats[c]={'textReviews':sum(bool(r.get('title') or r.get('body')) for r in rs),'translated':count}
  docs[c]['meta']={'generatedAt':now(),**stats[c]};save(root/(('reviews-zh' if c=='bikes' else c+'-reviews-zh')+'.json'),docs[c])
 for t in titles:
  value=translated(t)
  if value is not None and products['entries'].get(sha(t),{}).get('source')!=t:products['entries'][sha(t)]={'source':t,'text':value,'sourceSha256':sha(t),'model':'exact source translation cache','translatedAt':now()}
 save(root/'products-zh.json',products);save(work/'fields.json',cache)
 result={'startedAt':started,'updatedAt':now(),'batchesCompleted':completed,'batchesTotal':len(batches),'fieldsTranslated':len(cache),'fieldJobs':len(jobs),'errors':len(errors),'stopped':stop.is_set(),'categories':stats,'productTitles':len(products['entries']),'sourceTitles':len(titles)}
 save(work/'progress.json',result);save(work/'errors.json',errors);print(compact(result),flush=True)
flush()
selected=batches[:args.max_batches] if args.max_batches else batches
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
 for values in pool.map(request,selected):
  cache.update(values);completed+=1
  if completed%20==0:flush()
flush()
