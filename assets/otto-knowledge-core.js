(function(root){
 'use strict';
 const categories=[['OTTO Payments','支付与结算'],['Onboarding','入驻与开店'],['Products','商品管理'],['Orders','订单与发货'],['Returns','退货处理'],['Customer Communication','客户沟通'],['Finances','财务与费用'],['Marketing Services','广告与营销'],['Administration','账号与设置'],['Analytics','数据分析'],['Interfaces','接口与技术'],['Guidelines','平台规则'],['Sustainability','可持续发展'],['Support','平台支持'],['Claim','投诉与索赔'],['OTTO UP','OTTO UP']];
 const glossary=[['退货|退回|退运','return','retoure','rücksendung'],['退款|退钱','refund','erstattung'],['付款|支付|回款|打款|收款|结算|提现','payment','payout','auszahlung'],['佣金|抽成|手续费|费用','commission','fee','gebühr'],['物流|运单|单号|跟踪|追踪','tracking','shipment','sendung'],['发货|配送|运输','shipping','delivery','versand'],['订单|下单','order','bestellung'],['取消|撤销','cancel','stornierung'],['广告|推广','advertising','sponsored','marketing'],['商品|产品|上架|刊登','product','artikel','produkt'],['库存|缺货','stock','inventory','bestand'],['品牌|商标','brand','marke'],['图片|照片','image','picture','bild'],['描述|文案|详情','description','content','beschreibung'],['发票|账单|对账','invoice','statement','rechnung'],['客户|买家|顾客','customer','kunde'],['联系|沟通|消息','contact','communication','kontakt'],['账号|账户|登录|密码','account','login','password'],['接口|报错|错误|同步','api','interface','error'],['修改|更改|变更|更新','change','update','ändern'],['不能|无法|失败','not','error'],['周末|星期天','weekend'],['假日|节假日','holiday'],['销售额|营收|营业额','revenue','sales','umsatz'],['授权','authorization','berechtigung']];
 const normalize=s=>String(s||'').normalize('NFKC').toLocaleLowerCase().replace(/\s+/g,' ').trim();
 const categoryName=value=>categories.find(c=>normalize(c[0])===normalize(value))?.[1]||value||'未分类';
 function searchTerms(query,translated=''){
  const q=normalize(query).slice(0,160),terms=[q],words=normalize(translated).match(/[\p{L}\p{N}_-]{3,}/gu)||[];
  if(/[\u3400-\u9fff]/.test(q)){
   const stripped=q.replace(/请问|怎么|如何|为什么|是否|可以|什么|有关|相关|问题|解决|方法|一下|我的|我想|想要|需要|的|了|呢|吗/g,'');
   if(stripped)terms.push(stripped);
   for(const [pattern,...synonyms]of glossary)if(new RegExp(pattern).test(q))terms.push(...synonyms.slice(0,2));
   for(const chars of stripped.match(/[\u3400-\u9fff]{2,}/g)||[])for(let i=0;i<chars.length-1;i++)terms.push(chars.slice(i,i+2));
  }else terms.push(...(q.match(/[\p{L}\p{N}_-]{3,}/gu)||[]));
  terms.push(...words.filter(w=>!['the','and','how','can','does','what','are','for','with','not','that','this'].includes(w)));
  return [...new Set(terms.filter(Boolean))].slice(0,20);
 }
 function chunks(text,max=1000){
  const result=[];let pending='';for(const line of String(text||'').replace(/\r/g,'').split('\n')){
   if(!line.trim())continue;let rest=line.trim();if(pending&&pending.length+rest.length+2<=max){pending+='\n\n'+rest;continue;}if(pending){result.push(pending);pending='';}while(rest.length>max){let end=rest.lastIndexOf(' ',max);if(end<max/2)end=max;result.push(rest.slice(0,end));rest=rest.slice(end).trim();}pending=rest;
  }if(pending)result.push(pending);return result;
 }
 function escapeHtml(text){return String(text??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
 function imageOffset(text,placement){
  if(!placement)return null;
  if(placement.edge==='start')return 0;if(placement.edge==='end')return text.length;
  const unique=anchor=>{if(!anchor)return -1;const i=text.indexOf(anchor);return i>=0&&text.indexOf(anchor,i+1)<0?i:-1;};
  const after=unique(placement.after),before=unique(placement.before);
  if(after>=0&&before>=0&&after+placement.after.length>before)return null;
  if(after>=0)return after+placement.after.length;if(before>=0)return before;return null;
 }
 const articleUrl=url=>{try{const u=new URL(url);return u.origin==='https://account.otto.market'&&/^\/s\/article\/[\w%.-]+$/.test(u.pathname)?u.origin+u.pathname:null;}catch{return null;}};
 const fileIndex=new Map(),fileKey=url=>{try{const u=new URL(url);return u.protocol==='https:'&&!u.username&&!u.password?u.href.replace('/sfc/p/#','/sfc/p/'):null;}catch{return null;}};
 function registerFiles(files){fileIndex.clear();for(const file of files||[])if(/^file-[a-f0-9]{24}$/.test(file?.id||''))for(const url of file.urls||[]){const key=fileKey(url);if(key)fileIndex.set(key,file);}}
 const fileForUrl=url=>fileIndex.get(fileKey(url))||null;
 const linkHref=url=>{try{const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password)return '';const article=articleUrl(url),file=fileForUrl(url);return article?'https://icemen.bond/otto-knowledge.html#url='+encodeURIComponent(article):file?'https://icemen.bond/otto-knowledge.html#file='+encodeURIComponent(file.id):u.href;}catch{return '';}};
 function linkRange(doc,link,language='original'){
  if(link.kind==='related')return null;const zh=language==='zh',body=String((zh?doc.bodyZh:doc.body)||''),label=String(zh?link.textZh||'':link.text||link.name||''),start=zh?link.startZh:link.start;
  if(!label)return null;if(Number.isSafeInteger(start)&&start>=0&&body.slice(start,start+label.length)===label)return {start,end:start+label.length};
  const index=body.indexOf(label);return index>=0&&body.indexOf(label,index+1)<0?{start:index,end:index+label.length}:null;
 }
 function inlineRuns(doc,language='original',start=0,end,includeLinks=true){
  const body=String((language==='zh'?doc.bodyZh:doc.body)||'');end=end??body.length;let cursor=start;const runs=[];
  if(includeLinks){const links=(doc.links||[]).map(link=>({link,range:linkRange(doc,link,language)})).filter(x=>x.range&&x.range.start>=start&&x.range.end<=end).sort((a,b)=>a.range.start-b.range.start);
   for(const {link,range}of links){if(range.start<cursor)continue;if(range.start>cursor)runs.push({text:body.slice(cursor,range.start)});runs.push({text:body.slice(range.start,range.end),link});cursor=range.end;}}
  if(cursor<end)runs.push({text:body.slice(cursor,end)});return runs;
 }
 const relatedLinks=doc=>(doc.links||[]).filter(l=>l.kind==='related'||(l.kind!=='inline'&&!linkRange(doc,l)));
 const linkLabel=(link,language)=>language==='zh'?(link.nameZh||link.textZh||link.name||link.url):(link.name||link.text||link.url);
 const linksTranslated=doc=>{const ranges=[];return !!doc.bodyZh&&(doc.links||[]).every(l=>{if(!l.nameZh)return false;if(l.kind!=='inline')return true;const r=linkRange(doc,l,'zh');if(!r||ranges.some(p=>r.start<p.end&&p.start<r.end))return false;ranges.push(r);return true;});};
 const pendingImagePlacements=doc=>(doc.images||[]).map((image,index)=>({image,index,offset:imageOffset(String(doc.body||''),image.placement?.original)})).filter(({image,offset})=>(image.available||image.data)&&offset!==null&&imageOffset(String(doc.bodyZh||''),image.placement?.zh)===null);
 const translationComplete=doc=>linksTranslated(doc)&&pendingImagePlacements(doc).length===0;
 function inlineHtml(doc,language,start,end,includeLinks=true,targets=new Map()){
  return inlineRuns(doc,language,start,end,includeLinks).map(run=>!run.link||!linkHref(run.link.url)?escapeHtml(run.text):'<a href="'+escapeHtml(targets.get(articleUrl(run.link.url))||linkHref(run.link.url))+'">'+escapeHtml(run.text)+'</a>').join('');
 }
 function contentBlocks(doc,language='original',{includeImages=true}={}){
  const zh=language==='zh',text=String((zh?doc.bodyZh:doc.body)||''),placed=[],unplaced=[];
  if(includeImages)for(const [index,image]of (doc.images||[]).entries()){
   const offset=imageOffset(text,image.placement?.[zh?'zh':'original']);
   const block={type:'image',image,index,unplaced:offset===null};if(offset===null)unplaced.push(block);else placed.push({...block,offset});
  }
  placed.sort((a,b)=>a.offset-b.offset||a.index-b.index);const blocks=[];let cursor=0;
  for(const block of placed){if(block.offset>cursor)blocks.push({type:'text',text:text.slice(cursor,block.offset),start:cursor,end:block.offset});blocks.push(block);cursor=block.offset;}
  if(cursor<text.length)blocks.push({type:'text',text:text.slice(cursor),start:cursor,end:text.length});
  if(unplaced.length)blocks.push({type:'notice',text:'以下图片的原文段落位置尚未核对。'},...unplaced);
  return blocks;
 }
 function assetWarning(doc){return doc.missingAssets?'归档提示：本文有 '+doc.missingAssets+' 项图片或附件尚未保存。':!doc.assetsVerified?'归档提示：本文图片及附件尚未核对完整。':'';}
 function textExport(doc,language='original',{includeLinks=true}={}){
  const zh=language==='zh';if(zh&&!doc.bodyZh)throw new Error('请先完成中文翻译。');
  const body=inlineRuns(doc,language,0,undefined,includeLinks).map(r=>r.text+(r.link?' ('+(fileForUrl(r.link.url)?linkHref(r.link.url):r.link.url)+')':'')).join(''),related=relatedLinks(doc);
  return `${zh?(doc.titleZh||doc.title):doc.title}\n${'='.repeat(36)}\n分类：${categoryName(doc.category)}\n来源：${doc.url}\n归档时间：${doc.capturedAt||'未提供'}\n${zh?'中文机器译文，业务规则以原文为准。':'OTTO 官方原文归档。'}\n${assetWarning(doc)}\n\n${body}${includeLinks&&related.length?'\n\n相关文章\n'+related.map(l=>`${linkLabel(l,language)}: ${l.url}`).join('\n'):''}`;
 }
 function htmlExport(docs,language='original',{includeLinks=true}={}){
  if(!includeLinks)docs=docs.map(doc=>({...doc,links:[]}));
  const zh=language==='zh';if(zh&&docs.some(d=>!d.bodyZh))throw new Error('部分文档尚未完成中文翻译。');
  const targets=new Map();for(const d of docs)for(const url of [d.url,...(d.aliases||[])])targets.set(articleUrl(url),'#'+d.id);
  const content=doc=>contentBlocks(doc,language).map(block=>{if(block.type!=='image')return '<p>'+(block.type==='text'?inlineHtml(doc,language,block.start,block.end,includeLinks,targets):escapeHtml(block.text))+'</p>';const i=block.image;return /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(i.data||'')?'<figure><img src="'+i.data+'" alt="'+escapeHtml(i.alt)+'"><figcaption>'+escapeHtml(i.alt)+'</figcaption></figure>':'';}).join('');
  return '<!doctype html><html lang="'+(zh?'zh-CN':'en')+'"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>OTTO 知识库归档</title><style>body{font:16px/1.9 system-ui,sans-serif;color:#202b40;max-width:900px;margin:40px auto;padding:0 24px}article{padding-bottom:50px;page-break-after:always}h1{font-size:26px}p{white-space:pre-wrap;overflow-wrap:anywhere}small{color:#64748b}img{max-width:100%;height:auto}a{color:#245cce}@media print{article:last-child{page-break-after:auto}}</style><body>'+docs.map(doc=>'<article id="'+escapeHtml(doc.id)+'"><h1>'+escapeHtml(zh?(doc.titleZh||doc.title):doc.title)+'</h1><small>'+escapeHtml(categoryName(doc.category))+' · '+escapeHtml(doc.capturedAt)+'</small><p>'+escapeHtml(assetWarning(doc))+'</p>'+content(doc)+'<p>'+(relatedLinks(doc).map(l=>/^https:\/\//.test(l.url)?'<a href="'+escapeHtml(targets.get(articleUrl(l.url))||linkHref(l.url))+'">'+escapeHtml(linkLabel(l,language))+'</a>':'').join('<br>'))+'</p><small>来源：'+escapeHtml(doc.url)+'<br>'+ (zh?'中文机器译文，业务规则以原文为准。':'OTTO 官方原文归档。')+'</small></article>').join('')+'</body></html>';
 }
 root.OttoKnowledgeCore={categories,categoryName,normalize,searchTerms,chunks,escapeHtml,imageOffset,contentBlocks,articleUrl,linkHref,registerFiles,fileForUrl,linkRange,inlineRuns,inlineHtml,relatedLinks,linkLabel,linksTranslated,pendingImagePlacements,translationComplete,textExport,htmlExport};
})(globalThis);
