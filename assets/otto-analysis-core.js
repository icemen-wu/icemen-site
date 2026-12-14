(() => {
 'use strict';
 const numeric=v=>typeof v==='number'&&Number.isFinite(v);
 const sum=(rows,key)=>!rows.length?0:rows.some(r=>!numeric(r[key]))?null:rows.reduce((n,r)=>n+r[key],0);
 const ratio=(a,b)=>numeric(a)&&numeric(b)&&b!==0?a/b:null;
 const empty=v=>v===null||v===undefined||v==='';
 function dates(row){
  const day=row.date;if(!/^\d{4}-\d{2}-\d{2}$/.test(day||''))return {...row,week:'',month:'',quarter:'',year:'',weekday:''};
  const d=new Date(day+'T12:00:00Z'),weekday=['周日','周一','周二','周三','周四','周五','周六'][d.getUTCDay()];
  const monday=new Date(d);monday.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));
  return {...row,week:monday.toISOString().slice(0,10),month:day.slice(0,7),year:day.slice(0,4),quarter:day.slice(0,4)+' Q'+Math.ceil(+day.slice(5,7)/3),weekday};
 }
 function rates(row){const dailyDemand=ratio(row.demandQuantity,row.periodDays);return {...row,ctr:ratio(row.clicks,row.views),cpc:ratio(row.cost,row.clicks),roas:ratio(row.sales,row.cost),acos:ratio(row.cost,row.sales),averageItem:ratio(row.sales,row.quantity),dailyDemand,coverageDays:ratio(row.quantity,dailyDemand),costShare:null,salesShare:null};}
 function aggregate(rows,dims,metrics){
  const groups=new Map();
  for(const row of rows){const values=dims.map(k=>empty(row[k])?'未提供':String(row[k])),key=JSON.stringify(values);if(!groups.has(key))groups.set(key,{values,rows:[]});groups.get(key).rows.push(row);}
  if(!dims.length&&!rows.length)groups.set('[]',{values:[],rows:[]});
  const result=[...groups.values()].map(g=>{
   const out={name:g.values.join(' × ')||'全部',records:g.rows.length,...Object.fromEntries(dims.map((d,i)=>[d,g.values[i]]))};
   for(const key of metrics)if(!['records','orderCount','skuCount','campaignCount'].includes(key))out[key]=sum(g.rows,key);
   if(g.rows.length&&g.rows.every(r=>numeric(r.periodDays)&&r.periodDays===g.rows[0].periodDays))out.periodDays=g.rows[0].periodDays;
   out.orderCount=new Set(g.rows.map(r=>r.orderId).filter(Boolean)).size;
   out.skuCount=new Set(g.rows.map(r=>r.sku).filter(Boolean)).size;
   out.campaignCount=new Set(g.rows.map(r=>r.campaignId).filter(Boolean)).size;
   return rates(out);
  });
  const totalCost=sum(rows,'cost'),totalSales=sum(rows,'sales');
  return result.map(g=>({...g,costShare:ratio(g.cost,totalCost),salesShare:ratio(g.sales,totalSales)}));
 }
 function filterRows(rows,filters={},q=''){
  const needle=q.trim().toLocaleLowerCase();return rows.filter(row=>(!needle||Object.values(row).some(v=>String(v??'').toLocaleLowerCase().includes(needle)))&&Object.entries(filters).every(([key,values])=>!values?.length||values.includes(empty(row[key])?'未提供':String(row[key]))));
 }
 function filterMetrics(rows,rules){return rows.filter(r=>Object.entries(rules||{}).every(([key,{min,max}])=>{if(min===''&&max==='')return true;const n=r[key];if(!numeric(n))return false;return (min===''||n>=Number(min))&&(max===''||n<=Number(max));}));}
 function sortRows(rows,key,direction='desc'){
  return [...rows].sort((a,b)=>{const av=a[key],bv=b[key];if(empty(av))return empty(bv)?0:1;if(empty(bv))return -1;const cmp=numeric(av)&&numeric(bv)?av-bv:String(av).localeCompare(String(bv),'zh-CN',{numeric:true});return (direction==='asc'?1:-1)*cmp;});
 }
 function csv(rows,columns){const cell=v=>{if(empty(v))return '""';let s=String(v);if(!numeric(v)&&/^[\s\u0000-\u001f]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};return '\ufeff'+[columns.map(c=>cell(c.label)).join(','),...rows.map(r=>columns.map(c=>cell(r[c.key])).join(','))].join('\r\n');}
 function matrix(rows,dims,metric,period='date'){
  const dates=[...new Set(rows.map(r=>r[period]).filter(Boolean))].sort(),groups=aggregate(rows,[...dims,period],[metric]),map=new Map();
  for(const g of groups){const key=dims.map(k=>g[k]).join(' × ')||'全部';if(!map.has(key))map.set(key,{name:key});map.get(key)[g[period]]=g[metric];}
  return {dates,rows:[...map.values()].map(r=>Object.fromEntries([['name',r.name],...dates.map(d=>[d,Object.hasOwn(r,d)?r[d]:0])]))};
 }
 globalThis.OttoAnalysisCore={sum,ratio,dates,rates,aggregate,filterRows,filterMetrics,sortRows,csv,matrix};
})();
