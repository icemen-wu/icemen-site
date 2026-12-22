import test from 'node:test';
import assert from 'node:assert/strict';
import {readProductEvidence} from '../tools/market-product-evidence.mjs';
const key='https://www.otto.de/p/example-1141985724/?variationId=1845321456';
const capture={sourceHref:key,observedAt:'2026-12-22T03:52:51.371Z',productId:'1141985724',selectedVariationId:'1845321456',internalArticleNumber:'24831303',articleNumber:'2483130336',articleHtml:'<div data-qa="articleNr">Artikel-Nr. <span><span>248</span><span>313</span><span>033</span><span>6</span></span></div>',priceCents:'61999',priceHtml:'<div data-benefit-id="original" data-price-cents="61999"><ofc-pricing-item-v1 retail-price="61999">',jsonLD:{sku:'1845321456',offers:{url:key,price:'619.99',priceCurrency:'EUR'}}};
test('complete visible article number stays distinct from internal code and variation ID',()=>{
 const out=readProductEvidence(capture,{key,variationId:'1845321456'});assert.equal(out.articleNumber,'2483130336');assert.equal(out.listingArticleNumber,'24831303');assert.equal(out.price,619.99);assert.equal(out.selectedVariationIdEvidence.value,'1845321456');
});
test('reject cross-link, cross-variant, unsupported article and mismatched price evidence',()=>{
 for(const patch of [{sourceHref:key+'x'},{selectedVariationId:'other'},{articleNumber:'24831303'},{priceCents:'60999'},{jsonLD:{...capture.jsonLD,offers:{...capture.jsonLD.offers,price:'18.00'}}}])assert.throws(()=>readProductEvidence({...capture,...patch},{key,variationId:'1845321456'}));
});
test('queryless URL records actual selected SKU separately without changing the target',()=>{
 const base=key.split('?')[0],r={...capture,sourceHref:base,jsonLD:{...capture.jsonLD,offers:{...capture.jsonLD.offers,url:base}}},target={key:base,variationId:''};const out=readProductEvidence(r,target);assert.equal(out.selectedVariationIdEvidence.value,'1845321456');assert.equal(target.variationId,'');
});

test('verified canonical redirect retains original identity and rejects substitute products',()=>{
 const actual='https://www.otto.de/p/renamed-CS09K50X6/',key='https://www.otto.de/p/old-S0TH20BL/';
 const c={...capture,sourceHref:actual,requestedHref:key,productId:'S0TH20BL',selectedVariationId:'S0TH20BLVV70',productIdentityHtml:'<div data-product-id="S0TH20BL" data-variation-id="S0TH20BLVV70">',jsonLD:{...capture.jsonLD,sku:'S0TH20BLVV70',offers:{...capture.jsonLD.offers,url:actual}}};
 const target={key,productId:'S0TH20BL',variationId:''};
 assert.equal(readProductEvidence(c,target).price,619.99);
 for(const patch of [{productId:'OTHER'},{requestedHref:actual},{productIdentityHtml:'<div data-product-id="OTHER" data-variation-id="S0TH20BLVV70">'},{jsonLD:{...c.jsonLD,sku:'OTHER'}}])assert.throws(()=>readProductEvidence({...c,...patch},target));
});
