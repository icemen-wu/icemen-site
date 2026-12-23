(() => {
 'use strict';
 const $=id=>document.getElementById(id);
 const DATA_URL='./data/otto-api-kb.json?v=20261223-2';
 const ZH_URL='./data/otto-api-kb-zh.json?v=20261223-2';
 const PAGE_SIZE=20;
 let docs=[],byId=new Map(),byUrl=new Map(),categories=[],query='',category='',offset=0,total=0,results=[],current=null,loaded=false,loading=null,seq=0,generatedAt='';
 let zhById=new Map(),zhLoading=null,zhLoaded=false;
 let lang=(()=>{try{return sessionStorage.getItem('icemen.knowledge.apilang')==='zh'?'zh':'en';}catch{return 'en';}})();
 const make=(tag,className,text)=>{const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;};
 const normalize=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
 const trimSlash=value=>String(value||'').replace(/\/+$/,'');
 const formatDate=value=>{if(!value)return '归档时间未知';const d=new Date(value);return Number.isFinite(+d)?d.toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):value;};

 /* ---------- 搜索 ---------- */
 function termsOf(text){
  const s=normalize(text);
  if(!s)return [];
  const out=new Set([s]);
  for(const word of s.split(/[\s,，、;；]+/))if(word)out.add(word);
  for(const run of s.match(/[\u3400-\u9fff]+/g)||[])for(let i=0;i<run.length-1;i++)out.add(run.slice(i,i+2));
  for(const word of s.match(/[a-z0-9_.#{}/-]{2,}/g)||[])out.add(word);
  return [...out].filter(t=>t.length>0);
 }
 function score(doc,terms){
  if(!terms.length)return 0;
  let score=0;
  for(const term of terms){
   if(doc.hayTitle.includes(term))score+=8;
   if(doc.hayKey.includes(term))score+=5;
   if(doc.haySummary.includes(term))score+=3;
   if(doc.hayBody.includes(term))score+=1;
  }
  return score;
 }
 function highlight(node,text){
  const terms=termsOf(query).filter(t=>t.length>1).sort((a,b)=>b.length-a.length).slice(0,10);
  if(!terms.length){node.textContent=text;return;}
  const regex=new RegExp('('+terms.map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')+')','gi');
  String(text||'').split(regex).forEach((part,index)=>{if(!part)return;node.append(index%2?make('mark','',part):document.createTextNode(part));});
 }

 /* ---------- 数据 ---------- */
 function prepare(list){
  docs=list.map(doc=>({
   ...doc,
   hayTitle:normalize([doc.title,doc.titleZh].join(' ')),
   hayKey:normalize([doc.categoryLabel,doc.keywordsZh].join(' ')),
   haySummary:normalize(doc.summaryZh||doc.excerpt||''),
   hayBody:normalize(doc.body||''),
  }));
  byId=new Map(docs.map(doc=>[doc.id,doc]));
  byUrl=new Map();
  for(const doc of docs){byUrl.set(trimSlash(doc.url),doc);byUrl.set(normalize(doc.url),doc);}
  const map=new Map();
  for(const doc of docs){
   const row=map.get(doc.category)||{id:doc.category,label:doc.categoryLabel||doc.category,order:doc.order??99,count:0};
   row.count++;row.order=Math.min(row.order,doc.order??99);map.set(doc.category,row);
  }
  categories=[...map.values()].sort((a,b)=>a.order-b.order);
 }
 function endpointCount(){
  const re=/^(GET|POST|PUT|PATCH|DELETE|HEAD)\s+(\/[A-Za-z0-9_\-{}/.$:]+)/;
  const set=new Set();
  for(const doc of docs)for(const line of String(doc.body||'').split('\n')){
   const m=re.exec(line.trim());
   if(!m)continue;
   const path=m[2].replace(/[.,;]+$/,'');
   if(path.length<3)continue;
   const bare=path.replace(/\{[^}]*\}/g,'');
   if(/[A-Z]/.test(bare))continue;
   if(bare.split('/').some(seg=>seg&&/^\d+$/.test(seg)))continue;
   set.add(m[1]+' '+path);
  }
  return set.size;
 }
 function load(){
  if(loaded)return Promise.resolve();
  if(loading)return loading;
  loading=fetch(DATA_URL,{cache:'no-store'}).then(response=>{
   if(!response.ok)throw new Error('API 文档数据读取失败，请刷新重试。');
   return response.json();
  }).then(data=>{
   if(!Array.isArray(data.documents))throw new Error('API 文档数据格式不正确。');
   prepare(data.documents);
   loaded=true;generatedAt=data.generatedAt||'';
   $('api-total-docs').textContent=data.documents.length;
   $('api-endpoint-count').textContent=endpointCount();
   $('api-category-count').textContent=categories.length;
   $('api-directory-count').textContent=data.documents.length+' 篇';
   $('api-coverage-dot').classList.add('complete');
   $('api-coverage-text').textContent=`api.otto.market/docs 已归档 ${data.documents.length} 篇 · ${categories.length} 个分类 · 更新于 ${formatDate(data.generatedAt)}`;
   drawCategories();
   loadResults();
   applyHash();
  }).catch(error=>{
   loading=null;
   $('api-coverage-text').textContent=error.message;
   toast(error.message);
  });
  return loading;
 }

 /* ---------- 目录与结果 ---------- */
 function drawCategories(){
  const rows=[{value:'',label:'全部文档',count:docs.length,icon:'▤'},...categories.map((row,index)=>({value:row.id,label:row.label,count:row.count,icon:['◈','◇','▣','↩','≋','◉','⚙','⌘','▥','☷','?','!'][index%12]}))];
  $('api-categories').replaceChildren(...rows.map(row=>{
   const button=make('button','category'+(row.value===category?' active':''));
   button.type='button';
   button.setAttribute('aria-current',row.value===category?'true':'false');
   button.append(make('span','category-icon',row.icon),make('span','',row.label),make('span','count',String(row.count)));
   button.onclick=()=>{category=row.value;offset=0;loadResults();};
   return button;
  }));
 }
 function loadResults(){
  const token=++seq;
  const terms=termsOf(query);
  let list=docs.filter(doc=>!category||doc.category===category);
  if(terms.length){
   list=list.map(doc=>({doc,score:score(doc,terms)})).filter(row=>row.score>0)
     .sort((a,b)=>b.score-a.score||a.doc.order-b.doc.order).map(row=>row.doc);
  }else{
   list=list.slice().sort((a,b)=>a.order-b.order);
  }
  if(token!==seq)return;
  results=list;total=list.length;
  drawResults();
 }
 function drawResults(){
  const slice=results.slice(offset,offset+PAGE_SIZE);
  $('api-results-title').textContent=query?'搜索结果':category?(categories.find(c=>c.id===category)?.label||'全部文档'):'全部文档';
  $('api-result-count').textContent=`共 ${total} 篇${query?` · “${query}”`:''}`;
  $('api-result-list').replaceChildren(...slice.map(doc=>{
   const button=make('button','result-card'+(current?.id===doc.id?' active':''));
   button.type='button';
   button.setAttribute('aria-pressed',String(current?.id===doc.id));
   const top=make('div','result-card-top');
   top.append(make('span','',doc.categoryLabel||doc.category));
   const title=make('h3');
   highlight(title,doc.titleZh?doc.titleZh+' · '+doc.title:doc.title);
   const excerpt=make('p');
   highlight(excerpt,doc.summaryZh||doc.excerpt||'');
   button.append(top,title,excerpt);
   button.onclick=()=>openDoc(doc.id,true);
   return button;
  }));
  $('api-empty').hidden=total>0;
  $('api-result-list').hidden=total===0;
  $('api-prev').disabled=offset<=0;
  $('api-next').disabled=offset+PAGE_SIZE>=total;
  $('api-page-info').textContent=total?`${Math.floor(offset/PAGE_SIZE)+1} / ${Math.ceil(total/PAGE_SIZE)}`:'0 / 0';
  $('api-search-state').textContent=query?'中英文匹配':'按分类浏览';
 }

 /* ---------- 正文渲染 ---------- */
 function linkNode(label,href){
  const anchor=make('a','',label);
  anchor.rel='noopener noreferrer';
  anchor.target='_blank';
  const id=href.startsWith('#')?href.slice(1):'';
  const target=id?byId.get(id):byUrl.get(trimSlash(href))||byUrl.get(normalize(href));
  if(target&&target.id!==current?.id){anchor.href='#api='+encodeURIComponent(target.id);anchor.onclick=event=>{event.preventDefault();openDoc(target.id,true);};}
  else if(/^https:\/\//.test(href))anchor.href=href;
  else anchor.href=href;
  return anchor;
 }
 function inlineNodes(text){
  const fragment=document.createDocumentFragment();
  const regex=/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let last=0,match;
  while((match=regex.exec(text))){
   if(match.index>last)fragment.append(text.slice(last,match.index));
   const token=match[0];
   if(token.startsWith('**'))fragment.append(make('strong','',token.slice(2,-2)));
   else if(token.startsWith('`'))fragment.append(make('code','',token.slice(1,-1)));
   else{
    const link=/^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
    if(link)fragment.append(linkNode(link[1],link[2].trim()));
    else fragment.append(token);
   }
   last=match.index+token.length;
  }
  if(last<text.length)fragment.append(text.slice(last));
  return fragment;
 }
 const isSpecial=line=>/^(#{2,6}\s|```|\[\[image:\d+\]\]$|\||-\s|---$)/.test(line.trim());
 function renderBody(doc){
  const host=document.createDocumentFragment();
  const lines=String(doc.body||'').split('\n');
  const anchors=[];
  let index=0,headingIndex=0;
  while(index<lines.length){
   const raw=lines[index],line=raw.trim();
   if(!line){index++;continue;}
   if(/^```/.test(line)){
    const buffer=[];index++;
    while(index<lines.length&&!/^```/.test(lines[index].trim())){buffer.push(lines[index].replace(/\s+$/,''));index++;}
    index++;
    const pre=make('pre',''),code=make('code','',buffer.join('\n'));
    pre.append(code);host.append(pre);continue;
   }
   const image=/^\[\[image:(\d+)\]\]$/.exec(line);
   if(image){
    const item=(doc.images||[])[Number(image[1])];
    if(item&&item.src){
     const figure=make('figure','inline-image'),img=make('img');
     img.src=item.src;img.alt=item.alt||'原文示意图';img.loading='lazy';img.decoding='async';
     figure.append(img);
     if(item.alt)figure.append(make('figcaption','',item.alt));
     host.append(figure);
    }
    index++;continue;
   }
   const heading=/^(#{2,6})\s+(.*)$/.exec(line);
   if(heading){
    const level=Math.min(5,heading[1].length+1);
    const node=make('h'+level);
    node.id=doc.id+'-h'+(headingIndex++);
    node.append(inlineNodes(heading[2]));
    host.append(node);
    anchors.push({id:node.id,text:heading[2].replace(/[*`]/g,'')});
    index++;continue;
   }
   if(/^\|.*\|$/.test(line)){
    const rows=[];
    while(index<lines.length&&/^\|.*\|$/.test(lines[index].trim())){
     const row=lines[index].trim();
     if(!/^\|\s*-{2,}/.test(row)){
      rows.push(row.replace(/^\||\|$/g,'').split('|').map(cell=>cell.trim()));
     }
     index++;
    }
    if(rows.length){
     const table=make('table',''),head=make('thead',''),headRow=make('tr','');
     for(const cell of rows[0]){const th=make('th');th.append(inlineNodes(cell));headRow.append(th);}
     head.append(headRow);table.append(head);
     if(rows.length>1){
      const body=make('tbody','');
      for(const row of rows.slice(1)){
       const tr=make('tr','');
       for(const cell of row){const td=make('td');td.append(inlineNodes(cell));tr.append(td);}
       body.append(tr);
      }
      table.append(body);
     }
     const wrap=make('div','table-wrap');wrap.append(table);host.append(wrap);
    }
    continue;
   }
   if(/^-\s+/.test(line)){
    const list=make('ul','');
    while(index<lines.length){
     let item=lines[index].trim();
     if(!item){
      let look=index+1;
      while(look<lines.length&&!lines[look].trim())look++;
      if(look<lines.length&&/^-\s+/.test(lines[look].trim())){index=look;continue;}
      break;
     }
     if(/^-\s+/.test(item)){
      const li=make('li');li.append(inlineNodes(item.replace(/^-\s+/,'')));
      list.append(li);index++;
     }else if(!/^#{2,6}\s/.test(item)&&!/^\|/.test(item)&&!/^```/.test(item)&&!/^\[\[image:/.test(item)){
      const li=list.lastElementChild;
      if(!li)break;
      li.append(' ',inlineNodes(item));
      index++;
     }else break;
    }
    host.append(list);continue;
   }
   if(/^---+$/.test(line)){host.append(make('hr',''));index++;continue;}
   const paragraph=[];
   while(index<lines.length&&lines[index].trim()&&!isSpecial(lines[index])){paragraph.push(lines[index].trim());index++;}
   const p=make('p','');
   p.append(inlineNodes(paragraph.join(' ')));
   host.append(p);
  }
  return {nodes:host,anchors};
 }

 /* ---------- 中文译文 ---------- */
 function loadZh(){
  if(zhLoaded)return Promise.resolve();
  if(zhLoading)return zhLoading;
  zhLoading=fetch(ZH_URL,{cache:'no-store'}).then(response=>{
   if(!response.ok)throw new Error('中文译文读取失败。');
   return response.json();
  }).then(data=>{
   if(!Array.isArray(data.documents))throw new Error('中文译文格式不正确。');
   zhById=new Map(data.documents.map(doc=>[doc.id,doc]));
   zhLoaded=true;
  }).catch(error=>{zhLoading=null;throw error;});
  return zhLoading;
 }
 function viewOf(doc){
  const zh=lang==='zh'?zhById.get(doc.id):null;
  if(zh)return{title:zh.title||doc.titleZh||doc.title,subtitle:doc.title,body:zh.body||doc.body,translated:true};
  return{title:doc.titleZh||doc.title,subtitle:doc.titleZh?doc.title:'',body:doc.body,translated:false};
 }
 function syncLang(){
  const zh=current?zhById.get(current.id):null;
  const switchNode=$('api-lang');
  switchNode.hidden=!zh;
  if(zh)switchNode.querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.lang===lang)));
  const translate=$('api-translate');
  translate.hidden=Boolean(zh);
 }
 function setLang(next){
  lang=next==='zh'?'zh':'en';
  try{sessionStorage.setItem('icemen.knowledge.apilang',lang);}catch{/* 隐私模式下忽略 */}
  if(current)drawDoc();
 }

 /* ---------- 阅读 ---------- */
 function drawDoc(){
  if(!current)return;
  const doc=current;
  const view=viewOf(doc);
  $('api-reader-empty').hidden=true;
  $('api-reader-content').hidden=false;
  $('api-reader-category').textContent=doc.categoryLabel||doc.category;
  $('api-reader-title').textContent=view.title;
  $('api-reader-subtitle').hidden=!view.subtitle;
  $('api-reader-subtitle').textContent=view.subtitle;
  $('api-reader-date').textContent='归档于 '+(generatedAt?formatDate(generatedAt):formatDate(new Date()));
  $('api-source-link').href=doc.url;
  const rendered=renderBody({id:doc.id,body:view.body,images:doc.images||[]});
  $('api-article-body').replaceChildren(rendered.nodes);
  const toc=$('api-toc');
  toc.hidden=rendered.anchors.length<3;
  if(!toc.hidden){
   toc.querySelector('summary').textContent=`本页目录 · ${rendered.anchors.length} 节`;
   toc.querySelector('div').replaceChildren(...rendered.anchors.map(anchor=>{
    const button=make('button','',anchor.text);
    button.type='button';
    button.onclick=()=>{const target=document.getElementById(anchor.id);if(target)target.scrollIntoView({block:'start',behavior:'smooth'});};
    return button;
   }));
  }
  $('api-reader-footer-note').textContent=view.translated
   ?'中文译文由机器翻译生成，接口路径、状态枚举与示例保留官方原文；语义以英文原文为准。'
   :'正文来自 api.otto.market/docs 官方文档归档，业务规则以官方英文原文为准。';
  $('api-reader-content').scrollTop=0;
  document.title=view.title+' · OTTO API 知识库';
  syncLang();
  drawResults();
 }
 function openDoc(id,push=false){
  const doc=byId.get(id);
  if(!doc)return;
  current=doc;
  $('api-library').classList.add('reading');
  drawDoc();
  if(push)history.pushState(null,'','#api='+encodeURIComponent(id));
  else history.replaceState(null,'','#api='+encodeURIComponent(id));
  if(matchMedia('(max-width:780px)').matches)$('api-reader').scrollIntoView({block:'start'});
 }
 function closeDoc(){
  $('api-library').classList.remove('reading');
  $('api-reader-content').hidden=true;
  $('api-reader-empty').hidden=false;
  current=null;
  document.title='OTTO 规则与 API 知识库 · ICEMEN';
  history.replaceState(null,'',location.pathname+location.search);
  drawResults();
 }
 function applyHash(){
  if(!loaded)return;
  const hash=new URLSearchParams(location.hash.slice(1));
  const id=hash.get('api');
  if(id&&byId.has(id))openDoc(id);
 }

 /* ---------- 工具 ---------- */
 let toastTimer;
 function toast(message){
  const node=$('toast');
  clearTimeout(toastTimer);
  node.textContent=message;node.hidden=false;
  toastTimer=setTimeout(()=>{node.hidden=true;},4500);
 }
 function plainText(doc){
  return String(doc.body||'')
   .replace(/\[\[image:(\d+)\]\]/g,(all,i)=>`[图] ${(doc.images||[])[Number(i)]?.alt||''}`)
   .replace(/^#{2,6}\s+/gm,'')
   .replace(/\[([^\]]+)\]\(([^)]+)\)/g,'$1（$2）')
   .replace(/\*\*([^*]+)\*\*/g,'$1');
 }
 function download(text,name,type){
  const href=URL.createObjectURL(new Blob([text],{type:type||'text/plain;charset=utf-8'}));
  const anchor=make('a');anchor.href=href;anchor.download=name;
  document.body.append(anchor);anchor.click();anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(href),20000);
 }

 /* ---------- 事件 ---------- */
 const search=()=>{load().then(()=>{offset=0;loadResults();});};
 $('api-search-form').onsubmit=event=>{event.preventDefault();query=$('api-search').value.trim();search();};
 let searchTimer;
 $('api-search').oninput=()=>{
  $('api-search-clear').hidden=!$('api-search').value;
  clearTimeout(searchTimer);
  searchTimer=setTimeout(()=>{query=$('api-search').value.trim();search();},400);
 };
 $('api-search-clear').onclick=()=>{$('api-search').value='';query='';offset=0;loadResults();$('api-search').focus();};
 document.querySelectorAll('[data-api-query]').forEach(button=>button.onclick=()=>{
  $('api-search').value=button.dataset.apiQuery;query=button.dataset.apiQuery;search();
 });
 $('api-prev').onclick=()=>{offset=Math.max(0,offset-PAGE_SIZE);loadResults();};
 $('api-next').onclick=()=>{offset+=PAGE_SIZE;loadResults();};
 $('api-reset').onclick=()=>{query='';category='';offset=0;$('api-search').value='';loadResults();};
 $('api-back').onclick=closeDoc;
 $('api-copy').onclick=async()=>{
  if(!current)return;
  const view=viewOf(current);
  try{await navigator.clipboard.writeText(plainText({body:view.body,images:current.images||[]}));toast(view.translated?'中文正文已复制到剪贴板。':'正文已复制到剪贴板。');}
  catch{toast('复制失败，请手动选择正文复制。');}
 };
 $('api-download').onclick=()=>{
  if(!current)return;
  const doc=current,view=viewOf(doc);
  const text=`# ${view.title}${view.subtitle?'\n'+view.subtitle:''}\n\n来源：${doc.url}\n分类：${doc.categoryLabel||doc.category}\n\n${view.body}`;
  download(text,(view.title||'otto-api').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,80)+(view.translated?'-zh':'')+'.md','text/markdown;charset=utf-8');
  toast(view.translated?'已下载中文 Markdown 文件。':'已下载 Markdown 文件。');
 };
 $('api-lang').querySelectorAll('button').forEach(button=>{
  button.onclick=()=>{setLang(button.dataset.lang);};
 });
 $('api-translate').onclick=async()=>{
  if(!current)return;
  const button=$('api-translate');
  if(zhById.has(current.id)){setLang('zh');toast('已切换为中文译文，可用「原文 / 中文」随时切换。');return;}
  button.disabled=true;button.setAttribute('aria-busy','true');button.textContent='翻译中…';
  try{
   await loadZh();
   setLang('zh');
   toast('已切换为中文译文，可用「原文 / 中文」随时切换。');
  }catch{
   toast('中文译文读取失败，请稍后重试。');
  }finally{
   button.disabled=false;button.removeAttribute('aria-busy');button.textContent='翻译成中文';syncLang();
  }
 };
 $('api-refresh').onclick=()=>{loaded=false;loading=null;load();};

 document.addEventListener('icemen:knowledge-library',event=>{
  const library=event.detail?.library;
  const app=$('api-app');
  if(!app)return;
  if(library==='api'){
   app.hidden=false;
   load();
  }else{
   app.hidden=true;
  }
 });
 if(document.documentElement.dataset.knowledgeLibrary==='api'){
  $('api-app').hidden=false;
  load().then(()=>{
   // 首屏先渲染，空闲时预取中文译文，点「翻译成中文」就不用等
   const prefetch=()=>loadZh().then(()=>{if(lang==='zh'&&current)drawDoc();}).catch(()=>{});
   if('requestIdleCallback' in window)requestIdleCallback(prefetch,{timeout:4000});
   else setTimeout(prefetch,1800);
  });
 }
})();
