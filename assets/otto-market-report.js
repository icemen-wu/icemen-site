(() => {
'use strict';
const C=window.OttoMarketCore,$=id=>document.getElementById(id),SESSION='icemen.navigation.access';
const numberFormatter=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2}),num=v=>v===null||v===undefined||v===''?'—':numberFormatter.format(v),pct=v=>Number.isFinite(v)?(v*100).toFixed(1)+'%':'—',esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const categoryConfig={bikes:{label:'自行车',file:'catalog.json',source:'https://www.otto.de/fahrraeder/e-bikes/'},scooter:{label:'滑板车',file:'scooter.json',source:'https://www.otto.de/sport/sportausruestung/scooter/'},boxspring:{label:'箱床',file:'boxspring.json',source:'https://www.otto.de/moebel/betten/boxspringbetten/'}};
const defaultSpecs={batteryWh:['电池容量','Wh'],batteryAh:['电池容量','Ah'],batteryV:['电池电压','V'],motorW:['功率声明（含峰值）','W'],rangeKm:['声明续航','km'],wheelInch:['轮径','英寸'],tireWidthInch:['胎宽','英寸'],torqueNm:['扭矩','Nm'],gears:['档位数','档'],maxLoadKg:['允许总重量','kg'],frameHeightCm:['车架高度','cm']};
let api='',token='',until=0,data=null,snapshot=null,rows=[],state=null,activeSpecs=defaultSpecs;
let revs=[],negRevs=[],byPid=new Map();
function buildActiveSpecs(meta){const defs=Array.isArray(meta?.specDefinitions)?meta.specDefinitions:[];return defs.length?Object.fromEntries(defs.map(d=>Array.isArray(d)?[d[0],[d[1],d[2]]]:[d.key,[d.label,d.unit]])):defaultSpecs;}
function setHTML(id,html){$(id).innerHTML=html;}
function table(headers,body,cls){return `<div class="table-wrap"><table class="${cls||''}"><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${body||'<tr><td colspan="20" class="empty">暂无数据</td></tr>'}</tbody></table></div>`;}
function statText(s){return `${num(s.links)} 条链接，${num(s.families)} 个产品家族，${num(s.brands)} 个已识别品牌，${num(s.categories)} 个细分品类。`}

/* ---------- 聚合计算 ---------- */
function topicAgg(set){
  const m=new Map();
  for(const r of set){
    for(const ins of C.reviewInsights(r)){
      if(!m.has(ins.topic))m.set(ins.topic,{topic:ins.topic,count:0,positive:0,negative:0,evidence:ins.evidence});
      const g=m.get(ins.topic);g.count++;
      if(ins.sentiment==='正面表述')g.positive++;
      else if(ins.sentiment==='负面表述')g.negative++;
      if(!g.evidence)g.evidence=ins.evidence;
    }
  }
  return [...m.values()].sort((a,b)=>b.count-a.count||a.topic.localeCompare(b.topic,'zh'));
}
function painAgg(){
  const m=new Map();
  for(const r of negRevs){
    for(const ins of C.reviewInsights(r)){
      if(!m.has(ins.topic))m.set(ins.topic,{topic:ins.topic,neg:0,all:0,evidence:ins.evidence});
      m.get(ins.topic).neg++;
    }
  }
  for(const r of revs)for(const ins of C.reviewInsights(r)){const g=m.get(ins.topic);if(g)g.all++;}
  return [...m.values()].map(g=>({...g,rate:negRevs.length?g.neg/negRevs.length:0,share:revs.length?g.all/revs.length:0})).sort((a,b)=>b.neg-a.neg);
}
function brandAgg(){
  const map=new Map();
  for(const r of revs){
    const ps=(r.targetIds||[]).map(id=>byPid.get(id)).filter(Boolean);
    for(const p of ps){
      const b=p.brandKnown?p.brandNorm:'未知品牌';
      if(!map.has(b))map.set(b,{label:b,links:new Set(),reviews:0,neg:0,stars:0,ratings:[],prices:[],topics:new Map()});
      const g=map.get(b);g.links.add(p.productId);g.reviews++;g.stars+=Number(r.stars)||0;if(r.stars<=2)g.neg++;
      if(C.numeric(p.analysisPrice))g.prices.push(p.analysisPrice);
      if(C.numeric(p.rating))g.ratings.push(p.rating);
      for(const ins of C.reviewInsights(r))g.topics.set(ins.topic,(g.topics.get(ins.topic)||0)+1);
    }
  }
  return [...map.values()].map(g=>({label:g.label,links:g.links.size,reviews:g.reviews,neg:g.neg,negRate:g.reviews?g.neg/g.reviews:null,avgStar:g.reviews?g.stars/g.reviews:null,listingRating:g.ratings.length?g.ratings.reduce((a,b)=>a+b,0)/g.ratings.length:null,medianPrice:C.median(g.prices),topics:[...g.topics.entries()].sort((a,b)=>b[1]-a[1]).slice(0,3)})).sort((a,b)=>b.reviews-a.reviews);
}
function monthAgg(){
  const m=new Map();
  for(const r of revs){
    const d=C.reviewDate(r);if(!d)continue;const k=d.slice(0,7);
    if(!m.has(k))m.set(k,{period:k,count:0,bodies:0,low:0,stars:0,rated:0});
    const g=m.get(k);g.count++;if(r.body)g.bodies++;if(r.stars<=2)g.low++;if(C.numeric(r.stars)){g.stars+=r.stars;g.rated++;}
  }
  return [...m.values()].sort((a,b)=>a.period.localeCompare(b.period));
}
function calendarAgg(){
  const m=new Map();
  for(const r of revs){
    const d=C.reviewDate(r);if(!d)continue;const k=Number(d.slice(5,7));
    if(!m.has(k))m.set(k,{month:k,count:0});
    m.get(k).count++;
  }
  return [...m.values()].sort((a,b)=>a.month-b.month);
}
function riskBadge(rate){if(rate===null||!Number.isFinite(rate))return '<span class="badge blue">数据不足</span>';if(rate>=0.35)return '<span class="badge red">红线 · 高</span>';if(rate>=0.18)return '<span class="badge amber">中高频</span>';return '<span class="badge green">相对可控</span>';}

/* ---------- SVG 趋势图 ---------- */
function trendSVG(points,opts={}){
  const W=opts.w||850,H=opts.h||230,pad={l:42,r:16,t:16,b:28};
  const maxA=Math.max(1,...points.map(p=>p.a)),maxB=Math.max(1,...points.map(p=>p.b||0));
  const iw=W-pad.l-pad.r,ih=H-pad.t-pad.b;
  const x=i=>pad.l+(points.length<=1?iw/2:i*(iw/(points.length-1)));
  const ya=v=>pad.t+ih-(v/maxA*ih),yb=v=>pad.t+ih-(v/maxB*ih);
  const bw=Math.max(3,Math.min(26,iw/points.length*0.5));
  let bars='',labels='',line='',dots='';
  points.forEach((p,i)=>{
    bars+=`<rect x="${(x(i)-bw/2).toFixed(1)}" y="${ya(p.a).toFixed(1)}" width="${bw.toFixed(1)}" height="${(pad.t+ih-ya(p.a)).toFixed(1)}" fill="#7b9bea" rx="2"><title>${esc(p.label)}：${num(p.a)} 条评价</title></rect>`;
    if(p.b){dots+=`<circle cx="${x(i).toFixed(1)}" cy="${yb(p.b).toFixed(1)}" r="3.2" fill="#0d9488"><title>${esc(p.label)}：预估销量 ${num(p.b)}</title></circle>`;}
    if(points.length<=12||i%Math.ceil(points.length/12)===0)labels+=`<text x="${x(i).toFixed(1)}" y="${H-8}" font-size="9" fill="#8091aa" text-anchor="middle">${esc(p.short||p.label)}</text>`;
  });
  if(points.length>1){
    line=points.map((p,i)=>`${i?'L':'M'}${x(i).toFixed(1)},${yb(p.b||0).toFixed(1)}`).join(' ');
    line=`<path d="${line}" fill="none" stroke="#0d9488" stroke-width="2" stroke-linejoin="round"/>`;
  }
  return `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="日期趋势">${bars}${line}${dots}${labels}</svg>`;
}

/* ---------- 各板块渲染 ---------- */
function renderSummary(){
  const s=C.stats(rows),topBrand=C.groups(rows,'brandNorm')[0],topCat=C.groups(rows,'category')[0],tags=C.tagStats(rows.map(p=>({...p,tags:C.displayTags(p)}))),topTag=tags[0];
  const ratingRows=rows.filter(p=>C.numeric(p.rating)),rating=ratingRows.length?ratingRows.reduce((a,p)=>a+p.rating,0)/ratingRows.length:null;
  const negRate=revs.length?negRevs.length/revs.length:null;
  const sales=revs.length*20;
  setHTML('summary',`<span class="sec-tag">EXECUTIVE SUMMARY</span><h2>管理层摘要</h2><p>${statText(s)}当前可分析价格中位数为 <strong>€${num(s.median)}</strong>，价格覆盖 ${num(s.prices)} 条；公开评论数覆盖 ${num(s.reviewCoverage)} 条，评分覆盖 ${num(s.ratingCoverage)} 条。</p>
  <div class="kpis">
    <div class="kpi"><small>链接 / 子变体</small><strong>${num(s.links)}</strong><span>${num(s.families)} 个产品家族</span></div>
    <div class="kpi"><small>去重评价</small><strong>${num(revs.length)}</strong><span>按当前日期口径</span></div>
    <div class="kpi"><small>预估销量（×20）</small><strong>${num(sales)}</strong><span>自定义估算，非真实订单</span></div>
    <div class="kpi"><small>中差评率</small><strong>${negRate===null?'—':pct(negRate)}</strong><span>${num(negRevs.length)} 条 1–2 星</span></div>
    <div class="kpi"><small>价格中位数</small><strong>€${num(s.median)}</strong><span>范围 €${num(s.min)}–€${num(s.max)}</span></div>
    <div class="kpi"><small>平均评分</small><strong>${rating===null?'—':rating.toFixed(2)}</strong><span>${num(s.ratingCoverage)} 条有评分</span></div>
  </div>
  <div class="callout"><strong>初步判断：</strong>${topCat?`当前样本的最大结构机会集中在“${esc(topCat.label)}”，占筛选链接 ${pct(topCat.links/s.links)}。`:''}${topBrand?`品牌端由“${esc(topBrand.label)}”领跑，占 ${pct(topBrand.links/s.links)}；建议进一步验证该品牌的价格、参数和评价优势是否可复制。`:''}${topTag?`买点端“${esc(topTag.label)}”出现最多，但它来自公开页面归类，适合作为选品假设，不宜直接当作真实转化原因。`:''}${negRate!==null?`当前口径中差评率 ${pct(negRate)}，需结合下方痛点拆解与品牌差评率逐条核验。`:''}</div>`);
}
function renderPersona(){
  const city=C.reviewCityStats(data.reviews,rows,state?.reviewFilters||{}).slice(0,6);
  const pageTags=C.tagStats(rows.map(p=>({...p,tags:C.displayTags(p,'page')}))).slice(0,6);
  const cityRows=city.map((g,i)=>`<tr><td>${i+1}</td><td><strong>${esc(g.city)}</strong></td><td>${num(g.count)}</td><td>${num(g.bodies)}</td><td>${num(g.low)}</td><td>${num(g.avgRating)}</td><td>${num(g.estimatedSales)}</td></tr>`).join('');
  const tagBars=pageTags.map(t=>`<div class="risk"><strong>${esc(C.tagLabel(t.label))}</strong><div>${num(t.count)} 条链接 · ${pct(t.share)}<div class="bar"><i style="width:${(t.share*100).toFixed(1)}%"></i></div></div></div>`).join('')||'<p class="muted">当前无卖点标签</p>';
  setHTML('persona',`<span class="sec-tag teal">AUDIENCE</span><h2>人群与地域分布</h2><p class="sec-sub">按当前筛选链接的评论城市与页面卖点汇总；城市来自评论卡片“来自某地”，未提供城市的评价单列。</p>
  <h3>评论城市 Top ${city.length}</h3>${table(['排名','城市','评论数','有正文','1–2星','平均星级','预估销量'],cityRows)}
  <h3>页面卖点提及量（链接口径）</h3>${tagBars}`);
}
function renderDemand(){
  const page=C.tagStats(rows.map(p=>({...p,tags:C.displayTags(p,'page')}))),review=C.reviewTagStats(data.reviews,rows,state?.reviewFilters||{}),count=revs.length;
  const bars=(tags,unit)=>tags.map(t=>'<div class="risk"><strong>'+esc(C.tagLabel(t.label))+'</strong><div>'+num(t.count)+' '+unit+' · '+pct(t.share)+'<div class="bar"><i style="width:'+(t.share*100)+'%"></i></div></div></div>').join('')||'<p class="muted">当前无标签</p>';
  setHTML('demand',`<span class="sec-tag">DEMAND HYPOTHESES</span><h2>页面卖点与评论主题</h2><h3>页面具体卖点标签</h3><p>占当前 ${num(rows.length)} 条筛选链接；每链接每标签计一次。</p>${bars(page,'条链接')}
  <h3>评论标签</h3><p>占当前 ${num(count)} 条去重评价（含纯评分）；同一评价可有多个主题，提及不等于认可。</p>${bars(review,'条评价')}`);
}
function renderPain(){
  const pains=painAgg();const top=pains.slice(0,8);
  const cards=top.map((g,i)=>`<div class="pain-card ${i===0?'top':''}">
    <div class="pain-top"><span class="pain-name">${i+1}. ${esc(g.topic)}</span><span class="pain-rate" style="background:${g.rate>=0.35?'#fee2e2;color:#b91c1c':g.rate>=0.18?'#fef3c7;color:#b45309':'#eef2f7;color:#58739d'}">${pct(g.rate)} · ${num(g.neg)} 条</span></div>
    <div class="pain-meta">中差评命中 ${num(g.neg)} / ${num(negRevs.length)}；全部评价提及 ${num(g.all)}（${pct(g.share)}）</div>
    ${g.evidence?`<div class="pain-evidence">证据样例：${esc(g.evidence).slice(0,120)}</div>`:''}</div>`).join('')||'<p class="muted">当前口径下 1–2 星评论不足，无法归类痛点。</p>';
  setHTML('pain',`<span class="sec-tag red">VOC · 痛点拆解</span><div class="sec-head"><div><h2>核心用户痛点深度拆解</h2><p class="sec-sub">基于当前口径 ${num(negRevs.length)} 条 1–2 星中差评按主题归类；单条差评可命中多项主题，命中率 = 命中该主题的中差评 ÷ 中差评总数。</p></div><span class="badge red">1–2 星 n=${num(negRevs.length)}</span></div><div class="pain-grid">${cards}</div>`);
}
function renderBrands(){
  const gs=brandAgg(),top5=gs.slice(0,5).reduce((a,g)=>a+g.reviews,0);
  const rowsHtml=gs.slice(0,20).map(g=>`<tr><td class="rank">${gs.indexOf(g)+1}</td><td><strong>${esc(g.label)}</strong></td><td>${num(g.links)}</td><td>${num(g.reviews)}</td><td>${num(g.reviews*20)}</td><td>${g.avgStar===null?'—':g.avgStar.toFixed(2)}</td><td>${num(g.neg)}</td><td>${riskBadge(g.negRate)}</td><td>${g.negRate===null?'—':pct(g.negRate)}</td><td>€${num(g.medianPrice)}</td><td>${g.topics.map(t=>`<span class="chip">${esc(t[0])}·${t[1]}</span>`).join(' ')}</td></tr>`).join('');
  setHTML('brands',`<span class="sec-tag indigo">COMPETITIVE LANDSCAPE</span><h2>品牌竞争、评分与差评率对比</h2><p class="sec-sub">前五品牌合计覆盖 <strong>${gs.length?pct(top5/gs.reduce((a,g)=>a+g.reviews,0)):'—'}</strong> 的当前评价。差评率 = 该品牌关联 1–2 星评价 ÷ 关联评价总数；评价聚合自商品家族，不等同子变体真实口碑。</p>${table(['排名','品牌','链接','评论数','预估销量','评论均分','中差评数','风险等级','差评率','价格中位','主要评论主题'],rowsHtml,'matrix-table')}`);
}
function renderSeason(){
  const months=monthAgg(),cal=calendarAgg();
  const pts=months.map(m=>({label:m.period,short:m.period.slice(2),a:m.count,b:m.count*20}));
  const total=months.reduce((a,m)=>a+m.count,0);
  const peakCal=cal.slice().sort((a,b)=>b.count-a.count)[0];
  const offCal=cal.slice().sort((a,b)=>a.count-b.count)[0];
  const last3=months.slice(-3).reduce((a,m)=>a+m.count,0),prior=months.length>3?months.slice(0,-3).reduce((a,m)=>a+m.count,0):0;
  const calPts=cal.map(c=>({label:c.month+'月',short:String(c.month),a:c.count,b:0}));
  const calMax=Math.max(1,...cal.map(c=>c.count));
  const calBars=cal.map(c=>`<div class="risk" style="grid-template-columns:52px 1fr 70px"><strong>${c.month}月</strong><div class="bar"><i style="width:${(c.count/calMax*100).toFixed(1)}%"></i></div><div>${num(c.count)}</div></div>`).join('');
  const tableRows=months.map(m=>`<tr><td>${esc(m.period)}</td><td>${num(m.count)}</td><td>${num(m.bodies)}</td><td>${num(m.low)}</td><td>${m.rated?(m.stars/m.rated).toFixed(2):'—'}</td><td>${num(m.count*20)}</td><td>${total?pct(m.count/total):'—'}</td></tr>`).join('');
  setHTML('season',`<span class="sec-tag amber">SEASONALITY · 销量随日期变化</span><div class="sec-head"><div><h2>评论沉淀节奏与预估销量趋势</h2><p class="sec-sub">按评论实际发表日期汇总，评论编号全局去重；预估销量 = 当期评价数 ×20。评论日期反映口碑积累节奏，不等同真实成交日期；未采到的日期不能解释为零销量。</p></div></div>
  <div class="season-kpis">
    <div class="kpi"><small>累计去重评价</small><strong>${num(total)}</strong><span>当前日期口径</span></div>
    <div class="kpi"><small>旺季月份（自然月）</small><strong>${peakCal?peakCal.month+' 月':'—'}</strong><span>${peakCal?num(peakCal.count)+' 条评价':''}</span></div>
    <div class="kpi"><small>淡季月份（自然月）</small><strong>${offCal?offCal.month+' 月':'—'}</strong><span>${offCal?num(offCal.count)+' 条评价':''}</span></div>
    <div class="kpi"><small>近 3 个月</small><strong>${num(last3)}</strong><span>此前 ${num(prior)} 条</span></div>
  </div>
  <div class="season-wrap">
    <div class="chart-box"><h4>月度评价与预估销量趋势</h4><p>柱：评价数 · 折线：预估销量（×20）</p>${trendSVG(pts)}<div class="chart-legend"><span><i style="background:#7b9bea"></i>评价数</span><span><i style="background:#0d9488"></i>预估销量</span></div></div>
    <div class="chart-box"><h4>自然月季节性分布</h4><p>跨年份按 1–12 月聚合，用于观察旺淡季节奏</p>${calBars||'<p class="muted">无日期评价</p>'}</div>
  </div>
  <h3>月度明细</h3>${table(['发表月份','去重评价','有正文','1–2星','平均星级','预估销量','占比'],tableRows,'matrix-table')}`);
}
function renderStructure(){const gs=C.groups(rows,'category');setHTML('structure',`<span class="sec-tag">MARKET STRUCTURE</span><h2>品类结构与竞争入口</h2><p>按当前筛选结果统计，观察品类容量、价格和评价覆盖，识别值得继续拆解的入口。</p>${table(['细分品类','链接','占比','品牌','价格中位','评论覆盖','主要买点'],gs.slice(0,15).map(g=>`<tr><td><strong>${esc(g.label)}</strong></td><td>${num(g.links)}</td><td>${pct(g.links/rows.length)}</td><td>${num(g.brands)}</td><td>€${num(g.median)}</td><td>${num(g.reviewCoverage)} / ${num(g.links)}</td><td>${g.tags.slice(0,3).map(t=>`<span class="chip">${esc(C.tagLabel(t.label))} · ${t.count}</span>`).join(' ')}</td></tr>`).join(''))}`);}
function renderPrice(){
  const prices=rows.map(p=>p.analysisPrice).filter(C.numeric);
  const bands=[['€0–999',0,1000],['€1000–1499',1000,1500],['€1500–2499',1500,2500],['€2500–3999',2500,4000],['€4000+',4000,Infinity]];
  const values=bands.map(([label,a,b])=>({label,rows:rows.filter(p=>C.numeric(p.analysisPrice)&&p.analysisPrice>=a&&p.analysisPrice<b)}));
  const max=Math.max(1,...values.map(x=>x.rows.length));
  const tert=prices.length?[Math.min(...prices),C.median(prices),Math.max(...prices)]:[null,null,null];
  const tierBrand=lo=>{const b=brandAgg().filter(g=>g.medianPrice!==null&&g.medianPrice>=lo).slice(0,4).map(g=>g.label);return b.length?b.join('、'):'—';};
  setHTML('price',`<span class="sec-tag">PRICE ARCHITECTURE</span><h2>价格带与价值定位</h2><p>价格使用可分析标价；不含无法可靠解析的声明。比较价格带时同时查看评论覆盖和评分。</p>
  ${values.map(x=>{const r=C.stats(x.rows),rating=x.rows.filter(p=>C.numeric(p.rating));const avg=rating.length?rating.reduce((a,p)=>a+p.rating,0)/rating.length:null;return `<div class="risk"><strong>${x.label}</strong><div><div style="display:flex;justify-content:space-between"><span>${num(r.links)} 条 · ${pct(r.links/rows.length)}</span><span>中位 €${num(r.median)} · 评分 ${avg===null?'—':avg.toFixed(2)}</span></div><div class="bar"><i style="width:${(r.links/max*100).toFixed(1)}%"></i></div></div></div>`;}).join('')}
  <h3>三档价格定位对照</h3>${table(['价格档','区间（数据分位）','代表品牌','竞争要素'],[
    ['入门走量带','≤ €'+num(tert[1]||'—'),tierBrand(0),'低价与花色；重点核验配件质感、品控与差评率'],
    ['甜点利润带','€'+num(tert[1]||'—')+' – €'+num(tert[2]||'—'),tierBrand(tert[1]||0),'综合体验、全套省心、口碑与质保'],
    ['高阶专业带','≥ €'+num(tert[1]||'—'),tierBrand(tert[2]||0),'用料、性能与耐用度，受众偏进阶用户']
  ].map(r=>`<tr class="band-table"><td><strong>${r[0]}</strong></td><td>${r[1]}</td><td>${esc(r[2])}</td><td>${r[3]}</td></tr>`).join(''),'band-table')}
  <p class="tier-note">建议优先比较：相同品类内的价格带、参数配置、评分覆盖与评论量，避免跨品类直接比较。</p>`);
}
function renderSpecs(){const blocks=Object.entries(activeSpecs).map(([key,[label,unit]])=>{const covered=rows.filter(p=>(p.specs?.[key]?.values||[]).length),values=covered.flatMap(p=>p.specs[key].values),med=C.median(covered.filter(p=>p.specs[key].values.length===1).map(p=>p.specs[key].values[0])),top=[...new Set(values)].map(v=>[v,covered.filter(p=>p.specs[key].values.includes(v)).length]).sort((a,b)=>b[1]-a[1]).slice(0,4);return `<div class="risk"><strong>${label}</strong><div>覆盖 ${num(covered.length)} / ${num(rows.length)} · 中位 ${num(med)} ${unit}<br>${top.map(([v,n])=>`<span class="chip">${num(v)} ${unit} · ${n}</span>`).join(' ')||'<span class="muted">无可解析值</span>'}</div></div>`;}).join('');setHTML('specs',`<span class="sec-tag">SPECIFICATION</span><h2>参数分布与配置空白</h2><p>参数来自页面声明或标题解析，未做实测；多配置链接可能命中多个取值，缺失不作为 0。</p>${blocks}`);}
function renderRiskMatrix(){
  const pains=painAgg().slice(0,10);
  const byTopicProducts=new Map();
  for(const p of rows){const revsP=revs.filter(r=>(r.targetIds||[]).includes(p.productId));for(const ins of revsP.flatMap(C.reviewInsights)){if(!byTopicProducts.has(ins.topic))byTopicProducts.set(ins.topic,[]);byTopicProducts.get(ins.topic).push(p);}}
  const rowsHtml=pains.map(g=>{
    const ps=byTopicProducts.get(g.topic)||[];const specTop=Object.entries(activeSpecs).map(([k,[label]])=>{const vals=ps.flatMap(p=>p.specs?.[k]?.values||[]);return vals.length?[label,[...new Set(vals)].slice(0,3).join('/')]:null;}).filter(Boolean).slice(0,3).map(x=>`${x[0]} ${x[1]}`).join('；');
    const brands=[...new Set(ps.map(p=>p.brandNorm).filter(Boolean))].slice(0,4).join('、');
    return `<tr class="band-table"><td><strong>${esc(g.topic)}</strong></td><td>${num(g.neg)} / ${num(g.all)}</td><td>${pct(g.rate)}</td><td>${riskBadge(g.rate)}</td><td>${esc(specTop)||'—'}</td><td>${esc(brands)||'—'}</td></tr>`;}).join('');
  setHTML('riskMatrix',`<span class="sec-tag red">SPEC × VOC</span><h2>规格 × 痛点风险矩阵</h2><p class="sec-sub">将中差评痛点主题与关联产品的高频规格、涉及品牌逐一映射；风险等级按中差评命中率划分，仅用于安排人工核验，不代表已证实的因果缺陷。</p>${table(['痛点主题','命中(中差评/全部)','命中率','风险等级','关联高频规格/卖点','涉及品牌'],rowsHtml,'matrix-table')}`);
}
function renderMatrix(){
  const scored=rows.map(p=>{const maxR=Math.max(1,...rows.map(x=>C.numeric(x.reviews)?x.reviews:0));const demand=C.numeric(p.reviews)?p.reviews/maxR:0;return {...p,demand};}).sort((a,b)=>(b.reviews||0)-(a.reviews||0));
  const rowsHtml=scored.slice(0,30).map(p=>`<tr class="band-table"><td><strong>${esc(p.titleZh||p.shortTitle||p.title)}</strong><br><span class="muted">${esc(p.brandNorm)} · ${esc(p.productId)}</span></td><td>${esc(p.category)}</td><td>€${num(p.analysisPrice)}</td><td>${num(p.reviews)}</td><td>${num(p.rating)}</td><td>${num(C.numeric(p.reviews)?p.reviews*20:null)}</td><td>${C.displayTags(p,'page').slice(0,3).map(t=>`<span class="chip">${esc(C.tagLabel(t.label))}</span>`).join(' ')}</td><td>${Object.keys(activeSpecs).slice(0,3).map(k=>(p.specs[k]?.values||[]).length?`${activeSpecs[k][0]} ${p.specs[k].values.join('/')}${activeSpecs[k][1]}`:'').filter(Boolean).join(' · ')||'—'}</td></tr>`).join('');
  setHTML('matrix',`<span class="sec-tag">COMPETITOR MATRIX</span><h2>竞品规格矩阵明细表</h2><p class="sec-sub">默认按公开评论数降序，展示前 30 条；左右滑动查看完整字段。参数为页面声明，未做实测。</p>${table(['品牌 / 型号','品类','标价 EUR','评论数','评分','预估销量','主要卖点','关键参数'],rowsHtml,'matrix-table')}`);
}
function renderOpportunities(){
  const prices=rows.map(p=>p.analysisPrice).filter(C.numeric),median=C.median(prices),maxReviews=Math.max(1,...rows.map(p=>C.numeric(p.reviews)?p.reviews:0));
  const scored=rows.map(p=>{const demand=C.numeric(p.reviews)?p.reviews/maxReviews:0;const value=C.numeric(p.analysisPrice)&&median?Math.max(0,1-p.analysisPrice/(median*1.8)):0;const quality=C.numeric(p.rating)?p.rating/5:0;return {...p,score:demand*.5+value*.25+quality*.25};}).sort((a,b)=>b.score-a.score||((b.reviews||0)-(a.reviews||0)));
  setHTML('opportunities',`<span class="sec-tag teal">OPPORTUNITY SCREEN</span><h2>候选机会与选品优先级</h2><p>透明启发式排序：评论信号 50%、价格相对中位数 25%、评分 25%。用于安排人工核验，不代表销量或利润预测。</p>${table(['优先级','产品 / 品牌','品类','价格','评论','评分','买点 / 参数','启发式分数'],scored.slice(0,20).map((p,i)=>`<tr><td class="rank">${i+1}</td><td class="opportunity"><strong>${esc(p.titleZh||p.shortTitle||p.title)}</strong><span>${esc(p.brandNorm)} · ${esc(p.productId)}</span></td><td>${esc(p.category)}</td><td>€${num(p.analysisPrice)}</td><td>${num(p.reviews)}</td><td>${num(p.rating)}</td><td>${p.tags.map(t=>`<span class="chip">${esc(C.tagLabel(t.label))}</span>`).join(' ')}<br><span class="muted">${Object.keys(activeSpecs).slice(0,3).map(k=>(p.specs[k]?.values||[]).length?`${activeSpecs[k][0]} ${p.specs[k].values.join('/')}${activeSpecs[k][1]}`:'').filter(Boolean).join(' · ')}</span></td><td class="score">${(p.score*100).toFixed(1)}</td></tr>`).join(''))}`);
}
function renderActions(){
  const pains=painAgg(),topPain=pains[0],topPain2=pains[1];
  const missingPrice=rows.length-C.stats(rows).prices,missingImage=rows.filter(p=>!p.image&&!p.imageUrl).length;
  const items=[
    {p:'P0 · 生死红线',cls:'#fee2e2;color:#b91c1c',t:'优先核验头号痛点：'+(topPain?topPain.topic:'—'),d:topPain?`中差评命中 ${pct(topPain.rate)}（${num(topPain.neg)} 条），逐条核验对应产品的品控、页面参数与合规口径。`:'当前中差评不足，先补采评价再判断。'},
    {p:'P1 · 高优先级',cls:'#dbeafe;color:#1d4ed8',t:'对照次高频痛点补齐短板：'+(topPain2?topPain2.topic:'—'),d:topPain2?`命中率 ${pct(topPain2.rate)}，结合关联规格与涉及品牌定位改进项。`:'—'},
    {p:'P1 · 数据完整',cls:'#fef3c7;color:#b45309',t:'补齐缺失字段',d:`当前 ${num(missingPrice)} 条缺可分析价格、${num(missingImage)} 条缺主图；缺失字段不能解释为 0，需回列表/详情核验。`},
    {p:'P2 · 节奏',cls:'#eef0fe;color:#4f46e5',t:'按旺淡季节奏备货与优化 Listing',d:'对照月度趋势与自然月季节性，在峰值月份前完成备货、卖点与图片优化；近 3 个月评价节奏见趋势板块。'},
    {p:'P2 · 核验',cls:'#ecf9f7;color:#0d7a6e',t:'候选机会款补采详情与履约信息',d:'对机会清单 Top 款补采详情页、库存、配送、促销与真实成交，再决定是否跟进。'}
  ];
  setHTML('actions',`<span class="sec-tag indigo">ACTION CHECKLIST</span><div class="sec-head"><div><h2>破局与产品优化建议</h2><p class="sec-sub">可勾选跟踪落地进度；优先级与依据来自当前筛选口径的统计结果。</p></div><span class="muted" id="action-progress">落地进度：0 / ${items.length}</span></div><div class="check-grid">${items.map((it,i)=>`<label class="check-item"><input type="checkbox" class="action-checkbox" data-i="${i}"><div class="check-body"><div class="check-title"><span class="check-prio" style="background:${it.cls}">${it.p}</span>${esc(it.t)}</div><p>${esc(it.d)}</p></div></label>`).join('')}</div>`);
  const boxes=[...document.querySelectorAll('.action-checkbox')];
  boxes.forEach(b=>b.onchange=()=>{const done=boxes.filter(x=>x.checked).length;const el=$('action-progress');if(el)el.textContent=`落地进度：${done} / ${boxes.length}`;});
}
function renderCities(){const stats=C.reviewCityStats(data.reviews,rows,state?.reviewFilters||{});setHTML('cities',`<span class="sec-tag">REVIEWER LOCATIONS</span><h2>评论城市排名</h2><p>按当前筛选后的公开评论卡片城市字段统计，平台未提供城市的评价单列；预估销量仍为评论数乘 20 的自定义估算。</p>${table(['排名','城市','评论数','有正文','1–2星','平均星级','预估销量'],stats.map((g,i)=>`<tr><td>${i+1}</td><td><strong>${esc(g.city)}</strong></td><td>${num(g.count)}</td><td>${num(g.bodies)}</td><td>${num(g.low)}</td><td>${num(g.avgRating)}</td><td>${num(g.estimatedSales)}</td></tr>`).join(''))}`);}
function renderTrend(){const f=state?.reviewFilters||{},period=['day','month','year'].includes(state?.reviewPeriod)?state.reviewPeriod:'month',arr=C.reviewTrend(data.reviews,rows,period,'reviews',f),ids=new Set(rows.map(p=>p.productId)),coverage=(data.reviewCoverage||[]).filter(c=>ids.has(c.productId));setHTML('trend',`<span class="sec-tag">REVIEWS BY DATE</span><h2>评论发表日期趋势与预估销量（明细）</h2><p>按实际评论发表日期汇总，评论编号全局去重。日期范围 ${esc(f.from||'最早')} 至 ${esc(f.to||'最新')}；${coverage.filter(c=>c.coverage==='complete').length}/${ids.size} 个产品家族分页完整，其余缺口不能解释为零评价。无记录日期的 0 仅表示未采到该日评价。预估销量按该期评价数乘 20，为自定义估算，非真实订单。</p>${table(['评论发表周期','去重评价','有正文','1–2星','预估销量'],arr.map(x=>`<tr><td>${esc(x.period)}</td><td>${num(x.value)}</td><td>${num(x.bodies)}</td><td>${num(x.low)}</td><td>${num(x.value*20)}</td></tr>`).join(''))}`);}
function renderRisks(){const s=C.stats(rows),missingPrice=rows.length-s.prices,missingReview=rows.length-s.reviewCoverage,missingRating=rows.length-s.ratingCoverage,missingImage=rows.filter(p=>!p.image&&!p.imageUrl).length;setHTML('risks',`<span class="sec-tag">RISKS & NEXT ACTIONS</span><h2>风险、证据边界与下一步</h2><div class="risk"><strong>数据覆盖</strong><div>${num(missingPrice)} 条缺少可分析价格，${num(missingReview)} 条缺少公开评论数，${num(missingRating)} 条缺少评分，${num(missingImage)} 条缺少主图。缺失字段不能解释为 0。</div></div><div class="risk"><strong>竞争判断</strong><div>建议对头部品牌和机会清单逐条核验店铺、库存、配送、促销和真实成交数据；当前公开列表不能推出市场份额。</div></div><div class="risk"><strong>用户需求</strong><div>把高频购买理由标签作为文案和产品假设，再用评论正文、客服记录、广告搜索词和转化数据验证。</div></div><div class="risk"><strong>时间口径</strong><div>评论日期与季节性反映口碑沉淀节奏，不等同真实成交日期；预估销量为评论数 ×20 的自定义模型，需用后台订单数据复核。</div></div><div class="risk"><strong>建议动作</strong><div>先选 3–5 个细分品类，建立价格带×参数×评分的竞品矩阵；对候选产品补采详情页和库存/配送；按周更新快照，形成价格、评论与上新变化序列。</div></div>`);}

function render(){const f=state?.filters||{},rf=state?.reviewFilters||{},cfg=categoryConfig[state?.category]||categoryConfig.bikes;f.bodyProducts=new Set(data.reviews.filter(r=>r.body).flatMap(r=>r.targetIds||[]));rows=C.filter(C.enrichDisplayTags(snapshot.products,data.reviews||[],{...rf,tags:[]}),f);if(rf.cities?.length){const ids=new Set(C.reviewFilter(data.reviews,rows,rf).flatMap(r=>r.targetIds||[]));rows=rows.filter(p=>ids.has(p.productId));}rows=rows.map(p=>({...p,tags:C.displayTags(p)}));
  byPid=new Map(rows.map(p=>[p.productId,p]));
  revs=C.reviewFilter(data.reviews,rows,rf);negRevs=revs.filter(r=>r.stars<=2);
  $('asof').textContent=snapshot.date;$('report-count').textContent=`${num(rows.length)} 条筛选链接`;$('scope').textContent=`${cfg.label} · 产品资料日期 ${snapshot.date} · 评论发表日期 ${rf.from||'最早'} 至 ${rf.to||'最新'} · 使用市场监测页面当前筛选条件生成 · 报告涵盖人群、卖点、痛点、品牌差评率、季节销量趋势、结构价格、参数、风险矩阵、竞品明细、机会款与行动清单`;$('quality').textContent=`当前口径：${rows.length?`从 ${snapshot.products.length} 条来源链接筛选出 ${rows.length} 条。`:'当前筛选没有匹配链接。'} ${(data.meta?.coverage||'')} 评论趋势及评论标签按所选发表日期/星级，价格保持产品资料日期；共享评价按编号去重。`;
  document.title='OTTO '+cfg.label+' 市场分析报告 · ICEMEN';
  const ht=$('hero-title');if(ht)ht.innerHTML=cfg.label+'市场机会分析<span>。</span>';
  const source=$('report-source-link');if(source){source.href=cfg.source;source.textContent='查看 OTTO '+cfg.label+' 原始类目 ↗';}
  renderSummary();renderPersona();renderDemand();renderPain();renderBrands();renderSeason();renderStructure();renderPrice();renderSpecs();renderRiskMatrix();renderMatrix();renderOpportunities();renderActions();renderCities();renderTrend();renderRisks();}
function lock(message=''){token='';until=0;$('app').hidden=true;$('login').hidden=false;$('login-message').textContent=message;try{sessionStorage.removeItem(SESSION);}catch{}}
async function check(){if(!token||Date.now()>=until){lock('登录已过期，请重新进入。');return false;}const r=await fetch(api+'/api/session',{headers:{Authorization:'Bearer '+token},credentials:'omit',cache:'no-store'});if(r.status===401){lock('登录已失效，请重新进入。');return false;}if(!r.ok)throw Error('暂时无法核验登录状态，请稍后重试。');return true;}
async function load(){state=C.parseReportState(location.hash,location.search);const cfg=categoryConfig[state.category]||categoryConfig.bikes;const loader=OttoMarketLoader.create(fetch);data=await loader.catalog(state.category||'bikes');await loader.reviews(data);data.reviews=data.reviews||[];data.reviewCoverage=data.reviewCoverage||[];activeSpecs=buildActiveSpecs(data.meta||{});snapshot=data.snapshots.find(s=>s.date===state.date)||[...data.snapshots].sort((a,b)=>b.date.localeCompare(b.date))[0];$('app').hidden=false;$('login').hidden=true;render();}
$('print').onclick=()=>window.print();$('login-form').onsubmit=async e=>{e.preventDefault();const b=e.currentTarget.querySelector('button');b.disabled=true;try{const r=await fetch(api+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',body:JSON.stringify({password:$('password').value})}),d=await r.json();if(!r.ok)throw Error(d.message||'登录失败');token=d.token;until=d.expiresAt;sessionStorage.setItem(SESSION,JSON.stringify({token,until}));$('password').value='';await load();}catch(e){$('login-message').textContent=e.message;}finally{b.disabled=false;}};
(async()=>{if(document.documentElement.hasAttribute('data-module-gate')){try{await load();}catch(e){if(document.getElementById('quality'))document.getElementById('quality').textContent=e.message;}return;}try{const config=await (await fetch('./site-config.json')).json();api=new URL(config.authApi).origin;let saved;try{saved=JSON.parse(sessionStorage.getItem(SESSION)||'null');}catch{}if(saved?.token&&saved.until>Date.now()){token=saved.token;until=saved.until;if(await check())await load();}else lock();}catch(e){lock(e.message);}})();
})();
