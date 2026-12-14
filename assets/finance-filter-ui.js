(() => {
  'use strict';
  const $=id=>document.getElementById(id),ui=window.IcemenAnalysisUI;
  const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
  class FinanceFilters {
    constructor(change,announce,switchSource){
      this.change=change;this.announce=announce;this.switchSource=switchSource;this.filters={};this.options={};this.labels={};this.availability={};this.source='products';
      const d=window.IcemenFinanceDimensions,saved=ui.readPreference('icemen.finance.visible-filters.v2',null),legacy=ui.readPreference('icemen.finance.module-visible-filters.v1',{}),old=legacy?.products;
      this.visible=Array.isArray(saved)?saved.filter(k=>d.filterKeys.includes(k)):Array.isArray(old)?[...new Set([...old.map(k=>d.canonicalFilter(k,'products')),...d.defaultFilters.filter(k=>!d.filterKeysFor('products').includes(k))])]:[...d.defaultFilters];
      $('finance-filter-visibility').onclick=()=>ui.choose('财务筛选项显示设置',Object.entries(this.labels),this.visible,selected=>{this.setVisible(selected);this.render();this.change(true);},{note:'所有分析数据共用此显示设置；隐藏不会清除已选条件。'});
      $('finance-filter-clear').onclick=()=>{this.filters={};this.render();this.change();};this.render();
    }
    setVisible(selected){this.visible=selected.filter(k=>window.IcemenFinanceDimensions.filterKeys.includes(k));ui.savePreference('icemen.finance.visible-filters.v2',this.visible);}
    configure(source,labels,options,availability){this.source=source;this.labels=labels;this.options=options;this.availability=availability;this.render();}
    render(){
      $('finance-filters').replaceChildren(...Object.entries(this.labels).map(([key,name])=>{
        const details=node('details','orders-filter'),summary=node('summary'),title=node('span'),badge=node('small'),pop=node('div','orders-filter-popover'),search=node('input'),list=node('div','orders-filter-list'),clear=node('button','orders-filter-clear','清除此项'),available=this.availability[key]?.enabled===true;
        details.dataset.financeFilter=key;details.hidden=!this.visible.includes(key);details.classList.toggle('finance-filter-unavailable',!available);summary.append(title,badge);
        const update=()=>{title.textContent=name;badge.textContent=this.filters[key]?.length?'已选 '+this.filters[key].length:available?'':'查看适用数据';};update();
        clear.type='button';clear.onclick=()=>{delete this.filters[key];for(const input of list.querySelectorAll('input'))input.checked=false;update();this.renderChips();this.change();};
        if(!available){
          pop.append(node('p','finance-filter-support',this.availability[key]?.reason||'当前数据未提供这个字段。'));
          for(const source of this.availability[key]?.sources||[]){const b=node('button','secondary-button',window.IcemenFinanceDimensions.sourceNames[source]);b.type='button';b.onclick=()=>this.switchSource(source);pop.append(b);}
          if(this.filters[key]?.length)pop.append(clear);
        }else{
          search.type='search';search.placeholder='搜索'+name+'（空格分隔多个关键词）';search.setAttribute('aria-label',search.placeholder);
          const values=this.options[key]||[],draw=()=>{
            const tokens=search.value.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean),selected=new Set(this.filters[key]||[]),matches=tokens.length?values.filter(value=>tokens.some(token=>String(value).toLocaleLowerCase().includes(token))):values,shown=[...new Set([...(this.filters[key]||[]),...matches.slice(0,200)])];
            list.replaceChildren(...shown.map(value=>{const label=node('label'),input=node('input');input.type='checkbox';input.value=value;input.checked=selected.has(value);input.onchange=()=>{const next=new Set(this.filters[key]||[]);if(input.checked){if(next.size>=100){input.checked=false;this.announce('每项最多选择 100 个值，请使用搜索缩小范围。');return;}next.add(value);}else next.delete(value);if(next.size)this.filters[key]=[...next];else delete this.filters[key];update();this.renderChips();this.change();};label.append(input,node('span','',value));return label;}));
            if(!shown.length)list.append(node('p','',values.length?'没有匹配项':'当前日期暂无可选值'));
            if(matches.length>200)list.append(node('p','',`匹配 ${matches.length} 项，先显示 200 项；继续输入可定位其余选项。`));
          };details.addEventListener('toggle',()=>{if(details.open)draw();});search.oninput=draw;pop.append(search,clear,list);
        }
        details.append(summary,pop);return details;
      }));this.renderChips();
    }
    renderChips(){const root=$('finance-chips');root.replaceChildren();for(const [key,values]of Object.entries(this.filters))for(const value of values){const chip=node('button','orders-chip',(this.labels[key]||key)+'：'+value+' ×');chip.type='button';chip.classList.toggle('finance-chip-blocked',this.availability[key]?.enabled!==true);chip.onclick=()=>{this.filters[key]=this.filters[key].filter(v=>v!==value);if(!this.filters[key].length)delete this.filters[key];this.render();this.change();};root.append(chip);}}
  }
  window.IcemenFinanceFilters=FinanceFilters;
})();
