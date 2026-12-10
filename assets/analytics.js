(() => {
  'use strict';
  const $=id=>document.getElementById(id),el=(tag,cls,value)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=value;return n;};
  const format=(v,d=0)=>v===null||v===undefined?'—':Number(v).toLocaleString('zh-CN',{maximumFractionDigits:d}),pct=(a,b)=>a===null||b===null||!b?null:a/b*100;
  const time=window.IcemenAnalyticsTime,ui=window.IcemenAnalysisUI;
  const labels={daily:'销售日报',platforms:'平台分析',products:'SKU 分析',refunds:'退款订单'};
  const metrics={income_gross:'销售收入',income_sales_gross:'净销售收入',refund_income_gross:'退款收入调整',profit_gross:'利润',advertising_fee_gross:'广告费用',order_qty:'销售件数',order_count:'订单数'};
  function recent(days){const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10),end=Date.parse(today+'T00:00:00Z')-86400000;return {from:new Date(end-(days-1)*86400000).toISOString().slice(0,10),to:new Date(end).toISOString().slice(0,10)};}
  function compact(v){return v===null?'—':Math.abs(v)>=10000?(v/10000).toLocaleString('zh-CN',{maximumFractionDigits:1})+' 万':format(v,2);}
  function svg(tag,attrs={},value){const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v]of Object.entries(attrs))n.setAttribute(k,v);if(value!==undefined)n.textContent=value;return n;}
  class Analytics {
    constructor(options){
      Object.assign(this,options);this.filterUI=new window.IcemenFinanceFilters(()=>{clearTimeout(this.filterTimer);this.epoch++;this.detailEpoch++;this.flex?.invalidate();$('analytics-export').disabled=true;$('analytics-content').setAttribute('aria-busy','true');$('finance-filter-status').textContent='正在应用筛选…';this.filterTimer=setTimeout(()=>this.load(true,false,true),180);},this.announce);if(window.IcemenFinanceAnalysis&&$("finance-flex-source"))this.flex=new window.IcemenFinanceAnalysis({...options,financeParams:()=>this.filterUI.params()});this.epoch=0;this.detailEpoch=0;this.set='daily';this.page=1;this.sort='income_gross';this.order='desc';this.snapshot=null;this.columnGroup='sales';this.cache=new Map();this.zone='Asia/Shanghai';
      const r=recent(10);$('analytics-from').value=r.from;$('analytics-to').value=r.to;
      $('analytics-range-form').onsubmit=e=>{e.preventDefault();clearTimeout(this.dateTimer);this.load(true,true);};
      for(const id of ['analytics-from','analytics-to'])$(id).onchange=()=>{clearTimeout(this.dateTimer);this.dateTimer=setTimeout(()=>this.load(true,true),250);};
      for(const button of document.querySelectorAll('[data-analytics-days]'))button.onclick=()=>{clearTimeout(this.dateTimer);const days=button.dataset.analyticsDays,r=days==='month'?{from:recent(1).to.slice(0,8)+'01',to:recent(1).to}:recent(Number(days));if(r.from>r.to)r.from=r.to;$('analytics-from').value=r.from;$('analytics-to').value=r.to;this.load(true,true);};
      for(const button of document.querySelectorAll('[data-analytics-columns]'))button.onclick=()=>{this.columnGroup=button.dataset.analyticsColumns;this.loadDetails();};
      $('analytics-sync').onclick=()=>this.sync();$('analytics-export').onclick=()=>this.export();
      $('analytics-latest').onclick=()=>{if(this.latestRange){$('analytics-from').value=this.latestRange.from;$('analytics-to').value=this.latestRange.to;this.load(true);}};
      $('analytics-chart-metric').onchange=()=>this.renderChart();
      for(const button of document.querySelectorAll('[data-analytics-set]'))button.onclick=()=>{this.set=button.dataset.analyticsSet;this.page=1;$('analytics-detail-search').value='';this.sort=this.set==='products'?'income_gross':'income_gross';this.order='desc';this.loadDetails();};
      $('analytics-detail-form').onsubmit=e=>{e.preventDefault();this.page=1;this.loadDetails();};
      $('analytics-sort').onchange=()=>{const [field,order]=$('analytics-sort').value.split(':');this.sort=field;this.order=order;this.page=1;this.loadDetails();};
      $('analytics-prev').onclick=()=>{if(this.page>1){this.page--;this.loadDetails();}};
      $('analytics-next').onclick=()=>{this.page++;this.loadDetails();};
      setInterval(()=>{if(this.active()&&['queued','running'].includes(this.job?.status)&&!this.loading)this.load();},15000);
      if(typeof ResizeObserver==='function')new ResizeObserver(entries=>{const width=Math.round(entries[0].contentRect.width);if(width&&width!==this.chartWidth){this.chartWidth=width;if(this.snapshot)this.renderChart();}}).observe($('analytics-chart'));
    }
    reset(){clearTimeout(this.filterTimer);this.flex?.reset();this.cache?.clear();clearTimeout(this.dateTimer);this.epoch++;this.detailEpoch++;this.snapshot=null;this.job=null;this.loading=false;this.syncing=false;this.downloading=false;this.range=null;this.latestRange=null;$('analytics-latest').hidden=true;$('analytics-content').hidden=true;$('analytics-empty').hidden=false;$('analytics-empty').textContent='选择日期区间，查看已同步的经营数据。';for(const id of ['analytics-table','analytics-kpis','analytics-chart','analytics-platforms','analytics-refunds','analytics-insights','analytics-ratios','analytics-costs','analytics-operating-metrics'])$(id).replaceChildren();$('analytics-status').textContent='';$('analytics-sync').disabled=false;}
    params(){return new URLSearchParams({from:this.range.from,to:this.range.to,...this.filterUI.params()}).toString();}
    async load(reset=false,autoSync=false,keepContent=false){
      if(this.loading&&!reset)return;
      const initial=!this.range;
      if(reset||!this.range){const from=$('analytics-from').value,to=$('analytics-to').value;if(!from||!to||from>to||(Date.parse(to)-Date.parse(from))/86400000>89){this.announce('请选择不超过 90 天的有效日期区间。');return;}this.range={from,to};if(!keepContent)this.snapshot=null;this.page=1;this.detailEpoch++;if(!keepContent){$('analytics-content').hidden=true;$('analytics-empty').hidden=false;}$('analytics-empty').textContent='正在读取云端数据…';}
      const epoch=++this.epoch;this.loading=true;$('analytics-query').disabled=true;
      const key=this.params(),cached=this.cache.get(key);if(cached){this.snapshot=cached.snapshot;this.filterUI.update(cached.filterOptions);$('analytics-empty').hidden=true;$('analytics-content').hidden=false;this.renderOverview();this.loadDetails();}
      try{
        const r=await this.request('/api/analytics?'+this.params());if(epoch!==this.epoch)return;
        const changed=r.snapshot?.id!==this.snapshot?.id;this.snapshot=r.snapshot;this.job=r.job;this.connector=r.connector;this.latestRange=r.latestRange;this.filterUI.update(r.filterOptions);$('analytics-latest').hidden=!!this.snapshot||!this.latestRange;this.renderStatus();
        if(this.snapshot){this.cache.set(key,r);if(this.cache.size>20)this.cache.delete(this.cache.keys().next().value);}
        $('analytics-empty').hidden=!!this.snapshot;$('analytics-content').hidden=!this.snapshot;
        if(this.snapshot){this.renderOverview();if(changed||reset)this.loadDetails();}
        else{$('finance-filter-status').textContent='当前日期尚未缓存，暂无法应用财务筛选。';$('analytics-empty').textContent='该日期区间尚未缓存，正在等待内网连接器补齐数据。已缓存的日期可直接筛选，无需重新读取 ERP。';}
        const needsData=!this.snapshot||(this.snapshot.syncNeeded??Object.values(this.snapshot.sets).some(set=>set.status!=='complete'));
        if((initial||autoSync)&&needsData&&!['queued','running'].includes(this.job?.status))await this.queue(epoch);
      }catch(e){if(epoch!==this.epoch)return;if(e.status===401)this.expire();else{$('analytics-status').textContent=e.message;if(keepContent)$('finance-filter-status').textContent='筛选未成功，当前保留上次结果，请重新筛选。'+e.message;if(!this.snapshot)$('analytics-empty').textContent='暂时无法读取云端数据，请重新查询。';}}
      finally{if(epoch===this.epoch){this.loading=false;$('analytics-query').disabled=false;$('analytics-content').setAttribute('aria-busy','false');}}
    }
    renderStatus(){
      const connector=this.connector?.online?'内网连接器在线':'内网连接器离线';let job='';
      if(this.job?.status==='queued')job=this.connector?.online?' · 等待同步':' · 已排队，内网电脑恢复连接后同步';
      if(this.job?.status==='running')job=' · 正在补齐逐日缓存'+(this.job.totalDays?'（'+(this.job.completedDays?.length||0)+' / '+this.job.totalDays+' 天）':'');
      if(this.job?.status==='failed')job=' · '+this.job.message;
      $('analytics-status').textContent=connector+job;
      $('analytics-connection').textContent=this.connector?.online?'连接器在线':'等待内网连接';$('analytics-connection').dataset.online=String(!!this.connector?.online);
      $('analytics-sync').disabled=this.syncing||['queued','running'].includes(this.job?.status);$('analytics-sync').textContent=['queued','running'].includes(this.job?.status)?'同步进行中…':'更新当前区间';
      $('analytics-updated').textContent='缓存更新：'+time.format(this.snapshot?.updatedAt,this.zone)+' · '+time.zones[this.zone];
      $('analytics-cache-state').textContent=this.snapshot?(this.snapshot.cacheMode==='daily'?'逐日缓存 · 当前区间直接汇总':this.snapshot.cacheMode==='interval-slice'?'已缓存销售与退款 · 正在补齐平台 / SKU 维度':'云端缓存 · 当前日期区间'):'未缓存的日期将在后台补齐';
    }
    async queue(epoch=this.epoch){
      const range={...this.range},key=range.from+'_'+range.to;this.queues??=new Map();
      let pending=this.queues.get(key);if(!pending){pending=this.request('/api/analytics/sync',range);this.queues.set(key,pending);}
      try{const r=await pending;if(epoch!==this.epoch)return;this.job=r.job;this.connector=r.connector;this.renderStatus();}
      finally{if(this.queues.get(key)===pending)this.queues.delete(key);}
    }
    async sync(){
      if(this.syncing)return;clearTimeout(this.dateTimer);const from=$('analytics-from').value,to=$('analytics-to').value;if(!from||!to||from>to||(Date.parse(to)-Date.parse(from))/86400000>89){this.announce('请选择不超过 90 天的有效日期区间。');return;}if(!this.range||this.range.from!==from||this.range.to!==to)await this.load(true);if(!this.range||this.range.from!==from||this.range.to!==to)return;
      const epoch=this.epoch;this.syncing=true;$('analytics-sync').disabled=true;
      try{await this.queue(epoch);}
      catch(e){if(epoch===this.epoch){if(e.status===401)this.expire();else this.announce(e.message);}}
      finally{this.syncing=false;if(epoch===this.epoch)this.renderStatus();}
    }
    renderOverview(){
      const s=this.snapshot,t=s.totals;
      $('analytics-scope').textContent=s.range.from+' 至 '+s.range.to+' · 发货日期 · 金额按 ERP 报表原值'+(s.totalsBasis?' · '+s.totalsBasis:'');$('finance-filter-status').textContent=s.totalsMessage||s.filterMessages?.join(' ')|| (Object.keys(this.filterUI.filters).length?'已应用所选条件；退款账号、国家、状态及原因仅影响退款申请记录。':'');
      const kpis=[['销售收入',t.income_gross,'income_gross','退款前的收入'],['净销售收入',t.income_sales_gross,'income_sales_gross','以 ERP 净收入字段为准'],['退款金额',t.refund_income_gross===null?null:Math.abs(t.refund_income_gross),'refund_income_gross','经营周报退款调整的绝对值'],['利润',t.profit_gross,'profit_gross','ERP 报表利润'],['广告费用',t.advertising_fee_gross===null?null:Math.abs(t.advertising_fee_gross),'advertising_fee_gross','费用取绝对值'],['销售件数',t.order_qty,'order_qty','件数不等于订单数']];
      $('analytics-kpis').replaceChildren(...kpis.map(([label,value,key,note],i)=>{const card=el('article','analytics-kpi');card.dataset.tone=['blue','teal','peach','lilac','rose','blue'][i];card.append(el('span','analytics-kpi-label',label),el('strong',value!==null&&value<0?'is-negative':'',compact(value)),el('small','',note));card.title=metrics[key]+': '+format(value,2);return card;}));
      const rates=[['退款收入占比',pct(t.refund_income_gross===null?null:Math.abs(t.refund_income_gross),t.income_gross)],['利润率',pct(t.profit_gross,t.income_sales_gross)],['整体广告费用率',pct(t.advertising_fee_gross===null?null:Math.abs(t.advertising_fee_gross),t.income_sales_gross)]];
      $('analytics-ratios').replaceChildren(...rates.map(([label,value])=>{const n=el('div');n.append(el('span','',label),el('strong',value!==null&&value<0?'is-negative':'',value===null?'—':format(value,2)+'%'));return n;}));
      const unavailable=Object.entries(s.sets).filter(([,set])=>set.status!=='complete').map(([key])=>labels[key]);$('analytics-completeness').textContent=unavailable.length?unavailable.join('、')+'在当前条件下暂不可用；原因见对应模块提示。':'本次四类数据均已通过全量校验，页汇总已剔除。';
      this.renderChart();this.renderPlatforms();this.renderRefunds();this.renderInsights();
      this.renderCosts();this.flex?.sync(this.range,this.snapshot.id);
    }
    renderCosts(){
      const t=this.snapshot.totals,items=[['采购费用','purchase_gross'],['平台佣金','commission_gross'],['头程费用','head_way_ship_fee'],['海外仓发货','overseas_warehouse_ship'],['广告费用','advertising_fee_gross']],max=Math.max(1,...items.map(([,key])=>Math.abs(t[key]||0)));
      this.costSort??={key:'amount',order:'desc'};const ranked=items.map(([name,key])=>({name,key,amount:t[key]===null?null:Math.abs(t[key])})).sort((a,b)=>ui.compare(a,b,this.costSort.key,this.costSort.order));ui.rankControls($('analytics-costs'),[['name','费用项'],['amount','金额']],this.costSort,(key,order)=>{this.costSort={key,order};this.renderCosts();});
      $('analytics-costs').replaceChildren(...ranked.map(({name:label,key})=>{const row=el('div','analytics-rank-row'),heading=el('div');heading.append(el('span','',label),el('strong','',compact(t[key]===null?null:Math.abs(t[key]))));const bar=el('div','analytics-bar'),fill=el('span');fill.style.width=(t[key]===null?0:Math.abs(t[key])/max*100)+'%';bar.append(fill);row.append(heading,bar);return row;}));
      const skuBasis=this.snapshot.totalsBasis?.startsWith('SKU');const values=[[skuBasis?'订单数（SKU 口径累加）':'订单数',t.order_count],[skuBasis?'净收入 / SKU 口径订单数':'净销售客单价',t.order_count&&t.income_sales_gross!==null?t.income_sales_gross/t.order_count:null],['销售利润',t.sales_profit_gross],['产品利润',t.product_profit_gross]];
      $('analytics-operating-metrics').replaceChildren(...values.map(([name,value])=>{const item=el('div','analytics-operating-metric');item.append(el('span','',name),el('strong',value!==null&&value<0?'is-negative':'',compact(value)));return item;}));
    }
    renderChart(){
      if(!this.snapshot)return;const field=$('analytics-chart-metric').value,rows=[...this.snapshot.daily].sort((a,b)=>a.group_name.localeCompare(b.group_name)),root=$('analytics-chart');root.replaceChildren();
      if(this.snapshot.sets.daily.status!=='complete'){root.append(el('p','analytics-no-data',this.snapshot.sets.daily.message||'日期趋势暂不可用。'));return;}if(!rows.length){root.append(el('p','analytics-no-data','该区间没有日报明细。'));return;}
      const data=rows.map(r=>({date:r.group_name,value:r[field]===null?null:field==='refund_income_gross'?Math.abs(r[field]):r[field]})),values=data.map(r=>r.value).filter(v=>v!==null);
      if(!values.length){root.append(el('p','analytics-no-data','该指标未提供数值，不能按零绘图。'));return;}
      const W=Math.max(320,Math.min(900,root.clientWidth||900)),H=W<500?250:280,L=64,R=18,T=20,B=42,max=Math.max(0,...values)||1,min=Math.min(0,...values),span=max-min||1,x=i=>L+(W-L-R)*(data.length===1?.5:i/(data.length-1)),y=v=>T+(max-v)/span*(H-T-B);
      const chart=svg('svg',{viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':metrics[field]+'每日趋势。详细数值可在下方销售日报中查看。'});
      for(let i=0;i<5;i++){const value=min+span*i/4,yy=y(value);chart.append(svg('line',{x1:L,x2:W-R,y1:yy,y2:yy,stroke:'#e6edf5','stroke-dasharray':'3 5'}),svg('text',{x:L-10,y:yy+4,'text-anchor':'end',fill:'#8b9bb1','font-size':11},compact(value)));}
      let segment=[];const append=()=>{if(segment.length)chart.append(svg('polyline',{points:segment.join(' '),fill:'none',stroke:field==='refund_income_gross'?'#dfaa80':field==='profit_gross'?'#9c8bce':'#6d92da','stroke-width':3,'stroke-linecap':'round','stroke-linejoin':'round'}));segment=[];};
      data.forEach((row,i)=>{if(row.value===null){append();return;}segment.push(x(i)+','+y(row.value));});append();
      data.forEach((row,i)=>{if(row.value===null)return;const circle=svg('circle',{cx:x(i),cy:y(row.value),r:4,fill:'#6d92da',stroke:'#fff','stroke-width':2});circle.append(svg('title',{},row.date+' · '+metrics[field]+' '+format(row.value)));chart.append(circle);});
      const tickIndexes=[...new Set([0,Math.floor((data.length-1)/3),Math.floor((data.length-1)*2/3),data.length-1])];for(const i of tickIndexes)chart.append(svg('text',{x:x(i),y:H-13,'text-anchor':i===0?'start':i===data.length-1?'end':'middle',fill:'#8799b3','font-size':11},data[i].date.slice(5)));
      root.append(chart);ui.tooltip(root,chart,{rows:data,width:W,height:H,left:L,right:R,top:T,bottom:B,x,lines:r=>[r.date,metrics[field]+'：'+format(r.value,2)]});
    }
    renderPlatforms(){
      const root=$('analytics-platforms');root.replaceChildren();if(this.snapshot.sets.platforms.status!=='complete'){root.append(el('p','analytics-no-data',this.snapshot.sets.platforms.message||'平台分析尚未取得完整数据。'));return;}
      const rows=[...this.snapshot.platforms].sort((a,b)=>(b.income_gross??-Infinity)-(a.income_gross??-Infinity)),max=Math.max(1,...rows.map(r=>r.income_gross??0));
      this.platformSort??={key:'income_gross',order:'desc'};rows.sort((a,b)=>ui.compare(a,b,this.platformSort.key,this.platformSort.order));ui.rankControls(root,[['group_name','平台'],['income_gross','销售收入']],this.platformSort,(key,order)=>{this.platformSort={key,order};this.renderPlatforms();});
      if(!rows.length)root.append(el('p','analytics-no-data','该区间没有平台明细。'));
      for(const row of rows){const box=el('div','analytics-rank-row'),heading=el('div');heading.append(el('span','',row.group_name),el('strong','',compact(row.income_gross)));const bar=el('div','analytics-bar'),fill=el('span');fill.style.width=Math.max(0,(row.income_gross??0)/max*100)+'%';bar.append(fill);box.append(heading,bar);root.append(box);}
    }
    renderRefunds(){
      const root=$('analytics-refunds');root.replaceChildren();$('analytics-refund-count').textContent='按申请日期统计，含不同处理状态';const groups=this.snapshot.refundGroups;
      if(!groups){root.append(el('p','analytics-no-data',this.snapshot.sets.refunds.message||'退款订单未取得完整数据，请勿将其视为零。'));return;}
      const rows=[...groups.cause],total=groups.cause.reduce((n,g)=>n+g.count,0);$('analytics-refund-count').textContent=format(total)+' 条退款申请记录';
      this.refundSort??={key:'count',order:'desc'};rows.sort((a,b)=>ui.compare(a,b,this.refundSort.key,this.refundSort.order));ui.rankControls(root,[['name','原因'],['count','申请记录数']],this.refundSort,(key,order)=>{this.refundSort={key,order};this.renderRefunds();});
      for(const row of rows){const n=el('div','analytics-reason-row');n.append(el('span','',row.name),el('strong','',format(row.count)+' 条'),el('small','',format(total?row.count/total*100:0,1)+'%'));root.append(n);}
      if(!rows.length)root.append(el('p','analytics-no-data','该申请日期区间没有退款记录。'));
      const status=el('div','analytics-status-tags');for(const g of groups.status)status.append(el('span','',g.name+' '+format(g.count)));root.append(status);
    }
    renderInsights(){
      const t=this.snapshot.totals,items=[];
      if(t.profit_gross!==null)items.push(t.profit_gross<0?'当前区间利润为负 '+compact(Math.abs(t.profit_gross))+'。建议先查看 SKU 分析中的亏损排序，再核对广告、采购与履约费用。':'当前区间利润 '+compact(t.profit_gross)+'。可结合 SKU 利润和平台结构检查增长质量。');
      const rate=pct(t.refund_income_gross===null?null:Math.abs(t.refund_income_gross),t.income_gross);if(rate!==null)items.push('经营周报退款收入占销售收入 '+format(rate,2)+'%。此项是金额比率，不能替代按订单追踪的退货率。');
      const top=[...this.snapshot.platforms].filter(r=>r.income_gross!==null).sort((a,b)=>b.income_gross-a.income_gross)[0];if(top&&t.income_gross>0)items.push('销售收入最高的平台为 '+top.group_name+'，占整体收入 '+format(top.income_gross/t.income_gross*100,1)+'%。');
      $('analytics-insights').replaceChildren(...items.map((value,i)=>{const n=el('div','analytics-insight');n.append(el('span','analytics-insight-index','0'+(i+1)),el('p','',value));return n;}));
    }
    async loadDetails(){
      if(!this.snapshot)return;const epoch=++this.detailEpoch,set=this.set,query=$('analytics-detail-search').value.trim();
      for(const b of document.querySelectorAll('[data-analytics-set]'))b.setAttribute('aria-pressed',String(b.dataset.analyticsSet===set));
      for(const b of document.querySelectorAll('[data-analytics-columns]')){b.setAttribute('aria-pressed',String(b.dataset.analyticsColumns===this.columnGroup));b.hidden=set==='refunds';}
      $('analytics-sort').hidden=set!=='products'&&set!=='platforms';$('analytics-sort').value=this.sort+':'+this.order;
      $('analytics-export').disabled=true;$('analytics-prev').disabled=true;$('analytics-next').disabled=true;$('analytics-page-label').textContent='正在读取明细…';
      if(this.snapshot.sets[set].status!=='complete'){$('analytics-table').replaceChildren();$('analytics-page-label').textContent=this.snapshot.sets[set].message||'当前日期的该维度尚未缓存，补齐后会自动显示；销售汇总可先查看。';return;}
      try{
        const r=await this.request('/api/analytics/data?'+this.params()+'&'+new URLSearchParams({set,page:String(this.page),q:query,sort:this.sort,order:this.order,all:'1'}));if(epoch!==this.detailEpoch)return;
        const columns=this.columnGroup==='costs'?[['income_sales_gross','净销售收入'],['purchase_gross','采购费用'],['commission_gross','平台佣金'],['head_way_ship_fee','头程费用'],['overseas_warehouse_ship','海外仓发货'],['advertising_fee_gross','广告费用']]:this.columnGroup==='profits'?[['income_gross','销售收入'],['income_sales_gross','净销售收入'],['product_profit_gross','产品利润'],['sales_profit_gross','销售利润'],['profit_gross','利润'],['order_count','订单数']]:[['income_gross','销售收入'],['income_sales_gross','净销售收入'],['refund_income_gross','退款收入调整'],['profit_gross','利润'],['advertising_fee_gross','广告费用'],['order_qty','件数'],['order_count','订单数']];
        const fields=set==='refunds'?[['sku','SKU'],['apply_time','申请时间（ERP 原始）'],['refund_time','处理时间（ERP 原始）'],['sale_account','销售账号'],['audit_state_text','状态'],['order_refund_price_rmb','申请退款金额（RMB）'],['first_refund_cause','退款原因']]:[['group_name',set==='daily'?'日期':set==='platforms'?'平台':'SKU'],...columns];
        const head=el('thead'),hr=el('tr');for(const [key,label]of fields)hr.append(ui.header(label,key,this.sort,this.order,(sort,order)=>{this.sort=sort;this.order=order;this.page=1;this.loadDetails();}));head.append(hr);const body=el('tbody');
        for(const row of r.rows){const tr=el('tr');for(const [key]of fields){const value=row[key],td=el('td',typeof value==='number'&&value<0?'is-negative':'',typeof value==='number'?format(value,2):value??'—');td.title=value===null||value===undefined?'未提供':String(value);tr.append(td);}body.append(tr);}
        if(!r.rows.length){const tr=el('tr'),td=el('td','analytics-no-data','没有匹配的明细。');td.colSpan=fields.length;tr.append(td);body.append(tr);}
        $('analytics-table').replaceChildren(head,body);$('analytics-page-label').textContent='共 '+format(r.total)+' 条 · 卡片内滚动查看全部结果';$('analytics-prev').hidden=true;$('analytics-next').hidden=true;$('analytics-export').disabled=false;
      }catch(e){if(epoch!==this.detailEpoch)return;if(e.status===401)this.expire();else $('analytics-page-label').textContent=e.message;}
    }
    async export(){
      if(!this.snapshot||this.downloading)return;const epoch=this.epoch,range={...this.range},set=this.set;this.downloading=true;$('analytics-export').disabled=true;
      try{const blob=await this.download('/api/analytics/export?'+this.params()+'&'+new URLSearchParams({set,q:$('analytics-detail-search').value.trim(),sort:this.sort,order:this.order,all:'1'}));if(epoch!==this.epoch)return;const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='ERP-'+labels[set]+'-'+range.from+'-'+range.to+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);this.announce('已下载当前筛选下的完整明细 CSV。');}
      catch(e){if(epoch===this.epoch){if(e.status===401)this.expire();else this.announce(e.message);}}
      finally{this.downloading=false;if(epoch===this.epoch)$('analytics-export').disabled=false;}
    }
  }
  window.IcemenAnalytics=Analytics;
})();
