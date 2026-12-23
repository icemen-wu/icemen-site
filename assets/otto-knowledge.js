(() => {
 'use strict';
 const C=globalThis.OttoKnowledgeCore,$=id=>document.getElementById(id),SESSION='icemen.navigation.access',MODULE_SESSION='icemen.module.access.otto-knowledge';
 let api='',knowledgeApi='',token='',until=0,moduleAccess=false,query='',category='',scope='all',offset=0,total=0,results=[],status=null,current=null,language='original',searchGeneration=0,docGeneration=0,translationGeneration=0,bulkGeneration=0,searchTimer,toastTimer,importFile=null,importing=false,bulkBusy=false;
 let imagesFor='',imageGeneration=0,imageObserver=null;
 const imageUrls=new Set(),imageControllers=new Set();
 let fileDialog=null,fileObjectUrl='',fileController=null,fileGeneration=0,openedFile='';
 let pendingFile=new URLSearchParams(location.hash.slice(1)).get('file');
 function clearFile(){fileGeneration++;fileController?.abort();fileController=null;if(fileObjectUrl)URL.revokeObjectURL(fileObjectUrl);fileObjectUrl='';openedFile='';}
 function closeFile(){clearFile();if(new URLSearchParams(location.hash.slice(1)).has('file'))history.replaceState(null,'',current?'#doc='+encodeURIComponent(current.id):location.pathname);fileDialog?.close();}
 function resetImages(){imageGeneration++;imagesFor='';imageObserver?.disconnect();for(const c of imageControllers)c.abort();imageControllers.clear();for(const u of imageUrls)URL.revokeObjectURL(u);imageUrls.clear();$('article-images').replaceChildren();}
 const make=(tag,className,text)=>{const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n;};
 const formatDate=value=>{if(!value)return '尚未采集';const d=new Date(value);return Number.isFinite(+d)?d.toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):value;};
 function toast(message){clearTimeout(toastTimer);$('toast').textContent=message;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,5000);}
 function saveSession(value){token=value.token;until=value.until;sessionStorage.setItem(SESSION,JSON.stringify(value));}
 function lock(message=''){resetImages();fileDialog?.close();clearFile();C.registerFiles([]);token='';until=0;moduleAccess=false;searchGeneration++;docGeneration++;translationGeneration++;bulkGeneration++;current=null;results=[];status=null;$('app').hidden=true;$('login').hidden=false;$('login-message').textContent=message;for(const id of ['manage-dialog','bulk-dialog'])if($(id).open)$(id).close();try{sessionStorage.removeItem(SESSION);}catch{}}
 async function request(path,body,timeout=60000){
  if(!token||Date.now()>=until){lock(moduleAccess?'公开访问已过期，请刷新页面。':'登录已过期，请重新进入。');throw new Error(moduleAccess?'公开访问已过期，请刷新页面。':'请登录工作台后查看文档。');}
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
  try{const r=await fetch(knowledgeApi+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,credentials:'omit',cache:'no-store',signal:controller.signal});let data;try{data=await r.json();}catch{throw new Error('文档服务返回异常，请重试。');}if(!r.ok){if(r.status===401)lock('登录已失效，请重新进入。');const e=new Error(data.message||'读取文档失败。');e.status=r.status;throw e;}return data;
  }catch(e){if(e.name==='AbortError')throw new Error('请求超时，已完成的内容会保留，请重试。');throw e;}finally{clearTimeout(timer);}
 }
 function params(start=offset,limit=24){return new URLSearchParams({q:query,category,scope,offset:String(start),limit:String(limit)});}
 function drawStatus(s){
  status=s;$('total-docs').textContent=s.total;$('translated-docs').textContent=s.translated;$('category-count').textContent=s.categories.length;$('directory-count').textContent=s.total+' 篇';
  const v=s.coverage;
  $('coverage-dot').classList.toggle('complete',v.complete&&!v.assetMissing&&!s.assetsUnverified);
  $('coverage-text').textContent=!s.total?'资料待归档 · 首次导入后，即可在本站搜索和阅读。':`${v.complete?'目录正文归档完成':'归档尚未完成'} · 已保存 ${s.total} 篇${v.discovered?' / 已发现 '+v.discovered+' 个文章地址':''}${v.missing?' · '+v.missing+' 篇待采集':''}${v.failed?' · '+v.failed+' 篇采集失败':''}${v.assetMissing?' · '+v.assetMissing+' 项图片或附件待归档':''}${v.lastCapturedAt?' · 更新于 '+formatDate(v.lastCapturedAt):''}`;
  if(s.assetsUnverified)$('coverage-text').textContent+=` · ${s.assetsUnverified} 篇图片及附件待核对`;
  if(s.fileCount)$('coverage-text').textContent+=` · ${s.fileCount} 份原始附件已归档`;
  const buttons=[['','全部文档',s.total,'▤'],...C.categories.map(([en,zh],i)=>[en,zh,s.categories.find(x=>x.category===en)?.count||0,['€','◈','◇','▣','↩','☏','≋','◉','⚙','▥','⌘','☷','♧','?','!','U'][i]])];
  for(const row of s.categories)if(!C.categories.some(x=>x[0]===row.category))buttons.push([row.category,row.label,row.count,'▤']);
  $('categories').replaceChildren(...buttons.map(([value,label,count,icon])=>{const b=make('button','category'+(value===category?' active':''));b.type='button';b.setAttribute('aria-current',value===category?'true':'false');b.append(make('span','category-icon',icon),make('span','',label),make('span','count',String(count)));b.onclick=()=>{category=value;offset=0;loadResults();};return b;}));
  $('management-summary').textContent=`已归档 ${s.total} 篇 · 中文 ${s.translated} 篇 · 待采集 ${v.missing} 篇 · 失败 ${v.failed} 篇 · 图片缺失 ${v.assetMissing} 张。${v.complete?'目录正文已完整归档。':'尚未达到全量归档状态。'}`;
 }
 function marked(node,text){
  const terms=C.searchTerms(query).filter(t=>t.length>1).sort((a,b)=>b.length-a.length).slice(0,10);if(!terms.length){node.textContent=text;return;}
  const regex=new RegExp('('+terms.map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')+')','gi');
  String(text||'').split(regex).forEach((part,i)=>node.append(i%2?make('mark','',part):document.createTextNode(part)));
 }
 function drawResults(){
  $('results-title').textContent=query?'搜索结果':category?C.categoryName(category):'全部文档';$('result-count').textContent=`共 ${total} 篇${query?' · “'+query+'”':''}`;
  $('result-list').replaceChildren(...results.map(doc=>{const b=make('button','result-card'+(current?.id===doc.id?' active':''));b.type='button';b.dataset.documentId=doc.id;b.setAttribute('aria-pressed',String(current?.id===doc.id));const top=make('div','result-card-top');top.append(make('span','',C.categoryName(doc.category)));if(doc.translated)top.append(make('span','translated-badge','已有中文'));const h=make('h3');marked(h,doc.titleZh||doc.title);const excerpt=make('p');marked(excerpt,doc.excerpt);b.append(top,h,excerpt);b.onclick=()=>openDocument(doc.id);return b;}));
  $('empty').hidden=total>0;$('prev').disabled=offset===0;$('next').disabled=offset+24>=total;$('page-info').textContent=total?`${Math.floor(offset/24)+1} / ${Math.ceil(total/24)}`:'0 / 0';$('bulk-open').disabled=!(status?.total);$('result-list').setAttribute('aria-busy','false');
 }
 async function loadResults(){
  const g=++searchGeneration;$('search-clear').hidden=!$('search').value;$('search-state').textContent='正在搜索…';$('result-list').setAttribute('aria-busy','true');
  try{const d=await request('/api/knowledge?'+params());if(g!==searchGeneration)return;if(d.files)C.registerFiles(d.files);results=d.results;total=d.total;if(d.status)drawStatus({...d.status,...(d.files?{fileCount:d.files.length}:{})});drawResults();if(pendingFile){const id=pendingFile;pendingFile='';void openFile(id);}$('query-note').hidden=!d.translatedQuery&&!d.translationWarning;$('query-note').textContent=d.translationWarning||`同时检索原文：${d.translatedQuery}`;$('search-state').textContent=query?'中英文匹配':'正文归档';
  }catch(e){if(g!==searchGeneration)return;$('result-list').setAttribute('aria-busy','false');$('search-state').textContent='读取失败';$('result-list').replaceChildren(make('p','loading error',e.message));toast(e.message);}
 }
 function articleAnchor(link,label){const a=make('a','',label);a.href=C.linkHref(link.url);a.target='_blank';a.rel='noopener noreferrer';if(C.articleUrl(link.url))a.onclick=event=>{event.preventDefault();openDocumentUrl(C.articleUrl(link.url),true);};else if(C.fileForUrl(link.url))a.onclick=event=>{event.preventDefault();openFile(C.fileForUrl(link.url).id,true);};return a;}
 async function openFile(id,push=false){
  if(!/^file-[a-f0-9]{24}$/.test(id||'')){toast('附件编号无效。');return;}
  if(!fileDialog){fileDialog=make('dialog','source-file-dialog');fileDialog.id='source-file-dialog';document.body.append(fileDialog);fileDialog.addEventListener('close',()=>{if(!fileDialog.open)clearFile();});fileDialog.addEventListener('cancel',event=>{event.preventDefault();closeFile();});}
  clearFile();openedFile=id;const generation=fileGeneration;fileDialog.replaceChildren();const header=make('div','dialog-heading'),title=make('h2','','正在读取附件…'),close=make('button','close','×'),message=make('p','','正在加载已归档的原始文件…'),download=make('button','primary','下载原文件');close.type=download.type='button';close.setAttribute('aria-label','关闭附件');close.onclick=closeFile;download.disabled=true;header.append(title,close);fileDialog.append(header,message,download);if(!fileDialog.open)fileDialog.showModal();if(push)history.pushState(null,'','#file='+encodeURIComponent(id));
  let timer;try{const metadata=await request('/api/knowledge?'+new URLSearchParams({file:id,metadata:'1'}));if(generation!==fileGeneration)return;const file=metadata.file;title.textContent=file.filename;message.textContent='原始附件 · '+(file.bytes/1024/1024<1?Math.ceil(file.bytes/1024)+' KB':(file.bytes/1024/1024).toFixed(1)+' MB');fileController=new AbortController();timer=setTimeout(()=>fileController?.abort(),90000);const response=await fetch(knowledgeApi+'/api/knowledge?'+new URLSearchParams({file:id}),{headers:{Authorization:'Bearer '+token},credentials:'omit',cache:'no-store',signal:fileController.signal});if(response.status===401){lock('登录已失效，请重新进入。');return;}if(!response.ok)throw Error('附件读取失败，请重试。');const blob=await response.blob();if(generation!==fileGeneration)return;fileObjectUrl=URL.createObjectURL(blob);download.disabled=false;download.onclick=()=>{const a=make('a');a.href=fileObjectUrl;a.download=file.filename;a.click();};if(file.mime==='application/pdf'&&blob.type==='application/pdf'){const viewer=make('iframe');viewer.title=file.filename;viewer.referrerPolicy='no-referrer';viewer.src=fileObjectUrl;fileDialog.append(viewer);}else message.textContent+=' · 点击“下载原文件”保存并查看。';
  }catch(e){if(generation===fileGeneration)message.textContent=e.name==='AbortError'?'附件加载超时，请关闭后重试。':e.message;}finally{clearTimeout(timer);}
 }
 function renderBody(text,doc,start=0){let offset=start;return String(text||'').split(/(\n+)/).flatMap(line=>{const at=offset;offset+=line.length;if(!line||/^\n+$/.test(line))return [];const heading=line.length<100&&/^(?:\d+(?:\.\d+)*[.)、\s]|[一二三四五六七八九十]+[、.]|Overview:|概述[：:]|注意[：:]|Note:)/i.test(line),node=make(heading?'h3':'p');for(const run of doc?C.inlineRuns(doc,language,at,at+line.length):[{text:line}])node.append(run.link?articleAnchor(run.link,run.text):document.createTextNode(run.text));return [node];});}
 function drawImages(doc){
  const key=doc.id+':'+language;if(imagesFor===key)return;resetImages();imagesFor=key;$('article-body').replaceChildren();const generation=imageGeneration,queue=[];let active=0;
  async function pump(){if(active>=2||!queue.length||generation!==imageGeneration)return;const {item,img,note,retry}=queue.shift();active++;const controller=new AbortController();imageControllers.add(controller);const timeout=setTimeout(()=>controller.abort(),30000);
   try{if(!token||Date.now()>=until){lock('登录已过期，请重新进入。');return;}const r=await fetch(knowledgeApi+'/api/knowledge/image?'+new URLSearchParams({id:doc.id,position:String(item.position)}),{headers:{Authorization:'Bearer '+token},credentials:'omit',signal:controller.signal});if(r.status===401){lock('登录已失效，请重新进入。');return;}if(!r.ok)throw Error('图片暂时无法加载');const blob=await r.blob();if(!/^image\/(png|jpeg|webp|gif)$/.test(blob.type))throw Error('图片格式不支持');if(generation!==imageGeneration)return;const url=URL.createObjectURL(blob);imageUrls.add(url);img.src=url;img.hidden=false;note.hidden=true;retry.hidden=true;
   }catch(e){if(generation===imageGeneration){note.textContent='图片加载失败，可重试。';retry.hidden=false;}}finally{clearTimeout(timeout);imageControllers.delete(controller);active--;pump();}
  }
  imageObserver=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{if(generation!==imageGeneration)return;for(const e of entries)if(e.isIntersecting){imageObserver.unobserve(e.target);e.target.loadImage();}},{rootMargin:'200px'}):null;
  for(const block of C.contentBlocks(doc,language)){
   if(block.type!=='image'){$('article-body').append(...renderBody(block.text,block.type==='text'?doc:null,block.start));continue;}
   const item={...block.image,position:block.image.position??block.index};if(!item.data&&!item.available)continue;const figure=make('figure','inline-image'),img=make('img'),note=make('p','image-placeholder','图片按需加载…'),retry=make('button','image-retry','重新加载');retry.type='button';retry.hidden=true;img.hidden=true;img.alt=item.alt||'原文图片';img.loading='lazy';img.decoding='async';figure.append(img,note,retry);if(item.alt)figure.append(make('figcaption','',item.alt));figure.loadImage=()=>{retry.hidden=true;note.hidden=false;note.textContent='正在加载图片…';if(item.data){img.src=item.data;img.hidden=false;note.hidden=true;}else{queue.push({item,img,note,retry});pump();}};retry.onclick=figure.loadImage;$('article-body').append(figure);if(imageObserver)imageObserver.observe(figure);else figure.loadImage();}
 }
 function drawDocument(){
  if(!current)return;const d=current,zh=language==='zh'&&!!d.bodyZh;$('reader-empty').hidden=true;$('reader-content').hidden=false;
  $('reader-category').textContent=C.categoryName(d.category);$('reader-type').textContent=d.sources?.some(s=>s.endsWith('faq-overview'))?'FAQ':'帮助文档';$('reader-title').textContent=zh?(d.titleZh||d.title):d.title;$('reader-original-title').hidden=!zh;$('reader-original-title').textContent=d.title;$('reader-date').textContent='归档于 '+formatDate(d.capturedAt);$('source-link').href=d.url;
  $('original').setAttribute('aria-pressed',String(!zh));$('translate').setAttribute('aria-pressed',String(zh));$('translate').textContent=d.bodyZh?'中文译文':'翻译成中文';
  drawImages(d);
  const notices=[];if(zh)notices.push('中文为辅助译文，数值、条件和业务规则请与原文核对。');if(!d.assetsVerified)notices.push('本文图片及附件尚未核对完整。');if(d.missingAssets)notices.push(`${d.missingAssets} 项原文图片或附件尚未归档。`);$('reader-notice').hidden=!notices.length;$('reader-notice').textContent=notices.join(' ');
  const related=C.relatedLinks(d);$('article-links').hidden=!related.length;$('article-links').querySelector('div').replaceChildren(...related.map(l=>articleAnchor(l,C.linkLabel(l,zh?'zh':'original'))));
  $('reader-footer-note').textContent=(d.sourceUpdatedAt?'原文更新：'+d.sourceUpdatedAt+' · ':'')+(zh?'中文译文已保存，下次可直接阅读。':'原始正文已归档，可直接下载。');document.title=(zh?(d.titleZh||d.title):d.title)+' · OTTO 文档库';drawResults();
 }
 async function openDocument(id,provided=null,push=false){
  const g=++docGeneration;translationGeneration++;$('translation-progress').hidden=true;$('translate').disabled=false;try{const d=provided?{document:provided}:await request('/api/knowledge?id='+encodeURIComponent(id));if(g!==docGeneration)return;resetImages();current=d.document;language=current.bodyZh?'zh':'original';drawDocument();document.querySelector('.library').classList.add('reading');history[push?'pushState':'replaceState'](null,'','#doc='+encodeURIComponent(id));if(matchMedia('(max-width:780px)').matches)$('reader').scrollIntoView({block:'start'});if(current.bodyZh&&!C.translationComplete(current))void translateCurrent();
  }catch(e){toast(e.message);}
 }
 async function openDocumentUrl(url,push=false){try{const d=await request('/api/knowledge?url='+encodeURIComponent(url));return openDocument(d.document.id,d.document,push);}catch(e){toast(e.status===404?'这篇关联文档尚未归档，正在补充资料。':e.message);}}
 async function translateDocument(doc,isCancelled,progress,includeLinks=true,includeImages=true){
  const ready=d=>!!d.bodyZh&&(!includeLinks||C.linksTranslated(d))&&(!includeImages||!C.pendingImagePlacements(d).length);let d=doc,previous=-1,stalled=0;while(!ready(d)){if(isCancelled())throw new Error('翻译已暂停，已完成部分会保留。');const r=await request('/api/knowledge/translate',{id:d.id,includeLinks,includeImages});d={...doc,...r.document,images:(r.document.images||doc.images||[]).map((image,index)=>({...doc.images?.[index],...image}))};if(isCancelled())throw new Error('翻译已暂停，已完成部分会保留。');progress?.(r.progress);if(r.done)break;stalled=r.progress===previous?stalled+1:0;previous=r.progress;if(stalled>=2)throw Error('部分图文尚未定位，请再次点击中文继续。');}return d;
 }
 async function translateCurrent(){
  if(!current)return null;if(C.translationComplete(current)){language='zh';drawDocument();return current;}
  const id=current.id,g=++translationGeneration;$('translation-progress').hidden=false;$('translation-bar').value=0;$('translation-label').textContent='正在翻译，完成后自动保存…';$('translate').disabled=true;
  try{const d=await translateDocument(current,()=>g!==translationGeneration||current?.id!==id,n=>{$('translation-bar').value=n;$('translation-label').textContent=`正在翻译正文及链接 ${n}% · 可暂停后继续` ;});if(g!==translationGeneration||current?.id!==id)return null;current=d;language='zh';resetImages();drawDocument();toast('正文及链接中文译文已保存。');loadResults();return d;
  }catch(e){if(g===translationGeneration)toast(e.message);return null;}finally{if(g===translationGeneration){$('translation-progress').hidden=true;$('translate').disabled=false;}}
 }
 function fileName(title,lang,extension){return (title||'OTTO文档').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,100)+'-'+(lang==='zh'?'中文':'原文')+'.'+extension;}
 function download(content,name,type){const href=URL.createObjectURL(new Blob(typeof content==='string'?['\ufeff',content]:[content],{type})),a=make('a');a.href=href;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),30000);}
 let docxLoader;
 function loadDocx(){if(globalThis.OttoKnowledgeDocx)return Promise.resolve(globalThis.OttoKnowledgeDocx);if(!docxLoader)docxLoader=new Promise((resolve,reject)=>{const script=make('script');script.src='./assets/otto-knowledge-docx.js?v=20261218-5';script.onload=()=>resolve(globalThis.OttoKnowledgeDocx);script.onerror=()=>{docxLoader=null;script.remove();reject(Error('Word 导出组件加载失败，请重试。'));};document.head.append(script);});return docxLoader;}
 async function exportDocs(docs,lang,format,title,options={},isCancelled=()=>!token){
  if(format==='docx'){
   const writer=await loadDocx();if(isCancelled())return;const data=await writer.build(docs,lang,{...options,isCancelled});if(isCancelled()||!data)return;download(data,fileName(title||(lang==='zh'?(docs[0]?.titleZh||docs[0]?.title):docs[0]?.title),lang,'docx'),'application/vnd.openxmlformats-officedocument.wordprocessingml.document');return;
  }
  const text=format==='html'?C.htmlExport(docs,lang,options):docs.map(d=>C.textExport(d,lang,options)).join('\n\n'+'─'.repeat(60)+'\n\n');if(!isCancelled())download(text,fileName(title||docs[0]?.titleZh||docs[0]?.title,lang,format),format==='html'?'text/html;charset=utf-8':'text/plain;charset=utf-8');
 }
 async function downloadCurrent(lang){if(!current)return;const selected=current,format=$('download-format').value,includeImages=format!=='txt'&&$('download-images').checked,includeLinks=$('download-links').checked,g=docGeneration;const buttons=[$('download-original'),$('download-zh')];for(const b of buttons)b.disabled=true;try{let d=selected;if(lang==='zh')d=await translateDocument(d,()=>!token||g!==docGeneration,n=>toast('正在翻译 '+n+'%'),includeLinks,includeImages);if(includeImages)d={...(await request('/api/knowledge?id='+encodeURIComponent(d.id)+'&includeImages=1')).document,titleZh:d.titleZh,bodyZh:d.bodyZh};else d={...d,images:[]};await exportDocs([d],lang,format,undefined,{includeLinks,includeImages},()=>!token||g!==docGeneration);}catch(e){toast(e.message);}finally{for(const b of buttons)b.disabled=false;}}
 function selectedCategories(){return [...$('bulk-categories').querySelectorAll('input:checked')].map(n=>n.value);}
 function updateBulkSelection(){const sections=$('bulk-range').value==='categories',values=selectedCategories(),count=sections?(status?.categories||[]).filter(c=>values.includes(c.category)).reduce((n,c)=>n+c.count,0):total;$('bulk-sections').hidden=!sections;$('bulk-description').textContent=sections?`已选择 ${values.length} 个板块，共 ${count} 篇文档。按板块下载包含各板块的全部已归档资料。`:`下载当前搜索与筛选结果，共 ${count} 篇文档。`;$('bulk-start').disabled=bulkBusy||!count;$('bulk-images').disabled=bulkBusy||$('bulk-format').value==='txt';}
 function openBulk(){if(bulkBusy)return;$('bulk-categories').replaceChildren(...(status?.categories||[]).map(c=>{const label=make('label'),input=make('input');input.type='checkbox';input.value=c.category;input.checked=!category||category===c.category;input.onchange=updateBulkSelection;label.append(input,make('span','',C.categoryName(c.category)),make('small','',c.count+' 篇'));return label;}));$('bulk-range').value=query?'results':'categories';$('bulk-message').textContent='';$('bulk-progress').hidden=true;updateBulkSelection();$('bulk-dialog').showModal();}
 async function bulkDownload(){
  if(bulkBusy)return;const g=++bulkGeneration,lang=$('bulk-language').value,format=$('bulk-format').value,includeImages=format!=='txt'&&$('bulk-images').checked,includeLinks=$('bulk-links').checked,sections=$('bulk-range').value==='categories',chosen=selectedCategories(),snapshot={q:query,category,scope},docs=[];bulkBusy=true;$('bulk-start').disabled=true;$('bulk-cancel').textContent='暂停并关闭';for(const n of $('bulk-dialog').querySelectorAll('input,select,.selection-actions button'))n.disabled=true;$('bulk-progress').hidden=false;$('bulk-progress').value=0;
  try{const ids=[];if(sections&&!chosen.length)throw new Error('请至少选择一个板块。');for(const selection of sections?chosen:[null]){let start=0,expected=0;do{const p=new URLSearchParams({...sections?{q:'',category:selection,scope:'all'}:snapshot,offset:String(start),limit:'100'}),page=await request('/api/knowledge?'+p);expected=page.total;ids.push(...page.results.map(d=>d.id));start+=100;if(g!==bulkGeneration)return;}while(start<expected);}
   if(!ids.length)throw new Error('当前没有可下载的文档。');
   const unique=[...new Set(ids)];let bytes=0,completed=0;
   for(let start=0;start<unique.length;start+=4){
    if(g!==bulkGeneration)return;
    const batch=await Promise.allSettled(unique.slice(start,start+4).map(async(id,index)=>{
     let d=(await request('/api/knowledge?id='+encodeURIComponent(id)+(includeImages?'&includeImages=1':''))).document;
     if(g!==bulkGeneration)return null;
     if(lang==='zh')d=await translateDocument(d,()=>g!==bulkGeneration,n=>{$('bulk-message').textContent=`第 ${start+index+1} / ${unique.length} 篇 · 翻译 ${n}%`;},includeLinks,includeImages);
     if(g!==bulkGeneration)return null;if(!includeImages)d={...d,images:[]};
     completed++;$('bulk-message').textContent=`正在准备 ${completed} / ${unique.length} 篇${lang==='zh'?'（包含中文翻译）':''}…`;$('bulk-progress').value=Math.floor(completed/unique.length*100);return d;
    }));
    if(g!==bulkGeneration)return;
    for(const result of batch){if(result.status==='rejected')throw result.reason;const d=result.value;if(!d)continue;bytes+=JSON.stringify(d).length*2;if(bytes>128*1024*1024)throw new Error('所选图文资料较大，请减少板块或取消包含图片后分批下载。');docs.push(d);}
   }
   if(g!==bulkGeneration)return;$('bulk-message').textContent='正在生成下载文件…';await exportDocs(docs,lang,format,'OTTO-'+(sections?chosen.map(C.categoryName).join('、'):query||C.categoryName(category)||'文档合集'),{includeLinks,includeImages},()=>g!==bulkGeneration);if(g!==bulkGeneration)return;$('bulk-message').textContent=`已生成 ${docs.length} 篇文档的${lang==='zh'?'中文':'原文'}${format==='docx'?' Word 合集（一个文档）':'合集'}。`;loadResults();
  }catch(e){if(g===bulkGeneration)$('bulk-message').textContent=e.message;}finally{bulkBusy=false;for(const n of $('bulk-dialog').querySelectorAll('input,select,.selection-actions button'))n.disabled=false;updateBulkSelection();$('bulk-cancel').textContent='关闭';}
 }
 async function importArchive(){
  if(!importFile||importing)return;importing=true;$('import-start').disabled=true;$('import-file').disabled=true;
  try{
   if(importFile.size>200*1024*1024)throw new Error('文件超过 200 MB，请按采集批次拆分导入。');let data;try{data=JSON.parse(await importFile.text());}catch{throw new Error('文件不是有效的 JSON 归档包。');}
   if(data.schema!=='otto-knowledge-v1'||!Array.isArray(data.documents)||!data.documents.length)throw new Error('请选择 OTTO 文档采集器生成的归档包。');
   let imported=0;for(const doc of data.documents){$('import-message').textContent=`正在保存 ${imported+1} / ${data.documents.length} 篇…`;const d=await request('/api/knowledge/import',{documents:[doc],...(imported===data.documents.length-1?{manifest:data.manifest}: {})},120000);imported++;if(d.status)drawStatus(d.status);}
   $('import-message').textContent=`已保存 ${imported} 篇文档。中文搜索和原文下载现在可用。`;importFile=null;$('import-file').value='';$('import-filename').textContent='';offset=0;await loadResults();
  }catch(e){$('import-message').textContent=e.message+' 已成功导入的文档会保留，可重新导入继续。';}finally{importing=false;$('import-start').disabled=!importFile;$('import-file').disabled=false;}
 }
 $('search-form').onsubmit=e=>{e.preventDefault();clearTimeout(searchTimer);query=$('search').value.trim();offset=0;loadResults();};
 $('search').oninput=()=>{$('search-clear').hidden=!$('search').value;clearTimeout(searchTimer);searchTimer=setTimeout(()=>{query=$('search').value.trim();offset=0;loadResults();},600);};
 $('search-clear').onclick=()=>{$('search').value='';query='';offset=0;loadResults();$('search').focus();};
 document.querySelectorAll('[data-query]').forEach(b=>b.onclick=()=>{$('search').value=b.dataset.query;query=b.dataset.query;offset=0;loadResults();});
 $('scope').onchange=()=>{scope=$('scope').value;offset=0;loadResults();};$('prev').onclick=()=>{offset=Math.max(0,offset-24);loadResults();};$('next').onclick=()=>{offset+=24;loadResults();};
 $('reset').onclick=()=>{query='';category='';scope='all';offset=0;$('search').value='';$('scope').value='all';loadResults();};$('refresh').onclick=()=>loadResults();
 $('original').onclick=()=>{translationGeneration++;$('translation-progress').hidden=true;$('translate').disabled=false;language='original';drawDocument();};$('translate').onclick=translateCurrent;$('translation-cancel').onclick=()=>{translationGeneration++;$('translation-progress').hidden=true;$('translate').disabled=false;toast('已暂停，可再次点击继续翻译。');};
 $('download-original').onclick=()=>downloadCurrent('original');$('download-zh').onclick=()=>downloadCurrent('zh');$('back-results').onclick=()=>{document.querySelector('.library').classList.remove('reading');document.title='OTTO 规则与 API 知识库 · ICEMEN';history.replaceState(null,'',location.pathname);};
 $('download-format').onchange=()=>{$('download-images').disabled=$('download-format').value==='txt';};
 $('manage').onclick=()=>{if(moduleAccess){toast('公开访问仅支持阅读、搜索、翻译和下载；资料管理请从工作台登录。');return;}if(!token){toast('请先登录工作台。');return;}$('manage-dialog').showModal();};document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>{if(b.dataset.close==='manage-dialog'&&importing){toast('正在保存资料，请等待完成。');return;}$(b.dataset.close).close();});
 $('manage-dialog').addEventListener('cancel',e=>{if(importing)e.preventDefault();});$('import-file').onchange=()=>{importFile=$('import-file').files[0]||null;$('import-start').disabled=!importFile;$('import-filename').textContent=importFile?.name||'';$('import-message').textContent='';};$('import-start').onclick=importArchive;
 $('bulk-open').onclick=openBulk;$('bulk-start').onclick=bulkDownload;$('bulk-range').onchange=updateBulkSelection;$('bulk-format').onchange=updateBulkSelection;for(const [id,checked]of [['bulk-select-all',true],['bulk-select-none',false]])$(id).onclick=()=>{for(const n of $('bulk-categories').querySelectorAll('input'))n.checked=checked;updateBulkSelection();};
 function closeBulk(){bulkGeneration++;$('bulk-dialog').close();} $('bulk-cancel').onclick=closeBulk;$('bulk-dialog').querySelector('[data-close]').onclick=closeBulk;$('bulk-dialog').addEventListener('cancel',()=>bulkGeneration++);
 $('login-form').onsubmit=async e=>{e.preventDefault();const b=$('login-form').querySelector('button');b.disabled=true;$('login-message').textContent='';try{const r=await fetch(api+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:$('password').value}),credentials:'omit',cache:'no-store'}),d=await r.json();if(!r.ok)throw new Error(d.message||'登录失败。');saveSession({token:d.token,until:d.expiresAt});$('password').value='';$('login').hidden=true;$('app').hidden=false;await loadResults();}catch(e){$('login-message').textContent=e.message;}finally{b.disabled=false;}};
 document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&token){e.preventDefault();$('search').focus();}});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&token&&Date.now()>=until)lock('登录已过期，请重新进入。');});
 window.addEventListener('hashchange',()=>{if(!token)return;const p=new URLSearchParams(location.hash.slice(1)),id=p.get('doc'),url=p.get('url'),file=p.get('file');if(file){if(file!==openedFile)openFile(file);return;}if(fileDialog?.open)fileDialog.close();if(id&&id!==current?.id)openDocument(id);else if(url)openDocumentUrl(url);});
 async function initialize(){try{const config=await (await fetch('./site-config.json',{cache:'no-store'})).json(),u=new URL(config.authApi);if(u.protocol!=='https:'&&!(location.hostname==='127.0.0.1'&&u.hostname==='127.0.0.1'))throw new Error('文档服务地址无效。');api=u.href.replace(/\/$/,'');const k=new URL(config.ottoKnowledgeApi||config.authApi);if(k.protocol!=='https:'&&!(location.hostname==='127.0.0.1'&&k.hostname==='127.0.0.1'))throw Error('知识库服务地址无效。');knowledgeApi=k.href.replace(/\/$/,'');let saved,moduleToken='',moduleUntil=0;try{saved=JSON.parse(sessionStorage.getItem(SESSION)||'null');moduleToken=sessionStorage.getItem(MODULE_SESSION)||'';moduleUntil=Number(sessionStorage.getItem(MODULE_SESSION+'.expiresAt'))||Date.now()+8*60*60*1000;}catch{}if(saved?.token&&saved.until>Date.now()){token=saved.token;until=saved.until;moduleAccess=false;}else if(moduleToken&&moduleUntil>Date.now()){token=moduleToken;until=moduleUntil;moduleAccess=true;}else{lock();return;}$('access-label').textContent=moduleAccess?'公开文档资料':'工作台内部资料';$('app').hidden=false;await loadResults();const id=new URLSearchParams(location.hash.slice(1)).get('doc');if(id)await openDocument(id);else {const url=new URLSearchParams(location.hash.slice(1)).get('url');if(url)await openDocumentUrl(url);}}catch(e){lock(e.message);}}
 initialize();
})();
