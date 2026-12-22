"""Independently verify immutable HTML SHA, ordered review IDs and review fields."""
import argparse,gzip,hashlib,json,re,urllib.parse
from pathlib import Path
from lxml import html
ap=argparse.ArgumentParser();ap.add_argument('--data',required=True);ap.add_argument('--output',required=True);args=ap.parse_args()
payload=json.loads(Path(args.data).read_text(encoding='utf8'));checks=[]
def cls(c):return 'contains(concat(" ",normalize-space(@class)," ")," '+c+' ")'
def text(n):return ' '.join(n.itertext()).strip()
def value(n,c):
 a=n.xpath('.//*['+cls(c)+']');return text(a[0]) if a else ''
for target in payload['products']:
 assert target['attempted'] is True
 pages=target.get('pages',[]);allids=[]
 for page in pages:
  raw=gzip.decompress(Path(page['rawPath']).read_bytes());assert hashlib.sha256(raw).hexdigest()==page['sha256'],page['rawPath']
  tree=html.fromstring(raw.decode('utf-8-sig'));roots=tree.xpath('//*[@id="cr-review-list"]')
  if page==pages[0] and target.get('identityEvidence',{}).get('verified'):
   backlinks=tree.xpath('//*['+cls('js_cr_sidebar__headline-link')+']/@href');assert backlinks
   matched=re.search(r'-([A-Za-z0-9]+)/?$',urllib.parse.urlsplit(backlinks[0]).path);assert matched
   identified=matched[1].removeprefix('C')
   allowed={target['productId'],target['productId'].removeprefix('C'),target.get('collectionProductId'),target.get('offerId'),str(target.get('offerId') or '').removeprefix('C')}
   if identified not in allowed:
    # A renamed canonical family is accepted only with immutable actual product
    # DOM proving the original target and selected SKU; a substitute is rejected.
    ev=target['identityEvidence']['redirectProductEvidence'];assert target['publicCount']==0
    domraw=Path(ev['sourcePath']).read_bytes();assert hashlib.sha256(domraw).hexdigest()==ev['sourceSha256']
    doc=json.loads(domraw);c=doc.get('items',doc.get('records',[]))[ev['recordIndex']]
    assert c['requestedHref'] in target['targetKeys'] and c['productId']==target['productId']
    node=html.fromstring(c['productIdentityHtml']);assert node.get('data-product-id')==target['productId']
    assert node.get('data-variation-id')==c['selectedVariationId']==c['jsonLD']['sku']==ev['selectedVariationId']
    assert c['jsonLD']['offers']['url']==c['sourceHref']==ev['sourceHref']
    actual=urllib.parse.urlsplit(c['sourceHref']);back=urllib.parse.urlsplit(urllib.parse.urljoin('https://www.otto.de',backlinks[0]))
    assert (actual.scheme,actual.netloc,actual.path)==(back.scheme,back.netloc,back.path)
    assert urllib.parse.parse_qs(back.query).get('variationId')==[c['selectedVariationId']]
   if target['publicCount']==0:
    zeros=tree.xpath('//*['+cls('cr_list-wrapper--no-review')+']');assert 'noch keine Bewertung abgegeben' in ' '.join(text(n) for n in zeros)
   else:
    wrappers=tree.xpath('//*['+cls('cr_list-wrapper')+'][@data-product-id]');assert len(wrappers)==1 and wrappers[0].get('data-product-id')==target['collectionProductId']
    displayed=value(tree,'js_pdp_cr-rating--review-count');count=re.search(r'\d+',displayed.replace('.',''));assert count and int(count[0])==target['publicCount']
    histogram=tree.xpath('//*[@id="pdp_cr_histogram"]//*[@data-num-of-stars][@data-num-of-reviews]')
    assert [{'stars':int(e.get('data-num-of-stars')),'count':int(e.get('data-num-of-reviews'))} for e in histogram]==target['histogram']
  if 'ids' not in page:continue
  assert len(roots)==1
  cards=roots[0].xpath('.//*['+cls('pdp_cr-item-content')+'][@data-review-id][@data-product-id]')
  assert [c.get('data-review-id') for c in cards]==page['ids']
  records=[r for r in target['items'] if r['page']==page['page']];assert len(cards)==len(records)
  for card,r in zip(cards,records):
   assert card.get('data-review-id')==r['id'] and card.get('data-product-id')==r['productId']
   stars=len(card.xpath('.//*['+cls('js_pdp_cr-item__ratingStar')+'][@type="rating-filled"]'))
   assert stars==r['stars']==int(card.get('data-rating')) and 1<=stars<=5
   assert value(card,'js_pdp_cr-item__reviewText')==r['body']
   assert value(card,'js_pdp_cr-item__title')==r['title']
   assert value(card,'js_pdp_cr-item__dimensions')==r['variant']
   customer=value(card,'js_pdp_cr-item__customer');m=re.search(r'\bam\s+(\d{2})\.(\d{2})\.(\d{4})',customer);city=re.search(r'\baus\s+(.+?)\s+am\s+\d{2}\.\d{2}\.\d{4}\b',customer)
   assert (f'{m[3]}-{m[2]}-{m[1]}' if m else None)==r['date']
   assert (city[1].strip() if city else None)==r.get('city')
   for field,selector in [('author','js_pdp_cr-item__customer'),('seller','js_pdp_cr-item__retailer')]:
    nodes=card.xpath('.//*['+cls(selector)+']//b');assert (text(nodes[0]) if nodes else '')==r[field]
  allids.extend(page['ids'])
 assert len(allids)==len(set(allids))==len(target['items'])
 assert target.get('records',0)==len(allids)
 assert target.get('bodyCount',0)==sum(bool(r['body']) for r in target['items'])
 if target['coverage']=='complete':
  assert target['identityEvidence']['verified'] and target['paginationComplete']
  assert len(allids)==target['publicCount']
  if target.get('histogram'):assert sum(h['count'] for h in target['histogram'])==target['publicCount']
  if target['publicCount']>0:assert [p['page'] for p in pages]==list(range(1,target['pageCount']+1))
 checks.append({'productId':target['productId'],'pages':len(pages),'records':len(allids),'coverage':target['coverage']})
result={'verified':True,'sourceSha256':hashlib.sha256(Path(args.data).read_bytes()).hexdigest(),'targets':len(checks),'pages':sum(c['pages'] for c in checks),'records':sum(c['records'] for c in checks),'checks':checks}
Path(args.output).write_text(json.dumps(result,ensure_ascii=False),encoding='utf8');print(json.dumps({k:v for k,v in result.items() if k!='checks'}))
