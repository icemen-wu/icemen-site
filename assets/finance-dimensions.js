(() => {
  'use strict';
  const baseMetrics={income_gross:'销售收入',income_sales_gross:'净销售收入',profit_gross:'利润',refund_income_gross:'退款收入调整',order_qty:'销量',order_count:'订单数（SKU 口径累加）',advertising_fee_gross:'广告费用',purchase_gross:'采购费用',commission_gross:'平台佣金',head_way_ship_fee:'头程费用',overseas_warehouse_ship:'海外仓发货',sales_profit_gross:'销售利润',product_profit_gross:'产品利润'};
  const derived={margin:'利润率（%）',refundShare:'退款收入占比（%）',adRate:'广告费用率（%）',purchaseRate:'采购费用率（%）',commissionRate:'佣金费用率（%）',fulfillmentRate:'履约费用率（%）',unitIncome:'单件净销售收入',unitProfit:'单件利润',incomeShare:'多选结果销售收入占比（%）'};
  const metrics={...baseMetrics,...derived},refundMetrics={count:'申请记录数',amount:'申请退款金额（RMB）',averageRefund:'平均申请退款金额（RMB）',countShare:'多选结果记录数占比（%）'};
  const names={group_name:'系统 SKU',model:'型号',brand:'品牌',category:'三级产品品类',category_l1:'一级产品品类',category_l2:'二级产品品类',developer:'开发人员',market:'产品市场',grade:'产品等级',sku:'系统 SKU',channel_sku:'渠道 SKU',sale_account:'销售账号',platform:'销售平台',source:'订单来源编码',ship_country:'订单国家',country:'订单国家',seller:'销售人员',department:'销售组 / 部门',order_status:'订单状态',shipping_status:'发货状态',paid:'支付状态',audit_state_text:'处理状态',first_refund_cause:'一级退款原因',second_refund_cause:'二级退款原因',day:'日期',week:'周（周一开始）',month:'月份',quarter:'季度',year:'年份',weekday:'星期',profit_sign:'盈亏类型',margin_band:'利润率区间',income_band:'销售收入区间',quantity_band:'销量区间',ad_presence:'广告费用情况',refund_presence:'退款收入调整情况',refund_band:'申请退款金额区间',refund_hour:'申请小时（ERP 原始）',processing_day:'处理日期',processing_month:'处理月份',processing_days:'处理时长区间（自然日）'};
  names.category_l3='三级产品品类';
  const attributes=['model','brand','category_l1','category_l2','category_l3','developer','market','grade'],calendar=['day','week','month','quarter','year','weekday'],financial=['profit_sign','margin_band','income_band','quantity_band','ad_presence','refund_presence'];
  const orderMetrics={income_gross:'商品销售额（RMB）',order_qty:'销量',order_count:'去重订单数'},orderKeys=['sale_account','platform','country','seller','department','sku','channel_sku',...attributes,'order_status','shipping_status','paid','source'];
  const sources=['products','product_days','platform_days','refunds','daily','platforms','order_sales'];
  const isProduct=s=>s==='products'||s==='product_days',isPlatform=s=>s==='platforms'||s==='platform_days';
  function keysFor(source){return source==='order_sales'?[...new Set([...orderKeys,...calendar])]:source==='refunds'?['sale_account','sku',...attributes,'ship_country','audit_state_text','first_refund_cause','second_refund_cause',...calendar,'refund_hour','processing_day','processing_month','processing_days','refund_band']:source==='daily'?[...calendar,'sku','platform',...attributes,...financial]:[...(isProduct(source)?['group_name',...attributes]:['group_name']),...(source.endsWith('_days')?calendar:[]),...financial];}
  const canonicalFilter=(key,source)=>key==='group_name'?(isPlatform(source)?'platform':'sku'):key==='ship_country'?'country':key;
  const filterKeysFor=source=>[...new Set(keysFor(source).map(key=>canonicalFilter(key,source)))];
  const filterKeys=[...new Set([...orderKeys,...calendar,...financial,...keysFor('refunds')].map(key=>canonicalFilter(key,'refunds')))];
  const defaultFilters=['sale_account','platform','country','seller','department','model','sku','channel_sku','category_l1','category_l2','category_l3','brand','developer','market','grade','order_status','shipping_status','paid','audit_state_text','first_refund_cause','second_refund_cause','day','week','month','year'];
  const sourceNames={products:'SKU 财务与产品属性',order_sales:'发货订单销售明细',product_days:'日期 × SKU 财务',platform_days:'日期 × 平台财务',refunds:'退款申请分析',daily:'财务日期分析',platforms:'财务平台分析'};
  const metricsFor=source=>source==='refunds'?refundMetrics:source==='order_sales'?orderMetrics:metrics;
  const nameFor=(source,key)=>key==='group_name'&&isPlatform(source)?'销售平台':source==='refunds'&&calendar.includes(key)?'申请'+names[key]:names[key];
  const number=v=>typeof v==='number'&&Number.isFinite(v)?v:null,ratio=(a,b)=>number(a)!==null&&number(b)!==null&&b!==0?a/b*100:null;
  function datePart(row,source){return source==='refunds'?(row.apply_time||'').slice(0,10):source==='daily'?(row.day||row.group_name):row.day;}
  function value(row,key,source){
    if(key==='sku'&&isProduct(source))return String(row.group_name||'未提供');
    if(key==='platform'&&isPlatform(source))return String(row.group_name||'未提供');
    if(key==='country'&&source==='refunds')return String(row.ship_country||'未提供');
    if(calendar.includes(key)){const day=datePart(row,source);if(!/^\d{4}-\d{2}-\d{2}$/.test(day||''))return '未提供';const date=new Date(day+'T00:00:00Z');if(key==='day')return day;if(key==='month')return day.slice(0,7);if(key==='year')return day.slice(0,4);if(key==='quarter')return day.slice(0,4)+' Q'+Math.ceil(Number(day.slice(5,7))/3);if(key==='weekday')return ['星期日','星期一','星期二','星期三','星期四','星期五','星期六'][date.getUTCDay()];date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7);return date.toISOString().slice(0,10);}
    // ERP pc1/pc2/pc3 groups use the full path up to that level; a product
    // assigned to a parent remains in that parent path at deeper levels.
    if(['category_l1','category_l2','category_l3'].includes(key)){const path=['category_l1','category_l2','category_l3'].slice(0,Number(key.slice(-1))).map(level=>row[level]).filter(Boolean);return path.length?path.join(' → '):'未提供';}
    if(['order_status','shipping_status'].includes(key)&&['0','2'].includes(String(row[key])))return String(row[key])==='0'?'已发货':'未发货';
    if(key==='paid'&&['0','1'].includes(String(row[key])))return String(row[key])==='1'?'已付款':'未付款';
    if(key==='source'||key==='platform'){const code=String(row[key]??'').replace(/^来源 #/,'');const label={'1':'亚马逊平台','10002':'迪卡侬平台','75':'Kaufland平台','90':'OTTO平台'}[code];if(label)return label;}
    const profit=number(row.profit_gross),income=number(row.income_gross),qty=number(row.order_qty);
    if(key==='profit_sign')return profit===null?'未提供':profit<0?'亏损':profit>0?'盈利':'持平';
    if(key==='margin_band'){const rate=ratio(profit,row.income_sales_gross);return rate===null?'未提供':rate<0?'低于 0%':rate<10?'0%–10%':rate<20?'10%–20%':rate<30?'20%–30%':'30% 及以上';}
    if(key==='income_band')return income===null?'未提供':income<0?'负收入':income<1000?'0–1,000':income<10000?'1,000–10,000':income<100000?'10,000–100,000':'100,000 及以上';
    if(key==='quantity_band')return qty===null?'未提供':qty<=0?'0 件及以下':qty<10?'1–9 件':qty<100?'10–99 件':qty<1000?'100–999 件':'1,000 件及以上';
    if(['ad_presence','refund_presence'].includes(key)){const n=number(row[key==='ad_presence'?'advertising_fee_gross':'refund_income_gross']);return n===null?'未提供':n===0?'无金额':'有金额';}
    if(key==='refund_band'){const n=number(row.order_refund_price_rmb);return n===null?'未提供':n<0?'负金额':n<100?'0–100 RMB':n<500?'100–500 RMB':n<1000?'500–1,000 RMB':'1,000 RMB 及以上';}
    if(key==='refund_hour')return /^\d{4}-\d{2}-\d{2}[ T]\d{2}:/.test(row.apply_time||'')?row.apply_time.slice(11,13)+':00':'未提供';
    if(key==='processing_day'||key==='processing_month'){const d=(row.refund_time||'').slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(d)?d.slice(0,key==='processing_month'?7:10):'未提供';}
    if(key==='processing_days'){const a=(row.apply_time||'').slice(0,10),b=(row.refund_time||'').slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(a)||!/^\d{4}-\d{2}-\d{2}$/.test(b))return '未提供';const n=(Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000;return n<0?'日期异常':n===0?'当日':n<=3?'1–3 天':n<=7?'4–7 天':n<=30?'8–30 天':'超过 30 天';}
    return row[key]===null||row[key]===undefined||row[key]===''?'未提供':String(row[key]);
  }
  function derive(group,source,totalIncome,totalCount){
    if(source==='order_sales')return;
    if(source==='refunds'){group.averageRefund=number(group.amount)!==null&&group.count?group.amount/group.count:null;group.countShare=ratio(group.count,totalCount);return;}
    group.margin=ratio(group.profit_gross,group.income_sales_gross);for(const [target,key]of [['refundShare','refund_income_gross'],['adRate','advertising_fee_gross'],['purchaseRate','purchase_gross'],['commissionRate','commission_gross']])group[target]=ratio(number(group[key])===null?null:Math.abs(group[key]),target==='refundShare'?group.income_gross:group.income_sales_gross);
    group.fulfillmentRate=ratio(number(group.head_way_ship_fee)===null||number(group.overseas_warehouse_ship)===null?null:Math.abs(group.head_way_ship_fee)+Math.abs(group.overseas_warehouse_ship),group.income_sales_gross);
    group.unitIncome=number(group.income_sales_gross)!==null&&number(group.order_qty)!==null&&group.order_qty!==0?group.income_sales_gross/group.order_qty:null;group.unitProfit=number(group.profit_gross)!==null&&number(group.order_qty)!==null&&group.order_qty!==0?group.profit_gross/group.order_qty:null;group.incomeShare=ratio(group.income_gross,totalIncome);
  }
  const groups=[['时间',calendar],['销售与订单',['sale_account','platform','country','ship_country','seller','department','source','order_status','shipping_status','paid']],['产品品类',['category_l1','category_l2','category_l3']],['产品资料',['group_name','sku','channel_sku',...attributes]],['财务区间',financial],['退款处理',['audit_state_text','first_refund_cause','second_refund_cause','refund_hour','processing_day','processing_month','processing_days','refund_band']]];
  function dimensionGroups(source){const remaining=new Set(keysFor(source));return groups.map(([label,list])=>({label,keys:list.filter(key=>{if(!remaining.has(key))return false;remaining.delete(key);return true;})})).filter(group=>group.keys.length);}
  window.IcemenFinanceDimensions={baseMetrics,metrics,refundMetrics,orderMetrics,metricsFor,names,attributes,calendar,sources,keysFor,nameFor,value,derive,isProduct,dimensionGroups,isPlatform,canonicalFilter,filterKeysFor,filterKeys,defaultFilters,sourceNames};
})();
