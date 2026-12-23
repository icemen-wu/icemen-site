(() => {
 'use strict';
 const C=globalThis.OttoAnalysisCore,defaults=Object.freeze({acos:40,minCost:20,coverageDays:7,stockHours:24,stockLow:10,stockMid:50});
 const finite=v=>typeof v==='number'&&Number.isFinite(v),n=v=>finite(v)?new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2}).format(v):'—',pct=v=>finite(v)?(v*100).toFixed(1)+'%':'—';
 const labels={campaign:'广告活动日报',orders:'订单商品明细',inventory:'可售库存'};
 const cancelled=r=>['CANCELLED_BY_PARTNER','CANCELLED_BY_MARKETPLACE'].includes(r.status);
 const RANGE={acos:1000,minCost:1000000,coverageDays:365,stockHours:720,stockLow:100000,stockMid:100000};
 function settings(value={}){value=value||{};return Object.fromEntries(Object.entries(defaults).map(([key,fallback])=>[key,finite(value[key])&&value[key]>0&&value[key]<=(RANGE[key]||1000000)?value[key]:fallback]));}
 function analyze(sources,range,options={},now=new Date()){
  const config=settings(options),items=[],meta=[],available={},add=(id,level,title,evidence,action,target)=>items.push({id,level,title,evidence,action,target});
  const numberDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
  const days=numberDate(range?.from)&&numberDate(range?.to)&&range.from<=range.to?(Date.parse(range.to)-Date.parse(range.from))/86400000+1:null;
  for(const [type,label]of Object.entries(labels)){
   const data=sources[type],s=data?.snapshot,valid=s?.complete===true&&Array.isArray(s.rows)&&(type==='inventory'||s.range?.from===range?.from&&s.range?.to===range?.to);
   const refreshing=data?.job?.status==='running',failed=!!(data?.clientError||data?.job?.status==='error'),timestamp=s?.updatedAt,age=timestamp?(now-Date.parse(timestamp))/3600000:null;
   meta.push({type,label,updatedAt:timestamp||'',available:valid,refreshing,failed});
   if(!valid){add('missing-'+type,'neutral',label+'尚未齐全','缺少当前分析范围的完整数据，暂不判断这部分经营表现。','到数据同步中心完成该来源同步。','sync');continue;}
   available[type]=s.rows;
   if(refreshing||failed)add('refresh-'+type,'warn',label+(failed?'同步异常':'正在更新'),'以下结论沿用上次完整快照；'+(data?.clientError||data?.job?.message||'本次同步尚未完成。'),'查看同步中心的进度、权限或错误后再复核。','sync');
   if(!finite(age)||age<0||type==='inventory'&&age>config.stockHours)add('freshness-'+type,'warn',label+'需要更新',!finite(age)||age<0?'快照更新时间缺失或异常，无法核实数据时效。':`库存快照距今约 ${n(age)} 小时，超过当前 ${n(config.stockHours)} 小时参考线。`,'先更新快照，再确认补货和投放动作。','sync');
  }
  const adRows=available.campaign;
  if(adRows){
   const a=C.aggregate(adRows,[],['cost','sales','views','clicks'])[0];
   if(!adRows.length)add('ads-empty','info','区间内没有广告活动记录','当前完整报表返回 0 条记录。','核对广告是否投放、所选日期及报表权限。','ads');
   else{
    if(a.cost===null||a.sales===null)add('ad-missing','neutral','广告金额指标不完整','部分花费或归因销售额缺失，未据此判断 ACOS 或投放效率。','在广告明细核对缺失记录，重新同步后复核。','ads');
    else if(a.cost>0&&a.sales===0)add('ad-no-sales','high','广告有花费，尚无归因销售额',`本区间花费 €${n(a.cost)}、归因销售额 €0；ACOS 无有效分母。`,'优先核对归因延迟、投放相关性及商品转化，再评估竞价和预算。','ads');
    else if(a.cost>0&&a.sales>0)add('ad-acos',a.acos>config.acos/100?'high':'info',a.acos>config.acos/100?'广告 ACOS 超过当前参考线':'广告 ACOS 在当前参考线内',`ACOS ${pct(a.acos)}，当前参考线 ${n(config.acos)}%；花费 €${n(a.cost)}、归因销售额 €${n(a.sales)}，ROAS ${n(a.roas)}。`,'结合商品毛利和归因延迟核对可承受 ACOS；该参考线不代表盈亏平衡点。','ads');
    else add('ad-zero','info','区间内未记录广告花费',`当前花费 €${n(a.cost)}，归因销售额 €${n(a.sales)}。`,'核对活动状态和日期；仅凭零花费不能判断销售表现。','ads');
    const waste=C.aggregate(adRows.filter(r=>r.campaignId),['campaignId'],['cost','sales']).filter(r=>r.cost!==null&&r.cost>=config.minCost&&r.cost>0&&r.sales===0).sort((a,b)=>b.cost-a.cost);
    if(waste.length){const cost=C.sum(waste,'cost'),names=new Map(adRows.map(r=>[r.campaignId,r.campaignName||r.campaignId]));add('ad-waste','warn','优先复核无归因销售的花费',`${waste.length} 个活动的区间累计花费达到 €${n(config.minCost)} 且归因销售额为 0，合计 €${n(cost)}${finite(a.cost)&&a.cost>0?'，占总花费 '+pct(cost/a.cost):''}。优先查看：${waste.slice(0,3).map(r=>names.get(r.campaignId)+'（€'+n(r.cost)+'）').join('、')}。`,'进入活动或搜索词明细检查；零归因销售额不等同于零实际订单。','ads');}
    if(a.views!==null&&a.clicks!==null&&a.views>0)add('ad-clicks',a.clicks===0?'warn':'info',a.clicks===0?'有广告曝光，尚无点击':'广告曝光到点击表现',`曝光 ${n(a.views)}、点击 ${n(a.clicks)}，CTR ${pct(a.ctr)}，CPC ${a.cpc===null?'—':'€'+n(a.cpc)}。`,'结合活动类型及同类商品比较主图、标题、价格和投放意图；当前数据不用于推断自然流量或全店转化率。','keywords');
   }
  }
  const orderRows=available.orders,demand=new Map();let orderSummary=null;
  if(orderRows){
   const currencies=new Set(orderRows.map(r=>r.currency||'')),currency=currencies.size===1?[...currencies][0]:'';
   orderSummary=C.aggregate(orderRows,[],['quantity','sales'])[0];orderSummary.currency=currency;if(!currency)orderSummary.sales=null;
   if(!orderRows.length)add('orders-empty','info','区间内没有订单商品记录','当前完整订单数据返回 0 件商品。','先核对日期与同步范围，再结合店铺流量检查商品可售状态。','orders');
   else{
    const cancels=orderRows.filter(cancelled),known=orderRows.filter(r=>typeof r.status==='string'&&r.status),unknown=orderRows.length-known.length;
    add('orders-cancel',cancels.length===orderRows.length?'high':cancels.length?'warn':'info',cancels.length?'核对已取消的商品件':'订单与取消状态概况',`去重订单 ${n(orderSummary.orderCount)} 个，商品记录 ${n(orderRows.length)} 件，其中已取消 ${n(cancels.length)} 件（占全部商品记录 ${pct(cancels.length/orderRows.length)}）${unknown?'，另有 '+n(unknown)+' 件状态缺失':''}。`,'按取消原因核对缺货、履约和买家取消；这里是商品件占比，不能当作订单取消率。','orders');
    const today=C.availableRange(now).today,dateOf=v=>{if(!v)return '';if(numberDate(v))return v;const d=new Date(v);return Number.isFinite(+d)?new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(d):'';};
    const overdue=orderRows.filter(r=>r.status==='PROCESSABLE'&&dateOf(r.expectedDelivery)&&dateOf(r.expectedDelivery)<today);
    if(overdue.length)add('orders-overdue','high','待处理商品已过预计送达日期',`当前有 ${overdue.length} 件商品仍为 PROCESSABLE，接口预计送达日期已早于德国今天。`,'立即核对真实发货和状态回传，处理买家沟通；该提示不是平台 SLA 判定。','orders');
    const returns=orderRows.filter(r=>r.status==='RETURNED');if(returns.length)add('orders-returns','warn','检查已退货商品',`本区间下单的商品中，当前有 ${returns.length} 件状态为 RETURNED。`,'按 SKU 核对退货原因和对应退款单据；该比例不能当作按退货事件日期统计的退货率。','returns');
    if(!currency)add('orders-currency','neutral','订单金额需要按币种核对','订单中存在多币种或币种缺失，总览不混合累计商品金额。','在订单详细分析中按币种筛选，再核对销售金额。','orders');
   }
   for(const r of orderRows)if(r.sku&&r.status&&!cancelled(r)&&finite(r.quantity)&&r.quantity>0)demand.set(r.sku,(demand.get(r.sku)||0)+r.quantity);
  }
  const stockRows=available.inventory;
  if(stockRows){
   const known=stockRows.filter(r=>finite(r.quantity)&&r.quantity>=0),zeros=known.filter(r=>r.quantity===0),activeZero=zeros.filter(r=>(demand.get(r.sku)||0)>0),coverage=days&&orderRows?known.filter(r=>r.quantity>0&&(demand.get(r.sku)||0)>0).map(r=>({...r,days:r.quantity/(demand.get(r.sku)/days)})).filter(r=>r.days<config.coverageDays).sort((a,b)=>a.days-b.days):[];
   if(!stockRows.length)add('stock-empty','neutral','库存快照没有 SKU 记录','完整快照返回 0 条记录，不能据此判断库存充足。','核对可售商品范围和库存同步来源。','inventory');
   else{
    if(known.length<stockRows.length)add('stock-missing','neutral','部分 SKU 可售数量缺失',`${stockRows.length-known.length} 个 SKU 没有有效可售数量，未按零库存处理。`,'在库存明细补齐或核对这些 SKU。','inventory');
    if(activeZero.length)add('stock-demand-zero','high','近期有下单需求的 SKU 当前零库存',`${activeZero.length} 个 SKU 在所选区间有非取消下单需求，当前可售量为 0：${activeZero.slice(0,5).map(r=>r.sku).join('、')}。`,'优先核对补货与实际库存；核实相关商品仍有广告投放后再调整引流。','inventory');
    if(coverage.length)add('stock-coverage','warn','部分有销量 SKU 的可售天数较短',`${coverage.length} 个 SKU 的预估可售天数少于 ${n(config.coverageDays)} 天：${coverage.slice(0,3).map(r=>r.sku+'（约 '+n(r.days)+' 天）').join('、')}。按当前可售量 ÷ 区间日均非取消下单件数估算。`,'结合补货交期和销量变化逐一确认补货；估算包含尚未发货的下单需求。','inventory');
    add('stock-summary','info','库存范围与零库存清单',`当前 ${stockRows.length} 个 SKU，已知零库存 ${zeros.length} 个${orderRows?'，其中 '+activeZero.length+' 个匹配到本区间非取消下单需求':'；订单数据未齐，暂不判断近期需求'}。`,'优先处理有需求的 SKU，核对无近期下单 SKU 是否已停卖；可售量不等同于仓库实物库存。','inventory');
   }
  }
  const rank={high:0,warn:1,neutral:2,info:3};items.sort((a,b)=>rank[a.level]-rank[b.level]);
  const priority=items.filter(x=>x.level==='high').length,warnings=items.filter(x=>x.level==='warn').length,missing=items.filter(x=>x.level==='neutral').length,lead=priority?`先处理：${items.filter(x=>x.level==='high').slice(0,3).map(x=>x.title).join('；')}。`:warnings?`本次优先复核：${items.filter(x=>x.level==='warn').slice(0,3).map(x=>x.title).join('；')}。`:missing?'先补齐数据，再确认经营重点。当前未形成完整结论。':'已按当前完整快照生成以下数据观察；结合利润目标逐项复核。';
  return {lead,priority,warnings,missing,items,meta,orderSummary,settings:config};
 }
 globalThis.OttoOverview={analyze,settings,defaults};
})();
