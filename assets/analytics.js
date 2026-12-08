(() => {
  'use strict';
  const $=id=>document.getElementById(id),el=(tag,cls,value)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=value;return n;};
  const format=(v,d=0)=>v===null||v===undefined?'—':Number(v).toLocaleString('zh-CN',{maximumFractionDigits:d}),pct=(a,b)=>a===null||b===null||!b?null:a/b*100;
  const dateText=d=>d?new Date(d).toLocaleString('zh-CN',{hour12:false}):'尚未同步';
  const labels={daily:'销售日报',platforms:'平台分析',products:'SKU 分析',refunds:'退款订单'};
  const metrics={income_gross:'销售收入',income_sales_gross:'净销售收入',refund_income_gross:'退款收入调整',profit_gross:'利润',advertising_fee_gross:'广告费用',order_qty:'销售件数',order_count:'订单数'};
  function recent(days){const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10),end=Date.parse(today+'T00:00:00Z')-86400000;return {from:new Date(end-(days-1)*86400000).toISOString().slice(0,10),to:new Date(end).toISOString().slice(0,10)};}
  function compact(v){return v===null?'—':Math.abs(v)>=10000?(v/10000).toLocaleString('zh-CN',{maximumFractionDigits:1})+' 万':format(v);}
  function svg(tag,attrs={},value){const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v]of Object.entries(attrs))n.setAttribute(k,v);if(value!==undefined)n.textContent=value;return n;}
  class Analytics {
    constructor(options){
      Object.assign(this,options);this.epoch=0;this.detailEpoch=0;this.set='daily';this.page=1;this.sort='income_gross';this.order='desc';this.snapshot=null;
      const r=recent(30);$('analytics-from').value=r.from;$('analytics-to').value=r.to;
      $('analytics-range-form').onsubmit=e=>{e.preventDefault();this.load(true);};
      for(const button of document.querySelectorAll('[data-analytics-days]'))button.onclick=()=>{const days=button.dataset.analyticsDays,r=days==='month'?{from:recent(1).to.slice(0,8)+'01',to:recent(1).to}:recent(Number(days));if(r.from>r.to)r.from=r.to;$('analytics-from').value=r.from;$('analytics-to').value=r.to;this.load(true);};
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
    reset(){this.epoch++;this.detailEpoch++;this.snapshot=null;this.job=null;this.loading=false;this.syncing=false;this.downloading=false;this.range=null;this.latestRange=null;$('analytics-latest').hidden=true;$('analytics-content').hidden=true;$('analytics-empty').hidden=false;$('analytics-empty').textContent='选择日期区间，查看已同步的经营数据。';for(const id of ['analytics-table','analytics-kpis','analytics-chart','analytics-platforms','analytics-refunds','analytics-insights','analytics-ratios'])$(id).replaceChildren();$('analytics-status').textContent='';$('analytics-sync').disabled=false;}
    params(){return new URLSearchParams({from:this.range.from,to:this.range.to}).toString();}
    async load(reset=false){
      if(this.loading&&!reset)return;
      const initial=!this.range;
      if(reset||!this.range){const from=$('analytics-from').value,to=$('analytics-to').value;if(!from||!to||from>to||(Date.parse(to)-Date.parse(from))/86400000>89){this.announce('请选择不超过 90 天的有效日期区间。');return;}this.range={from,to};this.snapshot=null;this.page=1;this.detailEpoch++;$('analytics-content').hidden=true;$('analytics-empty').hidden=false;$('analytics-empty').textContent='正在读取云端数据…';}
      const epoch=++this.epoch;this.loading=true;$('analytics-query').disabled=true;
      try{
        const r=await this.request('/api/analytics?'+this.params());if(epoch!==this.epoch)return;
        const changed=r.snapshot?.id!==this.snapshot?.id;this.snapshot=r.snapshot;this.job=r.job;this.connector=r.connector;this.latestRange=r.latestRange;$('analytics-latest').hidden=!!this.snapshot||!this.latestRange;this.renderStatus();
        if(initial&&!r.snapshot&&r.latestRange){$('analytics-from').value=r.latestRange.from;$('analytics-to').value=r.latestRange.to;this.announce('当前区间尚未同步，已打开最近可用的数据。');this.load(true);return;}
        $('analytics-empty').hidden=!!this.snapshot;$('analytics-content').hidden=!this.snapshot;
        if(this.snapshot){this.renderOverview();if(changed||reset)this.loadDetails();}
        else $('analytics-empty').textContent='这个日期区间尚未同步。点击“立即同步”，由内网电脑读取 ERP 后更新到这里。';
      }catch(e){if(epoch!==this.epoch)return;if(e.status===401)this.expire();else{$('analytics-status').textContent=e.message;if(!this.snapshot)$('analytics-empty').textContent='暂时无法读取云端数据，请重新查询。';}}
      finally{if(epoch===this.epoch){this.loading=false;$('analytics-query').disabled=false;}}
    }
    renderStatus(){
      const connector=this.connector?.online?'内网连接器在线':'内网连接器离线';let job='';
      if(this.job?.status==='queued')job=this.connector?.online?' · 等待同步':' · 已排队，内网电脑恢复连接后同步';
      if(this.job?.status==='running')job=' · 正在读取 ERP 并校验完整性';
      if(this.job?.status==='failed')job=' · '+this.job.message;
      $('analytics-status').textContent=connector+job;
      $('analytics-connection').textContent=this.connector?.online?'连接器在线':'等待内网连接';$('analytics-connection').dataset.online=String(!!this.connector?.online);
      $('analytics-sync').disabled=this.syncing||['queued','running'].includes(this.job?.status);$('analytics-sync').textContent=['queued','running'].includes(this.job?.status)?'同步进行中…':'立即同步';
      $('analytics-updated').textContent='最后同步：'+dateText(this.snapshot?.updatedAt);
    }
    async sync(){
      if(this.syncing)return;const from=$('analytics-from').value,to=$('analytics-to').value;if(!from||!to||from>to||(Date.parse(to)-Date.parse(from))/86400000>89){this.announce('请选择不超过 90 天的有效日期区间。');return;}if(!this.range||this.range.from!==from||this.range.to!==to)await this.load(true);if(!this.range||this.range.from!==from||this.range.to!==to)return;
      const epoch=this.epoch;this.syncing=true;$('analytics-sync').disabled=true;
      try{const r=await this.request('/api/analytics/sync',{...this.range});if(epoch!==this.epoch)return;this.job=r.job;this.connector=r.connector;this.renderStatus();}
      catch(e){if(epoch===this.epoch){if(e.status===401)this.expire();else this.announce(e.message);}}
      finally{this.syncing=false;if(epoch===this.epoch)this.renderStatus();}
    }
    renderOverview(){
      const s=this.snapshot,t=s.totals;
      $('analytics-scope').textContent=s.range.from+' 至 '+s.range.to+' · 发货日期 · 金额按 ERP 报表原值';
      const kpis=[['销售收入',t.income_gross,'income_gross','退款前的收入'],['净销售收入',t.income_sales_gross,'income_sales_gross','以 ERP 净收入字段为准'],['退款金额',t.refund_income_gross===null?null:Math.abs(t.refund_income_gross),'refund_income_gross','经营周报退款调整的绝对值'],['利润',t.profit_gross,'profit_gross','ERP 报表利润'],['广告费用',t.advertising_fee_gross===null?null:Math.abs(t.advertising_fee_gross),'advertising_fee_gross','费用取绝对值'],['销售件数',t.order_qty,'order_qty','件数不等于订单数']];
      $('analytics-kpis').replaceChildren(...kpis.map(([label,value,key,note],i)=>{const card=el('article','analytics-kpi');card.dataset.tone=['blue','teal','peach','lilac','rose','blue'][i];card.append(el('span','analytics-kpi-label',label),el('strong',value!==null&&value<0?'is-negative':'',compact(value)),el('small','',note));card.title=metrics[key]+': '+format(value);return card;}));
      const rates=[['退款收入占比',pct(t.refund_income_gross===null?null:Math.abs(t.refund_income_gross),t.income_gross)],['利润率',pct(t.profit_gross,t.income_sales_gross)],['整体广告费用率',pct(t.advertising_fee_gross===null?null:Math.abs(t.advertising_fee_gross),t.income_sales_gross)]];
      $('analytics-ratios').replaceChildren(...rates.map(([label,value])=>{const n=el('div');n.append(el('span','',label),el('strong',value!==null&&value<0?'is-negative':'',value===null?'—':format(value,2)+'%'));return n;}));
      const unavailable=Object.entries(s.sets).filter(([,set])=>set.status!=='complete').map(([key])=>labels[key]);$('analytics-completeness').textContent=unavailable.length?'销售日报已完整校验；'+unavailable.join('、')+'暂不可用。':'本次四类数据均已通过全量校验，页汇总已剔除。';
      this.renderChart();this.renderPlatforms();this.renderRefunds();this.renderInsights();
    }
    renderChart(){
      if(!this.snapshot)return;const field=$('analytics-chart-metric').value,rows=[...this.snapshot.daily].sort((a,b)=>a.group_name.localeCompare(b.group_name)),root=$('analytics-chart');root.replaceChildren();
      if(!rows.length){root.append(el('p','analytics-no-data','该区间没有日报明细。'));return;}
      const data=rows.map(r=>({date:r.group_name,value:r[field]===null?null:field==='refund_income_gross'?Math.abs(r[field]):r[field]})),values=data.map(r=>r.value).filter(v=>v!==null);
      if(!values.length){root.append(el('p','analytics-no-data','该指标未提供数值，不能按零绘图。'));return;}
      const W=Math.max(320,Math.min(900,root.clientWidth||900)),H=W<500?250:280,L=64,R=18,T=20,B=42,max=Math.max(0,...values)||1,min=Math.min(0,...values),span=max-min||1,x=i=>L+(W-L-R)*(data.length===1?.5:i/(data.length-1)),y=v=>T+(max-v)/span*(H-T-B);
      const chart=svg('svg',{viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':metrics[field]+'每日趋势。详细数值可在下方销售日报中查看。'});
      for(let i=0;i<5;i++){const value=min+span*i/4,yy=y(value);chart.append(svg('line',{x1:L,x2:W-R,y1:yy,y2:yy,stroke:'#e6edf5','stroke-dasharray':'3 5'}),svg('text',{x:L-10,y:yy+4,'text-anchor':'end',fill:'#8b9bb1','font-size':11},compact(value)));}
      let segment=[];const append=()=>{if(segment.length)chart.append(svg('polyline',{points:segment.join(' '),fill:'none',stroke:field==='refund_income_gross'?'#dfaa80':field==='profit_gross'?'#9c8bce':'#6d92da','stroke-width':3,'stroke-linecap':'round','stroke-linejoin':'round'}));segment=[];};
      data.forEach((row,i)=>{if(row.value===null){append();return;}segment.push(x(i)+','+y(row.value));});append();
      data.forEach((row,i)=>{if(row.value===null)return;const circle=svg('circle',{cx:x(i),cy:y(row.value),r:4,fill:'#6d92da',stroke:'#fff','stroke-width':2});circle.append(svg('title',{},row.date+' · '+metrics[field]+' '+format(row.value)));chart.append(circle);});
      const tickIndexes=[...new Set([0,Math.floor((data.length-1)/3),Math.floor((data.length-1)*2/3),data.length-1])];for(const i of tickIndexes)chart.append(svg('text',{x:x(i),y:H-13,'text-anchor':i===0?'start':i===data.length-1?'end':'middle',fill:'#8799b3','font-size':11},data[i].date.slice(5)));
      root.append(chart);
    }
    renderPlatforms(){
      const root=$('analytics-platforms');root.replaceChildren();if(this.snapshot.sets.platforms.status!=='complete'){root.append(el('p','analytics-no-data','平台分析尚未取得完整数据。'));return;}
      const rows=[...this.snapshot.platforms].sort((a,b)=>(b.income_gross??-Infinity)-(a.income_gross??-Infinity)).slice(0,6),max=Math.max(1,...rows.map(r=>r.income_gross??0));
      if(!rows.length)root.append(el('p','analytics-no-data','该区间没有平台明细。'));
      for(const row of rows){const box=el('div','analytics-rank-row'),heading=el('div');heading.append(el('span','',row.group_name),el('strong','',compact(row.income_gross)));const bar=el('div','analytics-bar'),fill=el('span');fill.style.width=Math.max(0,(row.income_gross??0)/max*100)+'%';bar.append(fill);box.append(heading,bar);root.append(box);}
    }
    renderRefunds(){
      const root=$('analytics-refunds');root.replaceChildren();$('analytics-refund-count').textContent='按申请日期统计，含不同处理状态';const groups=this.snapshot.refundGroups;
      if(!groups){root.append(el('p','analytics-no-data','退款订单未取得完整数据，请勿将其视为零。'));return;}
      const rows=groups.cause.slice(0,5),total=groups.cause.reduce((n,g)=>n+g.count,0);$('analytics-refund-count').textContent=format(total)+' 条退款申请记录';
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
      $('analytics-sort').hidden=set!=='products'&&set!=='platforms';$('analytics-sort').value=this.sort+':'+this.order;
      $('analytics-export').disabled=true;$('analytics-prev').disabled=true;$('analytics-next').disabled=true;$('analytics-table').replaceChildren();$('analytics-page-label').textContent='正在读取明细…';
      if(this.snapshot.sets[set].status!=='complete'){$('analytics-page-label').textContent='该数据未通过完整性校验，暂不可查看或下载。';return;}
      try{
        const r=await this.request('/api/analytics/data?'+this.params()+'&'+new URLSearchParams({set,page:String(this.page),q:query,sort:this.sort,order:this.order}));if(epoch!==this.detailEpoch)return;
        const fields=set==='refunds'?[['sku','SKU'],['apply_time','申请时间'],['refund_time','处理时间'],['sale_account','销售账号'],['audit_state_text','状态'],['order_refund_price_rmb','申请退款金额（RMB）'],['first_refund_cause','退款原因']]:[['group_name',set==='daily'?'日期':set==='platforms'?'平台':'SKU'],['income_gross','销售收入'],['income_sales_gross','净销售收入'],['refund_income_gross','退款收入调整'],['profit_gross','利润'],['advertising_fee_gross','广告费用'],['order_qty','件数'],['order_count','订单数']];
        const head=el('thead'),hr=el('tr');for(const [,label]of fields)hr.append(el('th','',label));head.append(hr);const body=el('tbody');
        for(const row of r.rows){const tr=el('tr');for(const [key]of fields){const value=row[key],td=el('td',typeof value==='number'&&value<0?'is-negative':'',typeof value==='number'?format(value,key==='order_refund_price_rmb'?2:0):value??'—');tr.append(td);}body.append(tr);}
        if(!r.rows.length){const tr=el('tr'),td=el('td','analytics-no-data','没有匹配的明细。');td.colSpan=fields.length;tr.append(td);body.append(tr);}
        $('analytics-table').append(head,body);$('analytics-page-label').textContent='共 '+format(r.total)+' 条 · 第 '+r.page+' / '+Math.max(1,Math.ceil(r.total/r.pageSize))+' 页';$('analytics-prev').disabled=r.page<=1;$('analytics-next').disabled=r.page*r.pageSize>=r.total;$('analytics-export').disabled=false;
      }catch(e){if(epoch!==this.detailEpoch)return;if(e.status===401)this.expire();else $('analytics-page-label').textContent=e.message;}
    }
    async export(){
      if(!this.snapshot||this.downloading)return;const epoch=this.epoch,range={...this.range},set=this.set;this.downloading=true;$('analytics-export').disabled=true;
      try{const blob=await this.download('/api/analytics/export?'+this.params()+'&'+new URLSearchParams({set,q:$('analytics-detail-search').value.trim(),sort:this.sort,order:this.order}));if(epoch!==this.epoch)return;const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='ERP-'+labels[set]+'-'+range.from+'-'+range.to+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);this.announce('已下载当前筛选下的完整明细 CSV。');}
      catch(e){if(epoch===this.epoch){if(e.status===401)this.expire();else this.announce(e.message);}}
      finally{this.downloading=false;if(epoch===this.epoch)$('analytics-export').disabled=false;}
    }
  }
  window.IcemenAnalytics=Analytics;
})();
