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
  ['coupon','Coupon / 促销分析',['orders'],'按订单原价、实付与折扣近似估算券后价与优惠力度；非后台 coupon 面额，预留台账导入。'],
  ['shipments','发货',['shipments','returnShipments'],'包裹创建日期、承运商与最近物流状态；未发送发货确认。'],
  ['receipts','收据',['receipts'],'收据类型、日期、金额、税额、支付方式及关联订单。'],
  ['warehouses','退货仓库读取',['warehouses'],'仓库类型、国家和承运商配置；仅查询。'],
  ['warehouse-write','退货仓库写入',['warehouseWrite','warehouses'],'检查写入权限及当前仓库；本页没有执行地址或承运商修改。'],
  ['profiles','配送模板',['shippingProfiles','delivery'],'查看配送方式、处理时间、运输时长与工作日配置。'],
  ['logs','操作日志',[],'人工登记调价、广告、出价等动作并跨设备保存；OTTO API 不回传后台变更历史。'],
 ];
 if(globalThis.OttoOperations)MODULES.push(...globalThis.OttoOperations.tabs);
 const LABELS={name:'分析分组',records:'记录数',date:'日期',week:'周起始日',month:'月份',quarter:'季度',year:'年份',weekday:'星期',campaignId:'活动 ID',campaignName:'活动名称',campaignType:'活动类型',campaignStatus:'活动当前状态',budgetType:'预算周期',keyword:'投放关键词',searchTerm:'顾客搜索词',matchType:'匹配方式',sku:'SKU',title:'产品线 / 名称',brand:'品牌',category:'品类',ean:'EAN',productReference:'产品引用',moin:'MOIN',status:'业务状态',condition:'退货成色',reason:'退货原因',carrier:'承运商',country:'国家',city:'城市',warehouseType:'仓库类型',type:'收据类型',paymentMethod:'支付方式',refundType:'退款类型',deliveryType:'配送类型',processingTime:'处理时间',shippingProfileId:'配送模板 ID',currency:'币种',views:'广告曝光',clicks:'广告点击',cost:'广告花费（EUR）',sales:'金额（EUR）',orderedSkus:'归因 SKU 指标',brandSales:'品牌归因金额（EUR）',ctr:'CTR',cpc:'CPC（EUR）',roas:'ROAS',acos:'ACOS',costShare:'花费占比',salesShare:'金额占比',quantity:'件数 / 可售数量',orderCount:'去重订单数',skuCount:'去重 SKU 数',campaignCount:'去重活动数',averageItem:'单件金额（EUR）',grossSales:'商品原始含税金额',discount:'商品折扣金额',amount:'金额（原币）',netAmount:'不含税金额',grossAmount:'含税合计',taxAmount:'税额',salesPrice:'标准价',salePrice:'促销价',saleStart:'促销开始',saleEnd:'促销结束',attributeCount:'属性数量',active:'当前激活',errorCode:'上架错误',errorCount:'上架错误数',id:'记录编号',orderId:'订单 ID',itemId:'商品件 ID',orderedAt:'下单时间',sentDate:'发货时间',processableDate:'可发货时间',expectedDelivery:'预计送达',cancelReason:'取消原因',vat:'税率',itemCount:'商品件数',createdAt:'创建时间',updatedAt:'更新时间',lastStateAt:'物流更新',invoiceAmount:'原发票金额',totalReduction:'该商品件累计减价',receiptNumber:'关联收据',shipmentId:'包裹 ID',linkedReceipt:'原收据',carrierCount:'承运商数量',carriers:'承运商配置',deliveryTime:'运输时长',cutoff:'截单时间',workingDays:'工作日',capability:'能力',scope:'所需权限',enabled:'授权状态',mode:'操作模式',stockBand:'库存分层',performanceBand:'广告表现分层',demandQuantity:'区间非取消下单件数',dailyDemand:'日均下单件数',coverageDays:'预估可售天数',coverageBand:'预估可售天数分层',dispatchBand:'处理时长分层',processingHours:'处理时长（小时）'};
 Object.assign(LABELS,{promotionBand:'促销价格配置',ageDays:'距物流更新天数',ageBand:'物流更新时效',periodDays:'需求区间天数',orderNumber:'订单编号',orderId:'内部订单 ID',customerName:'客户名称',ottoItemNumber:'OTTO 商品号',dimensions:'商品规格',lifecycleChangedAt:'订单生命周期变更时间',cancelledAt:'取消时间',returnedAt:'退货时间',returnAcceptedByMarketplace:'平台已接受退货',dealId:'促销活动 ID',dealName:'促销活动名称',targetBid:'店铺出价（EUR）',keywordBid:'关键词出价（EUR）',cpcLower:'建议下限（EUR）',cpcRec:'推荐出价（EUR）',cpcUpper:'建议上限（EUR）',cpcRange:'建议出价区间'});
 const TIME=['date','week','month','quarter','year','weekday'],AD=['views','clicks','cost','sales','orderedSkus'],RATIOS=['ctr','cpc','roas','acos','costShare','salesShare'];
 const DIMENSIONS={campaign:['campaignName','campaignId','campaignType','campaignStatus','budgetType',...TIME],keyword:['searchTerm','keyword','matchType','campaignName','campaignId','campaignType','campaignStatus',...TIME],product:['sku','title','brand','category','campaignName','campaignId','campaignType','campaignStatus',...TIME],orders:['sku','title','brand','category','status','country','paymentMethod','deliveryType','currency','cancelReason','dispatchBand','dealName','ottoItemNumber','returnAcceptedByMarketplace','orderNumber',...TIME],catalog:['sku','title','brand','category','ean','currency','productReference','moin'],marketplace:['sku','brand','category','status','errorCode'],inventory:['sku','title','brand','category','stockBand','coverageBand'],delivery:['sku','title','brand','category','shippingProfileId','processingTime'],shipments:['carrier','status',...TIME],returns:['sku','brand','category','status','condition','reason',...TIME],returnShipments:['carrier','status',...TIME],receipts:['type','currency','paymentMethod','refundType','orderId',...TIME],reductions:['sku','brand','category','status','currency',...TIME],warehouses:['warehouseType','country','city','carriers','id'],warehouseWrite:['capability','scope','enabled','mode'],shippingProfiles:['deliveryType','name','processingTime','deliveryTime','cutoff']};
 const METRICS={campaign:AD,keyword:AD,product:[...AD,'brandSales'],orders:['quantity','sales','grossSales','discount'],catalog:[],marketplace:['errorCount'],inventory:['quantity','demandQuantity'],delivery:[],shipments:['itemCount'],returns:[],returnShipments:['itemCount'],receipts:['amount','netAmount','taxAmount','grossAmount'],reductions:['amount'],warehouses:['carrierCount'],warehouseWrite:[],shippingProfiles:[]};
 const DETAILS={campaign:['date','campaignName','campaignType','campaignStatus','targetBid','cpcRange',...AD,...RATIOS],keyword:['date','campaignName','campaignType','keyword','searchTerm','matchType','keywordBid',...AD,...RATIOS],product:['date','sku','title','brand','category','campaignName','targetBid','cpcLower','cpcRec','cpcUpper','cpcRange',...AD,'brandSales',...RATIOS],orders:['date','sku','title','brand','category','status','quantity','sales','grossSales','discount','currency','orderId','orderNumber','itemId','ottoItemNumber','dealName','returnAcceptedByMarketplace','orderedAt','processableDate','sentDate','expectedDelivery','processingHours','dispatchBand'],catalog:['sku','title','brand','category','ean','moin','salesPrice','salePrice','currency','saleStart','saleEnd','attributeCount'],marketplace:['sku','brand','category','status','moin','errorCount','errorCode'],inventory:['sku','title','brand','category','quantity','demandQuantity','dailyDemand','coverageDays','stockBand','coverageBand','updatedAt'],delivery:['sku','title','brand','category','shippingProfileId','processingTime'],shipments:['date','id','carrier','status','createdAt','lastStateAt','itemCount'],returns:['date','sku','title','brand','category','orderId','itemId','status','condition','reason','updatedAt'],returnShipments:['date','id','carrier','status','createdAt','lastStateAt','itemCount'],receipts:['date','id','type','amount','currency','netAmount','taxAmount','grossAmount','orderId','paymentMethod','refundType','linkedReceipt'],reductions:['date','sku','title','brand','category','orderId','itemId','status','amount','currency','invoiceAmount','receiptNumber'],warehouses:['id','name','warehouseType','country','city','carrierCount','carriers'],warehouseWrite:['capability','scope','enabled','mode'],shippingProfiles:['id','name','deliveryType','processingTime','deliveryTime','cutoff','workingDays']};
 const defaultDims={campaign:['campaignName'],keyword:['searchTerm'],product:['sku'],orders:['sku'],inventory:['sku'],receipts:['type'],returns:['status'],shipments:['carrier'],returnShipments:['carrier'],reductions:['status'],warehouses:['warehouseType']};
 const jobs=new Map(),inflight=new Map(),configs=new Map(),campaigns=new Map(),checkedAt=new Map();let current='overview',sourceType='',generation=0,pageIndex=1,currentRows=[],filtered=[],grouped=[],allColumns=[],selectedColumns=[],matrixData=null,renderTimer=null,activeGroupDims=[];
 let access=new URLSearchParams(location.hash.slice(1)).get('access')||'',campaignsPromise,adsConfigPromise;
 const adsCfg={targets:new Map(),skuBids:new Map(),targetByCampaign:new Map(),keywords:new Map(),cpc:new Map()};
 let appliedRange=null,summaryTotals={},hasSnapshot=false,matrixPage=1,matrixSort={key:'name',direction:'asc'},syncSort={key:'label',direction:'asc'};
 const range=()=>({...appliedRange});
 const snapshotTypes=new Set(['catalog','marketplace','inventory','delivery','returns','reductions','warehouses','warehouseWrite','shippingProfiles']);
 const cacheKey=t=>t+':'+(snapshotTypes.has(t)?'current':range().from+'_'+range().to);
 const expectedSchema=t=>['orders','campaign','keyword','product'].includes(t)?3:2;
 const stateOf=t=>{if(!configs.has(t))configs.set(t,{dims:defaultDims[t]||[],filters:{},rules:{},q:'',sort:{key:(METRICS[t]||[])[0]||'name',direction:'desc'},hidden:[],hiddenFilters:[]});return configs.get(t);};
 function toast(msg){$('toast').textContent=msg;$('toast').hidden=false;setTimeout(()=>$('toast').hidden=true,3500);}
 async function resolveAccess(){
  if(/^analytics_[a-f0-9]{64}$/.test(access))return;
  try{if(globalThis.__icemenModuleAccessReady)await globalThis.__icemenModuleAccessReady;}catch(_){}
  try{const moduleId=location.pathname.toLowerCase().endsWith('otto-operations.html')?'otto-operations':'otto-market-analytics';const moduleToken=sessionStorage.getItem('icemen.module.access.'+moduleId)||'';if(moduleToken){const r=await fetch(API+'/api/module-session?moduleId='+moduleId,{headers:{Authorization:'Bearer '+moduleToken},credentials:'omit',cache:'no-store'});if(r.ok){const result=await r.json();if(/^analytics_[a-f0-9]{64}$/.test(result.analyticsToken||'')){access=result.analyticsToken;try{localStorage.setItem('icemen.analytics.page.access.v1',access);}catch(_){}}return;}}}catch(_){}
  try{const saved=localStorage.getItem('icemen.analytics.page.access.v1');if(/^analytics_[a-f0-9]{64}$/.test(saved||'')){access=saved;return;}}catch(_){}
  try{const s=JSON.parse(sessionStorage.getItem('icemen.navigation.access')||'null');if(s?.token&&s.until>Date.now()){const r=await fetch(API+'/api/analytics/access',{method:'POST',headers:{Authorization:'Bearer '+s.token,'Content-Type':'application/json'},body:'{}',credentials:'omit'});if(r.ok)access=(await r.json()).token;}}catch(_){}
 }
 async function request(path,body,credential=access){
  if(!credential)throw new Error('请先登录工作台，再从工作台打开 OTTO 分析。');
  const response=await fetch(API+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+credential,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(60000)});
  const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.message||'数据服务暂不可用。');return result;
 }
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 function acceptData(key,data){const previous=jobs.get(key)?.snapshot;if(data.snapshot?.unchanged){if(!previous||previous.version!==data.snapshot.version||!Array.isArray(previous.rows))throw new Error('本机缓存已变化，请重新同步。');data.snapshot={...previous,...data.snapshot,rows:previous.rows};delete data.snapshot.unchanged;}jobs.set(key,data);checkedAt.set(key,Date.now());notify(data.type||key.split(':')[0]);return data;}
 function snapshotCovers(t,snap){
  if(!snap||snap.fallback)return false;
  if(snapshotTypes.has(t))return true;
  const r=snap.range;if(!r)return false;
  return r.from<=range().from&&r.to>=range().to;
 }
 async function ensure(t,force=false){
  const key=cacheKey(t);if(inflight.has(key))return inflight.get(key);
  const saved=jobs.get(key);if(!force&&saved?.snapshot&&snapshotCovers(t,saved.snapshot)&&(saved.snapshot.schemaVersion||1)>=expectedSchema(t)&&saved.job?.status!=='running'&&!saved.clientError&&saved.job?.status!=='error'&&Date.now()-(checkedAt.get(key)||0)<60000)return saved;
  const work=(async()=>{
   let data;try{
    const input={type:t,...range()};
    const get=()=>request('/api/otto/analysis?'+new URLSearchParams({...input,...(jobs.get(key)?.snapshot?.version?{knownSnapshot:jobs.get(key).snapshot.version}:{})}));
    data=acceptData(key,await get());
    const snap=data.snapshot;
    const upgrade=!!(snap&&(snap.schemaVersion||1)<expectedSchema(t));
    if(force||upgrade||!snap||!snapshotCovers(t,snap)||data.job?.status==='error'){data=acceptData(key,await request('/api/otto/analysis',{...input,force,...(snap?.version?{knownSnapshot:snap.version}:{})}));}
    for(let n=0;data.job?.status==='running'&&n<500;n++){
     await pause(Math.max(200,Math.min(60000,data.job.nextPollMs||2800)));data=acceptData(key,await get());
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
   if(data?.snapshot&&(data.snapshot.version!==currentSnapshot?.version||data.snapshot.updatedAt!==currentSnapshot?.updatedAt)){currentSnapshot=data.snapshot;buildAnalysis();}
  }
 }
 let currentSnapshot=null;
 function statusText(d){if(d?.clientError)return d.clientError;if(d?.job?.status==='error')return d.job.message;if(d?.job?.status==='running')return `同步中 · ${d.job.stage==='report'?'OTTO 正在生成报表':d.job.stage==='submit'?'正在提交报表':'已读取 '+d.job.pages+' 页 / '+d.job.rowCount+' 行'}${d.job.message?' · '+d.job.message:''}`;if(d?.snapshot)return `已完成 · ${d.snapshot.total.toLocaleString()} 行 · ${new Date(d.snapshot.updatedAt).toLocaleString('zh-CN')}`;return '尚未同步';}
 function renderStatus(d){$('data-message').textContent=statusText(d)+(d?.snapshot&&d.job?.status!=='complete'?' · 当前继续显示上次完整数据':'');$('data-message').classList.toggle('error',!!(d?.clientError||d?.job?.status==='error'));$('section-source').textContent=d?.snapshot?.source||'OTTO Market API';$('source-method').textContent=d?.snapshot?`${d.snapshot.basis} · 完整数据 ${d.snapshot.total.toLocaleString()} 行`:'等待同步完整数据';}
 function rangeText(lower,upper){if(typeof lower!=='number'||!Number.isFinite(lower)||typeof upper!=='number'||!Number.isFinite(upper))return '';return format(lower,'cpc')+' ~ '+format(upper,'cpc');}
 function joined(t){
  const rows=jobs.get(cacheKey(t))?.snapshot?.rows||[],catalog=jobs.get(cacheKey('catalog'))?.snapshot?.rows||[],info=new Map(catalog.map(r=>[r.sku,r])),orders=jobs.get(cacheKey('orders'))?.snapshot?.rows,itemInfo=new Map((orders||[]).map(r=>[r.itemId,r])),demand=new Map();
  const deliv=jobs.get(cacheKey('delivery'))?.snapshot?.rows||[],profiles=jobs.get(cacheKey('shippingProfiles'))?.snapshot?.rows||[];
  const profileBySku=new Map(deliv.map(r=>[r.sku,r.shippingProfileId]));const typeById=new Map(profiles.map(r=>[r.id,r.deliveryType]));
  for(const r of orders||[])if(!['CANCELLED_BY_PARTNER','CANCELLED_BY_MARKETPLACE'].includes(r.status))demand.set(r.sku,(demand.get(r.sku)||0)+1);
  const periodDays=(Date.parse(range().to)-Date.parse(range().from))/86400000+1;
  return rows.filter(r=>!['returns','reductions'].includes(t)||r.date>=range().from&&r.date<=range().to).map(original=>{
   const r={...original};if(!r.sku&&r.itemId)r.sku=itemInfo.get(r.itemId)?.sku||'';
   const product=info.get(r.sku)||{},campaign=campaigns.get(r.campaignId)||{};
   let out={...r,title:r.title||product.title||'',brand:product.brand||r.brand||'',category:product.category||r.category||'',campaignName:campaign.name||r.campaignId||'',campaignType:r.campaignType||campaign.campaignType||'',campaignStatus:campaign.status||'',budgetType:campaign.budgetType||''};
   if(t==='product'){
     const tbid=adsCfg.targets.get(r.campaignId+'|'+r.sku)??adsCfg.skuBids.get(r.sku);
     const cp=adsCfg.cpc.get(r.sku);
     out.targetBid=typeof tbid==='number'?tbid:null;
     out.cpcLower=cp?.lowerBound??null;out.cpcRec=cp?.recommendation??null;out.cpcUpper=cp?.upperBound??null;
     out.cpcRange=cp?rangeText(cp.lowerBound,cp.upperBound):'';
   }else if(t==='keyword'){
     const kb=adsCfg.keywords.get(r.campaignId+'|'+r.keyword)??adsCfg.keywords.get(r.campaignId+'|'+r.searchTerm);
     out.keywordBid=typeof kb==='number'?kb:null;
   }else if(t==='campaign'){
     const ts=adsCfg.targetByCampaign.get(r.campaignId)||[];
     const bids=ts.map(x=>x.bid).filter(v=>typeof v==='number'&&Number.isFinite(v));
     const cps=ts.map(x=>adsCfg.cpc.get(x.sku)).filter(Boolean);
     out.targetBid=bids.length?rangeText(Math.min(...bids),Math.max(...bids)):'';
     if(cps.length){const lo=Math.min(...cps.map(c=>c.lowerBound).filter(v=>typeof v==='number')),up=Math.max(...cps.map(c=>c.upperBound).filter(v=>typeof v==='number'));out.cpcRange=rangeText(lo,up);}else out.cpcRange='';
   }
   if(t==='inventory'){
    const sl=overviewSettings.stockLow,sm=overviewSettings.stockMid;
    out.stockBand=r.quantity===null?'数量缺失':r.quantity===0?'零库存':r.quantity<=sl?'低库存 1–'+sl:r.quantity<=sm?(sl+1+'–'+sm):(sm+' 以上');
    out.periodDays=periodDays;out.demandQuantity=orders?(demand.get(r.sku)||0):null;
    const days=C.ratio(r.quantity,C.ratio(out.demandQuantity,periodDays));out.coverageBand=days===null?'无下单 / 数据缺失':days<overviewSettings.coverageDays?'少于 '+overviewSettings.coverageDays+' 天':days<14?'7–14 天':days<30?'14–30 天':'30 天以上';
   }
   if(t==='orders'){
    const pid=profileBySku.get(r.sku);out.deliveryType=r.deliveryType||(pid?typeById.get(pid):'')||'';
    out.processingHours=r.sentDate&&r.processableDate?(Date.parse(r.sentDate)-Date.parse(r.processableDate))/3600000:null;
    if(!Number.isFinite(out.processingHours)||out.processingHours<0)out.processingHours=null;
    out.dispatchBand=out.processingHours===null?'未发货 / 缺少时间':out.processingHours<=24?'24 小时以内':out.processingHours<=48?'24–48 小时':'超过 48 小时';
   }
   if(t==='catalog')out.promotionBand=r.salePrice===null?'未提供促销价':r.salesPrice!==null&&r.salePrice<r.salesPrice?'促销价低于标准价':'促销价未低于标准价';
   if(t==='shipments'||t==='returnShipments'){
    out.ageDays=r.lastStateAt?Math.max(0,(Date.now()-Date.parse(r.lastStateAt))/86400000):null;
    if(!Number.isFinite(out.ageDays))out.ageDays=null;
    out.ageBand=out.ageDays===null?'缺少物流更新时间':out.ageDays<3?'近 3 天有更新':out.ageDays<7?'3–7 天未更新':'7 天以上未更新';
   }
   if(AD.some(k=>Object.hasOwn(r,k)))out.performanceBand=r.cost===null||r.sales===null?'指标缺失':r.cost>0&&r.sales===0?'有花费无归因销售':r.sales>0?'有归因销售':'无花费无销售';
   return C.dates(C.rates(out));
  });
 }
 function setTab(id){
  if(!MODULES.some(m=>m[0]===id))return;current=id;generation++;currentSnapshot=null;pageIndex=1;
  const dock=$('filter-dock');if(dock)dock.hidden=true;
  const m=MODULES.find(m=>m[0]===id);$('section-title').textContent=m[1];$('section-description').textContent=m[3];
  document.querySelectorAll('[data-tab]').forEach(b=>{const on=b.dataset.tab===id;b.setAttribute('aria-pressed',String(on));});
  const operational=globalThis.OttoOperations?.hasTab(id)||false;
  globalThis.OttoLayout?.setScope(id+':',!operational);
  if(globalThis.OttoOperations)globalThis.OttoOperations.hide();
  const standalone=['overview','sync','logs'];
  $('analysis-content').hidden=standalone.includes(id);$('overview-content').hidden=id!=='overview';$('sync-content').hidden=id!=='sync';$('logs-content').hidden=id!=='logs';
  const rangeEl=$('range-form'),filtersEl=$('analysis-filters');
  if(operational)rangeEl.hidden=true;
  else if(id==='overview'){$('overview-content').before(rangeEl);rangeEl.hidden=false;}
  else if(id==='sync'||id==='logs')rangeEl.hidden=true;
  else{const heading=filtersEl.querySelector('.control-heading');filtersEl.insertBefore(rangeEl,heading?heading.nextSibling:null);rangeEl.hidden=false;}
  $('data-message').textContent='';$('data-message').classList.remove('error');
  if(operational){sourceType='';$('analysis-content').hidden=true;$('section-source').textContent=id==='help'?'ICEMEN 工作台指南':'公司共享运营数据';globalThis.OttoOperations.show(id);return;}
  if(id==='overview'){sourceType='';renderOverview();for(const type of ['campaign','orders','inventory','catalog','returns','reductions'])ensure(type);return;}
  if(id==='sync'){sourceType='';renderSync();return;}
  if(id==='logs'){sourceType='';renderLogs();return;}
  $('data-source').replaceChildren(...m[2].map(t=>new Option(SOURCE[t],t)));sourceType=m[2][0];selectSource(sourceType);
 }
 function selectSource(t){sourceType=t;pageIndex=1;globalThis.OttoLayout?.setScope(current+':'+t);currentSnapshot=jobs.get(cacheKey(t))?.snapshot||null;buildAnalysis();ensure(t);if(['orders','product','inventory','delivery','marketplace','returns','reductions'].includes(t))ensure('catalog').then(()=>{if(sourceType===t)buildAnalysis();});if(t==='orders'){ensure('delivery');ensure('shippingProfiles').then(()=>{if(sourceType===t)buildAnalysis();});}if(['inventory','returns','reductions'].includes(t))ensure('orders').then(()=>{if(sourceType===t)buildAnalysis();});}
 function sourceFields(t){const keys=new Set();for(const row of jobs.get(cacheKey(t))?.snapshot?.rows||[])for(const key of Object.keys(row))keys.add(key);return [...keys];}
 function listDims(t){return [...new Set([...(t==='orders'?['orderNumber','orderId']:[]),...(DIMENSIONS[t]||[]),...(['campaign','keyword','product'].includes(t)?['performanceBand']:[]),...sourceFields(t).filter(k=>currentRows.some(r=>typeof r[k]==='string'||typeof r[k]==='boolean')),...(t==='catalog'?['active','promotionBand']:[]),...(t==='shipments'||t==='returnShipments'?['ageBand']:[])])];}
 function basicColumns(t){
  const order=['orderedAt','orderId','updatedAt','orderNumber','customerName','paymentMethod','sku','ean','ottoItemNumber','grossSales','discount','title','dimensions','expectedDelivery','cancelReason','processableDate','status'];
  return [...new Set([...(t==='orders'?order:[]),...(DETAILS[t]||[]),...sourceFields(t),...(t==='catalog'?['promotionBand']:[]),...(t==='shipments'||t==='returnShipments'?['ageDays','ageBand']:[])])].map(key=>({key,label:key==='name'?(t==='shippingProfiles'?'配送模板名称':'仓库名称'):key==='updatedAt'&&t==='orders'?'订单变更时间':key==='orderedAt'?'下单时间':key==='expectedDelivery'?'预计送达时间':LABELS[key]||key}));
 }
 function basicFormat(value,key){if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(value)&&Number.isFinite(Date.parse(value)))return new Intl.DateTimeFormat('zh-CN',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date(value));return format(value,key);}
 function describeFilters(cfg){return [...Object.entries(cfg.filters).filter(([,v])=>v?.length).map(([key,values])=>(LABELS[key]||key)+'：'+values.join('、')),...(cfg.q?['搜索：'+cfg.q]:[]),...Object.entries(cfg.rules).filter(([,r])=>r.min!==''||r.max!=='').map(([key,r])=>(LABELS[key]||key)+'：'+(r.min===''?'无下限':r.min)+' 至 '+(r.max===''?'无上限':r.max)),...(cfg.dims.length?['分析组合：'+cfg.dims.map(k=>LABELS[k]||k).join(' × ')]:[])].join('；');}
 function buildAnalysis(){
  const t=sourceType;if(!t)return;const keepY=window.scrollY;currentRows=joined(t);renderStatus(jobs.get(cacheKey(t)));
  const cfg=stateOf(t),dims=listDims(t),hasDate=currentRows.some(r=>r.date);cfg.dims=(cfg.dims||[]).slice(0,3);
  $('search').value=cfg.q;
  renderDimButtons(cfg);
  $('filter-visibility').innerHTML=dims.map(d=>`<label><input type="checkbox" data-filter-visible="${d}" ${!cfg.hiddenFilters.includes(d)?'checked':''}>${esc(LABELS[d]||d)}</label>`).join('');
  $('filter-visibility').querySelectorAll('input').forEach(i=>i.onchange=()=>{cfg.hiddenFilters=i.checked?cfg.hiddenFilters.filter(k=>k!==i.dataset.filterVisible):[...cfg.hiddenFilters,i.dataset.filterVisible];buildFilters();});
  buildFilters();
  const metricKeys=[...(METRICS[t]||[]),'records',...(['campaign','keyword','product'].includes(t)?['ctr','cpc','roas','acos']:[]),...(t==='orders'?['orderCount','skuCount','averageItem']:[]),...(t==='inventory'?['dailyDemand','coverageDays']:[]),...(!cfg.dims.length?sourceFields(t).filter(k=>currentRows.some(r=>typeof r[k]==='number')):[])];
  $('metric-ranges').innerHTML=[...new Set(metricKeys)].map(k=>{const v=cfg.rules[k]||{min:'',max:''};return `<label>${esc(LABELS[k]||k)}<span><input type="number" step="any" data-rule="${k}" data-bound="min" placeholder="最小值" value="${esc(v.min)}"><input type="number" step="any" data-rule="${k}" data-bound="max" placeholder="最大值" value="${esc(v.max)}"></span></label>`;}).join('');
  $('metric-ranges').querySelectorAll('input').forEach(i=>i.onchange=()=>{cfg.rules[i.dataset.rule]||={min:'',max:''};cfg.rules[i.dataset.rule][i.dataset.bound]=i.value;pageIndex=1;renderAnalysis();});
  const charts=[...(METRICS[t]||[]),...(['campaign','keyword','product'].includes(t)?['ctr','cpc','roas','acos']:[]),...(t==='orders'?['orderCount','averageItem']:[]),...(t==='inventory'?['dailyDemand','coverageDays']:[]),'records'];
  for(const id of ['chart-metric','matrix-metric']){$(id).replaceChildren(...charts.map(k=>new Option(LABELS[k]||k,k)));$(id).value=charts.includes(cfg.chartMetric)?cfg.chartMetric:charts[0];}
  $('matrix-card').hidden=!hasDate;
  listPresets();renderAnalysis();
  requestAnimationFrame(()=>{if(Math.abs(window.scrollY-keepY)>0)window.scrollTo(0,keepY);});
 }
 function buildFilters(){
  const t=sourceType,cfg=stateOf(t),dims=listDims(t),box=$('filters');box.replaceChildren();
  for(const key of dims){
   if(cfg.hiddenFilters.includes(key))continue;
   const detail=document.createElement('details');detail.className='filter-box';detail.dataset.field=key;
   const summary=document.createElement('summary');const title=()=>summary.textContent=(LABELS[key]||key)+((cfg.filters[key]?.length||0)?' · 已选 '+cfg.filters[key].length:'');title();detail.append(summary);
   detail.addEventListener('toggle',()=>{if(!detail.open)return;detail.querySelectorAll(':scope > :not(summary)').forEach(el=>el.remove());
    box.querySelectorAll('.filter-box[open]').forEach(other=>{if(other!==detail)other.open=false;});
    const popup=document.createElement('div');popup.className='filter-popover';detail.append(popup);
    const search=document.createElement('input');search.type='search';search.placeholder='搜索可选值';search.setAttribute('aria-label','搜索'+(LABELS[key]||key));popup.append(search);
    const actions=document.createElement('div');actions.className='filter-actions';actions.innerHTML='<button type="button">选中搜索结果</button><button type="button">清除此项</button>';popup.append(actions);
    const list=document.createElement('div');list.className='filter-options';popup.append(list);
    const bounds=detail.getBoundingClientRect();popup.style.left=Math.min(0,window.innerWidth-14-bounds.left-Math.min(300,window.innerWidth-28))+'px';
    let shown=[];
    function options(){const facets=C.filterRows(currentRows,{...cfg.filters,[key]:[]},cfg.q),counts=new Map();for(const r of facets){const v=r[key]===null||r[key]===undefined||r[key]===''?'未提供':String(r[key]);counts.set(v,(counts.get(v)||0)+1);}for(const v of cfg.filters[key]||[])if(!counts.has(v))counts.set(v,0);
     const tokens=search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
     shown=[...counts.keys()].filter(v=>{const lv=v.toLocaleLowerCase();return !tokens.length||tokens.some(t=>lv.includes(t));}).sort((a,b)=>a.localeCompare(b,'zh-CN',{numeric:true}));list.replaceChildren();
     for(const v of shown){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=(cfg.filters[key]||[]).includes(v);input.disabled=!counts.get(v)&&!input.checked;input.onchange=()=>{const set=new Set(cfg.filters[key]||[]);if(input.checked)set.add(v);else set.delete(v);cfg.filters[key]=[...set];changed();};label.append(input,document.createTextNode(v+' ('+counts.get(v)+')'));list.append(label);}
     if(!shown.length)list.textContent='当前条件下无可选值';
    }
    function changed(){title();pageIndex=1;matrixPage=1;renderAnalysis();options();}
    actions.children[0].onclick=()=>{cfg.filters[key]=[...new Set([...(cfg.filters[key]||[]),...shown])];changed();};actions.children[1].onclick=()=>{delete cfg.filters[key];changed();};
    search.oninput=options;options();
   });box.append(detail);
  }
 }
 function chipMarkup(cfg){
  const parts=Object.entries(cfg.filters).filter(([,v])=>v.length).flatMap(([k,v])=>v.map(val=>({kind:'filter',field:k,val,label:(LABELS[k]||k)+'：'+val})));
  if(cfg.q)parts.push({kind:'q',field:'',val:'',label:'搜索：'+cfg.q});
  for(const [k,r]of Object.entries(cfg.rules))if(r.min!==''||r.max!=='')parts.push({kind:'rule',field:k,val:'',label:(LABELS[k]||k)+'：'+(r.min===''?'无下限':r.min)+' 至 '+(r.max===''?'无上限':r.max)});
  for(const d of cfg.dims||[])parts.push({kind:'dim',field:d,val:d,label:'分组：'+(LABELS[d]||d)});
  return parts.map(p=>`<button type="button" data-kind="${p.kind}" data-field="${esc(p.field)}" data-val="${esc(p.val)}" title="移除该条件，其他筛选保留">${esc(p.label)}<span class="chip-x">×</span></button>`).join('');
 }
 function bindChips(container,cfg){
  container.querySelectorAll('button').forEach(b=>b.onclick=()=>{
   const kind=b.dataset.kind,f=b.dataset.field;
   if(kind==='filter'){cfg.filters[f]=(cfg.filters[f]||[]).filter(x=>x!==b.dataset.val);if(!cfg.filters[f].length)delete cfg.filters[f];}
   else if(kind==='q'){cfg.q='';$('search').value='';}
   else if(kind==='rule')delete cfg.rules[f];
   else if(kind==='dim'){cfg.dims=(cfg.dims||[]).filter(x=>x!==f);}
   pageIndex=1;buildAnalysis();
  });
 }
 function dimLabel(cfg){return cfg.dims.length?'分组：'+cfg.dims.map(k=>LABELS[k]||k).join(' × '):'分组：明细（不分组）';}
 function renderDimButtons(cfg){['dim-btn-chart','dim-btn-table','dim-btn-matrix'].forEach(id=>{const b=$(id);if(b)b.textContent=dimLabel(cfg);});}
 function renderDimPopover(cfg,dims){
  const pop=$('dim-popover'),selected=new Set(cfg.dims);
  pop.innerHTML=`<div class="dim-pop-head"><strong>分组维度（最多 3 个）</strong><button type="button" class="dim-clear">明细（不分组）</button></div><div class="dim-pop-list">`+dims.map(d=>`<label><input type="checkbox" data-dim="${esc(d)}" ${selected.has(d)?'checked':''}>${esc(LABELS[d]||d)}</label>`).join('')+`</div>`;
  pop.querySelector('.dim-clear').onclick=()=>{cfg.dims=[];pageIndex=1;buildAnalysis();closeDimPopover();};
  pop.querySelectorAll('input[data-dim]').forEach(cb=>cb.onchange=()=>{
    let next=[...pop.querySelectorAll('input[data-dim]')].filter(x=>x.checked).map(x=>x.dataset.dim);
    if(next.length>3){cb.checked=false;next=next.slice(0,3);toast('最多选择 3 个分组维度');return;}
    cfg.dims=next;pageIndex=1;buildAnalysis();renderDimPopover(cfg,dims);
  });
 }
 function openDimPopover(btn,cfg,dims){
  const pop=$('dim-popover');pop.dataset.for=btn.id;renderDimPopover(cfg,dims);pop.hidden=false;
  const r=btn.getBoundingClientRect();pop.style.left=Math.max(8,Math.min(r.left,window.innerWidth-280))+'px';pop.style.top=(r.bottom+6)+'px';
 }
 function closeDimPopover(){const p=$('dim-popover');if(p)p.hidden=true;}
 function drillDown(r){
  const cfg=stateOf(sourceType);
  const dims=activeGroupDims.length?activeGroupDims:[...['sku','orderId','id'].filter(k=>r[k]!=null&&r[k]!=='')];
  for(const d of dims){const v=r[d];if(v!==null&&v!==undefined&&v!=='')cfg.filters[d]=[String(v)];}
  if(r.currency&&!dims.includes('currency'))cfg.filters.currency=[r.currency];
  pageIndex=1;matrixPage=1;buildAnalysis();
 }
 function renderDock(){
  const dock=$('filter-dock');if(!dock)return;
  const show=!!sourceType&&!['overview','sync'].includes(current)&&!$('analysis-content').hidden;
  dock.hidden=!show;if(!show)return;
  const cfg=stateOf(sourceType),chips=chipMarkup(cfg);
  dock.innerHTML=`<button type="button" class="dock-range" title="返回修改日期区间">📅 ${esc(range().from)} ~ ${esc(range().to)}</button><div class="dock-chips">${chips||'<span class="dock-empty">未设置筛选条件；点击右侧“筛选设置”添加</span>'}</div><div class="dock-actions"><button type="button" class="dock-filter">筛选设置</button>${chips?'<button type="button" class="dock-clear">清空条件</button>':''}</div>`;
  dock.querySelector('.dock-range').onclick=()=>$('range-form').scrollIntoView({behavior:'smooth',block:'start'});
  dock.querySelector('.dock-filter').onclick=()=>$('analysis-filters').scrollIntoView({behavior:'smooth',block:'start'});
  const clear=dock.querySelector('.dock-clear');if(clear)clear.onclick=()=>$('clear-filters').click();
  bindChips(dock.querySelector('.dock-chips'),cfg);
 }
 function format(value,key){if(value===null||value===undefined||value==='')return '—';if(typeof value!=='number')return String(value);if(['ctr','acos','costShare','salesShare','vat'].includes(key))return (value*100).toFixed(2)+'%';return new Intl.NumberFormat('zh-CN',{maximumFractionDigits:['cost','sales','cpc','roas','averageItem','amount','netAmount','taxAmount','salesPrice','salePrice','grossAmount','brandSales','grossSales','discount','dailyDemand','coverageDays','processingHours','targetBid','keywordBid','cpcLower','cpcRec','cpcUpper'].includes(key)?2:0}).format(value);}
 function metricSum(rows,key){return C.sum(rows,key);}
 function kpi(label,value,key){return `<article class="kpi"><span>${esc(label)}</span><strong>${esc(format(value,key))}</strong></article>`;}
 function renderAnalysis(){
  if(!sourceType)return;const t=sourceType,cfg=stateOf(t),metrics=METRICS[t]||[];
  hasSnapshot=!!jobs.get(cacheKey(t))?.snapshot;
  const matching=C.filterRows(currentRows,cfg.filters,cfg.q);
  let groupDims=[...cfg.dims];const currencyGroups=new Set(matching.map(r=>r.currency||'未提供'));if(currencyGroups.size>1&&groupDims.length&&matching.some(r=>r.currency)&&!groupDims.includes('currency'))groupDims.push('currency');activeGroupDims=groupDims;
  const rules=Object.fromEntries(Object.entries(cfg.rules).map(([k,v])=>[k,{min:v.min===''?'':Number(v.min)/(['ctr','acos'].includes(k)?100:1),max:v.max===''?'':Number(v.max)/(['ctr','acos'].includes(k)?100:1)}]));
  const analysis=C.analyze(matching,groupDims,metrics,rules);filtered=analysis.rows;grouped=C.sortRows(analysis.groups,cfg.sort.key,cfg.sort.direction);summaryTotals=analysis.totals;
  if(groupDims.length&&['campaign','keyword','product'].includes(t)){
    const d=groupDims[0],firstBy=new Map(currentRows.map(r=>[r[d]==null||r[d]===''?'未提供':String(r[d]),r]));
    for(const g of grouped){const f=firstBy.get(g[d]);if(f)for(const k of ['targetBid','cpcRange','keywordBid'])if(f[k]!==undefined)g[k]=f[k];}
  }
  const totals=summaryTotals,currencies=new Set(filtered.map(r=>r.currency||'未提供'));
  $('filter-chips').innerHTML=chipMarkup(cfg);bindChips($('filter-chips'),cfg);renderDock();
  let cards=kpi('筛选明细行数',filtered.length,'records')+kpi('分组结果数',grouped.length,'records');
  if(['campaign','keyword','product'].includes(t))cards+=AD.filter(k=>k!=='orderedSkus').map(k=>kpi(LABELS[k],totals[k],k)).join('')+['ctr','cpc','roas','acos'].map(k=>kpi(LABELS[k],totals[k],k)).join('');
  else if(t==='orders')cards+=kpi('去重订单数',totals.orderCount,'orderCount')+kpi('商品件数',totals.quantity,'quantity')+kpi('所选状态商品金额（EUR）',currencies.size>1?null:totals.sales,'sales');
  else if(t==='receipts'){
   const receiptTotals=Object.fromEntries(['PURCHASE','REFUND','PARTIAL_REFUND'].map(type=>[type,C.sum(filtered.filter(r=>r.type===type).map(r=>({...r,amount:r.amount===null?null:Math.abs(r.amount)})),'amount')]));
   cards+=kpi('采购收据金额',currencies.size>1?null:receiptTotals.PURCHASE,'amount')+kpi('退款收据金额',currencies.size>1?null:receiptTotals.REFUND,'amount')+kpi('部分退款收据金额',currencies.size>1?null:receiptTotals.PARTIAL_REFUND,'amount');
   const vals=Object.values(receiptTotals);cards+=kpi('收据净额（非结算 / 利润）',currencies.size>1||vals.some(v=>v===null)?null:receiptTotals.PURCHASE-receiptTotals.REFUND-receiptTotals.PARTIAL_REFUND,'amount');
  }else for(const key of metrics)cards+=kpi(LABELS[key],currencies.size>1?null:totals[key],key);
  if(t==='inventory')cards+=kpi('零库存 SKU 数',filtered.filter(r=>r.quantity===0).length,'records')+kpi('低库存 SKU 数（1–'+overviewSettings.stockLow+'）',filtered.filter(r=>r.quantity>0&&r.quantity<=overviewSettings.stockLow).length,'records')+kpi('预估可售不足 '+overviewSettings.coverageDays+' 天 SKU',filtered.filter(r=>r.coverageDays!==null&&r.coverageDays<overviewSettings.coverageDays).length,'records');
  if(t==='catalog')cards+=kpi('品牌数',new Set(filtered.map(r=>r.brand).filter(Boolean)).size,'records')+kpi('品类数',new Set(filtered.map(r=>r.category).filter(Boolean)).size,'records')+kpi('有促销价格 SKU',filtered.filter(r=>r.salePrice!==null).length,'records')+kpi('缺少 EAN 的 SKU',filtered.filter(r=>!r.ean).length,'records');
  if(t==='marketplace')cards+=kpi('有上架错误 SKU',filtered.filter(r=>r.errorCount>0).length,'records')+kpi('缺少 MOIN 的 SKU',filtered.filter(r=>!r.moin).length,'records');
  if(t==='returns')cards+=kpi('涉及订单数',totals.orderCount,'orderCount')+kpi('已匹配 SKU 数',totals.skuCount,'skuCount')+kpi('未关联 SKU 的记录',filtered.filter(r=>!r.sku).length,'records');
  if(t==='shipments'||t==='returnShipments')cards+=kpi('承运商数',new Set(filtered.map(r=>r.carrier).filter(Boolean)).size,'records')+kpi('缺少物流状态包裹',filtered.filter(r=>!r.status).length,'records')+kpi('7 天以上未更新记录',filtered.filter(r=>r.ageDays>=7).length,'records');
  if(t==='reductions')cards+=kpi('涉及订单数',totals.orderCount,'orderCount')+kpi('已关联收据记录',filtered.filter(r=>r.receiptNumber).length,'records');
  if(t==='delivery')cards+=kpi('涉及 SKU 数',totals.skuCount,'skuCount')+kpi('配送模板数',new Set(filtered.map(r=>r.shippingProfileId).filter(Boolean)).size,'records')+kpi('未分配模板 SKU',filtered.filter(r=>!r.shippingProfileId).length,'records');
  if(t==='warehouses')cards+=kpi('覆盖国家数',new Set(filtered.map(r=>r.country).filter(Boolean)).size,'records');
  if(t==='shippingProfiles')cards+=kpi('配送类型数',new Set(filtered.map(r=>r.deliveryType).filter(Boolean)).size,'records')+kpi('缺少工作日配置模板',filtered.filter(r=>!r.workingDays).length,'records');
  if(t==='warehouseWrite')cards+=kpi('已授权能力',filtered.filter(r=>String(r.enabled)==='true').length,'records');
  $('analysis-kpis').innerHTML=hasSnapshot?cards:'<p class="empty-note">尚无完整数据，指标暂不计算。请等待同步，或点击“重新同步当前数据”重试。</p>';
  const extra=['campaign','keyword','product'].includes(t)?[...RATIOS,'skuCount','campaignCount','targetBid','cpcRange','keywordBid']:t==='orders'?['orderCount','skuCount','averageItem']:t==='inventory'?['dailyDemand','coverageDays']:[];
  allColumns=[...new Set(groupDims.length?['name',...groupDims,'records',...metrics,...extra]:[...(DETAILS[t]||[]),...sourceFields(t),...(t==='catalog'?['promotionBand']:[]),...(t==='shipments'||t==='returnShipments'?['ageDays','ageBand']:[])])].map(key=>({key,label:LABELS[key]||key}));
  $('columns').innerHTML=allColumns.map(c=>`<label><input type="checkbox" data-column="${c.key}" ${cfg.hidden.includes(c.key)?'':'checked'}>${esc(c.label)}</label>`).join('');
  $('columns').querySelectorAll('input').forEach(i=>i.onchange=()=>{if(!i.checked&&allColumns.filter(c=>!cfg.hidden.includes(c.key)).length<=1){i.checked=true;return;}cfg.hidden=i.checked?cfg.hidden.filter(k=>k!==i.dataset.column):[...cfg.hidden,i.dataset.column];renderTable();});
  $('table-caption').textContent=hasSnapshot?`所有筛选后 ${filtered.length.toLocaleString()} 行明细，${grouped.length.toLocaleString()} 行分析结果。表头下的汇总覆盖全部结果；卡片、图表、交叉表与导出同步联动。CSV 包含全部结果、全部字段。${currencies.size>1?'混合币种按币种拆分，汇总金额不混加。':''}`:'尚无完整数据；不会把未加载状态统计为 0。';
  $('download').disabled=!hasSnapshot;$('download-matrix').disabled=!hasSnapshot;
  renderTable();renderCharts();renderMatrix();
  if(t==='product')ensureCpc(currentRows.map(r=>r.sku)).then(({added})=>{if(added>0&&sourceType==='product')buildAnalysis();});
  const snapshot=jobs.get(cacheKey(t))?.snapshot;
  globalThis.OttoBasicInfo.render({type:t,label:SOURCE[t],rows:currentRows,filtered,columns:basicColumns(t),range:range(),source:snapshot?.source||'OTTO Market API',basis:snapshot?.basis||'',updatedAt:snapshot?.updatedAt,complete:hasSnapshot,upgrading:t==='orders'&&hasSnapshot&&(snapshot.schemaVersion||1)<3,format:basicFormat,toast,syncError:jobs.get(cacheKey(t))?.clientError||(jobs.get(cacheKey(t))?.job?.status==='error'?jobs.get(cacheKey(t)).job.message:''),filterDescription:describeFilters(cfg)});
  $('methodology').textContent=`当前来源：${jobs.get(cacheKey(t))?.snapshot?.source||SOURCE[t]}。${jobs.get(cacheKey(t))?.snapshot?.basis||''}。${['campaign','keyword','product'].includes(t)?'广告花费、归因销售额及品牌归因金额已由 API 欧分 ÷ 100 换算为 EUR；CPC 按欧元花费 ÷ 点击重算。店铺出价、活动预算来自广告配置（target/keyword bid，欧分 ÷100）；建议出价区间仅 OTTO 按 SKU 提供，活动与关键词层级官方不提供建议出价，关键词出价列为店铺自设出价。':''}当前属性来自产品资料的精确 SKU 关联，未匹配显示未提供。各日/各 SKU 去重订单数不可直接相加。`;
  globalThis.OttoLayout?.refresh();
 }
 function renderTable(){
  const cfg=stateOf(sourceType),total=grouped.length,size=$('page-size').value==='all'?Math.max(1,total):+$('page-size').value,max=Math.max(1,Math.ceil(total/size));pageIndex=Math.max(1,Math.min(max,pageIndex));selectedColumns=allColumns.filter(c=>!cfg.hidden.includes(c.key));
  const summary=hasSnapshot?'<tr class="summary-row">'+selectedColumns.map((c,i)=>{const v=summaryTotals[c.key],value=c.key==='name'?'全部筛选结果':format(v,c.key);return `<td data-summary="${c.key}" title="全部筛选结果汇总；去重计数及比率重新计算">${i===0?'<strong>汇总</strong> ':''}${esc(value)}</td>`;}).join('')+'</tr>':'';
  const start=(pageIndex-1)*size;
  $('analysis-table').innerHTML='<thead><tr>'+selectedColumns.map(c=>sortHead(c.key,c.label,cfg.sort,'data-sort')).join('')+'</tr>'+summary+'</thead><tbody>'+grouped.slice(start,start+size).map((row,i)=>`<tr class="drill-row" data-g="${start+i}">`+selectedColumns.map(c=>`<td title="${esc(format(row[c.key],c.key))}">${esc(format(row[c.key],c.key))}</td>`).join('')+'</tr>').join('')+(!total?`<tr><td colspan="${selectedColumns.length}" class="empty-note">${hasSnapshot?'完整数据中没有符合当前条件的记录；可清空条件或调整日期。':'尚无完整数据，请等待同步结果。'}</td></tr>`:'')+'</tbody>';
  $('analysis-table').querySelectorAll('[data-sort]').forEach(b=>b.onclick=()=>{cfg.sort={key:b.dataset.sort,direction:cfg.sort.key===b.dataset.sort&&cfg.sort.direction==='desc'?'asc':'desc'};pageIndex=1;renderAnalysis();});
  $('analysis-table').querySelectorAll('.drill-row').forEach(tr=>tr.onclick=()=>drillDown(grouped[+tr.dataset.g]));
  $('table-count').textContent=`第 ${pageIndex} / ${max} 页 · 共 ${total.toLocaleString()} 行`;$('prev-page').disabled=pageIndex<=1;$('next-page').disabled=pageIndex>=max;
 }
 function sortHead(key,label,sort,attr){const active=sort.key===key;const arrow=active?(sort.direction==='asc'?'↑':'↓'):'↕';return `<th aria-sort="${active?(sort.direction==='asc'?'ascending':'descending'):'none'}"><button type="button" ${attr}="${esc(key)}" aria-label="${esc(label)}，点击${active&&sort.direction==='desc'?'升序':'降序'}排列">${esc(label)} <span class="sort-arrow${active?' active':''}" aria-hidden="true">${arrow}</span></button></th>`;}
 function bars(target,rows,key,onSelect){
  const box=typeof target==='string'?$(target):target,valid=rows.filter(r=>typeof r[key]==='number'&&Number.isFinite(r[key])),max=valid.reduce((n,r)=>Math.max(n,Math.abs(r[key])),1);
  box.replaceChildren();box.dataset.total=String(rows.length);box.dataset.valid=String(valid.length);
  if(!hasSnapshot){box.innerHTML='<p class="empty-note">尚无完整数据，暂不生成分析。</p>';return;}
  if(!valid.length){box.innerHTML='<p class="empty-note">没有符合条件的记录，或该指标未提供；缺失值不按零统计。</p>';return;}
  const note=document.createElement('p');note.className='help';note.textContent=`共 ${rows.length.toLocaleString()} 项 · 有效指标 ${valid.length.toLocaleString()} 项 · 滚动查看全部${onSelect?' · 点击条目联动筛选':''}`;box.append(note);
  const viewport=document.createElement('div');viewport.className='bar-viewport';viewport.tabIndex=0;viewport.setAttribute('aria-label','完整排行，滚动查看所有条目');viewport.style.height=Math.min(340,valid.length*40)+'px';
  const track=document.createElement('div');track.className='bar-track';track.style.height=valid.length*40+'px';viewport.append(track);box.append(viewport);
  const tip=document.createElement('div');tip.className='bar-tip';tip.hidden=true;viewport.append(tip);
  function paint(){const first=Math.max(0,Math.floor(viewport.scrollTop/40)-3),last=Math.min(valid.length,first+Math.ceil((viewport.clientHeight||340)/40)+7);track.innerHTML=valid.slice(first,last).map((r,i)=>`<${onSelect?'button type="button"':'div'} class="bar-row${onSelect?' actionable':''}" data-bar="${first+i}" style="top:${(first+i)*40}px" title="${esc((r.name||r.sku||r.id||'明细 '+(first+i+1))+' · '+format(r[key],key))}"><span>${esc(r.name||r.sku||r.id||'明细 '+(first+i+1))}</span><div><i style="width:${Math.abs(r[key])/max*100}%;${r[key]<0?'background:#cc8998':''}"></i></div><b>${esc(format(r[key],key))}</b></${onSelect?'button':'div'}>`).join('');if(onSelect)track.querySelectorAll('[data-bar]').forEach(b=>b.onclick=()=>onSelect(valid[+b.dataset.bar]));}
  function showTip(e){const rowEl=e.target.closest('[data-bar]');const r=rowEl?valid[+rowEl.dataset.bar]:null;if(!r){tip.hidden=true;return;}tip.textContent=(r.name||r.sku||r.id||'明细')+' · '+format(r[key],key);tip.hidden=false;const b=viewport.getBoundingClientRect();tip.style.left=Math.min(b.width-tip.offsetWidth-8,e.clientX-b.left+12)+'px';tip.style.top=Math.max(4,e.clientY-b.top+10)+'px';}
  viewport.onmousemove=showTip;viewport.onmouseleave=()=>tip.hidden=true;
  viewport.onscroll=paint;paint();
 }
 function lineChart(target,rows,key){
  const box=typeof target==='string'?$(target):target;
  const valid=rows.filter(r=>typeof r[key]==='number'&&Number.isFinite(r[key]));
  box.replaceChildren();box.dataset.total=String(rows.length);box.dataset.valid=String(valid.length);
  if(!hasSnapshot){box.innerHTML='<p class="empty-note">尚无完整数据，暂不生成分析。</p>';return;}
  if(!valid.length){box.innerHTML='<p class="empty-note">没有符合条件的记录，或该指标未提供；缺失值不按零统计。</p>';return;}
  const W=600,H=280,ml=54,mr=16,mt=16,mb=30,iw=W-ml-mr,ih=H-mt-mb;
  const vals=valid.map(r=>r[key]);let max=Math.max(...vals),min=Math.min(...vals);
  if(min>0)min=0;if(max===min)max=min+1;
  const x=i=>ml+(valid.length===1?iw/2:i*(iw/(valid.length-1)));
  const y=v=>mt+ih*(1-(v-min)/(max-min));
  const note=document.createElement('p');note.className='help';note.textContent=`共 ${rows.length.toLocaleString()} 项 · 有效指标 ${valid.length.toLocaleString()} 项`;box.append(note);
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox',`0 0 ${W} ${H}`);svg.setAttribute('width','100%');svg.setAttribute('class','trend-line-svg');
  const ticks=4;let grid='';
  for(let i=0;i<=ticks;i++){const v=min+(max-min)*i/ticks,yy=y(v);grid+=`<line x1="${ml}" y1="${yy}" x2="${W-mr}" y2="${yy}" class="tl-grid"/><text x="${ml-8}" y="${yy+4}" class="tl-axis" text-anchor="end">${esc(format(v,key))}</text>`;}
  const pts=valid.map((r,i)=>`${x(i)},${y(r[key])}`).join(' ');
  const area=`M${ml},${mt+ih} ${valid.map((r,i)=>`L${x(i)},${y(r[key])}`).join(' ')} L${x(valid.length-1)},${mt+ih} Z`;
  const step=Math.max(1,Math.ceil(valid.length/10));
  const labels=valid.map((r,i)=>i%step===0?`<text x="${x(i)}" y="${H-8}" class="tl-axis tl-x" text-anchor="middle">${esc(String(r.name||'').slice(5,10))}</text>`:'').join('');
  const dots=valid.map((r,i)=>`<circle cx="${x(i)}" cy="${y(r[key])}" r="4" class="tl-dot" data-i="${i}"></circle>`).join('');
  svg.innerHTML=grid+`<path d="${area}" class="tl-area"/><polyline points="${pts}" class="tl-line"/>${labels}${dots}`;
  box.append(svg);
  const tip=document.createElement('div');tip.className='tl-tip';tip.hidden=true;box.append(tip);
  const PRIOR={campaign:['views','clicks','cost','sales','orderedSkus','ctr','cpc','roas','acos'],keyword:['views','clicks','cost','sales','orderedSkus','ctr','cpc','roas','acos'],product:['views','clicks','cost','sales','brandSales','orderedSkus','ctr','cpc','roas','acos'],orders:['quantity','orderCount','sales','grossSales','discount','averageItem'],inventory:['quantity','demandQuantity','coverageDays']};
  function tipRows(r){
    const pri=PRIOR[sourceType]||(METRICS[sourceType]||[]);
    const skip=['records','orderCount','skuCount','campaignCount','costShare','salesShare','periodDays','currency'];
    const keys=[...new Set([key,...pri,...Object.keys(r).filter(k=>typeof r[k]==='number'&&Number.isFinite(r[k]))])];
    return keys.filter(k=>!skip.includes(k)&&typeof r[k]==='number'&&Number.isFinite(r[k])).map(k=>({k,label:LABELS[k]||k,value:format(r[k],k)}));
  }
  function showTip(r,i,e){
    tip.innerHTML=`<div class="tl-tip-title">${esc(r.name||'明细')}</div>`+tipRows(r).map(m=>`<div class="tl-tip-row${m.k===key?' active':''}"><span>${esc(m.label)}</span><b>${esc(m.value)}</b></div>`).join('');
    tip.hidden=false;
    svg.querySelectorAll('.tl-dot').forEach((c,ci)=>c.classList.toggle('active',ci===i));
    const b=box.getBoundingClientRect();
    tip.style.left=Math.min(b.width-tip.offsetWidth-8,Math.max(4,e.clientX-b.left+12))+'px';
    tip.style.top=Math.max(4,e.clientY-b.top+10)+'px';
  }
  svg.onmousemove=e=>{
    const rect=svg.getBoundingClientRect();
    const vx=(e.clientX-rect.left)/rect.width*W;
    let best=0,bd=1e9;
    valid.forEach((r,i)=>{const d=Math.abs(x(i)-vx);if(d<bd){bd=d;best=i;}});
    showTip(valid[best],best,e);
  };
  svg.onmouseleave=()=>{tip.hidden=true;svg.querySelectorAll('.tl-dot').forEach(c=>c.classList.remove('active'));};
 }
 function chartGroups(rows,dims,metric){
  const money=['sales','amount','netAmount','grossAmount','taxAmount','discount','grossSales','averageItem'];
  if(money.includes(metric)&&new Set(rows.map(r=>r.currency||'未提供')).size>1&&rows.some(r=>r.currency)&&!dims.includes('currency'))dims=[...dims,'currency'];
  return C.aggregate(rows,dims,[...new Set([...(METRICS[sourceType]||[]),metric])]);
 }
 function renderCharts(){
  const metric=$('chart-metric').value,period=$('trend-period').value,t=sourceType;
  bars('ranking-chart',C.sortRows(grouped,metric),metric,drillDown);
  $('ranking-title').textContent='当前组合完整排行 · '+(LABELS[metric]||metric);
  const hasDate=currentRows.some(r=>r.date);$('trend-card').hidden=!hasDate;$('trend-period').hidden=!hasDate;
  const rows=filtered.filter(r=>r[period]);lineChart('trend-chart',chartGroups(rows,[period],metric).sort((a,b)=>a.name.localeCompare(b.name)),metric);
  const specs={
   campaign:[['花费分布与无归因销售诊断','performanceBand','cost'],['活动类型的归因销售','campaignType','sales'],['活动状态与预算使用','campaignStatus','cost']],
   keyword:[['搜索词投放表现诊断','performanceBand','cost'],['匹配方式花费分布','matchType','cost'],['自动 / 手动活动归因销售','campaignType','sales']],
   product:[['SKU 广告花费表现诊断','performanceBand','cost'],['品类广告归因销售','category','sales'],['品牌广告投入','brand','cost']],
   orders:[['订单履约状态 · 商品件数','status','quantity'],['从可发货到发货的处理时长','dispatchBand','quantity'],['取消原因 · 商品件记录','cancelReason','records'],['促销活动参与分布','dealName','records'],['配送方式结构','deliveryType','quantity']],
   receipts:[['采购 / 退款 / 部分退款金额','type','amount'],['支付方式金额分布','paymentMethod','amount'],['退款类型 · 收据数量','refundType','records']],
   catalog:[['产品品类结构','category','records'],['产品品牌结构','brand','records'],['商品促销价格配置','promotionBand','records']],
   marketplace:[['上架状态结构','status','records'],['上架错误排查','errorCode','records']],
   inventory:[['可售库存分层 · SKU 数','stockBand','records'],['预计库存覆盖天数 · SKU 数','coverageBand','records'],['品类可售库存数量','category','quantity']],
   delivery:[['配送模板覆盖 · SKU 数','shippingProfileId','records'],['SKU 处理时间配置','processingTime','records']],
   shipments:[['承运商发货包裹数','carrier','records'],['发货物流状态分布','status','records'],['物流更新时效（非逾期判定）','ageBand','records']],
   returnShipments:[['退件承运商包裹数','carrier','records'],['退件物流状态','status','records'],['退件物流更新时效','ageBand','records']],
   returns:[['退货处理状态','status','records'],['退货原因分析','reason','records'],['退货商品成色','condition','records']],
   reductions:[['售后减价处理状态 · 金额','status','amount'],['售后减价品类分布','category','amount'],['售后减价品牌分布','brand','amount'],['减价金额 Top SKU','sku','amount']],
   warehouses:[['退货仓库国家覆盖','country','records'],['退货仓库类型','warehouseType','records'],['承运商配置覆盖','carriers','records']],
   warehouseWrite:[['写入能力的授权结果','enabled','records'],['授权范围覆盖','scope','records']],
   shippingProfiles:[['配送方式配置','deliveryType','records'],['模板默认处理时间','processingTime','records'],['工作日配置分布','workingDays','records']],
  }[t]||[];
  $('business-cards').innerHTML=specs.map(([title,,key],i)=>`<article class="analysis-card"><h3>${esc(title)}</h3><p class="help">${esc(LABELS[key]||key)} · 当前筛选结果</p><div id="business-chart-${i}"></div></article>`).join('');
  specs.forEach(([,dim,key],i)=>bars('business-chart-'+i,C.sortRows(chartGroups(filtered,[dim],key),key),key,r=>{stateOf(t).filters[dim]=[r[dim]];if(r.currency&&dim!=='currency')stateOf(t).filters.currency=[r.currency];pageIndex=1;matrixPage=1;buildAnalysis();}));
  if(t==='orders')renderDealCompare();
  if(current==='coupon')renderCoupon();
  globalThis.OttoLayout?.refresh();
 }
 function renderDealCompare(){
  const box=$('business-cards');if(!box)return;
  const card=document.createElement('article');card.className='analysis-card deal-compare-card';
  const groups=[['促销订单（有 Deal）',filtered.filter(r=>r.dealId||r.dealName)],['非促销订单',filtered.filter(r=>!r.dealId&&!r.dealName)]];
  const mixed=new Set(filtered.map(r=>r.currency||'未提供')).size>1;
  const totalQty=C.sum(filtered,'quantity'),totalSales=mixed?null:C.sum(filtered,'sales');
  const stat=list=>{const qty=C.sum(list,'quantity'),returned=list.filter(r=>r.returnedAt).length,cancelled=list.filter(r=>r.cancelledAt||['CANCELLED_BY_PARTNER','CANCELLED_BY_MARKETPLACE'].includes(r.status)).length,sales=mixed?null:C.sum(list,'sales');return {qty,orders:new Set(list.map(r=>r.orderId).filter(Boolean)).size,sales,returned,cancelled,accepted:list.filter(r=>r.returnAcceptedByMarketplace===true).length,returnRate:C.ratio(returned,qty),cancelRate:C.ratio(cancelled,qty),qtyShare:C.ratio(qty,totalQty),salesShare:mixed?null:C.ratio(sales,totalSales)};};
  let body;
  if(!hasSnapshot)body='<p class="empty-note">尚无完整数据，暂不生成分析。</p>';
  else if(!filtered.length)body='<p class="empty-note">当前筛选没有订单商品行；可清空条件或调整日期。</p>';
  else body='<div class="table-scroll"><table><thead><tr>'+['分组','商品件数','件数占比','去重订单数','商品金额（EUR）','金额占比','退货件数','退货率','取消率','平台接受退货'].map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+
   groups.map(([name,list])=>{const s=stat(list);return '<tr><td>'+name+'</td><td>'+esc(format(s.qty,'quantity'))+'</td><td>'+esc(format(s.qtyShare,'costShare'))+'</td><td>'+s.orders+'</td><td>'+esc(mixed?'多币种不混加':format(s.sales,'sales'))+'</td><td>'+esc(mixed?'—':format(s.salesShare,'costShare'))+'</td><td>'+s.returned+'</td><td>'+esc(format(s.returnRate,'costShare'))+'</td><td>'+esc(format(s.cancelRate,'costShare'))+'</td><td>'+s.accepted+'</td></tr>';}).join('')+'</tbody></table></div>';
  card.innerHTML='<h3>促销 vs 非促销 · 销量与退货对比</h3><p class="help">按订单商品行是否带 Deal（促销活动）分组，随当前筛选与日期区间变化。退货以商品行 returnedAt、取消以 cancelledAt / 取消状态为准，属于订单当前状态的快照口径，与退货页按事件日期统计不同；比率为本组重算，金额不跨币种相加。</p>'+body;
  box.prepend(card);
 }
 function renderCoupon(){
  const box=$('business-cards');if(!box)return;
  const rows=filtered,mixed=new Set(rows.map(r=>r.currency||'未提供')).size>1;
  const card=document.createElement('article');card.className='analysis-card coupon-card';
  const promo=rows.filter(r=>Number(r.discount)>0||(Number(r.grossSales)>0&&Number(r.sales)<Number(r.grossSales)));
  const gross=C.sum(rows,'grossSales'),disc=C.sum(rows,'discount'),sales=C.sum(rows,'sales'),qty=C.sum(rows,'quantity');
  let body;
  if(!hasSnapshot)body='<p class="empty-note">尚无完整数据，暂不生成 Coupon / 优惠分析。请等待订单同步。</p>';
  else if(!rows.length)body='<p class="empty-note">当前筛选没有订单商品行；可清空条件或调整日期。</p>';
  else{
   const rate=gross>0?disc/gross:null,avg=qty>0?sales/qty:null;
   const kpis=`<div class="analysis-kpis">`+kpi('优惠商品件数',C.sum(promo,'quantity'),'quantity')+kpi('优惠订单行',promo.length,'records')+kpi('折扣总额（'+(mixed?'多币种不混加':[...new Set(rows.map(r=>r.currency||'EUR'))][0]||'EUR')+'）',mixed?null:disc,'discount')+kpi('平均折扣率',mixed?null:rate,'costShare')+kpi('券后均价（每件）',mixed?null:avg,'averageItem')+`</div>`;
   const dates=[...new Set(rows.map(r=>r.date).filter(Boolean))].sort();
   const skuMap=new Map();rows.forEach(r=>{if(r.sku)skuMap.set(r.sku,r.title||r.sku);});
   const cell=new Map();rows.forEach(r=>{const k=r.sku+'|'+r.date;const v=cell.get(k)||{sales:0,qty:0,disc:0};v.sales+=Number(r.sales)||0;v.qty+=Number(r.quantity)||0;v.disc+=Number(r.discount)||0;cell.set(k,v);});
   const skus=[...skuMap.keys()].sort();
   const matrix=`<div class="table-scroll matrix-scroll" tabindex="0"><table><thead><tr><th>SKU / 名称</th>${dates.map(d=>`<th>${esc(d.slice(5))}</th>`).join('')}</tr></thead><tbody>`+skus.map(sku=>{
     const cells=dates.map(d=>{const v=cell.get(sku+'|'+d);if(!v||!v.qty)return '<td>—</td>';const price=v.sales/v.qty;return `<td title="实付均价 €${format(price,'sales')} · 折扣 €${format(v.disc,'discount')}">${esc(format(price,'sales'))}</td>`;}).join('');
     return `<tr><td title="${esc(sku)}">${esc(skuMap.get(sku)||sku)}</td>${cells}</tr>`;}).join('')+`</tbody></table></div><p class="help">矩阵为各 SKU 当日券后实付均价（订单商品口径，quantity=1 时即单笔实付）；悬停单元格查看当日折扣额。</p>`;
   const skuGroups=C.aggregate(rows.filter(r=>r.sku),['sku'],['sales','grossSales','discount','quantity']);
   const top=C.sortRows(skuGroups.filter(g=>Number(g.discount)>0),'discount','desc').slice(0,10);
   const topList=`<div class="coupon-top"><p class="help">折扣额 Top SKU（按当前筛选）</p><div class="table-scroll"><table><thead><tr><th>SKU</th><th>件数</th><th>折扣额</th><th>原价合计</th><th>实付合计</th><th>折扣率</th></tr></thead><tbody>`+top.map(g=>`<tr><td title="${esc(g.sku)}">${esc(skuMap.get(g.sku)||g.sku)}</td><td>${esc(format(g.quantity,'quantity'))}</td><td>${esc(format(g.discount,'discount'))}</td><td>${esc(mixed?'—':format(g.grossSales,'grossSales'))}</td><td>${esc(mixed?'—':format(g.sales,'sales'))}</td><td>${esc(mixed?'—':format(g.grossSales>0?g.discount/g.grossSales:null,'costShare'))}</td></tr>`).join('')+`</tbody></table></div></div>`;
   body=kpis+matrix+topList;
  }
  card.innerHTML='<h3>Coupon / 优惠分析（近似口径）</h3><p class="help">基于订单商品原价 grossSales、实付 sales 与折扣 discount 估算券后价和优惠力度；<strong>读不到后台 coupon 面额</strong>，折扣额来自订单商品折扣，不等同于优惠券面值。多币种按币种拆分，金额不混加。</p>'+body;
  box.prepend(card);
 }
 async function ensureCpc(skus){
  const missing=[...new Set(skus.filter(s=>s&&!adsCfg.cpc.has(s)))];
  if(!missing.length)return {added:0};
  try{
    const res=await request('/api/otto/analysis',{type:'cpc',skus:missing.slice(0,25)});
    let added=0;
    for(const r of res.rows||[]){
      if(r.status==='ok'){adsCfg.cpc.set(r.sku,{lowerBound:r.lowerBound,recommendation:r.recommendation,upperBound:r.upperBound});added++;}
    }
    return {added};
  }catch(_){return {added:0};}
 }
 function renderMatrix(){
  const dims=stateOf(sourceType).dims.filter(k=>!TIME.includes(k)),metric=$('matrix-metric').value,period=$('matrix-period').value,rows=filtered.filter(r=>r[period]);
  if(['amount','sales','netAmount','grossAmount','taxAmount','discount','grossSales','averageItem'].includes(metric)&&new Set(rows.map(r=>r.currency||'未提供')).size>1&&rows.some(r=>r.currency)&&!dims.includes('currency'))dims.push('currency');
  matrixData=C.matrix(rows,dims,metric,period,METRICS[sourceType]||[]);matrixData.rows=C.sortRows(matrixData.rows,matrixSort.key,matrixSort.direction);const columns=['name',...matrixData.dates],size=$('matrix-size').value==='all'?Math.max(1,matrixData.rows.length):+$('matrix-size').value,max=Math.max(1,Math.ceil(matrixData.rows.length/size));matrixPage=Math.min(max,Math.max(1,matrixPage));const shown=matrixData.rows.slice((matrixPage-1)*size,matrixPage*size);
  const summary=new Map(chartGroups(rows,[period],metric).map(r=>[r[period],r[metric]])),mixedMoney=new Set(rows.map(r=>r.currency||'未提供')).size>1&&['amount','sales','netAmount','grossAmount','taxAmount','discount','grossSales','averageItem'].includes(metric);
  $('matrix-table').innerHTML='<thead><tr>'+columns.map(k=>sortHead(k,k==='name'?'组合维度':k,matrixSort,'data-matrix-sort')).join('')+'</tr>'+(hasSnapshot?'<tr class="summary-row">'+columns.map(k=>'<td>'+esc(k==='name'?'全部筛选结果汇总':format(mixedMoney?null:summary.get(k),metric))+'</td>').join('')+'</tr>':'')+'</thead><tbody>'+shown.map(r=>'<tr>'+columns.map(k=>'<td>'+esc(k==='name'?r[k]:format(r[k],metric))+'</td>').join('')+'</tr>').join('')+'</tbody>';
  $('matrix-table').querySelectorAll('[data-matrix-sort]').forEach(b=>b.onclick=()=>{matrixSort={key:b.dataset.matrixSort,direction:matrixSort.key===b.dataset.matrixSort&&matrixSort.direction==='desc'?'asc':'desc'};matrixPage=1;renderMatrix();});
  $('matrix-caption').textContent=`共 ${matrixData.rows.length.toLocaleString()} 个组合、${matrixData.dates.length} 个日期列。所有组合均可翻页查看或导出。`;$('matrix-count').textContent=`第 ${matrixPage} / ${max} 页`;$('matrix-prev').disabled=matrixPage<=1;$('matrix-next').disabled=matrixPage>=max;
 }
 const OVERVIEW_STORE='icemen.otto.overview.settings.v1';
 let overviewSettings;try{overviewSettings=globalThis.OttoOverview.settings(JSON.parse(localStorage.getItem(OVERVIEW_STORE)||'{}'));}catch{overviewSettings=globalThis.OttoOverview.settings();}
 const THRESHOLD_FIELDS=[['acos','ACOS 参考线（%）',1000],['minCost','零归因销售花费线（EUR）',1000000],['coverageDays','可售天数警戒线（天）',365],['stockLow','低库存上限（件）',100000],['stockMid','中库存上限（件）',100000],['stockHours','库存快照时效（小时）',720]];
 function persistThresholds(next){overviewSettings=globalThis.OttoOverview.settings(next);try{localStorage.setItem(OVERVIEW_STORE,JSON.stringify(overviewSettings));}catch{};}
 function renderThresholdFields(){if(!$('threshold-fields'))return;$('threshold-fields').innerHTML=THRESHOLD_FIELDS.map(([key,label,max])=>'<label>'+label+'<input name="'+key+'" type="number" min="0.01" max="'+max+'" step="any" required value="'+overviewSettings[key]+'"></label>').join('');}
 function currentThresholdValues(){return Object.fromEntries([...$('threshold-fields').querySelectorAll('input')].map(i=>[i.name,Number(i.value)]));}
 function refreshAfterThreshold(){if(current==='overview'||current==='sync')renderOverview();else buildAnalysis();}
 function initThresholdDialog(){$('open-threshold').onclick=()=>{renderThresholdFields();$('threshold-dialog').showModal();};$('threshold-close').onclick=()=>$('threshold-dialog').close();$('threshold-reset').onclick=()=>{renderThresholdFields();[...$('threshold-fields').querySelectorAll('input')].forEach((i,idx)=>{i.value=globalThis.OttoOverview.defaults[THRESHOLD_FIELDS[idx][0]];});};$('threshold-save').onclick=()=>{persistThresholds(currentThresholdValues());$('threshold-dialog').close();toast('判断标准已保存，分析已按新标准更新。');refreshAfterThreshold();};}
 function renderOverview(){
  const sources=Object.fromEntries(['campaign','orders','inventory'].map(t=>{const data=jobs.get(cacheKey(t));return [t,data?.snapshot?{...data,snapshot:{...data.snapshot,rows:joined(t)}}:data];}));
  const insights=globalThis.OttoOverview.analyze(sources,range(),overviewSettings),valid=t=>insights.meta.find(m=>m.type===t)?.available;
  const a=valid('campaign')?C.aggregate(sources.campaign.snapshot.rows,[],AD)[0]:null,o=insights.orderSummary,i=valid('inventory')?sources.inventory.snapshot.rows:null;
  /* ===== v2 新增分析板块：销售结构 / 广告效率 / 售后概览 ===== */
  const snapRow=t=>{const d=jobs.get(cacheKey(t));return d?.snapshot?.complete===true?joined(t):null;};
  const inRange=r=>!r.date||(r.date>=range().from&&r.date<=range().to);
  const v2Orders=(snapRow('orders')||[]).filter(inRange).filter(r=>!['CANCELLED_BY_PARTNER','CANCELLED_BY_MARKETPLACE'].includes(r.status));
  const v2Camps=(snapRow('campaign')||[]).filter(inRange);
  const v2Returns=snapRow('returns')||[];
  const v2Reducts=snapRow('reductions')||[];
  const grp=(rows,dims,metrics)=>C.aggregate(rows,dims,metrics);
  const topBy=(rows,metric,n=5)=>C.sortRows((rows||[]).filter(r=>Number.isFinite(r[metric])),metric,'desc').slice(0,n);
  const catSales=grp(v2Orders,['category'],['sales','quantity']);
  const brandSales=grp(v2Orders,['brand'],['sales','quantity']);
  const skuSales=grp(v2Orders,['sku','title'],['sales','quantity']);
  const campGroups=grp(v2Camps,['campaignName'],['cost','sales','acos','roas']);
  const campTop=topBy(campGroups,'cost',5);
  const retStatus=grp(v2Returns,['status'],[]);
  const retReason=topBy(grp(v2Returns,['reason'],[]),'records',5);
  const reductCurr=new Set(v2Reducts.map(r=>r.currency||'未提供'));
  const reductTotal=grp(v2Reducts,[],['amount'])[0]||{amount:null};
  const v2Max=arr=>Math.max(1,...arr.map(r=>Number.isFinite(r.sales)?r.sales:r.cost||0));
  const v2Bar=(row,labelKey,metric,key,max)=>{const label=esc(row[labelKey]||row.name||'未提供');const val=row[metric];const w=Number.isFinite(val)&&max>0?Math.max(2,Math.abs(val)/max*100):0;return `<div class="v2-bar"><span title="${label}">${label}</span><b>${esc(format(val,key))}</b><div class="v2-track"><i style="width:${w}%"></i></div></div>`;};
  const v2Empty='<p class="v2-note">该来源尚未同步到当前区间，完成同步后自动展示。</p>';
  const v2SalesPanel=`<div class="v2-panel"><div class="v2-panel-heading"><h3>销售结构与集中度</h3><span>订单商品口径 · 按当前日期区间 · 金额与件数随筛选变化</span></div><div class="v2-grid">`+
   `<article class="analysis-card"><p class="v2-sub">品类销售 Top 5</p>${catSales.length?topBy(catSales,'sales',5).map(r=>v2Bar(r,'category','sales','sales',v2Max(catSales))).join(''):v2Empty}<p class="v2-note">共 ${catSales.length} 个品类；集中度可在分析明细按品类分组核对。</p></article>`+
   `<article class="analysis-card"><p class="v2-sub">品牌销售 Top 5</p>${brandSales.length?topBy(brandSales,'sales',5).map(r=>v2Bar(r,'brand','sales','sales',v2Max(brandSales))).join(''):v2Empty}<p class="v2-note">品牌为当前产品资料属性，不能重建历史品牌。</p></article>`+
   `<article class="analysis-card"><p class="v2-sub">Top SKU 销售</p>${skuSales.length?topBy(skuSales,'sales',5).map(r=>v2Bar(r,'title','sales','sales',v2Max(skuSales))).join(''):v2Empty}<p class="v2-note">SKU：${skuSales.length} 个有下单；标题缺失时以 SKU 编号显示。</p></article>`+
  `</div></div>`;
  const campBar=r=>{const label=esc(r.campaignName||r.name||'未提供');const zero=r.cost>0&&r.sales===0;const w=Math.max(2,Math.abs(r.cost)/Math.max(1,...campTop.map(x=>x.cost||0))*100);return `<div class="v2-bar"><span title="${label}">${label}</span><b>${zero?'⚠ 零销售 €':''}${esc(format(r.cost,'cost'))}</b><div class="v2-track"><i style="width:${w}%"></i></div></div>`;};
  const reductAmount=reductCurr.size>1?null:reductTotal.amount;
  const v2AdsPanel=`<div class="v2-panel"><div class="v2-panel-heading"><h3>广告效率与售后概览</h3><span>广告为归因口径；退货 / 减价按记录事件日期，不与订单金额相加</span></div><div class="v2-grid">`+
   `<article class="analysis-card"><p class="v2-sub">广告花费 Top 活动</p>${campTop.length?campTop.map(campBar).join(''):v2Empty}<p class="v2-note">零销售指区间内归因销售额为 0，不等同于零实际订单；ACOS、ROAS 见广告明细。</p></article>`+
   `<article class="analysis-card"><p class="v2-sub">退货状态与原因</p>${retStatus.length?'<div class="v2-mini">'+retStatus.map(r=>`<span class="v2-pill">${esc(r.status||r.name)}<b>${r.records}</b></span>`).join('')+'</div>':v2Empty}${retReason.length?'<div class="v2-list" style="margin-top:12px">'+retReason.map(r=>v2Bar(r,'reason','records','records',Math.max(1,...retReason.map(x=>x.records||0)))).join('')+'</div>':''}<p class="v2-note">退件送达不等于商家验收或退款完成。</p></article>`+
   `<article class="analysis-card"><p class="v2-sub">售后减价概览</p><div class="analysis-kpis">${kpi('减价笔数',v2Reducts.length,'records')}${kpi('减价金额（'+(reductCurr.size>1?'多币种不混加':[...reductCurr][0]||'EUR')+'）',reductAmount,'amount')}${kpi('笔均减价',v2Reducts.length?ratio(reductAmount,v2Reducts.length):null,'amount')}</div><p class="v2-note">售后减价为已发货商品的部分退款，与商品促销价格分别查看。</p></article>`+
  `</div></div>`;
  const itemHTML=item=>`<article class="overview-insight overview-insight-${item.level}" data-insight="${esc(item.id)}"><div class="overview-insight-title"><span class="overview-dot" aria-hidden="true"></span><strong>${esc(item.title)}</strong><span class="overview-level">${({high:'优先处理',warn:'需要复核',neutral:'数据待补齐',info:'数据观察'})[item.level]}</span></div><p>${esc(item.evidence)}</p><small>运营动作：${esc(item.action)}</small><button type="button" data-go="${esc(item.target)}">查看相关数据 →</button></article>`;
  const references=THRESHOLD_FIELDS;
  $('overview-content').innerHTML=`<article class="overview-insights"><div class="overview-insight-heading"><div><span class="card-kicker">运营判断 · ${esc(range().from)} 至 ${esc(range().to)}</span><h3>运营数据分析</h3></div><span class="overview-insight-count">优先处理 ${insights.priority} · 需要复核 ${insights.warnings} · 数据待补齐 ${insights.missing}</span></div><p class="overview-lead">${esc(insights.lead)}</p><div class="overview-insight-list">${insights.items.slice(0,4).map(itemHTML).join('')}</div>${insights.items.length>4?'<details class="overview-more"><summary>查看其余 '+(insights.items.length-4)+' 项分析</summary><div class="overview-insight-list">'+insights.items.slice(4).map(itemHTML).join('')+'</div></details>':''}<div class="overview-source-times">${insights.meta.map(m=>{const date=new Date(m.updatedAt),time=Number.isFinite(+date)?date.toLocaleString('zh-CN'):'时间未知';return '<span>'+esc(m.label)+'：'+(m.available?esc(time):'待同步')+(m.failed?' · 同步异常':m.refreshing?' · 更新中':'')+'</span>';}).join('')}</div><details class="overview-references"><summary>判断参考线 · 可按店铺目标调整</summary><form id="overview-settings"><p class="help">以下为当前浏览器的运营参考值，可结合商品毛利和补货交期调整；不代表平台标准或盈亏平衡点。</p><div class="overview-reference-fields">${references.map(([key,label,max])=>'<label>'+label+'<input name="'+key+'" type="number" min="0.01" max="'+max+'" step="any" required value="'+overviewSettings[key]+'"></label>').join('')}</div><button type="submit">保存参考线并重新分析</button></form></details><p class="overview-disclaimer">基于已完成快照自动分析；广告按归因口径、订单按下单商品口径、库存按当前可售量分别判断。</p></article><div class="overview-grid">`+[
   ['广告概况','campaign',a?[kpi('曝光',a.views,'views'),kpi('点击',a.clicks,'clicks'),kpi('花费（EUR）',a.cost,'cost'),kpi('归因销售额（EUR）',a.sales,'sales'),kpi('ROAS',a.roas,'roas'),kpi('ACOS',a.acos,'acos')].join(''):''],
   ['订单概况','orders',o?[kpi('去重订单',o.orderCount,'orderCount'),kpi('商品件数（含全部状态）',o.quantity,'quantity'),kpi('订单商品金额（'+(o.currency||'按币种查看')+'）',o.sales,'sales')].join(''):''],
   ['当前可售库存','inventory',i?[kpi('SKU 数',i.length,'records'),kpi('可售件数',C.sum(i,'quantity'),'quantity'),kpi('零库存 SKU',i.filter(r=>r.quantity===0).length,'records')].join(''):''],
  ].map(([title,t,content])=>`<article class="analysis-card"><h3>${title}</h3><p class="help">${esc(statusText(jobs.get(cacheKey(t))))}</p><div class="analysis-kpis">${content}</div><button type="button" data-go="${t==='campaign'?'ads':t==='orders'?'orders':'inventory'}">进入详细分析 →</button></article>`).join('')+'</div>'+v2SalesPanel+v2AdsPanel+'<article class="analysis-card"><h3>各业务数据独立分析</h3><p class="help">广告归因销售额与订单商品金额不可相加。订单概况包含取消与退货等状态；净销售与退款请按对应单据口径核对。</p></article>';
  $('overview-content').querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>setTab(b.dataset.go));
  $('overview-settings').onsubmit=e=>{e.preventDefault();persistThresholds(Object.fromEntries([...new FormData(e.currentTarget).entries()].map(([k,v])=>[k,Number(v)])));toast('参考线已保存，分析已更新。');renderOverview();};
  globalThis.OttoLayout?.refresh();
 }
 function renderSync(){
  $('sync-content').innerHTML='<article class="analysis-card"><div class="control-heading"><h3>同步与权限</h3><button id="sync-all" type="button">更新全部业务来源</button></div><p class="help">每个来源独立同步。广告报表三类合计共享 200 次 / 24 小时创建额度；30 分钟内优先复用完整缓存。切换筛选不请求 OTTO。页面打开期间轮询推进任务，关闭后重新进入可继续。</p><div class="table-scroll"><table><thead><tr>'+[['label','业务来源'],['status','状态 / 完整性'],['total','当前缓存']].map(([key,label])=>sortHead(key,label,syncSort,'data-sync-sort')).join('')+'<th>操作</th></tr></thead><tbody>'+C.sortRows(Object.entries(SOURCE).map(([t,label])=>({t,label,status:statusText(jobs.get(cacheKey(t))),total:jobs.get(cacheKey(t))?.snapshot?.total})),syncSort.key,syncSort.direction).map(({t,label})=>{const d=jobs.get(cacheKey(t));return `<tr><td>${esc(label)}</td><td>${esc(statusText(d))}</td><td>${d?.snapshot?esc(d.snapshot.total+' 行 · '+(d.snapshot.range?d.snapshot.range.from+' 至 '+d.snapshot.range.to:'当前快照')):'—'}</td><td><button type="button" data-sync="${t}" ${inflight.has(cacheKey(t))?'disabled':''}>${d?.job?.status==='running'?'继续读取':'更新 / 重试'}</button></td></tr>`;}).join('')+'</tbody></table></div></article>';
  $('sync-content').querySelectorAll('[data-sync-sort]').forEach(b=>b.onclick=()=>{syncSort={key:b.dataset.syncSort,direction:syncSort.key===b.dataset.syncSort&&syncSort.direction==='desc'?'asc':'desc'};renderSync();});
  $('sync-all').onclick=async()=>{for(const t of Object.keys(SOURCE))ensure(t);toast('各业务模块已开始读取，请查看进度。');};
  $('sync-content').querySelectorAll('[data-sync]').forEach(b=>b.onclick=()=>ensure(b.dataset.sync,true));
  globalThis.OttoLayout?.refresh();
 }
 const logsState={logs:[],types:{},filterType:'',query:'',busy:false,message:'',error:false,editingId:null,loaded:false};
 async function loadLogs(){const d=await request('/api/otto/operation-logs');logsState.logs=d.logs||[];logsState.types=d.types||{};}
 function logFiltered(){const q=logsState.query.trim().toLowerCase();return logsState.logs.filter(r=>(!logsState.filterType||r.type===logsState.filterType)&&(!q||[r.sku,r.campaign,r.note,r.before,r.after,r.campaign].join(' ').toLowerCase().includes(q)));}
 function logTime(iso){if(!iso)return '—';const d=new Date(iso);return Number.isFinite(d.getTime())?d.toLocaleString('zh-CN',{hour12:false}):iso;}
 function renderLogs(){
  const root=$('logs-content');if(!root)return;
  if(!logsState.loaded&&!logsState.busy){logsState.busy=true;loadLogs().then(()=>{logsState.loaded=true;logsState.busy=false;renderLogs();}).catch(e=>{logsState.busy=false;logsState.message=e.message||'操作日志加载失败';logsState.error=true;renderLogs();});}
  const canWrite=!/^analytics_/.test(access),types=logsState.types,rows=logFiltered(),editing=logsState.logs.find(r=>r.id===logsState.editingId)||null;
  const typeName=t=>types[t]||t;
  const typeOptions=Object.entries(types).map(([k,v])=>`<option value="${k}" ${editing?.type===k?'selected':''}>${esc(v)}</option>`).join('');
  const field=(label,key,val,ph='')=>`<label>${label}<input name="${key}" value="${esc(val||'')}" placeholder="${esc(ph)}" maxlength="120"></label>`;
  const formHtml=`<div class="log-form"><h3>${editing?'编辑日志记录':'登记一条操作'}</h3><div class="log-form-grid">
   <label>类型<select name="type">${typeOptions}</select></label>
   ${field('SKU','sku',editing?.sku,'如 CF41 / S9pro-7.5AH')}
   ${field('活动 / 对象','campaign',editing?.campaign,'活动名、关键词、预算项等')}
   ${field('改动前','before',editing?.before,'如 279 € / 出价 0.45 €')}
   ${field('改动后','after',editing?.after,'如 249 € / 出价 0.38 €')}
   ${field('金额','amount',editing?.amount,'可选，金额或幅度')}
   ${field('备注','note',editing?.note,'判断原因、链接、结果说明')}
   </div><div class="log-form-actions">${canWrite?`<button type="button" id="log-save" class="primary" ${logsState.busy?'disabled':''}>${editing?'保存修改':'保存并记录'}</button>${editing?'<button type="button" id="log-cancel">取消编辑</button>':''}`:'<p class="help">当前为只读链接，不能登记或删除日志；请登录工作台后从 OTTO 分析入口打开。</p>'}</div></div>`;
  const head=['时间','类型','SKU / 对象','改动前 → 改动后','金额','备注','来源'];
  root.innerHTML=`<article class="analysis-card"><div class="control-heading"><div><h3>操作日志</h3><p class="help">人工登记调价、广告活动、出价、库存等动作，云端跨设备保存。OTTO 只读 API 不回传后台变更历史，这里记录的是工作台手工登记内容，不代表平台执行回执；不识别具体操作人。</p></div><div class="log-toolbar"><button type="button" id="log-export" ${rows.length?'':'disabled'}>导出 CSV</button><label class="log-import-btn">导入 CSV<input type="file" id="log-import" accept=".csv" hidden></label></div></div>
  <p id="logs-message" class="data-message ${logsState.error?'error':''}" role="status">${esc(logsState.message)}</p>
  ${canWrite?formHtml:''}
  <div class="filter-toolbar"><label>类型<select id="log-filter-type"><option value="">全部类型</option>${Object.entries(types).map(([k,v])=>`<option value="${k}" ${logsState.filterType===k?'selected':''}>${esc(v)}</option>`).join('')}</select></label><label class="search-label">搜索 SKU / 对象 / 备注<input id="log-query" type="search" value="${esc(logsState.query)}" placeholder="SKU、活动、备注…"></label></div>
  <div class="table-scroll"><table><thead><tr>${head.map(h=>`<th>${h}</th>`).join('')}<th>操作</th></tr></thead><tbody>${rows.length?rows.map(r=>`<tr><td>${esc(logTime(r.at))}</td><td>${esc(typeName(r.type))}</td><td>${esc(r.sku||r.campaign||'—')}</td><td>${esc([r.before,r.after].filter(Boolean).join(' → ')||'—')}</td><td>${esc(r.amount||'—')}</td><td>${esc(r.note||'—')}</td><td>${r.source==='import'?'导入':'手工'}</td><td>${canWrite?`<button type="button" data-log-edit="${r.id}">编辑</button> <button type="button" data-log-remove="${r.id}">删除</button>`:'—'}</td></tr>`).join(''):`<tr><td colspan="8" class="empty-note">${logsState.loaded?'当前条件没有日志记录。':'正在加载…'}</td></tr>`}</tbody></table></div>
  <p class="help">共 ${rows.length} 条${logsState.filterType||logsState.query?'（已筛选）':''}。导入 CSV 列：类型,SKU,活动对象,改动前,改动后,金额,备注,时间（可选）。</p></article>`;
  const msg=$('logs-message');if(msg&&!logsState.message)msg.hidden=true;
  // 绑定
  const save=async()=>{
   const f=root.querySelector('.log-form');if(!f)return;const v=Object.fromEntries(new FormData(f).entries());
   const payload={type:v.type,sku:v.sku,campaign:v.campaign,before:v.before,after:v.after,amount:v.amount,note:v.note};
   logsState.busy=true;const btn=$('log-save');if(btn)btn.disabled=true;
   try{const body=editing?{action:'update',id:editing.id,...payload}:{action:'add',...payload};
    const d=await request('/api/otto/operation-logs',body);logsState.logs=d.logs||logsState.logs;logsState.editingId=null;logsState.message=editing?'日志已更新。':'已保存并记录。';logsState.error=false;}
   catch(e){logsState.message=e.message||'保存失败';logsState.error=true;}
   logsState.busy=false;renderLogs();};
  const saveBtn=$('log-save');if(saveBtn)saveBtn.onclick=save;
  const cancel=$('log-cancel');if(cancel)cancel.onclick=()=>{logsState.editingId=null;renderLogs();};
  $('log-filter-type').onchange=e=>{logsState.filterType=e.target.value;renderLogs();};
  $('log-query').oninput=e=>{logsState.query=e.target.value;const s=e.target.selectionStart;renderLogs();const q=$('log-query');if(q){q.focus();q.setSelectionRange(s,s);}};
  root.querySelectorAll('[data-log-edit]').forEach(b=>b.onclick=()=>{logsState.editingId=b.dataset.logEdit;renderLogs();});
  root.querySelectorAll('[data-log-remove]').forEach(b=>b.onclick=async()=>{if(!confirm('确定删除这条日志？'))return;logsState.busy=true;try{const d=await request('/api/otto/operation-logs',{action:'remove',id:b.dataset.logRemove});logsState.logs=d.logs||[];logsState.message='已删除。';logsState.error=false;}catch(e){logsState.message=e.message||'删除失败';logsState.error=true;}logsState.busy=false;renderLogs();});
  $('log-export').onclick=()=>{const cols=[{key:'at',label:'时间'},{key:'type',label:'类型'},{key:'sku',label:'SKU'},{key:'campaign',label:'活动对象'},{key:'before',label:'改动前'},{key:'after',label:'改动后'},{key:'amount',label:'金额'},{key:'note',label:'备注'},{key:'source',label:'来源'}];const out=rows.map(r=>({at:logTime(r.at),type:typeName(r.type),sku:r.sku||'',campaign:r.campaign||'',before:r.before||'',after:r.after||'',amount:r.amount||'',note:r.note||'',source:r.source==='import'?'导入':'手工'}));download(out,cols,'OTTO-操作日志.csv');};
  const imp=$('log-import');if(imp)imp.onchange=e=>{const file=e.target.files[0];if(!file)return;const reader=new FileReader();reader.onload=()=>{const items=parseLogCsv(String(reader.result));if(!items.length){logsState.message='未解析到有效记录；请检查列头。';logsState.error=true;renderLogs();return;}request('/api/otto/operation-logs',{action:'import',items}).then(d=>{logsState.logs=d.logs||[];logsState.message=`已导入 ${d.added??items.length} 条。`;logsState.error=false;renderLogs();}).catch(err=>{logsState.message=err.message||'导入失败';logsState.error=true;renderLogs();});};reader.readAsText(file,'utf-8');};
  globalThis.OttoLayout?.refresh();
 }
 function parseLogCsv(text){
  const rows=text.split(/\r?\n/).filter(l=>l.trim());if(rows.length<2)return [];
  const split=line=>{const m=line.match(/("([^"]|"")*"|[^,])*/g);return m?m.map(c=>c.replace(/^"|"$/g,'').replace(/""/g,'"').trim()):[];};
  const head=split(rows[0]).map(h=>h.toLowerCase());
  const idx=name=>head.indexOf(name);
  const map=[['type',idx('类型')],['sku',idx('sku')>-1?idx('sku'):idx('SKU')],['campaign',idx('活动对象')>-1?idx('活动对象'):idx('活动')],['before',idx('改动前')],['after',idx('改动后')],['amount',idx('金额')],['note',idx('备注')],['at',idx('时间')]];
  const typeMap={'调价':'price','广告活动':'ad','广告':'ad','出价':'bid','库存':'stock','其他':'other'};
  return rows.slice(1).map(line=>{const c=split(line);const o={};map.forEach(([k,i])=>{if(i>=0)o[k]=c[i]||'';});o.type=typeMap[o.type]||'other';return o;}).filter(o=>o.sku||o.campaign||o.note);
 }
 function storedPresets(){try{return JSON.parse(localStorage.getItem('icemen.otto.presets.v1')||'[]');}catch(_){return [];}}
 function listPresets(){const box=$('preset-list');if(!box)return;const rows=storedPresets().filter(p=>p.type===sourceType);box.replaceChildren();if(!rows.length){const n=document.createElement('span');n.className='preset-empty';n.textContent='暂无已保存方案';box.append(n);return;}
  for(const p of rows){const chip=document.createElement('span');chip.className='preset-chip';const name=document.createElement('button');name.type='button';name.className='preset-chip-name';name.textContent=p.name;name.title='应用方案：'+p.name;name.onclick=()=>applyPreset(p.id);const del=document.createElement('button');del.type='button';del.className='preset-chip-x';del.setAttribute('aria-label','删除方案 '+p.name);del.textContent='×';del.onclick=e=>{e.stopPropagation();deletePreset(p.id);};chip.append(name,del);box.append(chip);}
 }
 function applyPreset(id){const p=storedPresets().find(p=>p.id===id&&p.type===sourceType);if(!p)return;configs.set(sourceType,structuredClone(p.config));buildAnalysis();toast('已应用方案：'+p.name);}
 function deletePreset(id){try{localStorage.setItem('icemen.otto.presets.v1',JSON.stringify(storedPresets().filter(p=>p.id!==id)));listPresets();toast('方案已删除。');}catch(_){toast('删除方案失败。');}}
 function download(rows,cols,name){const blob=new Blob([C.csv(rows,cols)],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 function constrainDates(){const b=C.availableRange();$('date-from').min=b.min;$('date-from').max=$('date-to').value&&$('date-to').value<b.max?$('date-to').value:b.max;$('date-to').max=b.max;$('date-to').min=$('date-from').value&&$('date-from').value>b.min?$('date-from').value:b.min;$('range-help').textContent=`可选区间 ${b.min} 至 ${b.max}（德国自然日，不含今天）。产品、库存、仓库和配送模板为当前快照。`;
  for(const id of ['date-from','date-to'])$(id).setCustomValidity('');
 }
 function applyRange(){constrainDates();const next={from:$('date-from').value,to:$('date-to').value};if(!C.validRange(next)){$('date-to').setCustomValidity('请选择可用区间内的有效日期，结束日期不能早于开始日期。');$('range-form').reportValidity();return false;}appliedRange=next;matrixPage=1;if(sourceType)selectSource(sourceType);else setTab(current);return true;}
 function setRange(days){const b=C.availableRange();$('date-to').value=b.max;$('date-from').value=days==='month'?b.today.slice(0,7)+'-01':new Date(Date.parse(b.max)-(+days-1)*86400000).toISOString().slice(0,10);if($('date-from').value>$('date-to').value)$('date-from').value=$('date-to').value;constrainDates();}
 async function init(){
  setRange('7');
  appliedRange={from:$('date-from').value,to:$('date-to').value};
  for(let i=0;i<MODULES.length;i++){const m=MODULES[i],b=document.createElement('button');b.type='button';b.disabled=true;b.dataset.tab=m[0];b.textContent=m[1];b.onclick=()=>setTab(m[0]);$(globalThis.OttoOperations?.hasTab(m[0])?'operations-tabs':i<5?'primary-tabs':'business-tabs').append(b);}
  await resolveAccess();if(!access){$('access-message').hidden=false;$('access-message').innerHTML='请先在工作台登录，再从工作台打开 OTTO 运营分析。<a href="./">前往工作台</a>';$('otto-connection').textContent='尚未登录';return;}
  globalThis.OttoOperations?.connect({request,range,navigate:setTab,ensure});
  setTab('overview');document.querySelectorAll('[data-tab]').forEach(b=>b.disabled=false);
  campaignsPromise=request('/api/otto/ads/campaigns?limit=50').then(d=>{for(const c of d.data?.campaigns||[])campaigns.set(c.campaignId,c);if(sourceType)buildAnalysis();if(current==='overview')renderOverview();}).catch(()=>{});
  adsConfigPromise=request('/api/otto/ads/configuration').then(d=>{const cfg=d.data||{};
    adsCfg.targets.clear();adsCfg.skuBids.clear();adsCfg.targetByCampaign.clear();adsCfg.keywords.clear();adsCfg.cpc.clear();
    for(const c of cfg.campaigns||[])campaigns.set(c.campaignId,c);
    for(const t of cfg.targets||[]){adsCfg.targets.set(t.campaignId+'|'+t.sku,t.bid);if(!adsCfg.skuBids.has(t.sku))adsCfg.skuBids.set(t.sku,t.bid);const arr=adsCfg.targetByCampaign.get(t.campaignId)||[];arr.push({sku:t.sku,bid:t.bid});adsCfg.targetByCampaign.set(t.campaignId,arr);}
    for(const k of cfg.keywords||[])adsCfg.keywords.set(k.campaignId+'|'+k.keyword,k.bid);
    for(const [sku,cp] of Object.entries(cfg.cpc||{}))adsCfg.cpc.set(sku,cp);
    if(sourceType)buildAnalysis();if(current==='overview')renderOverview();
  }).catch(()=>{});
  try{const d=await request('/api/otto/status');$('otto-connection').textContent=d.configured?'OTTO Live 已配置':'OTTO 凭据尚未配置';$('otto-source').textContent='业务数据独立同步；所有请求均通过受保护接口。';}catch(e){$('otto-connection').textContent=e.message;}
  document.body.dataset.ready='true';
 }
 $('range-form').onsubmit=e=>{e.preventDefault();applyRange();};
 document.addEventListener('pointerdown',e=>{if(!e.target.closest('.filter-box'))document.querySelectorAll('.filter-box[open]').forEach(d=>{d.open=false;});if(!e.target.closest('.dim-popover')&&!e.target.closest('.dim-btn'))closeDimPopover();});
 for(const id of ['date-from','date-to'])$(id).oninput=constrainDates;
 $('data-source').onchange=()=>selectSource($('data-source').value);
 document.querySelectorAll('[data-days]').forEach(b=>b.onclick=()=>{setRange(b.dataset.days);applyRange();});
 $('refresh-data').onclick=()=>{if(sourceType)ensure(sourceType,true);else if(current==='overview')for(const t of ['campaign','orders','inventory','catalog','returns','reductions'])ensure(t,true);else for(const t of Object.keys(SOURCE))ensure(t);};
 $('search').oninput=()=>{if(!sourceType)return;stateOf(sourceType).q=$('search').value;clearTimeout(renderTimer);renderTimer=setTimeout(()=>{pageIndex=1;renderAnalysis();},180);};
 $('filters-toggle').onclick=()=>$('filter-visibility').hidden=!$('filter-visibility').hidden;
 const dimToggle=btn=>{const cfg=stateOf(sourceType),dims=listDims(sourceType),pop=$('dim-popover');if(!pop.hidden&&pop.dataset.for===btn.id){closeDimPopover();return;}openDimPopover(btn,cfg,dims);};
 ['dim-btn-chart','dim-btn-table','dim-btn-matrix'].forEach(id=>{const b=$(id);if(b)b.onclick=e=>{e.stopPropagation();dimToggle(b);};});
 $('columns-toggle').onclick=()=>$('columns').hidden=!$('columns').hidden;
 $('clear-filters').onclick=()=>{const cfg=stateOf(sourceType);cfg.filters={};cfg.q='';cfg.rules={};pageIndex=1;buildAnalysis();};
 $('chart-metric').onchange=()=>{stateOf(sourceType).chartMetric=$('chart-metric').value;renderCharts();};$('trend-period').onchange=renderCharts;
 $('matrix-metric').onchange=renderMatrix;$('matrix-period').onchange=renderMatrix;
 $('matrix-size').onchange=()=>{matrixPage=1;renderMatrix();};$('matrix-prev').onclick=()=>{matrixPage--;renderMatrix();};$('matrix-next').onclick=()=>{matrixPage++;renderMatrix();};
 $('page-size').onchange=()=>{pageIndex=1;renderTable();};$('prev-page').onclick=()=>{pageIndex--;renderTable();};$('next-page').onclick=()=>{pageIndex++;renderTable();};
 $('download').onclick=()=>download(grouped,allColumns,'OTTO-'+sourceType+'-'+range().from+'_'+range().to+'.csv');
 $('download-matrix').onclick=()=>{if(matrixData)download(matrixData.rows,[{key:'name',label:'分析分组'},...matrixData.dates.map(d=>({key:d,label:d}))],'OTTO-日期交叉-'+sourceType+'.csv');};
 function savePreset(){
  const name=$('preset-name')?.value.trim()??'';
  if(!name){toast('请填写方案名称。');return;}
  const all=storedPresets(),old=all.find(p=>p.name===name&&p.type===sourceType);
  if(!old&&all.length>=50){toast('最多保存 50 个方案。');return;}
  const next={id:old?.id||crypto.randomUUID(),name:name.slice(0,60),type:sourceType,range:range(),config:structuredClone(stateOf(sourceType))};
  try{localStorage.setItem('icemen.otto.presets.v1',JSON.stringify([...all.filter(p=>p.id!==next.id),next]));listPresets();$('preset-dialog')?.close();toast('方案已保存。');}catch(_){toast('浏览器无法保存方案。');}
 }
 const bindPreset=(id,ev,fn)=>{const e=$(id);if(e)e.addEventListener(ev,fn);};
 const ps=$('preset-save');if(ps)ps.onclick=()=>{const rows=storedPresets().filter(p=>p.type===sourceType);const dlg=$('preset-dialog'),nm=$('preset-name');if(!dlg||!nm)return;nm.value=rows.length?('方案 '+(rows.length+1)):'';dlg.showModal();setTimeout(()=>{nm.focus();nm.select();},30);};
 bindPreset('preset-dialog-save','click',savePreset);
 bindPreset('preset-name','keydown',e=>{if(e.key==='Enter')savePreset();});
 bindPreset('preset-dialog-cancel','click',()=>$('preset-dialog')?.close());
 bindPreset('preset-dialog-close','click',()=>$('preset-dialog')?.close());
 $('otto-test').onclick=async e=>{e.currentTarget.disabled=true;try{await resolveAccess();await request('/api/otto/test');$('otto-connection').textContent='OTTO Live 授权成功';toast('授权成功；各业务权限以数据源取数结果为准。');}catch(error){$('otto-connection').textContent=error.message;}finally{$('otto-test').disabled=false;}};
 initThresholdDialog();
 init();
})();
