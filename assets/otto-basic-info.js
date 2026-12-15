(() => {
 'use strict';
 const $=id=>document.getElementById(id),C=globalThis.OttoAnalysisCore,STORE='icemen.otto.basic-info.v1';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
 let model=null,page=1,lastSource='',exporting=false,preferences={};
 try{preferences=JSON.parse(localStorage.getItem(STORE)||'{}');if(!preferences||typeof preferences!=='object'||Array.isArray(preferences))preferences={};}catch{}
 function config(){const t=model.type;const saved=preferences[t];if(!saved||!Array.isArray(saved.hidden))preferences[t]={hidden:[],scope:'filtered',sort:{key:t==='orders'?'orderedAt':model.columns[0]?.key,direction:'desc'},open:true};return preferences[t];}
 function save(){try{localStorage.setItem(STORE,JSON.stringify(preferences));}catch{}}
 function rows(){return config().scope==='all'?model.rows:model.filtered;}
 function columns(){return model.columns.filter(c=>!config().hidden.includes(c.key));}
 function renderFields(){
  const cfg=config();$('basic-fields').innerHTML=model.columns.map(c=>`<label><input type="checkbox" data-basic-column="${esc(c.key)}" ${cfg.hidden.includes(c.key)?'':'checked'}>${esc(c.label)}</label>`).join('');
  $('basic-fields').querySelectorAll('input').forEach(input=>input.onchange=()=>{if(!input.checked&&columns().length<=1){input.checked=true;return;}cfg.hidden=input.checked?cfg.hidden.filter(k=>k!==input.dataset.basicColumn):[...cfg.hidden,input.dataset.basicColumn];save();renderTable();});
 }
 function renderTable(){
  if(!model)return;const cfg=config(),data=C.sortRows(rows(),cfg.sort.key,cfg.sort.direction),cols=columns(),size=$('basic-size').value==='all'?Math.max(1,data.length):+$('basic-size').value,max=Math.max(1,Math.ceil(data.length/size));page=Math.max(1,Math.min(max,page));
  $('basic-table').innerHTML='<thead><tr>'+cols.map(c=>`<th aria-sort="${cfg.sort.key===c.key?(cfg.sort.direction==='asc'?'ascending':'descending'):'none'}"><button type="button" data-basic-sort="${esc(c.key)}">${esc(c.label)} <span class="sort-arrows" aria-hidden="true"><i class="${cfg.sort.key===c.key&&cfg.sort.direction==='asc'?'active':''}">▲</i><i class="${cfg.sort.key===c.key&&cfg.sort.direction==='desc'?'active':''}">▼</i></span></button></th>`).join('')+'</tr></thead><tbody>'+data.slice((page-1)*size,page*size).map(row=>'<tr>'+cols.map(c=>`<td title="${esc(model.format(row[c.key],c.key))}">${esc(model.format(row[c.key],c.key))}</td>`).join('')+'</tr>').join('')+(!data.length?`<tr><td colspan="${cols.length}" class="empty-note">${model.complete?'当前范围没有基础明细。':'尚无完整数据，请等待同步。'}</td></tr>`:'')+'</tbody>';
  $('basic-table').querySelectorAll('[data-basic-sort]').forEach(button=>button.onclick=()=>{cfg.sort={key:button.dataset.basicSort,direction:cfg.sort.key===button.dataset.basicSort&&cfg.sort.direction==='desc'?'asc':'desc'};page=1;save();renderTable();});
  $('basic-count').textContent=`第 ${page} / ${max} 页 · 共 ${data.length.toLocaleString()} 条基础明细`;$('basic-prev').disabled=page<=1;$('basic-next').disabled=page>=max;
  $('basic-caption').textContent=(model.upgrading?(model.syncError?'订单基础字段尚未补齐：'+model.syncError+' 请重新同步。':'订单基础字段正在补齐，同步完成后即可导出。'):!model.complete?'尚无完整数据。':`${cfg.scope==='all'?'所选日期范围全部':'当前全部筛选后'} ${data.length.toLocaleString()} 条明细，每条保留原始业务粒度，不按分析维度合并。`)+` 页面显示 ${cols.length} / ${model.columns.length} 个字段；Excel 始终导出全部字段、全部页。`;
  $('basic-export').disabled=exporting||!model.complete||model.upgrading;
 }
 function cellValue(value){if(value===null||value===undefined)return null;if(typeof value==='number')return Number.isFinite(value)?value:null;if(typeof value==='boolean')return value;return typeof value==='object'?JSON.stringify(value):String(value);}
 function buildWorkbook(data,columns,metadata){
  const X=globalThis.XLSX;if(!X)throw new Error('Excel 导出组件未加载，请刷新页面后重试。');
  const book=X.utils.book_new(),sheet=X.utils.aoa_to_sheet([columns.map(c=>c.label)]);
  for(let start=0;start<data.length;start+=3000)X.utils.sheet_add_aoa(sheet,data.slice(start,start+3000).map(row=>columns.map(c=>cellValue(row[c.key]))),{origin:-1});
  sheet['!cols']=columns.map(c=>({wch:Math.min(45,Math.max(15,c.label.length*2,...data.slice(0,40).map(r=>String(r[c.key]??'').length+2)))}));
  sheet['!autofilter']={ref:X.utils.encode_range({s:{r:0,c:0},e:{r:Math.max(0,data.length),c:Math.max(0,columns.length-1)}})};
  // All identifiers and literal strings remain text; no values are interpreted as Excel formulas.
  X.utils.book_append_sheet(book,sheet,'基础信息');X.utils.book_append_sheet(book,X.utils.aoa_to_sheet([['导出说明','内容'],...metadata]),'导出说明');
  book.Props={Title:'OTTO 基础信息',Author:'ICEMEN',CreatedDate:new Date()};return book;
 }
 async function exportExcel(){
  if(!model||!model.complete||model.upgrading||exporting)return;
  const current=model,cfg=config(),scope=cfg.scope,data=C.sortRows(rows(),cfg.sort.key,cfg.sort.direction),fields=current.columns.map(c=>({...c}));exporting=true;$('basic-export').disabled=true;$('basic-export').textContent='正在生成 Excel…';
  try{
   await new Promise(resolve=>setTimeout(resolve,0));
   const metadata=[['数据来源',current.source],['业务来源',current.label],['所选日期',current.range.from+' 至 '+current.range.to],['日期口径',current.basis],['数据更新时间',current.updatedAt||''],['时间字段','导出保留接口带时区的原始时间；页面时间按德国时区显示。'],['导出范围',scope==='all'?'所选日期范围全部基础明细':'当前筛选基础明细（含分组指标范围）'],['筛选条件',scope==='all'?'不应用页面筛选':current.filterDescription||'未设置'],['明细行数',data.length],['字段数',fields.length],['字段显示规则','导出包含隐藏字段及全部页；缺失字段留空。'],['金额口径',['campaign','keyword','product'].includes(current.type)?'广告花费、产品归因销售额、品牌归因金额均为 EUR：原始 API 欧分 ÷ 100；CPC = EUR 花费 ÷ 点击，CTR/ROAS/ACOS 为比率。':'币种以每行数据为准；订单及收据分别保留来源口径。']];
   const book=buildWorkbook(data,fields,metadata);globalThis.XLSX.writeFile(book,'OTTO-'+current.type+'-基础信息-'+current.range.from+'_'+current.range.to+'-'+(scope==='all'?'全部':'筛选')+'.xlsx',{bookType:'xlsx',compression:true});
   current.toast(`已导出 ${data.length.toLocaleString()} 条基础明细、${fields.length} 个字段。`);
  }catch(error){current.toast(error.message||'Excel 导出失败，请稍后重试。');}
  finally{exporting=false;$('basic-export').textContent='导出全部字段 Excel';if(model)renderTable();}
 }
 function render(next){
  model=next;const changed=lastSource!==model.type;if(changed){lastSource=model.type;page=1;}
  const cfg=config();if(!['all','filtered'].includes(cfg.scope))cfg.scope='filtered';if(!cfg.sort||!model.columns.some(c=>c.key===cfg.sort.key))cfg.sort={key:model.columns[0]?.key,direction:'asc'};
  if(model.columns.length&&columns().length===0)cfg.hidden=cfg.hidden.filter(k=>k!==model.columns[0].key);
  $('basic-info').open=cfg.open!==false;$('basic-title').textContent=model.label+' · 基础信息';$('basic-scope').value=cfg.scope;
  renderFields();renderTable();
 }
 $('basic-info').addEventListener('toggle',()=>{if(!model)return;config().open=$('basic-info').open;save();});
 $('basic-scope').onchange=()=>{if(!model)return;config().scope=$('basic-scope').value;page=1;save();renderTable();};
 $('basic-all-fields').onclick=()=>{if(!model)return;config().hidden=[];save();renderFields();renderTable();};
 $('basic-size').onchange=()=>{page=1;renderTable();};$('basic-prev').onclick=()=>{page--;renderTable();};$('basic-next').onclick=()=>{page++;renderTable();};$('basic-export').onclick=exportExcel;
 globalThis.OttoBasicInfo={render,buildWorkbook};
})();
