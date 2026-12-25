(function(root){
 'use strict';
 const numeric=v=>typeof v==='number'&&Number.isFinite(v);
 const bound=v=>v===null||v===undefined||String(v).trim()===''?null:Number(v);
 function inRange(value,min,max){min=bound(min);max=bound(max);if(min===null&&max===null)return true;return numeric(value)&&(min===null||value>=min)&&(max===null||value<=max);}
 const median=a=>{const b=a.filter(numeric).sort((x,y)=>x-y),n=b.length;return n?(b[Math.floor((n-1)/2)]+b[Math.floor(n/2)])/2:null;};
 const unique=a=>[...new Set(a)];
 const articleNumber=v=>String(v||'').replace(/\s+/g,'').toUpperCase();
 function searchTerms(q){const s=String(q||'').trim(),parts=s.split(/\s+/);const grouped=/^\d[\d\s]+$/.test(s)&&parts.length>=3&&parts.every(p=>p.length<=3)&&s.replace(/\s/g,'').length>=8;return grouped?[articleNumber(s)]:s.toLowerCase().split(/[\s,，;；]+/).filter(Boolean);}
 function matchesAny(text,q){const terms=searchTerms(q),s=String(text||'').toLowerCase();return !terms.length||terms.some(t=>s.includes(t.toLowerCase()));}
 function uniqueProducts(products){const map=new Map();for(const p of products){const key=String(p.href||p.key).split('#')[0];if(!map.has(key))map.set(key,{...p,key,href:key,duplicateSourceIds:[p.id]});else map.get(key).duplicateSourceIds.push(p.id);}return [...map.values()];}
 function trendOptions(products,reviews,level,f={}){
  if(level==='all')return [];
  if(level==='city')return reviewCityStats(reviews,products,f).map(g=>({value:g.city,label:g.city+' · '+g.count+' 条评价',search:g.city}));
  if(level==='product')return products.map(p=>({value:p.key,label:(p.articleNumber?'Artikel-Nr. '+p.articleNumber:'Artikel-Nr. 未采到')+' · '+p.brandNorm+' · '+(p.shortTitle||p.title),search:[p.articleNumber,p.brandNorm,p.title,p.titleZh,p.productId,p.variationId,p.key].join(' ')}));
  return unique(products.map(p=>p[level]).filter(Boolean)).map(v=>({value:v,label:v,search:v}));
 }
 function resolveTargets(options,query='',selected=[]){const q=String(query).trim();return options.filter(o=>selected.includes(o.value)||(q?matchesAny(o.search,query):!selected.length));}
 function filter(products,f={}){
  const words=(f.q||'').toLowerCase().trim().split(/\s+/).filter(Boolean);
  return products.filter(p=>{
   const text=[p.title,p.titleZh,p.brandNorm,p.articleNumber,p.productId,p.variationId,p.href,...(p.aliases||[]),p.sellingPoints,p.differentiation,...p.tags.map(t=>t.label)].join(' ').toLowerCase();
   if(!words.every(w=>text.includes(w)))return false;
   if(f.articleNumber&&!matchesAny(articleNumber(p.articleNumber),f.articleNumber))return false;
   if(f.priceStatus==='known'&&!numeric(p.price)||f.priceStatus==='missing'&&numeric(p.price))return false;
   for(const field of ['kind','topic','category','brandNorm','motor','frameMaterial','transmission','brakes'])if(f[field]?.length&&!f[field].includes(p[field]))return false;
   if(f.id&&p.key!==f.id)return false;
   if(!inRange(p.analysisPrice,f.minPrice,f.maxPrice)||!inRange(p.reviews,f.minReviews,f.maxReviews)||!inRange(p.rating,f.minRating,f.maxRating))return false;
   for(const spec of Object.keys(f).filter(k=>p.specs?.[k]&&f[k]&&typeof f[k]==='object'&&!Array.isArray(f[k]))){
    const values=p.specs?.[spec]?.values||[],range=f[spec]||{};
    if((bound(range.min)!==null||bound(range.max)!==null)&&!values.some(v=>inRange(v,range.min,range.max)))return false;
    if(range.values?.length&&!values.some(v=>range.values.includes(String(v))))return false;
   }
   if(f.reviewStatus==='known'&&!numeric(p.reviews)||f.reviewStatus==='missing'&&numeric(p.reviews))return false;
   if(f.bodyStatus==='yes'&&!f.bodyProducts?.has(p.productId)||f.bodyStatus==='no'&&f.bodyProducts?.has(p.productId))return false;
   if(f.imageStatus==='yes'&&!p.image&&!p.imageUrl||f.imageStatus==='no'&&(p.image||p.imageUrl))return false;
   const tags=p.tags.map(t=>t.label);if(f.tags?.length&&!(f.tagMode==='all'?f.tags.every(t=>tags.includes(t)):f.tags.some(t=>tags.includes(t))))return false;
   return true;
  });
 }
 function stats(products){
  const prices=products.map(p=>p.analysisPrice).filter(numeric),counts=products.filter(p=>numeric(p.reviews));
  return {links:products.length,families:unique(products.map(p=>p.productId)).length,brands:unique(products.filter(p=>p.brandKnown).map(p=>p.brandNorm)).length,categories:unique(products.map(p=>p.category)).length,prices:prices.length,min:prices.length?Math.min(...prices):null,max:prices.length?Math.max(...prices):null,median:median(prices),reviewCoverage:counts.length,reviews:counts.length?counts.reduce((s,p)=>s+p.reviews,0):null,ratingCoverage:products.filter(p=>numeric(p.rating)).length};
 }
 function groups(products,field){return unique(products.map(p=>p[field])).map(label=>{const rows=products.filter(p=>p[field]===label);return {label,...stats(rows),tags:tagStats(rows).slice(0,4)};}).sort((a,b)=>b.links-a.links||a.label.localeCompare(b.label,'zh'));}
 function tagStats(products){const labels=unique(products.flatMap(p=>p.tags.map(t=>t.label)));return labels.map(label=>{const rows=products.filter(p=>p.tags.some(t=>t.label===label));const src=products.flatMap(p=>p.tags).find(t=>t.label===label);return {label,reviewDerived:Boolean(src?.reviewDerived),kind:src?.kind,reviewCount:unique(rows.flatMap(p=>p.tags.filter(t=>t.label===label).flatMap(t=>t.reviewIds||[]))).length,count:rows.length,share:products.length?rows.length/products.length:0,...stats(rows)};}).sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label,'zh'));}
 function stock(rows){const known=rows.filter(p=>numeric(p.reviews));return {links:rows.length,coverage:known.length,value:known.length?known.reduce((s,p)=>s+p.reviews,0):null};}
 function comparableDelta(before,after){
  const previous=new Map(before.map(p=>[p.key,p]));let count=0,sum=0,declines=0;
  for(const p of after){const old=previous.get(p.key);if(!old||!numeric(p.reviews)||!numeric(old.reviews)||!p.reviewCollectionKey||old.reviewCollectionKey!==p.reviewCollectionKey)continue;count++;const d=p.reviews-old.reviews;if(d<0)declines++;sum+=d;}
  return {value:count?sum:null,comparable:count,declines};
 }
 function trend(snapshots,keys,period='day',metric='reviews'){
  const dates=[...snapshots].sort((a,b)=>a.date.localeCompare(b.date)),groups=new Map();
  for(let i=0;i<dates.length;i++){
   const s=dates[i],rows=s.products.filter(p=>keys.has(p.key)),key=period==='month'?s.date.slice(0,7):period==='year'?s.date.slice(0,4):s.date;
   if(!groups.has(key))groups.set(key,{period:key,endDate:s.date,startDate:s.date,firstRows:rows,rows,days:0});
   const group=groups.get(key);group.rows=rows;group.endDate=s.date;group.days++;
  }
  const points=[...groups.values()];return points.map((g,i)=>{const s=stock(g.rows),isDelta=metric==='delta'||metric==='salesDelta',before=i?points[i-1].rows:g.days>1?g.firstRows:null,fromDate=i?points[i-1].endDate:g.days>1?g.startDate:null,d=before?comparableDelta(before,g.rows):{value:null,comparable:0,declines:0};return {period:g.period,endDate:g.endDate,fromDate,days:g.days,coverage:s.coverage,links:s.links,comparable:d.comparable,declines:d.declines,value:isDelta?(d.value===null?null:d.value*(metric==='salesDelta'?20:1)):(s.value===null?null:s.value*(metric==='sales'?20:1))};});
 }
 function sortProducts(rows,field='reviews',direction=-1){return [...rows].sort((a,b)=>{const x=a[field],y=b[field];if(x==null)return y==null?a.key.localeCompare(b.key):1;if(y==null)return -1;return (numeric(x)&&numeric(y)?x-y:String(x).localeCompare(String(y),'zh'))*direction||a.key.localeCompare(b.key);});}
 function reviewDate(r){if(/^\d{4}-\d{2}-\d{2}$/.test(r.date||''))return r.date;const m=(r.dateText||'').match(/(\d{2})\.(\d{2})\.(\d{4})/);return m?`${m[3]}-${m[2]}-${m[1]}`:null;}
 function reviewCity(r){return typeof r.city==='string'&&r.city.trim()?r.city.trim():null;}
 function reviewFilter(reviews,products,f={}){const ids=new Set(products.map(p=>p.productId)),seen=new Set();return reviews.filter(r=>{if(seen.has(r.id)||!r.targetIds?.some(id=>ids.has(id)))return false;const d=reviewDate(r);if((f.from||f.to)&&(!d||f.from&&d<f.from||f.to&&d>f.to))return false;if(f.stars==='low'&&r.stars>2||f.stars==='high'&&r.stars<4||f.stars&&/^\d$/.test(f.stars)&&r.stars!==Number(f.stars))return false;if(f.cities?.length&&!f.cities.includes(reviewCity(r)||'城市未提供'))return false;if(f.tags?.length){const labels=reviewLabels(r);if(!(f.tagMode==='all'?f.tags.every(t=>labels.includes(t)):f.tags.some(t=>labels.includes(t))))return false;}seen.add(r.id);return true;});}
 function reviewCityStats(reviews,products,f={}){const rows=reviewFilter(reviews,products,f),groups=new Map();for(const r of rows){const city=reviewCity(r)||'城市未提供';if(!groups.has(city))groups.set(city,{city,count:0,bodies:0,low:0,stars:0});const g=groups.get(city);g.count++;g.bodies+=Boolean(r.body);g.low+=r.stars<=2?1:0;g.stars+=Number(r.stars)||0;}return [...groups.values()].map(g=>({...g,avgRating:g.count?g.stars/g.count:null,estimatedSales:g.count*20})).sort((a,b)=>b.count-a.count||a.city.localeCompare(b.city,'de'));}
 function reviewTrend(reviews,products,period='day',metric='reviews',f={}){const groups=new Map();for(const r of reviewFilter(reviews,products,f)){const d=reviewDate(r);if(!d)continue;const key=d.slice(0,period==='year'?4:period==='month'?7:10);if(!groups.has(key))groups.set(key,{period:key,count:0,bodies:0,low:0});const g=groups.get(key);g.count++;if(r.body)g.bodies++;if(r.stars<=2)g.low++;}const points=[...groups.values()].sort((a,b)=>a.period.localeCompare(b.period));if(points.length){let d=new Date((period==='year'?points[0].period+'-01-01':period==='month'?points[0].period+'-01':points[0].period)+'T00:00:00Z'),end=points.at(-1).period;while(d.toISOString().slice(0,period==='year'?4:period==='month'?7:10)<=end){const key=d.toISOString().slice(0,period==='year'?4:period==='month'?7:10);if(!groups.has(key))groups.set(key,{period:key,count:0,bodies:0,low:0});if(period==='year')d.setUTCFullYear(d.getUTCFullYear()+1);else if(period==='month')d.setUTCMonth(d.getUTCMonth()+1);else d.setUTCDate(d.getUTCDate()+1);}}return [...groups.values()].sort((a,b)=>a.period.localeCompare(b.period)).map(g=>({...g,value:g.count*(metric==='sales'?20:1)}));}
 const reviewTopics=[
 ['刹车问题（失灵/异响/拉线过长）',/\bbrems\w*|bremszug/i],
 ['变速与传动（卡顿/跳档/链条）',/\bschalt\w*|gänge|gaenge|gangwechsel|\bkette\w*|kettung/i],
 ['电机与助力（无力/故障/爬坡）',/\bmotor\w*|antrieb|unterstütz|unterstuetz|kraftentfaltung|zieht nicht|unterstützung/i],
 ['电池续航（不耐用/续航虚标）',/\bakku(?!schrauber\w*)|batterie|reichweite|akkuleistung|acku\w*/i],
 ['充电问题（充不上/充电器）',/\blad\w*|auflad\w*|ladegerät|ladegeraet/i],
 ['轮胎轮组（爆胎/漏气/后轮）',/\breifen|pneu|hinterrad|vorderrad/i],
 ['车架与折叠机构（开裂/松动/异响）',/\brahmen|klapp\w*|bruch|riss|wackel\w*|locker\w*|knarr\w*|quietsch\w*/i],
 ['装配与 App（难组装/连接失败）',/\bmontage|aufbau|anleitung|zusammenbau|\bapp\b|verbind\w*|barcode|computer\w*/i],
 ['到货包装与缺件（破损/配件迟发）',/\bliefer\w*|versand\w*|verpack\w*|transport\w*|zustell\w*|unvollständig|unvollstaendig|fehlend|ersatzteil\w*|nachliefer\w*/i],
 ['客服与退换（响应慢/退货难）',/\bservice|kundendienst|reklam\w*|retour|rücksend\w*|ruecksend\w*|garantie|verkäufer|verkaeufer|kontakt\w*/i],
 ['做工外观瑕疵（划痕/生锈/做工差）',/\bqualität|qualitaet|verarbeit\w*|defekt|kaputt|haltbar|rost|kratzer|optik|aussehen|farbe/i],
 ['骑行舒适（座椅/姿态/硌腿）',/\bbequem|komfort|sattel|sitz|passform|körpergröße|koerpergroesse/i],
 ['价格与性价比（偏贵/不值）',/\bpreis|günstig|teuer|geld|verhältnis|verhaeltnis/i],
 ['防水与耐用性（进水/易损坏）',/\bwasser\w*|wasserdicht|verschleiß|verschleiss/i]
 ];
 const bedReviewTopics=[
  ['睡感与舒适度',/\b(?:bequem\w*|komfort\w*|schlaf\w*|liegekomfort|rückenschmerz\w*|rueckenschmerz\w*)/i],
  ['床垫与硬度',/\b(?:matratze\w*|härtegrad\w*|haertegrad\w*|hart\w*|härt\w*|haert\w*|weich\w*|federkern\w*|bonnell\w*|taschenfeder\w*|multipocket\w*|H[1-5]\b)/i],
  ['顶垫与床垫移位',/\b(?:topper\w*|verrutsch\w*|rutsch\w*)/i],
  ['床箱与储物',/\b(?:bettkast\w*|bettkäst\w*|bettkaest\w*|stauraum\w*|schublad\w*|gasdruck\w*|hydraul\w*)/i],
  ['尺寸与躺卧高度',/\b(?:maß\w*|maße\w*|abmess\w*|breite\w*|länge\w*|laenge\w*|höhe\w*|hoehe\w*|liegefläch\w*|liegeflaech\w*)/i],
  ['床架稳固与异响',/\b(?:knarr\w*|quietsch\w*|wackel\w*|stabil\w*|bettgestell\w*|bettrahmen\w*|holzrahmen\w*|latten\w*)/i],
  ['面料与清洁',/\b(?:bezug\w*|bezüge\w*|bezuege\w*|stoff\w*|samt\w*|velour\w*|cord\w*|boucl\w*|fleck\w*|reinig\w*|wasch\w*|geruch\w*|riech\w*)/i],
  ['床头与靠背',/\b(?:kopfteil\w*|rückenlehn\w*|rueckenlehn\w*)/i],
  ['电动调节与照明',/\b(?:motor\w*|elektrisch\w*|fernbedien\w*|verstell\w*|beleuchtung\w*|led|usb)/i]
 ];
 const neutralTopic={
  '刹车问题（失灵/异响/拉线过长）':'刹车体验',
  '变速与传动（卡顿/跳档/链条）':'变速与链条',
  '电机与助力（无力/故障/爬坡）':'电机与助力',
  '电池续航（不耐用/续航虚标）':'电池续航',
  '充电问题（充不上/充电器）':'充电表现',
  '轮胎轮组（爆胎/漏气/后轮）':'轮胎轮组',
  '车架与折叠机构（开裂/松动/异响）':'车架与折叠',
  '装配与 App（难组装/连接失败）':'装配与 App',
  '到货包装与缺件（破损/配件迟发）':'到货与包装',
  '客服与退换（响应慢/退货难）':'客服与售后',
  '做工外观瑕疵（划痕/生锈/做工差）':'做工与外观',
  '骑行舒适（座椅/姿态/硌腿）':'骑行舒适',
  '价格与性价比（偏贵/不值）':'价格与性价比',
  '防水与耐用性（进水/易损坏）':'防水与耐用性'
 };
 /* ---- 句级 / 子句判定：标签必须由同一句里的评价支撑，不能抓到单个词就贴 ---- */
 const SENT_RE=/[^.!?;\n]+[.!?;]?/g;
 const CLAUSE_SPLIT=/\b(?:aber|sondern|jedoch|allerdings|trotzdem)\b/i;
 const DEFECT_TOKEN='kratzer\\w*|zerkratzt|defekt\\w*|kaputt|verrost\\w*|rost(?:et|ig|flecken?)?|gebrochen|abgebrochen|durchgebrochen|\\bbruch\\b|gerissen|\\briss\\b|verzogen|verbogen|delle\\w*|eingedellt|schief|fehlt|fehlende\\w*|mangel\\w*|mängel|fehler\\w*|undicht|wackel\\w*|quietsch\\w*|knarr\\w*|klemmt|durchgelegen|durchgesessen|beult\\w*|ausgebrochen|splitter\\w*|instabil|stinkt|fleck\\w*';
 const NEGATION_TOKEN='nicht|nichts|kein(?:e|en|er|es|em)?|ohne|kaum';
 const DEFECT_NOUN=new RegExp('\\b(?:'+DEFECT_TOKEN+')\\b','i');
 const NEG_WORD=/\b(?:schlecht\w*|enttäusch\w*|mangelhaft|mängel\w*|schrott\w*|mist\w*|unzufrieden\w*|miserabel|schand\w*|schadhaft|probleme?\s+(?:gemacht|gehabt)|funktioniert\s+nicht|geht\s+nicht|nicht\s+richtig|nicht\s+funktioniert|nicht\s+verstellbar|nicht\s+so\s+toll|stimmt\s+nicht|entspricht\s+nicht|heiß\w*|metallisch\w*|durchgebogen|bricht\w*|nicht\s+haltbar|untauglich|unbrauchbar|ziemlich\s+schlecht|kompliziert|schwierig|unpraktisch|umständlich|langsam|empfindlich|labberig|wackelig|unnötig|zu lang|zu kurz|zu schwer|zu groß|zu klein|unzureichend|enttäuschend)\b/i;
 const POS_WORD=/\b(?:gut|sehr gut|super|toll|perfekt|bequem|zufrieden|sanft|weich|ruhig|stabil|wertig|klasse|top|zuverlässig|gleichmäßig|empfehl\w*|überzeug\w*|hervorrag\w*|problemlos|unkompliziert|schön|günstig|schnell|pünktlich|robust|solide|praktisch|prima|geräumig|hilfsbereit|freundlich|einwandfrei)\b/i;
 const NEG_STOP=new RegExp('\\b(?:'+NEGATION_TOKEN+')\\b','i');
 const RESOLVED=/umgetauscht|ausgetauscht|austausch|umtausch|ersetzt\w*|ersatzteil\w*|anstandslos|problemlos(?:behoben|ersetzt|ausgetauscht)|schnell(?:er)?\s+(?:repariert|ersetzt|ausgetauscht|geliefert)|reklamation\w*[^.!?]{0,20}(?:schnell|ok|zufrieden)|anstandslos\s+um/i;
 const SOFTEN=/\b(?:etwas|leicht|minimal|klein\w*|kaum|vernachlässigbar|nur\s+(?:ein\s*)?(?:paar|wenige?)|nicht\s+schlimm)\b/i;
 const QUOTE_SKIP=/(?:andere[rn]?|viele|manche)\s+(?:sagen|schreiben|berichten|bewerten)|laut\s+(?:anderen|bewertungen|rezensionen)|angeblich|hätte.{0,20}sein können|könnte.{0,12}sein|falls\s+(?:mal|es)|wenn\s+(?:mal|es)[^.!?]{0,24}(?:kaputt|defekt)/i;
 const POS_TOKEN='(?<!in)stabil|robust|schön|schick|gut|praktisch|einfach|fest|gerade|solide|bequem';
 function stripNegations(text){
  return String(text||'')
   .replace(/rostfrei|rostet nicht|kein(?:e)? rost/gi,' ')
   .replace(/(?:kein(?:e|en|er|es)?|ohne)\s+(?:Problem\w*|Macken|Mängel|Fehler|Kratzer)/gi,' ')
   .replace(/problemlos/gi,' ')
   .replace(/nicht\s+(?:nur|schlecht)/gi,' ')
   .replace(new RegExp('(?:'+DEFECT_TOKEN+')[^.!?;]{0,24}?(?:'+NEGATION_TOKEN+')','gi'),' ')
   .replace(new RegExp('(?:'+NEGATION_TOKEN+')\\s+[^.!?;]{0,24}?(?:'+DEFECT_TOKEN+')','gi'),' ');
 }
 function stripPosNeg(text){
  return String(text||'')
   .replace(/nicht schwer|nicht kompliziert|ohne mühe|nicht nervig|kaum aufwand/gi,' ')
   .replace(new RegExp('(?:nicht|nichts|kaum|kein(?:e|en|er|es|em)?)\\s+[^.!?;]{0,18}?(?:'+POS_TOKEN+')','gi'),' ')
   .replace(new RegExp('(?:'+POS_TOKEN+')\\s+[^.!?;]{0,12}?(?:nicht|nichts|kaum)','gi'),' ');
 }
 function sentenceSpans(text){const spans=[],S=SENT_RE;S.lastIndex=0;let m;while((m=S.exec(text))){if(m[0].trim())spans.push({start:m.index,end:m.index+m[0].length,text:m[0].trim()});}return spans;}
 function firstHitIndex(pattern,text){const re=new RegExp(pattern.source,pattern.flags.includes('g')?pattern.flags:pattern.flags+'g');const m=re.exec(text);return m?m.index:-1;}
 function clauseAt(spans,index){const span=spans.find(s=>index>=s.start&&index<s.end);if(!span)return null;const local=index-span.start;const cuts=[],re=new RegExp(CLAUSE_SPLIT.source,'gi');let m;while((m=re.exec(span.text)))cuts.push([m.index,m.index+m[0].length]);if(!cuts.length)return{sentence:span.text,clause:span.text};const bounds=[];let start=0;cuts.forEach(([a,b])=>{bounds.push([start,a]);start=b;});bounds.push([start,span.text.length]);const hit=bounds.find(([f,t])=>local>=f&&local<t);return{sentence:span.text,clause:hit?span.text.slice(hit[0],hit[1]).trim():span.text};}
 function reviewSentimentEntries(r){
  const hasText=[r.title,r.body].some(v=>typeof v==='string'&&v.trim());
  if(!hasText)return [{label:'只评分无评论',kind:'score',topic:'只评分无评论',neutral:'只评分无评论',evidence:''}];
  const insights=reviewInsights(r);
  const stars=Number(r.stars),neg=insights.filter(i=>i.sentiment==='负面表述'),pos=insights.filter(i=>i.sentiment==='正面表述');
  const mood=stars<=2?'neg':stars>=4?'pos':neg.length>pos.length?'neg':pos.length>neg.length?'pos':'neutral';
  const out=[];
  for(const ins of insights){
   let kind;
   if(mood==='neg'){if(ins.sentiment!=='负面表述')continue;kind='negative';}
   else if(mood==='pos'){
    if(ins.sentiment==='正面表述')kind='positive';
    else if(ins.sentiment==='负面表述'&&ins.defect&&!ins.resolved&&!ins.soften)kind='negative';
    else continue;
   }else{
    if(ins.sentiment==='负面表述')kind='negative';
    else if(ins.sentiment==='正面表述')kind='positive';
    else continue;
   }
   const neutral=neutralTopic[ins.topic]||ins.topic;
   const topicName=kind==='negative'?ins.topic:neutral;
   const prefix=kind==='negative'?'差评·':kind==='positive'?'好评·':'';
   out.push({label:prefix+topicName,kind,topic:ins.topic,neutral,evidence:ins.evidence});
  }
  return out;
 }
 const bikeSpecific=new Set(['刹车问题（失灵/异响/拉线过长）','变速与传动（卡顿/跳档/链条）','电机与助力（无力/故障/爬坡）','电池续航（不耐用/续航虚标）','充电问题（充不上/充电器）','轮胎轮组（爆胎/漏气/后轮）','车架与折叠机构（开裂/松动/异响）','骑行舒适（座椅/姿态/硌腿）','防水与耐用性（进水/易损坏）']);
 const commonTopics=reviewTopics.filter(([t])=>!bikeSpecific.has(t));
 function reviewInsights(r){
  const text=[r.title,r.body].filter(Boolean).join('. ');if(!text)return [];
  const topics=r.marketCategory==='boxspring'?[...bedReviewTopics,...commonTopics]:reviewTopics;
  const spans=sentenceSpans(text),out=[];
  for(const [topic,rx] of topics){
   const idx=firstHitIndex(rx,text);if(idx<0)continue;
   const at=clauseAt(spans,idx);if(!at)continue;
   if(QUOTE_SKIP.test(at.sentence))continue;
   const clause=at.clause;
   const negFrame=NEG_STOP.test(clause),negText=stripNegations(clause),posText=stripPosNeg(negText);
   const defect=!negFrame&&DEFECT_NOUN.test(negText),negWord=NEG_WORD.test(negText),posWord=POS_WORD.test(posText);
   if(!defect&&!negWord&&!posWord)continue; // 子句内没有评价信号，只是顺带提及，不打标签
   const resolved=RESOLVED.test(clause),soften=SOFTEN.test(clause);
   const sentiment=defect||(negWord&&!posWord)?'负面表述':posWord&&!defect?'正面表述':'中性/待判断';
   out.push({topic,label:'评论关注·'+topic,reason:'',sentiment,evidence:clause,defect,resolved,soften,id:r.id,date:reviewDate(r)});
  }
  return out;
 }
 function enrichReviewTags(products,reviews,f={}){const byId=new Map();for(const r of reviewFilter(reviews,products,f))for(const id of r.targetIds){if(!byId.has(id))byId.set(id,[]);byId.get(id).push(r);}return products.map(p=>{const tags=(p.baseTags||p.tags).filter(t=>!t.reviewDerived).map(t=>({...t})),map=new Map();for(const r of byId.get(p.productId)||[])for(const e of reviewSentimentEntries(r)){const label=e.label;if(!map.has(label))map.set(label,{label,basis:e.kind==='positive'?'评论原文正面表述':e.kind==='negative'?'评论原文负面表述/具体问题':'评论主题提及，规则识别待人工复核',evidence:e.evidence,reviewDerived:true,kind:e.kind,count:0,reviewIds:[]});const t=map.get(label);t.count++;t.reviewIds.push(r.id);}return {...p,baseTags:p.baseTags||p.tags.filter(t=>!t.reviewDerived),tags:[...tags,...map.values()]};});}

 // Display tags represent topics once, regardless of sentiment. Legacy tags remain readable.
 const isReviewTag=label=>/^评论(?:标签|关注|认可|购买理由)·|^(?:好评|差评)·/.test(label)||String(label||'').endsWith('只评分无评论');
 const tagLabel=label=>String(label||'').replace(/^(?:评论(?:标签|关注|认可|购买理由)|好评|差评)·/,'');
 const tagIsReview=tag=>Boolean(tag?.reviewDerived)||isReviewTag(tag?.label);
 const tagKind=tag=>{const l=tag?.label||'';if(/^差评·/.test(l))return 'negative';if(/^好评·/.test(l))return 'positive';if(l.endsWith('只评分无评论'))return 'score';return tag?.reviewDerived?'neutral':'selling';};
 const reviewLabelCache=new WeakMap();
 function reviewLabels(r){
  const hit=reviewLabelCache.get(r);if(hit&&hit.title===r.title&&hit.body===r.body&&hit.marketCategory===r.marketCategory)return hit.labels;
  const labels=unique(reviewSentimentEntries(r).map(e=>e.label));reviewLabelCache.set(r,{title:r.title,body:r.body,marketCategory:r.marketCategory,labels});return labels;
 }
 function displayTags(product,mode='both'){
  const tags=product.tags||[],page=tags.filter(t=>!t.reviewDerived&&!isReviewTag(t.label));
  const order={negative:0,positive:1,score:2};
  const review=tags.filter(t=>t.reviewDerived).sort((a,b)=>(order[a.kind]??1)-(order[b.kind]??1)||(b.count||0)-(a.count||0)||a.label.localeCompare(b.label,'zh'));
  return mode==='page'?page:mode==='review'?review:[...page,...review];
 }
 function reviewTagStats(reviews,products,f={}){
  const matched=reviewFilter(reviews,products,f),groups=new Map();
  for(const r of matched)for(const label of reviewLabels(r)){
   if(!groups.has(label))groups.set(label,{label,count:0,reviewIds:[],denominator:matched.length});
   const g=groups.get(label);g.count++;g.reviewIds.push(r.id);
  }
  return [...groups.values()].map(g=>({...g,share:g.denominator?g.count/g.denominator:0})).sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label,'zh'));
 }
 function enrichDisplayTags(products,reviews,f={}){
  const byId=new Map();
  for(const r of reviewFilter(reviews,products,f))for(const id of new Set(r.targetIds||[])){
   if(!byId.has(id))byId.set(id,[]);byId.get(id).push(r);
  }
  return products.map(p=>{
   const baseTags=(p.baseTags||p.tags).filter(t=>!t.reviewDerived&&!isReviewTag(t.label));
   const map=new Map();
   const add=(label,kind,basis,evidence,r)=>{
    if(!map.has(label))map.set(label,{label,kind,basis,evidence,reviewDerived:true,count:0,reviewIds:[]});
    const t=map.get(label);t.count++;t.reviewIds.push(r.id);
   };
   for(const r of byId.get(p.productId)||[])for(const e of reviewSentimentEntries(r)){
    const basis=e.kind==='negative'?`中差评指出的问题：${e.topic}；以评论原文为准，规则识别待人工复核`:e.kind==='positive'?`好评认可：${e.neutral}；以评论原文为准`:`中性提及：${e.neutral}；提及不等于购买原因`;
    add(e.label,e.kind,basis,e.evidence,r);
   }
   return {...p,baseTags,tags:[...baseTags,...map.values()]};
  });
 }
 function reportState(state){
  const filters={...state.filters};delete filters.bodyProducts;delete filters.reviewCities;
  for(const [k,v] of Object.entries(filters))if(v===''||v==null||Array.isArray(v)&&!v.length||typeof v==='object'&&!Array.isArray(v)&&!Object.values(v).some(x=>Array.isArray(x)?x.length:x!==''&&x!=null))delete filters[k];
  return {...state,filters};
 }
 function reportHash(state){return '#state='+encodeURIComponent(JSON.stringify(reportState(state)));}
 function parseReportState(hash,search=''){
  const raw=new URLSearchParams(String(hash||'').replace(/^#/,'' )).get('state')||new URLSearchParams(search).get('state');
  if(!raw)return {};let result;try{result=JSON.parse(raw);}catch{try{result=JSON.parse(decodeURIComponent(raw));}catch{throw Error('报告筛选条件无法读取，请从市场监测重新生成。');}}
  if(!result||typeof result!=='object'||Array.isArray(result))throw Error('报告筛选格式无效。');return result;
 }
 function mergeImages(products,document){
  const schema=document?.schema;if(schema!=='otto-market-image-recovery-v1'&&schema!=='otto-category-images-v1')return products;
  const entries=new Map((document.entries||[]).map(e=>[e.key,e]));
  return products.map(p=>{const entry=entries.get(p.key);if(p.image||p.imageUrl||!entry||entry.productId!==p.productId)return p;let image=entry.image;if(!image&&schema==='otto-category-images-v1'&&entry.imageUrl){const match=String(entry.imageUrl).match(/otto\/([0-9a-f-]{36})/i);if(match)image='recovered-boxspring-'+match[1]+'.jpg';}return /^recovered-[\w-]+\.(?:jpg|png|webp)$/.test(image||'')?{...p,image,imageMatch:entry.match,imageEvidence:entry}:p;});
 } const api={articleNumber,searchTerms,matchesAny,uniqueProducts,trendOptions,resolveTargets,mergeImages,isReviewTag,tagLabel,tagIsReview,reviewLabels,displayTags,reviewTagStats,enrichDisplayTags,reportState,reportHash,parseReportState,numeric,inRange,median,filter,stats,groups,tagStats,trend,comparableDelta,sortProducts,reviewDate,reviewCity,reviewFilter,reviewCityStats,reviewTrend,reviewInsights,reviewSentimentEntries,enrichReviewTags};
 api.tagKind=tagKind;
 root.OttoMarketCore=api;if(typeof module==='object')module.exports=api;
})(window);

