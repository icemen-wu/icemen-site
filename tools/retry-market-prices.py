"""Retry only genuinely unsuccessful public price requests from a verified run."""
import argparse,concurrent.futures,datetime,hashlib,json,sys,threading,time,urllib.parse,urllib.request,urllib.error
from pathlib import Path
ap=argparse.ArgumentParser();ap.add_argument('--previous-run',required=True);ap.add_argument('--verification',required=True);ap.add_argument('--work-dir',required=True);args=ap.parse_args()
sys.stdout.reconfigure(encoding='utf8');work=Path(args.work_dir);(work/'raw').mkdir(parents=True,exist_ok=True)
sha=lambda b:hashlib.sha256(b).hexdigest();now=lambda:datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
raw=Path(args.previous_run).read_bytes();prior=json.loads(raw);v=json.loads(Path(args.verification).read_text(encoding='utf8'));assert v['verified'] and v['sourceSha256']==sha(raw)
targets=[t for t in v['failures'] if t.get('attempted') and t.get('status')=='unavailable' and t.get('selectionEvidence',{}).get('value')]
jobs={}
for t in targets:jobs.setdefault(t['selectionEvidence']['value'],[]).append(t)
ids=list(jobs);batches=[ids[i:i+24] for i in range(0,len(ids),24)];stop=threading.Event();lock=threading.Lock();consecutive=0
headers={'Accept':'application/json','User-Agent':'Mozilla/5.0','crocotile-version':'2','otto-feature':'tilelist@RepTile-Dundee'}
def fetch(job):
 global consecutive
 i,vs=job
 if stop.is_set():return vs,None,None
 url='https://www.otto.de/crocotile/tile/data?'+urllib.parse.urlencode({'variationIds':','.join(vs)});started=now();status=None;body=None;error=''
 try:
  with urllib.request.urlopen(urllib.request.Request(url,headers=headers),timeout=30) as r:body=r.read();status=r.status
 except urllib.error.HTTPError as e:body=e.read();status=e.code;error='HTTP '+str(status)
 except Exception as e:error=str(e)
 evidence={'requestedUrl':url,'sourceUrl':url,'attemptedAt':started,'observedAt':now(),'httpStatus':status,'sourceMode':'public_OTTO_frontend_service','headers':headers}
 if body is not None:
  file=work/'raw'/('prices-'+str(i)+'-'+sha(body)[:16]+'.json')
  with file.open('xb') as f:f.write(body)
  evidence.update(sourcePath=str(file),sourceSha256=sha(body),bytes=len(body))
 if error:evidence['error']=error
 with lock:
  consecutive=consecutive+1 if error else 0
  if consecutive>=3:stop.set()
 time.sleep(.8)
 try:return vs,json.loads(body) if status==200 else None,evidence
 except ValueError:return vs,None,evidence
results=[];responses=[];started=now()
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
 for i,(vs,data,e) in enumerate(pool.map(fetch,enumerate(batches))):
  items={x.get('variationId'):(j,x) for j,x in enumerate(data) if isinstance(x,dict)} if isinstance(data,list) else {}
  if e:responses.append(e)
  for vid in vs:
   for t in jobs[vid]:
    record={k:t[k] for k in ['category','key','productId','variationId','title','sourceDate','selectionEvidence']}
    record.update(attempted=e is not None,status='unavailable' if e else 'not_attempted_after_transport_stop')
    if e:
     record.update(attemptedAt=e['attemptedAt'],completedAt=e['observedAt'],responseEvidence=e)
     if vid in items:record.update(responseIndex=items[vid][0],status='returned')
     else:record['reason']=e.get('error') or '接口未返回该变体；未判定无价/下架'
    else:record['reason']='连续网络错误后停止；本轮未尝试，保留上轮诊断'
    results.append(record)
  if i%10==0 or i==len(batches)-1:
   progress={'targets':len(targets),'attempted':sum(t['attempted'] for t in results),'processed':len(results),'stoppedForTransportFailure':stop.is_set(),'updatedAt':now()}
   (work/'progress.json').write_text(json.dumps(progress),encoding='utf8');print(json.dumps(progress),flush=True)
out={'schema':'otto-market-price-api-run-v1','startedAt':started,'completedAt':now(),'targets':len(targets),'priceRequestsAttempted':sum(t['attempted'] for t in results),'identityUnresolved':0,'stoppedForTransportFailure':stop.is_set(),'selectionPages':[],'responses':responses,'products':results}
with (work/'prices-current.json').open('x',encoding='utf8') as f:json.dump(out,f,ensure_ascii=False)
print(json.dumps({k:v for k,v in out.items() if k not in ['products','responses','selectionPages']}),flush=True)
