(() => {
  'use strict';
  const $=id=>document.getElementById(id),ui=window.IcemenAnalysisUI;
  const labels={sku:'系统 SKU',model:'型号',brand:'品牌',category:'品类',developer:'开发人员',market:'产品市场',grade:'产品等级',platform:'销售平台',sale_account:'销售账号（退款）',ship_country:'订单国家（退款）',audit_state_text:'处理状态（退款）',first_refund_cause:'一级退款原因',second_refund_cause:'二级退款原因'};
  const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
  class FinanceFilters {
    constructor(change,announce){this.change=change;this.announce=announce;this.filters={};this.options={};this.visible=ui.readPreference('icemen.finance.visible-filters.v1',Object.keys(labels));if(!Array.isArray(this.visible))this.visible=Object.keys(labels);
      $('finance-filter-visibility').onclick=()=>ui.choose('财务筛选项显示设置',Object.entries(labels),this.visible,selected=>{this.visible=selected;ui.savePreference('icemen.finance.visible-filters.v1',selected);this.render();},{note:'隐藏不清除条件，已选条件继续在下方标签中显示。'});
      $('finance-filter-clear').onclick=()=>{this.filters={};this.render();this.change();};this.render();
    }
    params(){return Object.keys(this.filters).length?{filters:JSON.stringify(this.filters)}:{};}
    update(options){const signature=JSON.stringify(options);if(signature===this.signature)return;this.signature=signature;this.options=options||{};this.render();}
    render(){const root=$('finance-filters');root.replaceChildren(...Object.entries(labels).map(([key,name])=>{const details=node('details','orders-filter'),summary=node('summary'),pop=node('div','orders-filter-popover'),search=node('input'),list=node('div','orders-filter-list'),clear=node('button','orders-filter-clear','清除此项');details.dataset.financeFilter=key;details.hidden=!this.visible.includes(key);search.type='search';search.placeholder='搜索'+name;search.setAttribute('aria-label',search.placeholder);clear.type='button';const update=()=>{summary.textContent=name+(this.filters[key]?.length?' · 已选 '+this.filters[key].length:'');};update();
        clear.onclick=()=>{delete this.filters[key];for(const input of list.querySelectorAll('input'))input.checked=false;update();this.renderChips();this.change();};
        for(const value of this.options[key]||[]){const label=node('label'),input=node('input');input.type='checkbox';input.value=value;input.checked=!!this.filters[key]?.includes(value);input.onchange=()=>{const selected=new Set(this.filters[key]||[]);if(input.checked){if(selected.size>=100){input.checked=false;this.announce('每项最多选择 100 个值，请使用搜索缩小范围。');return;}selected.add(value);}else selected.delete(value);if(selected.size)this.filters[key]=[...selected];else delete this.filters[key];update();this.renderChips();this.change();};label.append(input,node('span','',value));list.append(label);}
        if(!list.children.length)list.append(node('p','','当前日期暂无可选值'));search.oninput=()=>{for(const label of list.querySelectorAll('label'))label.hidden=!label.textContent.toLocaleLowerCase().includes(search.value.toLocaleLowerCase());};pop.append(search,clear,list);details.append(summary,pop);return details;}));this.renderChips();
    }
    renderChips(){const root=$('finance-chips');root.replaceChildren();for(const [key,values]of Object.entries(this.filters))for(const value of values){const chip=node('button','orders-chip',labels[key]+'：'+value+' ×');chip.type='button';chip.onclick=()=>{this.filters[key]=this.filters[key].filter(v=>v!==value);if(!this.filters[key].length)delete this.filters[key];this.render();this.change();};root.append(chip);}}
  }
  window.IcemenFinanceFilters=FinanceFilters;
})();
