"""Reparse immutable OTTO UTF-8 responses without inventing a new observation.

Preserve collection times, routes, identities and pagination; only repair text
decoding. The independent payload verifier must approve the new output.
"""
import argparse, datetime, gzip, hashlib, json, re
from pathlib import Path
from lxml import html

ap=argparse.ArgumentParser()
ap.add_argument('--data',required=True)
ap.add_argument('--output',required=True)
args=ap.parse_args()
source=Path(args.data).read_bytes()
payload=json.loads(source)
changed_records=0
changed_fields=0
pages_checked=0

def cls(c):return 'contains(concat(" ",normalize-space(@class)," ")," '+c+' ")'
def text(n):return ' '.join(n.itertext()).strip()
def value(n,c):
 nodes=n.xpath('.//*['+cls(c)+']')
 return text(nodes[0]) if nodes else ''

for target in payload['products']:
 for page in target.get('pages',[]):
  raw=gzip.decompress(Path(page['rawPath']).read_bytes())
  assert hashlib.sha256(raw).hexdigest()==page['sha256'],page['rawPath']
  tree=html.fromstring(raw.decode('utf-8-sig'))
  pages_checked+=1
  page['textEncoding']='utf-8'
  if 'ids' not in page:continue
  roots=tree.xpath('//*[@id="cr-review-list"]')
  assert len(roots)==1
  cards=roots[0].xpath('.//*['+cls('pdp_cr-item-content')+'][@data-review-id][@data-product-id]')
  assert [c.get('data-review-id') for c in cards]==page['ids']
  records=[r for r in target['items'] if r['page']==page['page']]
  assert len(records)==len(cards)
  for card,r in zip(cards,records):
   assert card.get('data-review-id')==r['id'] and card.get('data-product-id')==r['productId']
   assert int(card.get('data-rating'))==r['stars']
   fields={'body':value(card,'js_pdp_cr-item__reviewText'),'title':value(card,'js_pdp_cr-item__title'),'variant':value(card,'js_pdp_cr-item__dimensions')}
   customer=value(card,'js_pdp_cr-item__customer')
   city=re.search(r'\baus\s+(.+?)\s+am\s+\d{2}\.\d{2}\.\d{4}\b',customer)
   fields['city']=city[1].strip() if city else None
   for field,selector in [('author','js_pdp_cr-item__customer'),('seller','js_pdp_cr-item__retailer')]:
    nodes=card.xpath('.//*['+cls(selector)+']//b')
    fields[field]=text(nodes[0]) if nodes else ''
   changed=[k for k,v in fields.items() if v!=r.get(k)]
   changed_records+=bool(changed)
   changed_fields+=len(changed)
   r.update(fields)
   r['bodyStatus']='provided' if r['body'] else 'not_provided'
payload['textDecodingRepair']={'performedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sourceSha256':hashlib.sha256(source).hexdigest(),'sourcePath':str(Path(args.data).resolve()),'encoding':'utf-8','changedRecords':changed_records,'changedFields':changed_fields,'rawPagesChecked':pages_checked,'note':'Reparsed original bytes; all observedAt and attemptedAt timestamps preserved. This is not a new collection or review edit.'}
with Path(args.output).open('x',encoding='utf8') as f:json.dump(payload,f,ensure_ascii=False)
print(json.dumps(payload['textDecodingRepair']))
