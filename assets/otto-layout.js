(() => {
 'use strict';
 const $=id=>document.getElementById(id),board=$('otto-layout-board'),toggle=$('otto-layout-toggle'),STORE='icemen.otto.layout.v1';
 if(!board||!toggle)return;
 let saved={},scope='',editing=false,enabled=false,scheduled=false,dragging=null;
 try{const value=JSON.parse(localStorage.getItem(STORE)||'{}');if(value&&typeof value==='object'&&!Array.isArray(value))saved=value;}catch{}
 function entries(){
  const cards=[],add=(el,key,width,order,label)=>{if(!el||el.closest('[hidden]'))return;const titleEl=el.querySelector('h3,h2,strong,.card-kicker,span');cards.push({el,key,width,order,label:label||titleEl?.textContent?.trim()||key,titleEl});};
  add($('range-form'),'range',12,0,'日期与同步');
  if(scope.startsWith('overview:')){
   $('overview-content').querySelectorAll('.overview-grid>.analysis-card').forEach((el,i)=>add(el,'overview:'+i,4,100+i*10));
   add($('overview-content').querySelector(':scope>.overview-insights'),'overview:insights',12,20,'运营数据分析');
   add($('overview-content').querySelector(':scope>.analysis-card'),'overview:notes',12,200);
  }else if(scope.startsWith('sync:'))add($('sync-content').querySelector('.analysis-card'),'sync',12,100,'同步与权限');
  else{
   add($('analysis-filters'),'filters',12,20,'多条件筛选');
   add($('analysis-combination'),'combination',12,25,'自由组合分析');
   add($('basic-info'),'basic',12,30,$('basic-title').textContent);
   $('analysis-kpis').querySelectorAll(':scope>.kpi').forEach((el,i)=>add(el,'kpi:'+el.querySelector('span').textContent,2,100+i));
   add($('analysis-content').querySelector(':scope>.chart-toolbar'),'chart-options',12,200,'图表指标与周期');
   $('business-cards').querySelectorAll(':scope>.analysis-card').forEach((el,i)=>add(el,'business:'+el.querySelector('h3').textContent,el.matches('.deal-compare-card,.cpc-card')?12:4,210+i));
   add($('trend-card'),'trend',7,230,'日期趋势');
   add($('ranking-chart').closest('.analysis-card'),'ranking',5,240,'当前组合完整排行');
   add($('analysis-table').closest('.analysis-card'),'details',12,250,'分析明细');
   add($('matrix-card'),'matrix',12,260,'按日期交叉分析');
  }
  add(board.querySelector('.otto-method'),'method',12,1000,'数据来源与统计口径');
  return cards;
 }
 const state=key=>{saved[scope]??={};return saved[scope][key]??={};};
 function persist(){try{localStorage.setItem(STORE,JSON.stringify(saved));$('otto-layout-note').textContent='布局已保存。拖动手柄移动、右下角调整大小；隐藏的模块可通过“显示 / 隐藏模块”重新勾选显示。';}catch{$('otto-layout-note').textContent='浏览器未允许保存布局，当前调整仅在本次页面中有效。';}}
 function apply(){for(const card of entries()){
  const cfg=saved[scope]?.[card.key]||{},w=Number.isInteger(cfg.w)&&cfg.w>=2&&cfg.w<=12?cfg.w:card.width,h=Number.isInteger(cfg.h)&&cfg.h>=90&&cfg.h<=2000?cfg.h:null;
  card.el.style.setProperty('--otto-span',w);card.el.style.order=Number.isInteger(cfg.order)?cfg.order:card.order;card.el.style.height=h?h+'px':'';card.el.classList.toggle('otto-layout-hidden',cfg.hidden===true);card.el.toggleAttribute('data-otto-height',!!h);if(card.titleEl)card.titleEl.textContent=(cfg.title||'').trim()||card.label;
 }}
 function moveCard(from,to){const cards=entries().sort((a,b)=>Number(a.el.style.order)-Number(b.el.style.order)),ids=cards.map(c=>c.key);if(from===to||!ids.includes(from)||!ids.includes(to))return;const target=ids.indexOf(to);ids.splice(ids.indexOf(from),1);ids.splice(target,0,from);ids.forEach((id,i)=>state(id).order=10+i*10);apply();persist();}
 function keyboardMove(e,card){if(!editing||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const cards=entries().sort((a,b)=>Number(a.el.style.order)-Number(b.el.style.order)),at=cards.findIndex(c=>c.key===card.dataset.ottoLayout),next=cards[at+(['ArrowUp','ArrowLeft'].includes(e.key)?-1:1)];if(next)moveCard(card.dataset.ottoLayout,next.key);}
 function beginDrag(e,card,handle){
  if(!editing||e.button!==0)return;e.preventDefault();e.stopPropagation();
  const taskScope=scope;dragging=card;card.classList.add('otto-layout-dragging');handle.setPointerCapture(e.pointerId);let target=null;
  const move=event=>{const hit=document.elementsFromPoint(event.clientX,event.clientY).map(el=>el.closest('.otto-layout-card')).find(el=>el&&el!==card&&board.contains(el));if(target)target.classList.remove('otto-layout-target');target=hit||null;if(target)target.classList.add('otto-layout-target');};
  const end=()=>{if(target)target.classList.remove('otto-layout-target');card.classList.remove('otto-layout-dragging');if(editing&&scope===taskScope&&target)moveCard(card.dataset.ottoLayout,target.dataset.ottoLayout);dragging=null;handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',end);handle.removeEventListener('pointercancel',cancel);schedule();};
  const cancel=()=>{target=null;end();};handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',cancel);
 }
 function beginResize(e,card,handle){
  if(!editing||e.button!==0)return;e.preventDefault();e.stopPropagation();const rect=card.getBoundingClientRect(),gap=parseFloat(getComputedStyle(board).columnGap)||16,unit=(board.clientWidth+gap)/12,x=e.clientX,y=e.clientY,taskScope=scope;
  handle.setPointerCapture(e.pointerId);card.classList.add('otto-layout-resizing');
  const move=event=>{if(scope!==taskScope||!editing)return;const cfg=state(card.dataset.ottoLayout);cfg.w=Math.max(2,Math.min(12,Math.round((rect.width+event.clientX-x+gap)/unit)));cfg.h=Math.round(Math.max(90,Math.min(2000,rect.height+event.clientY-y)));apply();};
  const end=()=>{card.classList.remove('otto-layout-resizing');handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',end);handle.removeEventListener('pointercancel',end);persist();};handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',end);
 }
 function visibilityCount(){const cards=entries(),hidden=cards.filter(c=>saved[scope]?.[c.key]?.hidden).length;$('otto-layout-visibility-count').textContent=`共 ${cards.length} 个模块 · 显示 ${cards.length-hidden} 个 · 隐藏 ${hidden} 个`;}
 function visibility(){
  const box=$('otto-layout-module-list');box.replaceChildren();for(const card of entries()){
   const cfg=saved[scope]?.[card.key]||{};
   const label=document.createElement('label');
   const input=document.createElement('input');input.type='checkbox';input.dataset.layoutModule=card.key;input.checked=!cfg.hidden;
   input.onchange=()=>{state(card.key).hidden=!input.checked;apply();visibilityCount();persist();};
   const text=document.createElement('input');text.type='text';text.className='module-rename';text.value=cfg.title||card.label;text.placeholder=card.label;text.title='自定义模块名称，留空恢复默认';
   text.onchange=()=>{state(card.key).title=text.value.trim();apply();visibilityCount();persist();};
   label.append(input,text);box.append(label);
  }
  visibilityCount();
 }
 function decorate(){
  if(!scope||!enabled||dragging)return;
  for(const {el,key,label}of entries()){
   el.dataset.ottoLayout=key;el.classList.add('otto-layout-card');
   const host=el.matches('details')?el.querySelector(':scope>summary'):el;
   for(const kind of ['move','resize']){
    const existing=host.querySelector(':scope>.otto-layout-'+kind);if(existing){existing.setAttribute('aria-label',(kind==='move'?'移动':'调整大小')+'：'+label);continue;}
    const button=document.createElement('button');button.type='button';button.className='otto-layout-handle otto-layout-'+kind;button.textContent=kind==='move'?'⠿':'↘';button.setAttribute('aria-label',(kind==='move'?'移动':'调整大小')+'：'+label);button.title=kind==='move'?'拖动调整顺序，方向键移动':'拖动调整大小，左右键调整宽度，上下键调整高度';
    button.onclick=e=>{e.preventDefault();e.stopPropagation();};button.onpointerdown=e=>kind==='move'?beginDrag(e,el,button):beginResize(e,el,button);
    button.onkeydown=e=>{if(kind==='move'){keyboardMove(e,el);return;}if(!editing||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const cfg=state(el.dataset.ottoLayout);if(['ArrowLeft','ArrowRight'].includes(e.key))cfg.w=Math.max(2,Math.min(12,Number(el.style.getPropertyValue('--otto-span'))+(e.key==='ArrowRight'?1:-1)));else cfg.h=Math.max(90,Math.min(2000,Math.round(el.getBoundingClientRect().height)+(e.key==='ArrowDown'?30:-30)));apply();persist();};host.append(button);
   }
   let hide=host.querySelector(':scope>.otto-layout-hide');if(!hide){hide=document.createElement('button');hide.type='button';hide.className='otto-layout-handle otto-layout-hide';hide.textContent='隐藏';hide.title='隐藏此模块，可在“显示 / 隐藏模块”中恢复';hide.onclick=e=>{e.preventDefault();e.stopPropagation();if(!editing||!enabled)return;state(el.dataset.ottoLayout).hidden=true;apply();persist();if($('otto-layout-visibility').open)visibility();};host.append(hide);}hide.setAttribute('aria-label','隐藏模块：'+label);
  }
  apply();if($('otto-layout-visibility').open)visibility();
 }
 function schedule(){if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;decorate();});}
 function editUI(){toggle.textContent=editing?'完成编辑':'编辑布局';toggle.setAttribute('aria-pressed',String(editing));board.classList.toggle('otto-layout-editing',editing&&enabled);$('otto-layout-tools').hidden=!editing||!enabled;$('otto-layout-modules-top').hidden=!editing||!enabled;if(!editing||!enabled)$('otto-layout-visibility').close();}
 function setScope(next,active=true){if(scope!==next)$('otto-layout-visibility').close();scope=next;enabled=active;toggle.disabled=!enabled;editUI();schedule();}
 toggle.onclick=()=>{editing=!editing;editUI();decorate();};
 const openVisibility=()=>{if(!editing||!enabled)return;visibility();if(!$('otto-layout-visibility').open)$('otto-layout-visibility').showModal();};
 $('otto-layout-modules').onclick=openVisibility;$('otto-layout-modules-top').onclick=openVisibility;
 $('otto-layout-visibility-close').onclick=$('otto-layout-visibility-done').onclick=()=>$('otto-layout-visibility').close();
 $('otto-layout-show-all').onclick=()=>{for(const card of entries())state(card.key).hidden=false;apply();visibility();persist();};
 $('otto-layout-reset').onclick=()=>{delete saved[scope];apply();visibility();persist();};
 globalThis.OttoLayout={setScope,refresh:schedule};
})();
