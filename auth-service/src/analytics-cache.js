export function datesIn(range){
  const days=[];for(let time=Date.parse(range.from+'T00:00:00Z');time<=Date.parse(range.to+'T00:00:00Z');time+=86400000)days.push(new Date(time).toISOString().slice(0,10));return days;
}
export function mergeRows(name,collections,metrics){
  if(name==='daily')return collections.flat().sort((a,b)=>a.group_name.localeCompare(b.group_name));
  if(name==='refunds')return collections.flat().sort((a,b)=>b.apply_time.localeCompare(a.apply_time)||b.id.localeCompare(a.id));
  const grouped=new Map();
  for(const rows of collections)for(const row of rows){
    let result=grouped.get(row.group_name);if(!result){result={group_name:row.group_name,...Object.fromEntries(metrics.map(key=>[key,0]))};grouped.set(row.group_name,result);}
    for(const key of metrics)result[key]=result[key]===null||row[key]===null?null:result[key]+row[key];
    if(name==='products')for(const key of ['category','category_l1','category_l2','category_l3','brand','model','developer','market','grade'])if(row[key])result[key]=row[key];
  }
  return [...grouped.values()];
}
