"""Read public OTTO review HTML and its documented frontend pagination endpoint.
Raw responses are immutable gzip files with SHA256 of the original bytes.
Requires lxml; requests is optional for --reuse-connections. No browser sessions or private shop data are used.
"""
import argparse, concurrent.futures, datetime, gzip, hashlib, json, os, re, threading, time, urllib.request, urllib.parse, urllib.error
from pathlib import Path
from lxml import html

# Optional transport keeps the normal proxy and TLS validation behavior while
# reusing connections for long public pagination runs. urllib remains default.
try:
 import requests
except ImportError:
 requests=None
http_sessions=threading.local()

ap=argparse.ArgumentParser();ap.add_argument('--catalog',required=True);ap.add_argument('--work-dir',required=True);ap.add_argument('--workers',type=int,default=1);ap.add_argument('--only');ap.add_argument('--only-file');ap.add_argument('--no-summary',action='store_true');ap.add_argument('--delay',type=float,default=1.0);ap.add_argument('--failure-limit',type=int,default=3);ap.add_argument('--product-evidence');ap.add_argument('--reuse-connections',action='store_true');ap.add_argument('--max-pages',type=int,default=0,help='只抓每个链接最新的前 N 页；0 表示完整分页');args=ap.parse_args()
if args.reuse_connections and requests is None:ap.error('--reuse-connections requires requests')
root=Path(args.work_dir);root.mkdir(parents=True,exist_ok=True)
catalog=json.loads(Path(args.catalog).read_text(encoding='utf8'));products=catalog['snapshots'][-1]['products']
targets={}
for p in products: targets.setdefault(p['productId'],[]).append(p['key'])
if args.only: targets={k:v for k,v in targets.items() if k in args.only.split(',')}
if args.only_file:
 selected=set(json.loads(Path(args.only_file).read_text(encoding='utf8')));targets={k:v for k,v in targets.items() if k in selected}
priority={'S070Z0S0':0,'S01G5050':1}
known={p['productId']:p.get('reviews') for p in products}
ordered=sorted(targets,key=lambda k:(priority.get(k,2),-(known.get(k) or 0)))
UTC=datetime.timezone.utc
now=lambda:datetime.datetime.now(UTC).isoformat(timespec='milliseconds').replace('+00:00','Z')
today=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).date().isoformat()
lock=threading.Lock()
stop=threading.Event();consecutive_transport_errors=0;done=0
def cls(name):return 'contains(concat(" ",normalize-space(@class)," ")," '+name+' ")'
def find(node,name):return node.xpath('.//*['+cls(name)+']')
def text(node):return ' '.join(node.itertext()).strip() if node is not None else ''
def tx(node,name):
 a=find(node,name);return text(a[0]) if a else ''
def integer(value):
 m=re.search(r'\d+',str(value).replace('.',''));return int(m[0]) if m else None
def pathid(url):
 m=re.search(r'-([A-Za-z0-9]+)\/?$',urllib.parse.urlsplit(url or '').path)
 return m[1].removeprefix('C') if m else None

def verified_redirect_zero(product_id,backlink):
 if not args.product_evidence:return None
 doc=json.loads(Path(args.product_evidence).read_text(encoding='utf8'))
 for source in doc['sources']:
  raw=Path(source['path']).read_bytes()
  if hashlib.sha256(raw).hexdigest()!=source['sha256']:raise ValueError('Redirect DOM SHA mismatch')
  capture=json.loads(raw)
  for index,c in enumerate(capture.get('items',capture.get('records',[]))):
   if c.get('productId')!=product_id or c.get('requestedHref') not in targets[product_id]:continue
   node=html.fromstring(c.get('productIdentityHtml',''));variant=c.get('selectedVariationId');ld=c.get('jsonLD',{})
   if node.get('data-product-id')!=product_id or node.get('data-variation-id')!=variant or ld.get('sku')!=variant:continue
   actual=urllib.parse.urlsplit(c['sourceHref']);back=urllib.parse.urlsplit(urllib.parse.urljoin('https://www.otto.de',backlink))
   if ld.get('offers',{}).get('url')!=c['sourceHref'] or (actual.scheme,actual.netloc,actual.path)!=(back.scheme,back.netloc,back.path):continue
   if urllib.parse.parse_qs(back.query).get('variationId')!=[variant]:continue
   return {'sourcePath':source['path'],'sourceSha256':source['sha256'],'recordIndex':index,'requestedHref':c['requestedHref'],'sourceHref':c['sourceHref'],'productId':product_id,'selectedVariationId':variant,'observedAt':c['observedAt']}
 return None
def fetch(url,directory,name):
 request=urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/146.0.0.0 Safari/537.36','Accept-Language':'de-DE,de;q=0.9'})
 started=now()
 if args.reuse_connections:
  if requests is None:raise RuntimeError('--reuse-connections requires requests')
  if not hasattr(http_sessions,'session'):
   http_sessions.session=requests.Session();http_sessions.session.headers.update(dict(request.header_items()))
  try:
   response=http_sessions.session.get(url,timeout=35)
   raw=response.content;status=response.status_code;actual=response.url
  except requests.RequestException as error:raise urllib.error.URLError(str(error)) from error
 else:
  try:
   with urllib.request.urlopen(request,timeout=35) as response: raw=response.read();status=response.status;actual=response.url
  except urllib.error.HTTPError as response:raw=response.read();status=response.code;actual=response.url
 directory.mkdir(parents=True,exist_ok=True);file=directory/(name+'.html.gz');suffix=1
 while file.exists():
  file=directory/(name+f'-retry{suffix}.html.gz');suffix+=1
 with file.open('xb') as f:f.write(gzip.compress(raw))
 # Pagination fragments omit the document charset; OTTO serves UTF-8 bytes.
 # Decode strictly before lxml so umlauts are not interpreted as Latin-1.
 return html.fromstring(raw.decode('utf-8-sig')),{'url':actual,'requestedUrl':url,'status':status,'attemptedAt':started,'observedAt':now(),'rawPath':str(file),'sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw),'textEncoding':'utf-8'}
def parse_items(tree):
 roots=tree.xpath('//*[@id="cr-review-list"]')
 if len(roots)!=1:raise ValueError('Missing or ambiguous cr-review-list root')
 cards=roots[0].xpath('.//*['+cls('pdp_cr-item-content')+'][@data-review-id][@data-product-id]');items=[]
 for e in cards:
  customer=tx(e,'js_pdp_cr-item__customer');match=re.search(r'\bam\s+(\d{2})\.(\d{2})\.(\d{4})',customer)
  rating=int(e.get('data-rating') or '0');filled=len(e.xpath('.//*['+cls('js_pdp_cr-item__ratingStar')+'][@type="rating-filled"]'))
  if rating not in range(1,6) or filled!=rating:raise ValueError('Review star evidence does not match')
  author=e.xpath('.//*['+cls('js_pdp_cr-item__customer')+']//b');seller=e.xpath('.//*['+cls('js_pdp_cr-item__retailer')+']//b')
  cityMatch=re.search(r'\baus\s+(.+?)\s+am\s+\d{2}\.\d{2}\.\d{4}\b',customer)
  body=tx(e,'js_pdp_cr-item__reviewText');title=tx(e,'js_pdp_cr-item__title')
  items.append({'id':e.get('data-review-id'),'productId':e.get('data-product-id'),'stars':rating,'filledStars':filled,'body':body,'title':title,'dateText':match[0].removeprefix('am ') if match else '', 'date':f'{match[3]}-{match[2]}-{match[1]}' if match else None,'author':text(author[0]) if author else '', 'city':cityMatch[1].strip() if cityMatch else None, 'seller':text(seller[0]) if seller else '', 'variant':tx(e,'js_pdp_cr-item__dimensions'),'bodyStatus':'provided' if body else 'not_provided'})
 return items
def collect(product_id):
 global consecutive_transport_errors,done
 if stop.is_set():return None
 directory=root/'raw'/product_id;output=root/'targets'/(product_id+'.json');output.parent.mkdir(parents=True,exist_ok=True)
 if output.exists():
  old=json.loads(output.read_text(encoding='utf8'))
  if old.get('date')!=today:raise ValueError('Cannot resume another date')
  if old.get('coverage') not in ('unavailable','partial'):
   return old
 route_id=product_id.removeprefix('C')
 url=f'https://www.otto.de/kundenbewertungen/{route_id}/?sort=byDate'
 result={'productId':product_id,'targetKeys':targets[product_id],'date':today,'attempted':True,'attemptedAt':now(),'status':'error','coverage':'unavailable','url':url,'items':[],'pages':[],'errors':[],'sourceMode':'public_http_HTML_and_site_frontend_pagination'}
 try:
  tree,evidence=fetch(url,directory,'page-0001');result['pages'].append(evidence)
  if evidence['status']>=400:raise ValueError(f'HTTP {evidence["status"]}; raw error response archived')
  wrappers=tree.xpath('//*['+cls('cr_list-wrapper')+'][@data-product-id]')
  backlink=tree.xpath('//*['+cls('js_cr_sidebar__headline-link')+']/@href')
  if not wrappers:
   zero=tree.xpath('//*['+cls('cr_list-wrapper--no-review')+']');visible=' '.join(text(n) for n in zero)
   redirect=verified_redirect_zero(product_id,backlink[0]) if backlink and pathid(backlink[0])!=route_id else None
   if not ('noch keine Bewertung abgegeben' in visible and backlink and (pathid(backlink[0])==route_id or redirect)):raise ValueError('Review collection identity or explicit zero confirmation unavailable')
   result.update(status='observed',coverage='complete',publicCount=0,records=0,bodyCount=0,paginationComplete=True,collectionProductId=product_id,identityEvidence={'verified':True,'backlink':backlink[0],'zeroText':visible})
   if redirect:result['identityEvidence']['redirectProductEvidence']=redirect
  else:
   wrapper=wrappers[0];collection=wrapper.get('data-product-id');offer=wrapper.get('data-offer-id') or '';allowed={product_id,route_id,collection,offer,offer.removeprefix('C')}
   if not backlink or pathid(backlink[0]) not in allowed:raise ValueError('Review sidebar does not identify target or explicit offer')
   public=integer(tx(tree,'js_pdp_cr-rating--review-count'))
   if public is None: public=integer(wrapper.get('data-tracked-review-count'))
   last=integer(tx(tree,'js_cr_list-wrapper__pagination-last-page'))
   if last is None:last=1 if public is not None and public<=30 else None
   if last is None or last>2000:raise ValueError('No verifiable page count')
   full_last=last
   if args.max_pages and last>args.max_pages:
    result['fullPageCount']=last; result['limitedPages']=True; last=args.max_pages
   histogram=[{'stars':int(e.get('data-num-of-stars')),'count':int(e.get('data-num-of-reviews'))} for e in tree.xpath('//*[@id="pdp_cr_histogram"]//*[@data-num-of-stars][@data-num-of-reviews]')]
   result.update(collectionProductId=collection,offerId=offer,publicCount=public,pageCount=last,histogram=histogram,identityEvidence={'verified':True,'requestedProductId':product_id,'collectionProductId':collection,'offerId':offer,'backlink':backlink[0]})
   scores=tree.xpath('//*['+cls('js_pdp_cr-rating-score')+']//*['+cls('oc-display-200')+']');result['rating']=float(text(scores[0]).replace(',','.')) if scores else None
   seen=set()
   for page in range(1,last+1):
    if page>1:
     # Endpoint and page parameter are read from the site's own list-wrapper JS.
     request=f'https://www.otto.de/dcs/cr/reviews/{offer or collection}?sort=byDate&page={page}'
     tree,evidence=fetch(request,directory,f'page-{page:04d}');result['pages'].append(evidence)
     if evidence['status']>=400:raise ValueError(f'HTTP {evidence["status"]}; raw error response archived')
    items=parse_items(tree)
    if not items and public:raise ValueError('Pagination returned no cards before confirmed end')
    if any(r['id'] in seen for r in items):raise ValueError('Duplicate ID across review pages')
    seen.update(r['id'] for r in items);evidence.update(page=page,ids=[r['id'] for r in items],itemCount=len(items))
    for item in items:item.update(targetIds=[product_id],collectionProductId=collection,offerId=offer,sourceUrl=url+(f'&page={page}' if page>1 else ''),requestUrl=evidence['url'],observedAt=evidence['observedAt'],page=page)
    result['items'].extend(items)
    if page<last:time.sleep(max(.5,args.delay))
   result['paginationComplete']=not result.get('limitedPages',False);result['records']=len(seen);result['bodyCount']=sum(bool(r['body']) for r in result['items']);result['status']='observed'
   result['coverage']='complete' if result['paginationComplete'] and len(seen)==public and (not histogram or sum(v['count'] for v in histogram)==public) else 'partial'
   if result['coverage']=='partial':result['errors'].append(f'Public count {public}; unique cards {len(seen)}; histogram count {sum(v["count"] for v in histogram)}')
 except Exception as error:
  result['errors'].append(str(error));result['status']='observed' if result['items'] else 'error';result['coverage']='partial' if result['items'] else 'unavailable'
  result['records']=len(result['items']);result['bodyCount']=sum(bool(r['body']) for r in result['items'])
 result['completedAt']=now()
 with output.open('w',encoding='utf8') as f:json.dump(result,f,ensure_ascii=False)
 with lock:
  transport=any(re.search(r'HTTP (?:400|403|429|5\d\d)|timed out|urlopen error',e) for e in result['errors'])
  consecutive_transport_errors=consecutive_transport_errors+1 if transport else 0
  if consecutive_transport_errors>=args.failure_limit:stop.set()
  done+=1;progress={'date':today,'targets':len(targets),'attempted':done,'notAttempted':len(targets)-done,'stoppedForTransportFailure':stop.is_set(),'updatedAt':now()}
  temp=root/f'progress-{os.getpid()}.tmp';temp.write_text(json.dumps(progress),encoding='utf8');temp.replace(root/'progress.json')
  print(json.dumps({'productId':product_id,'status':result['status'],'coverage':result['coverage'],'count':result.get('records'),'public':result.get('publicCount'),'pages':len(result['pages']),'error':result['errors'][:1],**progress},ensure_ascii=True),flush=True)
 return result

with concurrent.futures.ThreadPoolExecutor(max_workers=max(1,min(args.workers,8))) as pool:results=[r for r in pool.map(collect,ordered) if r is not None]
summary={'schema':'otto-market-reviews-v2','date':today,'startedAt':min((r['attemptedAt'] for r in results),default=now()),'completedAt':now(),'targets':len(targets),'attempted':len(results),'notAttempted':len(targets)-len(results),'stoppedForTransportFailure':stop.is_set(),'complete':sum(r['coverage']=='complete' for r in results),'partial':sum(r['coverage']=='partial' for r in results),'failed':sum(r['coverage']=='unavailable' for r in results),'products':results}
if not args.no_summary:
 with (root/'reviews-current.json').open('x',encoding='utf8') as f:json.dump(summary,f,ensure_ascii=False)
print(json.dumps({k:v for k,v in summary.items() if k!='products'}),flush=True)
