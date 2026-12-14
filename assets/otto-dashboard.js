(() => {
 'use strict';
 const $=id=>document.getElementById(id),C=globalThis.OttoAnalysisCore,API='https://api.icemen.bond';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
 const SOURCE={campaign:'广告活动日报',keyword:'关键词 / 搜索词日报',product:'SKU 广告日报',orders:'订单商品明细',catalog:'产品资料',marketplace:'上架状态',inventory:'可售库存',delivery:'配送信息',shipments:'发货包裹',returns:'退货处理',returnShipments:'退件物流',receipts:'财务收据',reductions:'售后减价',warehouses:'退货仓库读取',warehouseWrite:'退货仓库写入权限',shippingProfiles:'配送模板'};
 const MODULES=[
  ['overview','运营总览',[], '广告、订单与库存分开查看；不混加不同业务口径。'],
  ['ads','SPA 广告分析',['campaign'],'全部活动的日报与多维表现；CTR、CPC、ROAS、ACOS 按汇总重新计算。'],
  ['keywords','关键词与搜索词',['keyword'],'区分投放关键词与顾客实际搜索词；自动活动没有投放关键词，搜索词仍可分析。'],
  ['sku','SKU 销售分析',['orders','product'],'切换真实订单商品金额和 SKU 广告归因表现，两种来源分别分析。'],
  ['sync','数据同步中心',[],'查看每个数据源的权限、日期、同步进度、完整性及异常。'],
  ['orders','订单',['orders'],'按下单日期、商品件和履约状态分析；整单运费与优惠不分摊到 SKU。'],
  ['finance','财务',['receipts'],'采购收据、退款与部分退款分别统计；金额不代表到账结算或净利润。'],
  ['products','产品',['catalog','marketplace'],'当前产品资料、价格与上架状态；SKU 关联的品牌和品类为当前属性。'],
  ['returns','退货',['returns','returnShipments'],'退货处理状态和退件物流分开查看；退件送达不代表验收或退款。'],
  ['fulfillment','发货概况',['orders','shipments','delivery','shippingProfiles'],'订单履约、包裹状态、SKU 配送信息与配送模板。'],
  ['inventory','库存情况',['inventory','delivery'],'OTTO 当前可售量、零库存与低库存筛选；不等同于仓库实物库存。'],
  ['reductions','降价 / 部分退款',['reductions','catalog'],'售后减价记录与当前商品促销价格分别查看；本页只读取数据。'],
  ['shipments','发货',['shipments','returnShipments'],'包裹创建日期、承运商与最近物流状态；未发送发货确认。'],
  ['receipts','收据',['receipts'],'收据类型、日期、金额、税额、支付方式及关联订单。'],
  ['warehouses','退货仓库读取',['warehouses'],'仓库类型、国家和承运商配置；仅查询。'],
  ['warehouse-write','退货仓库写入',['warehouseWrite','warehouses'],'检查写入权限及当前仓库；本页没有执行地址或承运商修改。'],
  ['profiles','配送模板',['shippingProfiles','delivery'],'查看配送方式、处理时间、运输时长与工作日配置。'],
 ];
 const LABELS={name:'分析分组',records:'记录数',date:'日期',week:'周起始日',month:'月份',quarter:'季度',year:'年份',weekday:'星期',campaignId:'活动 ID',campaignName:'活动名称',campaignType:'活动类型',campaignStatus:'活动当前状态',budgetType:'预算周期',keyword:'投放关键词',searchTerm:'顾客搜索词',matchType:'匹配方式',sku:'SKU',title:'产品线 / 名称',brand:'品牌',category:'品类',ean:'EAN',productReference:'产品引用',moin:'MOIN',status:'业务状态',condition:'退货成色',reason:'退货原因',carrier:'承运商',country:'国家',city:'城市',warehouseType:'仓库类型',type:'收据类型',paymentMethod:'支付方式',refundType:'退款类型',deliveryType:'配送类型',processingTime:'处理时间',shippingProfileId:'配送模板 ID',currency:'币种',views:'广告曝光',clicks:'广告点击',cost:'广告花费（EUR）',sales:'金额（EUR）',orderedSkus:'归因 SKU 指标',brandSales:'品牌归因金额（EUR）',ctr:'CTR',cpc:'CPC（EUR）',roas:'ROAS',acos:'ACOS',costShare:'花费占比',salesShare:'金额占比',quantity:'件数 / 可售数量',orderCount:'去重订单数',skuCount:'去重 SKU 数',campaignCount:'去重活动数',averageItem:'单件金额（EUR）',grossSales:'商品原始含税金额',discount:'商品折扣金额',amount:'金额（原币）',netAmount:'不含税金额',grossAmount:'含税合计',taxAmount:'税额',salesPrice:'标准价',salePrice:'促销价',saleStart:'促销开始',saleEnd:'促销结束',attributeCount:'属性数量',active:'当前激活',errorCode:'上架错误',errorCount:'上架错误数',id:'记录编号',orderId:'订单 ID',itemId:'商品件 ID',orderedAt:'下单时间',sentDate:'发货时间',processableDate:'可发货时间',expectedDelivery:'预计送达',cancelReason:'取消原因',vat:'税率',itemCount:'商品件数',createdAt:'创建时间',updatedAt:'更新时间',lastStateAt:'物流更新',invoiceAmount:'原发票金额',totalReduction:'该商品件累计减价',receiptNumber:'关联收据',shipmentId:'包裹 ID',linkedReceipt:'原收据',carrierCount:'承运商数量',carriers:'承运商配置',deliveryTime:'运输时长',cutoff:'截单时间',workingDays:'工作日',capability:'能力',scope:'所需权限',enabled:'授权状态',mode:'操作模式',stockBand:'库存分层',performanceBand:'广告表现分层',demandQuantity:'区间非取消下单件数',dailyDemand:'日均下单件数',coverageDays:'预估可售天数',coverageBand:'预估可售天数分层',dispatchBand:'处理时长分层',processingHours:'处理时长（小时）'};
 const TIME=['date','week','month','quarter','year','weekday'],AD=['views','clicks','cost','sales','orderedSkus'],RATIOS=['ctr','cpc','roas','acos','costShare','salesShare'];
 const DIMENSIONS={campaign:['campaignName','campaignId','campaignType','campaignStatus','budgetType',...TIME],keyword:['searchTerm','keyword','matchType','campaignName','campaignId','campaignType','campaignStatus',...TIME],product:['sku','title','brand','category','campaignName','campaignId','campaignType','campaignStatus',...TIME],orders:['sku','title','brand','category','status','country','paymentMethod','deliveryType','currency','cancelReason','dispatchBand',...TIME],catalog:['sku','title','brand','category','ean','currency','productReference','moin'],marketplace:['sku','brand','category','status','errorCode'],inventory:['sku','title','brand','category','stockBand','coverageBand'],delivery:['sku','title','brand','category','shippingProfileId','processingTime'],shipments:['carrier','status',...TIME],returns:['sku','brand','category','status','condition','reason',...TIME],returnShipments:['carrier','status',...TIME],receipts:['type','currency','paymentMethod','refundType','orderId',...TIME],reductions:['sku','brand','category','status','currency',...TIME],warehouses:['warehouseType','country','city','carriers','id'],warehouseWrite:['capability','scope','enabled','mode'],shippingProfiles:['deliveryType','name','processingTime','deliveryTime','cutoff']};
 const METRICS={campaign:AD,keyword:AD,product:[...AD,'brandSales'],orders:['quantity','sales','grossSales','discount'],catalog:[],marketplace:['errorCount'],inventory:['quantity','demandQuantity'],delivery:[],shipments:['itemCount'],returns:[],returnShipments:['itemCount'],receipts:['amount','netAmount','taxAmount','grossAmount'],reductions:['amount'],warehouses:['carrierCount'],warehouseWrite:[],shippingProfiles:[]};
 const DETAILS={campaign:['date','campaignName','campaignType','campaignStatus',...AD,...RATIOS],keyword:['date','campaignName','campaignType','keyword','searchTerm','matchType',...AD,...RATIOS],product:['date','sku','title','brand','category','campaignName',...AD,'brandSales',...RATIOS],orders:['date','sku','title','brand','category','status','quantity','sales','grossSales','discount','currency','orderId','itemId','orderedAt','processableDate','sentDate','expectedDelivery','processingHours','dispatchBand'],catalog:['sku','title','brand','category','ean','moin','salesPrice','salePrice','currency','saleStart','saleEnd','attributeCount'],marketplace:['sku','brand','category','status','moin','errorCount','errorCode'],inventory:['sku','title','brand','category','quantity','demandQuantity','dailyDemand','coverageDays','stockBand','coverageBand','updatedAt'],delivery:['sku','title','brand','category','shippingProfileId','processingTime'],shipments:['date','id','carrier','status','createdAt','lastStateAt','itemCount'],returns:['date','sku','title','brand','category','orderId','itemId','status','condition','reason','updatedAt'],returnShipments:['date','id','carrier','status','createdAt','lastStateAt','itemCount'],receipts:['date','id','type','amount','currency','netAmount','taxAmount','grossAmount','orderId','paymentMethod','refundType','linkedReceipt'],reductions:['date','sku','title','brand','category','orderId','itemId','status','amount','currency','invoiceAmount','receiptNumber'],warehouses:['id','name','warehouseType','country','city','carrierCount','carriers'],warehouseWrite:['capability','scope','enabled','mode'],shippingProfiles:['id','name','deliveryType','processingTime','deliveryTime','cutoff','workingDays']};
 const defaultDims={campaign:['campaignName'],keyword:['searchTerm'],product:['sku'],orders:['sku'],inventory:['sku'],receipts:['type'],returns:['status'],shipments:['carrier'],returnShipments:['carrier'],reductions:['status'],warehouses:['warehouseType']};
 const jobs=new Map(),inflight=new Map(),configs=new Map(),campaigns=new Map();let current='overview',sourceType='',generation=0,pageIndex=1,currentRows=[],filtered=[],grouped=[],allColumns=[],selectedColumns=[],matrixData=null,renderTimer=null;
 let access=new URLSearchParams(location.hash.slice(1)).get('access')||'',campaignsPromise;
 const range=()=>({from:$('date-from').value,to:$('date-to').value});
 const snapshotTypes=new Set(['catalog','marketplace','inventory','delivery','returns','reductions','warehouses','warehouseWrite','shippingProfiles']);
 const cacheKey=t=>t+':'+(snapshotTypes.has(t)?'current':range().from+'_'+range().to);
 const stateOf=t=>{if(!configs.has(t))configs.set(t,{dims:defaultDims[t]||[],filters:{},rules:{},q:'',sort:{key:(METRICS[t]||[])[0]||'name',direction:'desc'},hidden:[],hiddenFilters:[]});return configs.get(t);};
 function toast(msg){$('toast').textContent=msg;$('toast').hidden=false;setTimeout(()=>$('toast').hidden=true,3500);}
 async function resolveAccess(){
  if(/^analytics_[a-f0-9]{64}$/.test(access))return;
  try{const saved=localStorage.getItem('icemen.analytics.page.access.v1');if(/^analytics_[a-f0-9]{64}$/.test(saved||'')){access=saved;return;}}catch(_){}
  try{const s=JSON.parse(sessionStorage.getItem('icemen.navigation.access')||'null');if(s?.token&&s.until>Date.now()){const r=await fetch(API+'/api/analytics/access',{method:'POST',headers:{Authorization:'Bearer '+s.token,'Content-Type':'application/json'},body:'{}',credentials:'omit'});if(r.ok)access=(await r.json()).token;}}catch(_){}
 }
 async function request(path,body){
  if(!access)throw new Error('请先登录工作台，再从工作台打开 OTTO 分析。');
  const response=await fetch(API+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+access,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(60000)});
  const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.message||'数据服务暂不可用。');return result;
 }
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 async function ensure(t,force=false){
  const key=cacheKey(t);if(inflight.has(key))return inflight.get(key);
  const work=(async()=>{
   let data;try{
    const input={type:t,...range()};
    data=await request('/api/otto/analysis?'+new URLSearchParams(input));jobs.set(key,data);notify(t);
    if(force||(!data.snapshot&&!data.job)||data.job?.status==='error'&&force){data=await request('/api/otto/analysis',{...input,force});jobs.set(key,data);notify(t);}
    for(let n=0;data.job?.status==='running'&&n<500;n++){
     await pause(2800);data=await request('/api/otto/analysis?'+new URLSearchParams(input));jobs.set(key,data);notify(t);
    }
    if(data.job?.status==='running')throw new Error('任务仍在进行，可到同步中心查看进度。');
   }catch(error){data={...(data||{}),clientError:error.name==='TimeoutError'?'请求超时，已保留缓存，可稍后重试。':error.message};jobs.set(key,data);notify(t);}
   return data;
  })().finally(()=>inflight.delete(key));inflight.set(key,work);return work;
 }
 function notify(t){
  if(current==='sync')renderSync();if(current==='overview')renderOverview();
  if(sourceType===t&&current!=='sync'&&current!=='overview'){
   const data=jobs.get(cacheKey(t));renderStatus(data);
   if(data?.snapshot&&data.snapshot.updatedAt!==currentSnapshot?.updatedAt){currentSnapshot=data.snapshot;buildAnalysis();}
  }
 }
 let currentSnapshot=null;
 function statusText(d){if(d?.clientError)return d.clientError;if(d?.job?.status==='error')return d.job.message;if(d?.job?.status==='running')return `同步中 · ${d.job.stage==='report'?'OTTO 正在生成报表':d.job.stage==='submit'?'正在提交报表':'已读取 '+d.job.pages+' 页 / '+d.job.rowCount+' 行'}`;if(d?.snapshot)return `已完成 · ${d.snapshot.total.toLocaleString()} 行 · ${new Date(d.snapshot.updatedAt).toLocaleString('zh-CN')}`;return '尚未同步';}
 function renderStatus(d){$('data-message').textContent=statusText(d)+(d?.snapshot&&d.job?.status!=='complete'?' · 当前继续显示上次完整数据':'');$('data-message').classList.toggle('error',!!(d?.clientError||d?.job?.status==='error'));$('section-source').textContent=d?.snapshot?.source||'OTTO Market API';$('source-method').textContent=d?.snapshot?`${d.snapshot.basis} · 完整数据 ${d.snapshot.total.toLocaleString()} 行`:'等待同步完整数据';}
 function joined(t){
  const rows=jobs.get(cacheKey(t))?.snapshot?.rows||[],catalog=jobs.get(cacheKey('catalog'))?.snapshot?.rows||[],info=new Map(catalog.map(r=>[r.sku,r])),orders=jobs.get(cacheKey('orders'))?.snapshot?.rows,itemInfo=new Map((orders||[]).map(r=>[r.itemId,r])),demand=new Map();
  for(const r of orders||[])if(!['CANCELLED_BY_PARTNER','CANCELLED_BY_MARKETPLACE'].includes(r.status))demand.set(r.sku,(demand.get(r.sku)||0)+1);
  const periodDays=(Date.parse(range().to)-Date.parse(range().from))/86400000+1;
  return rows.filter(r=>!['returns','reductions'].includes(t)||r.date>=range().from&&r.date<=range().to).map(original=>{
   const r={...original};if(!r.sku&&r.itemId)r.sku=itemInfo.get(r.itemId)?.sku||'';
   const product=info.get(r.sku)||{},campaign=campaigns.get(r.campaignId)||{};
   let out={...r,title:r.title||product.title||'',brand:product.brand||r.brand||'',category:product.category||r.category||'',campaignName:campaign.name||r.campaignId||'',campaignType:r.campaignType||campaign.campaignType||'',campaignStatus:campaign.status||'',budgetType:campaign.budgetType||''};
   if(t==='inventory'){
    out.stockBand=r.quantity===null?'数量缺失':r.quantity===0?'零库存':r.quantity<=10?'低库存 1–10':r.quantity<=50?'11–50':'50 以上';
    out.periodDays=periodDays;out.demandQuantity=orders?(demand.get(r.sku)||0):null;
    const days=C.ratio(r.quantity,C.ratio(out.demandQuantity,periodDays));out.coverageBand=days===null?'无下单 / 数据缺失':days<7?'少于 7 天':days<14?'7–14 天':days<30?'14–30 天':'30 天以上';
   }
   if(t==='orders'){
    out.processingHours=r.sentDate&&r.processableDate?(Date.parse(r.sentDate)-Date.parse(r.processableDate))/3600000:null;
    out.dispatchBand=out.processingHours===null?'未发货 / 缺少时间':out.processingHours<=24?'24 小时以内':out.processingHours<=48?'24–48 小时':'超过 48 小时';
   }
   if(AD.some(k=>Object.hasOwn(r,k)))out.performanceBand=r.cost===null||r.sales===null?'指标缺失':r.cost>0&&r.sales===0?'有花费无归因销售':r.sales>0?'有归因销售':'无花费无销售';
   return C.dates(C.rates(out));
  });
 }
 function setTab(id){
  if(!MODULES.some(m=>m[0]===id))return;current=id;generation++;currentSnapshot=null;pageIndex=1;
  const m=MODULES.find(m=>m[0]===id);$('section-title').textContent=m[1];$('section-description').textContent=m[3];
  document.querySelectorAll('[data-tab]').forEach(b=>{const on=b.dataset.tab===id;b.setAttribute('aria-pressed',String(on));});
  $('analysis-content').hidden=['overview','sync'].includes(id);$('overview-content').hidden=id!=='overview';$('sync-content').hidden=id!=='sync';
  $('data-message').textContent='';$('data-message').classList.remove('error');
  if(id==='overview'){sourceType='';renderOverview();for(const type of ['campaign','orders','inventory'])ensure(type);return;}
  if(id==='sync'){sourceType='';renderSync();return;}
  $('data-source').replaceChildren(...m[2].map(t=>new Option(SOURCE[t],t)));sourceType=m[2][0];selectSource(sourceType);
 }
 function selectSource(t){sourceType=t;pageIndex=1;currentSnapshot=jobs.get(cacheKey(t))?.snapshot||null;buildAnalysis();ensure(t);if(['orders','product','inventory','delivery','marketplace','returns','reductions'].includes(t))ensure('catalog').then(()=>{if(sourceType===t)buildAnalysis();});if(['inventory','returns','reductions'].includes(t))ensure('orders').then(()=>{if(sourceType===t)buildAnalysis();});}
 function listDims(t){return [...(DIMENSIONS[t]||[]),...(['campaign','keyword','product'].includes(t)?['performanceBand']:[])];}
 function buildAnalysis(){
  const t=sourceType;if(!t)return;currentRows=joined(t);renderStatus(jobs.get(cacheKey(t)));
  const cfg=stateOf(t),dims=listDims(t),hasDate=currentRows.some(r=>r.date);
  $('search').value=cfg.q;
  $('dimension-controls').innerHTML=Array.from({length:5},(_,i)=>`<label>第 ${i+1} 维度<select data-dim="${i}"><option value="">${i===0?'明细（不分组）':'不组合'}</option>${dims.map(d=>`<option value="${d}" ${cfg.dims[i]===d?'selected':''}>${esc(LABELS[d]||d)}</option>`).join('')}</select></label>`).join('');
  document.querySelectorAll('[data-dim]').forEach(s=>s.addEventListener('change',()=>{const d=[...document.querySelectorAll('[data-dim]')].map(x=>x.value).filter(Boolean);cfg.dims=[...new Set(d)];pageIndex=1;buildAnalysis();}));
  const shortcuts=t==='keyword'?[['searchTerm'],['keyword','matchType'],['campaignName','searchTerm'],['date','searchTerm'],['campaignType','matchType','searchTerm']]:t==='orders'||t==='product'?[['sku'],['brand','category','sku'],['month','sku'],['status','sku'],['date','sku']]:t==='campaign'?[['campaignName'],['date','campaignName'],['campaignType','campaignStatus'],['week','campaignName']]:[['sku'],['status'],['date']];
  $('dimension-shortcuts').innerHTML=shortcuts.filter(ds=>ds.every(d=>dims.includes(d))).map(ds=>`<button type="button" data-dims="${ds.join(',')}">${ds.map(d=>esc(LABELS[d])).join(' × ')}</button>`).join('');
  $('dimension-shortcuts').querySelectorAll('button').forEach(b=>b.onclick=()=>{cfg.dims=b.dataset.dims.split(',');buildAnalysis();});
  $('filter-visibility').innerHTML=dims.map(d=>`<label><input type="checkbox" data-filter-visible="${d}" ${!cfg.hiddenFilters.includes(d)?'checked':''}>${esc(LABELS[d]||d)}</label>`).join('');
  $('filter-visibility').querySelectorAll('input').forEach(i=>i.onchange=()=>{cfg.hiddenFilters=i.checked?cfg.hiddenFilters.filter(k=>k!==i.dataset.filterVisible):[...cfg.hiddenFilters,i.dataset.filterVisible];buildFilters();});
  buildFilters();
  const metricKeys=[...(METRICS[t]||[]),...(['campaign','keyword','product'].includes(t)?['ctr','cpc','roas','acos']:[]),...(t==='orders'?['orderCount']:[]),...(t==='inventory'?['dailyDemand','coverageDays']:[])];
  $('metric-ranges').innerHTML=[...new Set(metricKeys)].map(k=>{const v=cfg.rules[k]||{min:'',max:''};return `<label>${esc(LABELS[k]||k)}<span><input type="number" step="any" data-rule="${k}" data-bound="min" placeholder="最小值" value="${esc(v.min)}"><input type="number" step="any" data-rule="${k}" data-bound="max" placeholder="最大值" value="${esc(v.max)}"></span></label>`;}).join('');
  $('metric-ranges').querySelectorAll('input').forEach(i=>i.onchange=()=>{cfg.rules[i.dataset.rule]||={min:'',max:''};cfg.rules[i.dataset.rule][i.dataset.bound]=i.value;pageIndex=1;renderAnalysis();});
  const charts=[...(METRICS[t]||[]),...(t==='orders'?['orderCount']:[]),'records'];
  for(const id of ['chart-metric','matrix-metric']){$(id).replaceChildren(...charts.map(k=>new Option(LABELS[k]||k,k)));$(id).value=charts.includes(cfg.chartMetric)?cfg.chartMetric:charts[0];}
  $('matrix-card').hidden=!hasDate;
  listPresets();renderAnalysis();
 }
 function buildFilters(){
  const t=sourceType,cfg=stateOf(t),dims=listDims(t),box=$('filters');box.replaceChildren();
  for(const key of dims){
   if(cfg.hiddenFilters.includes(key))continue;
   const values=[...new Set(currentRows.map(r=>r[key]===null||r[key]===undefined||r[key]===''?'未提供':String(r[key])))].sort((a,b)=>a.localeCompare(b,'zh-CN',{numeric:true}));
   const detail=document.createElement('details');detail.className='filter-box';
   const summary=document.createElement('summary');summary.textContent=(LABELS[key]||key)+' · '+((cfg.filters[key]?.length||0)?'已选 '+cfg.filters[key].length:'全部');detail.append(summary);
   detail.addEventListener('toggle',()=>{if(!detail.open||detail.dataset.loaded)return;detail.dataset.loaded='true';const search=document.createElement('input');search.type='search';search.placeholder='搜索可选值';search.setAttribute('aria-label','搜索'+(LABELS[key]||key));detail.append(search);const list=document.createElement('div');list.className='filter-options';detail.append(list);
    function options(){const shown=values.filter(v=>v.toLocaleLowerCase().includes(search.value.toLocaleLowerCase()));list.replaceChildren();for(const v of shown){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=(cfg.filters[key]||[]).includes(v);input.onchange=()=>{const set=new Set(cfg.filters[key]||[]);if(input.checked)set.add(v);else set.delete(v);cfg.filters[key]=[...set];summary.textContent=(LABELS[key]||key)+' · '+(set.size?'已选 '+set.size:'全部');pageIndex=1;renderAnalysis();};label.append(input,document.createTextNode(v));list.append(label);}}
    search.oninput=options;options();
   });box.append(detail);
  }
 }
 function format(value,key){if(value===null||value===undefined||value==='')return '—';if(typeof value!=='number')return String(value);if(['ctr','acos','costShare','salesShare','vat'].includes(key))return (value*100).toFixed(2)+'%';return new Intl.NumberFormat('zh-CN',{maximumFractionDigits:['cost','sales','cpc','roas','averageItem','amount','netAmount','taxAmount','salesPrice','salePrice','grossAmount','brandSales','grossSales','discount','dailyDemand','coverageDays','processingHours'].includes(key)?2:0}).format(value);}
 function metricSum(rows,key){return C.sum(rows,key);}
 function kpi(label,value,key){return `<article class="kpi"><span>${esc(label)}</span><strong>${esc(format(value,key))}</strong></article>`;}
 function renderAnalysis(){
  if(!sourceType)return;const t=sourceType,cfg=stateOf(t),metrics=METRICS[t]||[];
  filtered=C.filterRows(currentRows,cfg.filters,cfg.q);
  let groupDims=[...cfg.dims];const currencies=new Set(filtered.map(r=>r.currency).filter(Boolean));if(currencies.size>1&&groupDims.length&&!groupDims.includes('currency'))groupDims.push('currency');
  grouped=groupDims.length?C.aggregate(filtered,groupDims,metrics):filtered;
  const rules=Object.fromEntries(Object.entries(cfg.rules).map(([k,v])=>[k,{min:v.min===''?'':Number(v.min)/(['ctr','acos'].includes(k)?100:1),max:v.max===''?'':Number(v.max)/(['ctr','acos'].includes(k)?100:1)}]));
  grouped=C.sortRows(C.filterMetrics(grouped,rules),cfg.sort.key,cfg.sort.direction);
  const totals=C.aggregate(filtered,[],metrics)[0];
  $('filter-chips').innerHTML=Object.entries(cfg.filters).filter(([,v])=>v.length).map(([k,v])=>`<button type="button" data-clear="${k}">${esc(LABELS[k]||k)}：${esc(v.join('、'))} ×</button>`).join('');
  $('filter-chips').querySelectorAll('button').forEach(b=>b.onclick=()=>{delete cfg.filters[b.dataset.clear];pageIndex=1;buildAnalysis();});
  let cards=kpi('筛选明细行数',filtered.length,'records')+kpi('分组结果数',grouped.length,'records');
  if(['campaign','keyword','product'].includes(t))cards+=AD.filter(k=>k!=='orderedSkus').map(k=>kpi(LABELS[k],totals[k],k)).join('')+['ctr','cpc','roas','acos'].map(k=>kpi(LABELS[k],totals[k],k)).join('');
  else if(t==='orders')cards+=kpi('去重订单数',totals.orderCount,'orderCount')+kpi('商品件数',totals.quantity,'quantity')+kpi('所选状态商品金额（EUR）',currencies.size>1?null:totals.sales,'sales');
  else if(t==='receipts'){
   const receiptTotals=Object.fromEntries(['PURCHASE','REFUND','PARTIAL_REFUND'].map(type=>[type,C.sum(filtered.filter(r=>r.type===type).map(r=>({...r,amount:r.amount===null?null:Math.abs(r.amount)})),'amount')]));
   cards+=kpi('采购收据金额',currencies.size>1?null:receiptTotals.PURCHASE,'amount')+kpi('退款收据金额',currencies.size>1?null:receiptTotals.REFUND,'amount')+kpi('部分退款收据金额',currencies.size>1?null:receiptTotals.PARTIAL_REFUND,'amount');
   const vals=Object.values(receiptTotals);cards+=kpi('收据净额（非结算 / 利润）',currencies.size>1||vals.some(v=>v===null)?null:receiptTotals.PURCHASE-receiptTotals.REFUND-receiptTotals.PARTIAL_REFUND,'amount');
  }else for(const key of metrics)cards+=kpi(LABELS[key],currencies.size>1?null:totals[key],key);
  if(t==='inventory')cards+=kpi('零库存 SKU 数',filtered.filter(r=>r.quantity===0).length,'records')+kpi('低库存 SKU 数（1–10）',filtered.filter(r=>r.quantity>0&&r.quantity<=10).length,'records');
  $('analysis-kpis').innerHTML=cards;
  const extra=['campaign','keyword','product'].includes(t)?[...RATIOS,'skuCount','campaignCount']:t==='orders'?['orderCount','skuCount','averageItem']:t==='inventory'?['dailyDemand','coverageDays']:[];
  allColumns=(groupDims.length?['name','records',...metrics,...extra]:DETAILS[t]||Object.keys(filtered[0]||{})).map(key=>({key,label:LABELS[key]||key}));
  $('columns').innerHTML=allColumns.map(c=>`<label><input type="checkbox" data-column="${c.key}" ${cfg.hidden.includes(c.key)?'':'checked'}>${esc(c.label)}</label>`).join('');
  $('columns').querySelectorAll('input').forEach(i=>i.onchange=()=>{if(!i.checked&&allColumns.length-cfg.hidden.length<=1){i.checked=true;return;}cfg.hidden=i.checked?cfg.hidden.filter(k=>k!==i.dataset.column):[...cfg.hidden,i.dataset.column];renderTable();});
  $('table-caption').textContent=`汇总和图表基于明细条件筛选后的 ${filtered.length.toLocaleString()} 行；数值范围只作用于分组结果，共 ${grouped.length.toLocaleString()} 组。CSV 下载包含当前分析全部行、全部字段。${currencies.size>1?'混合币种已分组，未合计金额。':''}`;
  renderTable();renderCharts();renderMatrix();
  $('methodology').textContent=`当前来源：${jobs.get(cacheKey(t))?.snapshot?.source||SOURCE[t]}。${jobs.get(cacheKey(t))?.snapshot?.basis||''}。当前属性来自产品资料的精确 SKU 关联，未匹配显示未提供。各日/各 SKU 去重订单数不可直接相加。`;
 }
 function renderTable(){
  const cfg=stateOf(sourceType),size=+$('page-size').value,total=grouped.length,max=Math.max(1,Math.ceil(total/size));pageIndex=Math.max(1,Math.min(max,pageIndex));selectedColumns=allColumns.filter(c=>!cfg.hidden.includes(c.key));
  $('analysis-table').innerHTML='<thead><tr>'+selectedColumns.map(c=>`<th aria-sort="${cfg.sort.key===c.key?(cfg.sort.direction==='asc'?'ascending':'descending'):'none'}"><button type="button" data-sort="${c.key}">${esc(c.label)}${cfg.sort.key===c.key?(cfg.sort.direction==='asc'?' ↑':' ↓'):''}</button></th>`).join('')+'</tr></thead><tbody>'+grouped.slice((pageIndex-1)*size,pageIndex*size).map(row=>'<tr>'+selectedColumns.map(c=>`<td title="${esc(format(row[c.key],c.key))}">${esc(format(row[c.key],c.key))}</td>`).join('')+'</tr>').join('')+'</tbody>';
  $('analysis-table').querySelectorAll('[data-sort]').forEach(b=>b.onclick=()=>{cfg.sort={key:b.dataset.sort,direction:cfg.sort.key===b.dataset.sort&&cfg.sort.direction==='desc'?'asc':'desc'};renderAnalysis();});
  $('table-count').textContent=`第 ${pageIndex} / ${max} 页 · 共 ${total.toLocaleString()} 行`;$('prev-page').disabled=pageIndex<=1;$('next-page').disabled=pageIndex>=max;
 }
 function bars(target,rows,key){
  const valid=rows.filter(r=>typeof r[key]==='number'),max=Math.max(1,...valid.map(r=>Math.abs(r[key])));
  $(target).innerHTML=valid.length?valid.map(r=>`<div class="bar-row" title="${esc(r.name+' · '+format(r[key],key))}"><span>${esc(r.name)}</span><div><i style="width:${Math.abs(r[key])/max*100}%"></i></div><b>${esc(format(r[key],key))}</b></div>`).join(''):'<p class="empty-note">当前来源没有这个日期或指标；缺失数据未按零统计。</p>';
 }
 function renderCharts(){
  const metric=$('chart-metric').value,period=$('trend-period').value;bars('ranking-chart',C.sortRows(grouped,metric).slice(0,12),metric);
  const rows=filtered.filter(r=>r[period]);const trend=C.aggregate(rows,[period],METRICS[sourceType]||[]).sort((a,b)=>a.name.localeCompare(b.name));bars('trend-chart',trend.slice(-90),metric);
 }
 function renderMatrix(){
  const dims=stateOf(sourceType).dims.filter(k=>!TIME.includes(k)),metric=$('matrix-metric').value,period=$('matrix-period').value,rows=filtered.filter(r=>r[period]);
  matrixData=C.matrix(rows,dims,metric,period);const columns=['name',...matrixData.dates],shown=matrixData.rows.slice(0,200);
  $('matrix-table').innerHTML='<thead><tr>'+columns.map(k=>'<th>'+esc(k==='name'?'组合维度':k)+'</th>').join('')+'</tr></thead><tbody>'+shown.map(r=>'<tr>'+columns.map(k=>'<td>'+esc(k==='name'?r[k]:format(r[k],metric))+'</td>').join('')+'</tr>').join('')+'</tbody>';
  $('matrix-caption').textContent=`共 ${matrixData.rows.length.toLocaleString()} 个组合、${matrixData.dates.length} 个日期列。${matrixData.rows.length>200?'页面预览前 200 行，下载包含全部组合。':''}`;
 }
 function renderOverview(){
  const ads=jobs.get(cacheKey('campaign')),orders=jobs.get(cacheKey('orders')),stock=jobs.get(cacheKey('inventory'));
  const a=ads?.snapshot?C.aggregate(joined('campaign'),[],AD)[0]:null,o=orders?.snapshot?C.aggregate(joined('orders'),[],METRICS.orders)[0]:null,i=stock?.snapshot?.rows;
  $('overview-content').innerHTML='<div class="overview-grid">'+[
   ['广告概况','campaign',a?[kpi('曝光',a.views,'views'),kpi('点击',a.clicks,'clicks'),kpi('花费（EUR）',a.cost,'cost'),kpi('归因销售额（EUR）',a.sales,'sales'),kpi('ROAS',a.roas,'roas'),kpi('ACOS',a.acos,'acos')].join(''):''],
   ['订单概况','orders',o?[kpi('去重订单',o.orderCount,'orderCount'),kpi('商品件数（含全部状态）',o.quantity,'quantity'),kpi('订单商品金额（EUR）',o.sales,'sales')].join(''):''],
   ['当前可售库存','inventory',i?[kpi('SKU 数',i.length,'records'),kpi('可售件数',C.sum(i,'quantity'),'quantity'),kpi('零库存 SKU',i.filter(r=>r.quantity===0).length,'records')].join(''):''],
  ].map(([title,t,content])=>`<article class="analysis-card"><h3>${title}</h3><p class="help">${esc(statusText(jobs.get(cacheKey(t))))}</p><div class="analysis-kpis">${content}</div><button type="button" data-go="${t==='campaign'?'ads':t==='orders'?'orders':'inventory'}">进入详细分析 →</button></article>`).join('')+'</div><article class="analysis-card"><h3>各业务数据独立分析</h3><p>广告点击与归因金额、订单商品金额、收据金额、退货处理和包裹状态使用不同来源。通过上方标签切换，不自动混算利润或自然流量。</p><p>订单概况包含取消与退货等状态；详细页可按状态筛选。净销售和退款以各自单据口径核对。</p></article>';
  $('overview-content').querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>setTab(b.dataset.go));
 }
 function renderSync(){
  $('sync-content').innerHTML='<article class="analysis-card"><div class="control-heading"><h3>同步与权限</h3><button id="sync-all" type="button">更新全部业务来源</button></div><p class="help">每个来源独立同步。广告报表三类合计共享 200 次 / 24 小时创建额度；30 分钟内优先复用完整缓存。切换筛选不请求 OTTO。页面打开期间轮询推进任务，关闭后重新进入可继续。</p><div class="table-scroll"><table><thead><tr><th>业务来源</th><th>状态 / 完整性</th><th>当前缓存</th><th>操作</th></tr></thead><tbody>'+Object.entries(SOURCE).map(([t,label])=>{const d=jobs.get(cacheKey(t));return `<tr><td>${esc(label)}</td><td>${esc(statusText(d))}</td><td>${d?.snapshot?esc(d.snapshot.total+' 行 · '+(d.snapshot.range?d.snapshot.range.from+' 至 '+d.snapshot.range.to:'当前快照')):'—'}</td><td><button type="button" data-sync="${t}" ${inflight.has(cacheKey(t))?'disabled':''}>${d?.job?.status==='running'?'继续读取':'更新 / 重试'}</button></td></tr>`;}).join('')+'</tbody></table></div></article>';
  $('sync-all').onclick=async()=>{for(const t of Object.keys(SOURCE))ensure(t);toast('各业务模块已开始读取，请查看进度。');};
  $('sync-content').querySelectorAll('[data-sync]').forEach(b=>b.onclick=()=>ensure(b.dataset.sync,true));
 }
 function storedPresets(){try{return JSON.parse(localStorage.getItem('icemen.otto.presets.v1')||'[]');}catch(_){return [];}}
 function listPresets(){const rows=storedPresets().filter(p=>p.type===sourceType);$('presets').replaceChildren(new Option('选择分析方案',''),...rows.map(p=>new Option(p.name,p.id)));}
 function download(rows,cols,name){const blob=new Blob([C.csv(rows,cols)],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 function setRange(days){const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),end=new Date(Date.parse(today)-86400000);$('date-to').value=end.toISOString().slice(0,10);$('date-from').value=days==='month'?today.slice(0,7)+'-01':new Date(end.getTime()-(+days-1)*86400000).toISOString().slice(0,10);if($('date-from').value>$('date-to').value)$('date-from').value=$('date-to').value;}
 async function init(){
  setRange('7');
  for(let i=0;i<MODULES.length;i++){const m=MODULES[i],b=document.createElement('button');b.type='button';b.disabled=true;b.dataset.tab=m[0];b.textContent=m[1];b.onclick=()=>setTab(m[0]);$(i<5?'primary-tabs':'business-tabs').append(b);}
  await resolveAccess();if(!access){$('access-message').hidden=false;$('access-message').innerHTML='请先在工作台登录，再从工作台打开 OTTO 运营分析。<a href="./">前往工作台</a>';$('otto-connection').textContent='尚未登录';return;}
  setTab('overview');document.querySelectorAll('[data-tab]').forEach(b=>b.disabled=false);
  campaignsPromise=request('/api/otto/ads/campaigns?limit=50').then(d=>{for(const c of d.data?.campaigns||[])campaigns.set(c.campaignId,c);if(sourceType)buildAnalysis();}).catch(()=>{});
  try{const d=await request('/api/otto/status');$('otto-connection').textContent=d.configured?'OTTO Live 已配置':'OTTO 凭据尚未配置';$('otto-source').textContent='业务数据独立同步；所有请求均通过受保护接口。';}catch(e){$('otto-connection').textContent=e.message;}
  document.body.dataset.ready='true';
 }
 $('range-form').onsubmit=e=>{e.preventDefault();setTab(current);};
 $('data-source').onchange=()=>selectSource($('data-source').value);
 document.querySelectorAll('[data-days]').forEach(b=>b.onclick=()=>{setRange(b.dataset.days);setTab(current);});
 $('refresh-data').onclick=()=>{if(sourceType)ensure(sourceType,true);else if(current==='overview')for(const t of ['campaign','orders','inventory'])ensure(t,true);else for(const t of Object.keys(SOURCE))ensure(t);};
 $('search').oninput=()=>{if(!sourceType)return;stateOf(sourceType).q=$('search').value;clearTimeout(renderTimer);renderTimer=setTimeout(()=>{pageIndex=1;renderAnalysis();},180);};
 $('filters-toggle').onclick=()=>$('filter-visibility').hidden=!$('filter-visibility').hidden;
 $('columns-toggle').onclick=()=>$('columns').hidden=!$('columns').hidden;
 $('clear-filters').onclick=()=>{const cfg=stateOf(sourceType);cfg.filters={};cfg.q='';cfg.rules={};pageIndex=1;buildAnalysis();};
 $('chart-metric').onchange=()=>{stateOf(sourceType).chartMetric=$('chart-metric').value;renderCharts();};$('trend-period').onchange=renderCharts;
 $('matrix-metric').onchange=renderMatrix;$('matrix-period').onchange=renderMatrix;
 $('page-size').onchange=()=>{pageIndex=1;renderTable();};$('prev-page').onclick=()=>{pageIndex--;renderTable();};$('next-page').onclick=()=>{pageIndex++;renderTable();};
 $('download').onclick=()=>download(grouped,allColumns,'OTTO-'+sourceType+'-'+range().from+'_'+range().to+'.csv');
 $('download-matrix').onclick=()=>{if(matrixData)download(matrixData.rows,[{key:'name',label:'分析分组'},...matrixData.dates.map(d=>({key:d,label:d}))],'OTTO-日期交叉-'+sourceType+'.csv');};
 $('preset-save').onclick=()=>{const name=prompt('分析方案名称');if(!name?.trim())return;const all=storedPresets(),old=all.find(p=>p.name===name.trim()&&p.type===sourceType);if(!old&&all.length>=50){toast('最多保存 50 个方案。');return;}const next={id:old?.id||crypto.randomUUID(),name:name.trim().slice(0,60),type:sourceType,range:range(),config:structuredClone(stateOf(sourceType))};try{localStorage.setItem('icemen.otto.presets.v1',JSON.stringify([...all.filter(p=>p.id!==next.id),next]));listPresets();$('presets').value=next.id;toast('方案已保存在当前浏览器。');}catch(_){toast('浏览器无法保存方案。');}};
 $('preset-apply').onclick=()=>{const p=storedPresets().find(p=>p.id===$('presets').value&&p.type===sourceType);if(!p)return;configs.set(sourceType,structuredClone(p.config));if($('preset-dates').checked){$('date-from').value=p.range.from;$('date-to').value=p.range.to;selectSource(sourceType);}else buildAnalysis();};
 $('preset-delete').onclick=()=>{try{localStorage.setItem('icemen.otto.presets.v1',JSON.stringify(storedPresets().filter(p=>p.id!==$('presets').value)));listPresets();}catch(_){toast('删除方案失败。');}};
 $('copy-link').onclick=async()=>{try{await navigator.clipboard.writeText(location.origin+location.pathname+'#access='+encodeURIComponent(access));toast('专属链接已复制，持有链接者可读取分析数据。');}catch(_){toast('浏览器不允许复制。');}};
 $('otto-test').onclick=async e=>{e.currentTarget.disabled=true;try{await resolveAccess();await request('/api/otto/test');$('otto-connection').textContent='OTTO Live 授权成功';toast('授权成功；各业务权限以数据源取数结果为准。');}catch(error){$('otto-connection').textContent=error.message;}finally{$('otto-test').disabled=false;}};
 init();
})();
