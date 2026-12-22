"""Repair the leading-C identity comparison from old immutable HTML. No new capture."""
import argparse,copy,gzip,hashlib,json,re
from pathlib import Path
from urllib.parse import urlsplit
from lxml import html
ap=argparse.ArgumentParser();ap.add_argument('--archive',required=True);ap.add_argument('--output',required=True);args=ap.parse_args()
source=Path(args.archive);run=json.loads(source.read_text(encoding='utf8'));fixed=[]
for original in run['products']:
 if original.get('coverage')!='unavailable' or not original.get('pages'):continue
 page=original['pages'][0]
 if page.get('status')!=200:continue
 raw=gzip.decompress(Path(page['rawPath']).read_bytes());assert hashlib.sha256(raw).hexdigest()==page['sha256']
 tree=html.fromstring(raw.decode('utf8'));links=tree.xpath('//*[contains(concat(" ",normalize-space(@class)," ")," js_cr_sidebar__headline-link ")]/@href');zeros=tree.xpath('//*[contains(concat(" ",normalize-space(@class)," ")," cr_list-wrapper--no-review ")]')
 if not links or len(zeros)!=1:continue
 m=re.search(r'-([A-Za-z0-9]+)/?$',urlsplit(links[0]).path);visible=' '.join(zeros[0].itertext())
 if not m or m[1].removeprefix('C')!=original['productId'].removeprefix('C') or 'noch keine Bewertung abgegeben' not in visible:continue
 t=copy.deepcopy(original);t.update(status='observed',coverage='complete',publicCount=0,records=0,bodyCount=0,items=[],errors=[],paginationComplete=True,collectionProductId=t['productId'],identityEvidence={'verified':True,'backlink':links[0],'zeroText':visible},reparseEvidence={'sourceRun':str(source),'sourceSha256':hashlib.sha256(source.read_bytes()).hexdigest(),'reason':'修正单前导C比较；保留原采集时刻，不作为今日观测'})
 fixed.append(t)
result={**{k:v for k,v in run.items() if k!='products'},'products':fixed,'targets':len(fixed),'attempted':len(fixed),'complete':len(fixed),'partial':0,'failed':0,'archiveRevalidation':True}
Path(args.output).write_text(json.dumps(result,ensure_ascii=False),encoding='utf8');print(json.dumps({'revalidatedZeros':len(fixed),'date':run['date']}))
