// Parse only captured, identified product DOM fields. Internal article codes are
// kept separate from the complete, visible Artikel-Nr. (which may be split spans).
export function readProductEvidence(capture,target){
 const strip=s=>String(s||'').replace(/<[^>]*>/g,'').replace(/&nbsp;/g,' ').replace(/\s/g,'');
 const exact=u=>String(u||'').split('#')[0];
 const family=id=>String(id||'').replace(/^C/,'');
 const redirected=exact(capture.sourceHref)!==exact(target.key);
 if(redirected){
  if(exact(capture.requestedHref)!==exact(target.key)||!target.productId||family(capture.productId)!==family(target.productId))throw Error('Product evidence URL mismatch');
  const attrs=String(capture.productIdentityHtml||'');
  if(attrs.match(/\bdata-product-id="([^"]+)"/)?.[1]!==capture.productId||attrs.match(/\bdata-variation-id="([^"]+)"/)?.[1]!==capture.selectedVariationId)throw Error('Redirect product DOM identity mismatch');
 }
 const urlVariant=new URL(target.key).searchParams.get('variationId');
 if(!capture.selectedVariationId||capture.selectedVariationId!==capture.jsonLD?.sku)throw Error('Selected variation evidence mismatch');
 if((urlVariant||target.variationId)&&capture.selectedVariationId!==(urlVariant||target.variationId))throw Error('Target variation mismatch');
 if(exact(capture.jsonLD?.offers?.url)!==exact(capture.sourceHref))throw Error('Product JSON-LD URL mismatch');
 if(!capture.observedAt||!Number.isFinite(Date.parse(capture.observedAt)))throw Error('Missing observation time');
 const article=strip(capture.articleHtml).replace(/^Artikel-Nr\./,'');
 if(!article||!/^\w+$/.test(article)||article!==capture.articleNumber)throw Error('Visible Artikel-Nr. does not match its DOM');
 const cents=Number(capture.priceCents),priceMarkup=String(capture.priceHtml||'');
 const markupCents=priceMarkup.match(/data-price-cents="(\d+)"/)?.[1],retail=priceMarkup.match(/\bretail-price="(\d+)"/)?.[1];
 if(!/data-benefit-id="original"/.test(priceMarkup)||!Number.isInteger(cents)||cents<=0||Number(markupCents)!==cents||Number(retail)!==cents||capture.jsonLD.offers.priceCurrency!=='EUR'||Math.round(Number(capture.jsonLD.offers.price)*100)!==cents)throw Error('Original product price evidence mismatch');
 return {articleNumber:article,listingArticleNumber:capture.internalArticleNumber||'',selectedVariationIdEvidence:{verified:true,value:capture.selectedVariationId,sourceHref:capture.sourceHref,observedAt:capture.observedAt},pageProductId:capture.productId,price:cents/100,observedAt:capture.observedAt};
}
