(() => {
  'use strict';
  const templates = {
    waste: {name:'有花费无归因销售', source:'keyword', minCost:20, minClicks:15, action:'检查搜索词相关性、商品承接和竞价，评估降低出价或否定投放。'},
    acos: {name:'高 ACOS 活动', source:'campaign', minCost:30, acos:40, action:'检查利润目标、转化与归因周期，评估降低竞价或调整预算。'},
    growth: {name:'高效率活动机会', source:'campaign', minCost:20, acos:20, action:'检查库存、利润和预算是否受限，再评估小步增加预算。'},
    stock: {name:'低可售库存', source:'inventory', quantity:10, action:'核对仓库实物库存、补货计划及广告投放，避免缺货。'}
  };
  const defaults = () => Object.entries(templates).map(([kind,t])=>({id:kind,kind,name:t.name,enabled:true,...(kind==='stock'?{quantity:t.quantity}:{minCost:t.minCost,...(kind==='waste'?{minClicks:t.minClicks}:{acos:t.acos})})}));
  function validate(rules) {
    if(!Array.isArray(rules)||rules.length>30)throw Error('最多保存 30 条规则。');
    const ids=new Set();
    return rules.map(r=>{
      if(!r||!templates[r.kind]||typeof r.id!=='string'||!/^[a-zA-Z0-9_-]{1,60}$/.test(r.id)||ids.has(r.id))throw Error('规则标识或类型无效。');
      ids.add(r.id);
      if(typeof r.name!=='string'||!r.name.trim()||r.name.length>60||typeof r.enabled!=='boolean')throw Error('请填写规则名称和启用状态。');
      const fields=r.kind==='stock'?['quantity']:['minCost',...(r.kind==='waste'?['minClicks']:['acos'])],out={id:r.id,kind:r.kind,name:r.name.trim(),enabled:r.enabled};
      for(const k of fields){if(typeof r[k]!=='number'||!Number.isFinite(r[k])||r[k]<0||r[k]>1000000||(k==='minClicks'&&!Number.isInteger(r[k]))||(k==='acos'&&r[k]===0))throw Error('规则阈值必须是有效的非负数，ACOS 必须大于零。');out[k]=r[k];}
      return out;
    });
  }
  const numeric=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
  function evaluate(rule,rows) {
    if(!rule.enabled)return [];
    const grouped=new Map();
    for(const row of rows){
      const identity=rule.kind==='stock'?[row.sku]:rule.kind==='waste'?[row.campaignId,row.keyword||'',row.searchTerm||'',row.matchType||'']:[row.campaignId];
      if(!identity[0]||(rule.kind==='waste'&&!identity[1]&&!identity[2]))continue;
      const key=JSON.stringify(identity);
      if(!grouped.has(key))grouped.set(key,{key,identity,label:rule.kind==='stock'?row.sku:rule.kind==='waste'?(row.searchTerm||row.keyword):row.campaignName||row.campaignId,campaignId:row.campaignId||'',sku:row.sku||'',cost:0,clicks:0,sales:0,quantity:null,missing:new Set()});
      const g=grouped.get(key);
      if(rule.kind==='stock'){g.quantity=numeric(row.quantity)?row.quantity:null;continue;}
      for(const k of ['cost','clicks','sales']){if(numeric(row[k]))g[k]+=row[k];else g.missing.add(k);}
    }
    const out=[];
    for(const g of grouped.values()){
      const acos=g.sales>0?g.cost/g.sales*100:null;
      const eligible=rule.kind==='stock'?g.quantity!==null&&g.quantity<=rule.quantity:!g.missing.has('cost')&&!g.missing.has('sales')&&g.cost>=rule.minCost&&(rule.kind==='waste'?!g.missing.has('clicks')&&g.clicks>=rule.minClicks&&g.sales===0:g.sales>0&&(rule.kind==='acos'?acos>rule.acos:acos<=rule.acos));
      if(!eligible)continue;
      out.push({key:g.key,label:g.label,campaignId:g.campaignId,sku:g.sku,metrics:rule.kind==='stock'?{quantity:g.quantity}:{cost:g.cost,sales:g.sales,clicks:g.missing.has('clicks')?null:g.clicks,acos},action:templates[rule.kind].action});
    }
    return out;
  }
  globalThis.OttoRulesCore={templates,defaults,validate,evaluate};
})();
