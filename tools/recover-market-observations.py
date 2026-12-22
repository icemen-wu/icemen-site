"""Recover exact-link observations from archived cards, preserving source dates/SHA.
Card article-number attributes are deliberately NOT treated as visible Artikel-Nr.
"""
import argparse,datetime,hashlib,json,re,shutil
from pathlib import Path
from urllib.parse import urlsplit,parse_qs,urljoin
from lxml import html
ap=argparse.ArgumentParser();ap.add_argument('--captures',required=True);ap.add_argument('--probe-dir',required=True);ap.add_argument('--article-screenshot',required=True);args=ap.parse_args()
root=Path('data/otto-market');entries=[];audits=[]
sha=lambda b:hashlib.sha256(b).hexdigest()
for category in ['bikes','scooter','boxspring']:
 data=json.loads((root/('catalog.json' if category=='bikes' else category+'.json')).read_text(encoding='utf8'));snapshot=data['snapshots'][-1];cards={}
 for file in Path(args.captures).glob(category+'-page-*.json'):
  raw=file.read_bytes();capture=json.loads(raw)
  for i,c in enumerate(capture.get('items',[])):
   cents=c.get('priceCents');key=(c.get('href') or '').split('#')[0]
   if isinstance(cents,int) and cents>0:cards.setdefault(key,[]).append((cents,c,file,sha(raw),i))
 for p in snapshot['products']:
  candidates=cards.get(p['key'],[])
  if p.get('price') is not None or not candidates:continue
  if len({c[0] for c in candidates})!=1:continue
  cents,c,file,digest,index=candidates[0]
  if (p.get('variationId') or '')!=(c.get('variationId') or ''):continue
  entries.append({'category':category,'key':p['key'],'productId':p['productId'],'variationId':p.get('variationId') or '', 'price':cents/100,'priceEvidence':{'verified':True,'match':'exact_href_and_card_variant','source':'留存类目卡片 priceCents','sourceDate':snapshot['date'],'sourceUrl':json.loads(file.read_text(encoding='utf8')).get('sourceUrl'),'sourcePath':str(file),'sourceSha256':digest,'cardIndex':index,'priceCents':cents}})
 # Current public list HTML: read Product JSON-LD and the same card's retail-price.
 file=Path(args.probe_dir)/(('bike' if category=='bikes' else category)+'-list.html')
 if file.exists():
  raw=file.read_bytes();tree=html.fromstring(raw.decode('utf8'));bykey={p['key']:p for p in snapshot['products']}
  for card in tree.xpath('//*[@data-qa="reptile-product-tile"]'):
   lds=card.xpath('.//script[@type="application/ld+json"]/text()');prices=card.xpath('.//ofc-pricing-item-v1/@retail-price')
   if len(lds)!=1 or len(prices)!=1 or not prices[0].isdigit():continue
   ld=json.loads(lds[0]);key=urljoin('https://www.otto.de',ld.get('url','')).split('#')[0];p=bykey.get(key)
   if not p or p.get('price') is not None:continue
   var=card.get('data-variation-id') or ''
   if not p.get('variationId') or p['variationId']!=var:continue
   price=int(prices[0])/100;offers=ld.get('offers') or []
   if not offers or any(float(o.get('price',-1))!=price or o.get('priceCurrency')!='EUR' for o in offers):continue
   entries.append({'category':category,'key':key,'productId':p['productId'],'variationId':var,'price':price,'priceEvidence':{'verified':True,'match':'exact_href_and_card_variant','source':'类目卡片 retail-price 与 Product JSON-LD 一致','sourceDate':'2026-12-22','observedAt':datetime.datetime.fromtimestamp(file.stat().st_mtime,datetime.timezone.utc).isoformat(),'sourcePath':str(file),'sourceSha256':sha(raw),'priceCents':int(prices[0])}})
 if category=='boxspring':
  p=next(p for p in snapshot['products'] if p['productId']=='1141985724' and not p.get('variationId'))
  screenshot=Path(args.article_screenshot);raw=screenshot.read_bytes();archive=Path(args.probe_dir)/'user-simba-artikel-nr.png'
  if not archive.exists():shutil.copyfile(screenshot,archive)
  assert archive.read_bytes()==raw
  entries.append({'category':category,'key':p['key'],'productId':p['productId'],'variationId':'','articleNumber':'2483130336','articleNumberEvidence':{'verified':True,'match':'exact_href_user_screenshot','source':'用户提供的商品描述区截图，Artikel-Nr. 248 313 033 6；URL未指定子变体','sourcePath':str(archive),'sourceSha256':sha(raw),'sourceDate':'2026-12-22','selectedVariationId':None}})
for file in Path(args.probe_dir).glob('*.html'):
 if not re.fullmatch(r'(?:929715375|602295855|1141985724)-(?:detail|review)|(?:bike|scooter|boxspring)-list',file.stem):continue
 raw=file.read_bytes();audit={'sourcePath':str(file),'sha256':sha(raw),'bytes':len(raw),'status':'challenge' if b'KPSDK' in raw and len(raw)<2000 else 'readable','savedAt':datetime.datetime.fromtimestamp(file.stat().st_mtime,datetime.timezone.utc).isoformat()}
 if file.stem.endswith('-detail'):
  pid=file.stem.split('-')[0];catalog=json.loads((root/'boxspring.json').read_text(encoding='utf8'));target=next(p for p in catalog['snapshots'][-1]['products'] if p['productId']==pid);audit.update(key=target['key'],category='boxspring',requestedHref=target['href'],httpStatus=400 if audit['status']=='challenge' else None)
 audits.append(audit)
result={'schema':'otto-market-observations-v1','entries':entries,'attempts':audits,'note':'部分补采/留存资料修复，不代表本次全市场刷新。缺少身份或价格证据继续留空。'}
(root/'product-observations.json').write_text(json.dumps(result,ensure_ascii=False),encoding='utf8')
print(json.dumps({'priceRecovered':sum('price' in e for e in entries),'articles':sum('articleNumber' in e for e in entries),'attempts':len(audits)}))
