import test from 'node:test';
import assert from 'node:assert/strict';
import {parseApiEuro,readApiPrice,decodeHref} from '../tools/market-api-price-evidence.mjs';
const key='https://www.otto.de/p/a-C123/?variationId=V123';
const target={key,variationId:'V123'};
const item={canonicalLink:'/p/a-C123/',detailPageLink:'/p/a-C123/?variationId=V123',variationId:'V123',price:{retailPrice:'1.299,99',installmentPlan:{amount:19.32}},colors:{V123:{selected:true}}};

test('decode actual numeric HTML attribute entities without dropping variant parameters',()=>{
 assert.equal(decodeHref('/p/a-C123/?variationId&#x3D;V123&amp;x&#61;2'),'/p/a-C123/?variationId=V123&x=2');
});
test('German retail prices are idempotent; installments and UVP never supply missing retail price',()=>{
 assert.equal(parseApiEuro('1.299,99'),1299.99);assert.equal(parseApiEuro(parseApiEuro('1.299,99')),1299.99);
 for(const v of ['',null,'0,00','1,299.99','19 €'])assert.equal(parseApiEuro(v),null);
 assert.throws(()=>readApiPrice({...item,price:{suggestedRetailPrice:'1.299,99',installmentPlan:{amount:19.32}}},target,{value:'V123'}));
});
test('prices require exact canonical URL, returned variant, detail URL variant and selected color',()=>{
 assert.equal(readApiPrice(item,target,{value:'V123'}).price,1299.99);
 for(const patch of [{canonicalLink:'/p/other-C123/'},{variationId:'V124'},{detailPageLink:'/p/a-C123/?variationId=V124'},{colors:{V124:{selected:true}}}])assert.throws(()=>readApiPrice({...item,...patch},target,{value:'V123'}));
 assert.equal(readApiPrice({...item,price:{...item.price,isStartingPrice:true}},target,{value:'V123'}).priceType,'starting');
});

test('renamed SEO slug requires unchanged original family and explicit target SKU',()=>{
 const renamed={...item,canonicalLink:'/p/renamed-C123/',detailPageLink:'/p/renamed-C123/?variationId=V123'};
 assert.equal(readApiPrice(renamed,{...target,productId:'123'},{value:'V123'}).price,1299.99);
 assert.throws(()=>readApiPrice(renamed,{...target,productId:'456'},{value:'V123'}));
 assert.throws(()=>readApiPrice({...renamed,canonicalLink:'/p/new-C456/',detailPageLink:'/p/new-C456/?variationId=V123'},target,{value:'V123'}));
});
