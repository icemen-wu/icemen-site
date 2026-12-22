"""Recover only identity-matched main images from immutable review-page evidence.
Does not fetch, guess UUIDs, or use recommended products. Writes a separate manifest.
"""
import argparse, gzip, hashlib, json, re
from pathlib import Path
from urllib.parse import urlsplit, parse_qs, urljoin
from lxml import html

ap=argparse.ArgumentParser()
ap.add_argument('--catalog',required=True);ap.add_argument('--archive',required=True);ap.add_argument('--output',required=True)
args=ap.parse_args()
data=json.loads(Path(args.catalog).read_text(encoding='utf8'))
run=json.loads((Path(args.archive)/'reviews-current.json').read_text(encoding='utf8'))
targets={t['productId']:t for t in run['products']}
entries=[];missing=[];cache={}
for p in data['snapshots'][-1]['products']:
 if p.get('image') or p.get('imageUrl'):continue
 try:
  target=targets[p['productId']]
  assert target.get('identityEvidence',{}).get('verified'), 'review_identity_unverified'
  page=target['pages'][0]
  assert page['status']==200, 'review_page_unavailable'
  if page['rawPath'] not in cache:
   raw=gzip.decompress(Path(page['rawPath']).read_bytes())
   assert hashlib.sha256(raw).hexdigest()==page['sha256'], 'raw_sha_mismatch'
   tree=html.fromstring(raw.decode('utf-8-sig'))
   anchors=tree.xpath('//a[contains(concat(" ",normalize-space(@class)," ")," cr_sidebar__variation-image-link ")]')
   assert len(anchors)==1, 'sidebar_image_missing'
   a=anchors[0];src=a.xpath('.//img/@src');assert len(src)==1,'image_src_missing'
   cache[page['rawPath']]=(urljoin('https://www.otto.de',a.get('href')),urljoin('https://www.otto.de',src[0]))
  backlink,image=cache[page['rawPath']]
  actual=re.search(r'-([A-Za-z0-9]+)/?$',urlsplit(backlink).path)
  expected=re.search(r'-([A-Za-z0-9]+)/?$',urlsplit(p['href']).path)
  assert actual and expected and actual[1].removeprefix('C')==expected[1].removeprefix('C'), 'sidebar_other_product'
  selected=parse_qs(urlsplit(backlink).query).get('variationId',[''])[0]
  assert not p.get('variationId') or p['variationId']==selected, 'sidebar_other_variant'
  u=urlsplit(image);assert u.hostname=='i.otto.de' and re.fullmatch(r'/i/otto/[a-fA-F0-9-]{36}',u.path),'invalid_image_url'
  entries.append({'key':p['key'],'productId':p['productId'],'variationId':p.get('variationId') or '', 'imageUrl':image,'selectedVariationId':selected,'match':'exact_variant' if p.get('variationId') else 'product_default','backlink':backlink,'sourceUrl':page['url'],'rawPath':page['rawPath'],'sourceSha256':page['sha256'],'observedAt':page['observedAt']})
 except (AssertionError,KeyError,ValueError,OSError) as e:missing.append({'key':p['key'],'reason':str(e)})
result={'schema':'otto-category-images-v1','entries':entries,'unavailable':missing,'meta':{'recovered':len(entries),'missing':len(missing)}}
Path(args.output).write_text(json.dumps(result,ensure_ascii=False),encoding='utf8')
print(json.dumps(result['meta']))
