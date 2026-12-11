(() => {
  'use strict';
  const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
  function compare(a,b,key,order='desc'){
    const x=a[key],y=b[key];if(x===null||x===undefined)return y===null||y===undefined?0:1;if(y===null||y===undefined)return -1;
    return (order==='asc'?1:-1)*(typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y),'zh-CN',{numeric:true}))||String(a.name??a.group_name??a.id??'').localeCompare(String(b.name??b.group_name??b.id??''),'zh-CN',{numeric:true});
  }
  function header(label,key,sort,order,change){
    const th=node('th'),wrap=node('span','analysis-sort-heading');wrap.append(node('span','',label));
    th.setAttribute('aria-sort',sort===key?(order==='asc'?'ascending':'descending'):'none');
    const active=sort===key,direction=active&&order==='asc'?'desc':'asc',b=node('button','analysis-sort',active&&order==='asc'?'↑':'↓');b.type='button';b.setAttribute('aria-label',label+(direction==='asc'?'升序':'降序'));b.title=(active?'当前'+(order==='asc'?'升序':'降序')+'；':'')+'点击'+(direction==='asc'?'升序':'降序');b.setAttribute('aria-pressed',String(active));b.onclick=()=>change(key,direction);wrap.append(b);th.append(wrap);return th;
  }
  function tooltip(root,chart,{rows,width,height,left,right,top,bottom,x,lines}){
    if(!rows.length)return;
    const tip=node('div','analysis-chart-tooltip');tip.hidden=true;tip.setAttribute('role','status');root.style.position='relative';root.append(tip);
    const cross=document.createElementNS('http://www.w3.org/2000/svg','line');for(const [k,v]of Object.entries({y1:top,y2:height-bottom,stroke:'#7897ce','stroke-dasharray':'4 3','pointer-events':'none'}))cross.setAttribute(k,v);cross.style.display='none';chart.append(cross);
    chart.setAttribute('tabindex','0');chart.setAttribute('aria-label',(chart.getAttribute('aria-label')||'趋势')+'；左右方向键查看日期数据');let index=0;
    const show=i=>{index=Math.max(0,Math.min(rows.length-1,i));cross.style.display='';cross.setAttribute('x1',x(index));cross.setAttribute('x2',x(index));tip.replaceChildren(...lines(rows[index]).map((text,n)=>node(n?'div':'strong','',text)));tip.hidden=false;const scale=root.clientWidth/width,position=x(index)*scale;tip.style.left=Math.max(0,Math.min(root.clientWidth-tip.offsetWidth,position+12))+'px';tip.style.top='10px';};
    chart.addEventListener('pointermove',e=>{const bounds=chart.getBoundingClientRect(),px=(e.clientX-bounds.left)*width/bounds.width;show(rows.length===1?0:Math.round((px-left)/(width-left-right)*(rows.length-1)));});
    chart.addEventListener('pointerleave',()=>{tip.hidden=true;cross.style.display='none';});
    chart.addEventListener('focus',()=>show(index));chart.addEventListener('blur',()=>{tip.hidden=true;cross.style.display='none';});
    chart.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();show(index+(e.key==='ArrowRight'?1:-1));}if(e.key==='Escape'){tip.hidden=true;cross.style.display='none';}});
  }
  function rankControls(root,fields,state,change){
    let controls=root.previousElementSibling;if(!controls?.classList.contains('analysis-rank-controls')){controls=node('div','analysis-rank-controls');root.before(controls);}controls.replaceChildren();
    for(const [key,label]of fields)controls.append(header(label,key,state.key,state.order,change).firstChild);
  }
  function readPreference(key,fallback){try{const value=JSON.parse(localStorage.getItem(key));return value??fallback;}catch(_){return fallback;}}
  function savePreference(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch(_){}}
  function choose(title,choices,selected,change,{note='',minimum=0}={}){
    const dialog=node('dialog','analysis-label-dialog analysis-choice-dialog'),heading=node('h2','',title),list=node('div','analysis-choice-list'),close=node('button','secondary-button','完成'),all=node('button','secondary-button','显示全部'),actions=node('div','analysis-choice-actions');
    const titleId='analysis-choice-title';heading.id=titleId;dialog.setAttribute('aria-labelledby',titleId);const inputs=[];
    for(const [key,label]of choices){const row=node('label'),input=node('input');input.type='checkbox';input.value=key;input.checked=selected.includes(key);input.onchange=()=>{if(inputs.filter(i=>i.checked).length<minimum){input.checked=true;return;}change(inputs.filter(i=>i.checked).map(i=>i.value));};inputs.push(input);row.append(input,node('span','',label));list.append(row);}
    all.type=close.type='button';all.onclick=()=>{for(const input of inputs)input.checked=true;change(inputs.map(i=>i.value));};close.onclick=()=>dialog.close();actions.append(all,close);dialog.append(heading,node('p','',note),list,actions);dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();
  }
  // Column and row boundaries work independently of the dashboard layout switch.
  function resizeTable(table,fields,context=''){
    const storageKey='icemen.analysis.table-sizes.v1',id=table.id+':'+context,all=readPreference(storageKey,{}),raw=all?.[id],sizes=raw&&typeof raw==='object'?raw:{};sizes.cols??={};sizes.rows??={};
    const bulkWidth=Number.isFinite(sizes.width)?Math.max(60,Math.min(1200,sizes.width)):null,bulkHeight=Number.isFinite(sizes.height)?Math.max(28,Math.min(400,sizes.height)):null;
    table.classList.add('analysis-resizable-table');const cols=node('colgroup'),widths=fields.map(([key])=>Number.isFinite(sizes.cols[key])?Math.max(60,Math.min(1200,sizes.cols[key])):bulkWidth??(key==='name'?230:160));
    fields.forEach(()=>cols.append(node('col')));table.prepend(cols);
    const setWidths=()=>{widths.forEach((w,i)=>cols.children[i].style.width=w+'px');table.style.width=widths.reduce((a,b)=>a+b,0)+'px';};setWidths();
    const persist=()=>{const latest=readPreference(storageKey,{});latest[id]=sizes;savePreference(storageKey,latest);};
    const handle=(cell,axis,label,value,update,reset)=>{const grip=node('span','analysis-cell-resize analysis-cell-resize-'+axis);grip.tabIndex=0;grip.setAttribute('role','separator');grip.setAttribute('aria-orientation',axis==='col'?'vertical':'horizontal');grip.setAttribute('aria-label',label);grip.title=label+'；双击恢复默认；方向键微调';
      const apply=v=>{const next=Math.round(Math.max(axis==='col'?60:28,Math.min(axis==='col'?1200:400,v)));update(next);grip.setAttribute('aria-valuenow',String(next));};grip.setAttribute('aria-valuenow',String(value()));grip.setAttribute('aria-valuemin',axis==='col'?'60':'28');grip.setAttribute('aria-valuemax',axis==='col'?'1200':'400');
      grip.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation();const start=axis==='col'?e.clientX:e.clientY,initial=value();grip.setPointerCapture(e.pointerId);table.classList.add('analysis-cell-resizing');const move=e=>apply(initial+(axis==='col'?e.clientX:e.clientY)-start),end=()=>{table.classList.remove('analysis-cell-resizing');grip.removeEventListener('pointermove',move);grip.removeEventListener('pointerup',end);grip.removeEventListener('pointercancel',end);persist();};grip.addEventListener('pointermove',move);grip.addEventListener('pointerup',end);grip.addEventListener('pointercancel',end);};
      grip.onclick=e=>e.stopPropagation();grip.ondblclick=e=>{e.preventDefault();e.stopPropagation();reset();persist();};grip.onkeydown=e=>{const keys=axis==='col'?['ArrowLeft','ArrowRight']:['ArrowUp','ArrowDown'];if(!keys.includes(e.key))return;e.preventDefault();e.stopPropagation();apply(value()+(e.key===keys[1]?8:-8));persist();};cell.append(grip);
    };
    [...table.tHead.rows[0].cells].forEach((cell,i)=>handle(cell,'col','调整'+fields[i][1]+'列宽',()=>widths[i],v=>{widths[i]=v;sizes.cols[fields[i][0]]=v;setWidths();},()=>{delete sizes.cols[fields[i][0]];widths[i]=bulkWidth??(fields[i][0]==='name'?230:160);setWidths();}));
    for(const row of [table.tHead.rows[0],...table.tBodies[0].rows]){if(!row.cells.length||row.cells[0].colSpan>1)continue;const key=row.parentElement.tagName==='THEAD'?'__header':row.dataset.rowKey;if(!key)continue;const saved=sizes.rows[key]??bulkHeight;if(Number.isFinite(saved))row.style.height=Math.max(28,Math.min(400,saved))+'px';handle(row.cells[0],'row','调整'+(key==='__header'?'表头':row.cells[0].textContent)+'行高',()=>row.getBoundingClientRect().height,v=>{row.style.height=v+'px';sizes.rows[key]=v;},()=>{delete sizes.rows[key];row.style.height=bulkHeight?bulkHeight+'px':'';});}
    const controls=document.querySelector('[data-table-size="'+table.id+'"]');if(controls){for(const [dimension,label,min,max]of [['width','全部列宽',60,1200],['height','全部行高',28,400]]){const input=controls.querySelector('[data-table-'+dimension+']');if(!input)continue;input.value=sizes[dimension]??'';input.onchange=()=>{if(!input.checkValidity()||!input.value){input.reportValidity();return;}const value=Number(input.value);if(!Number.isFinite(value)||value<min||value>max)return;sizes[dimension]=Math.round(value);if(dimension==='width')sizes.cols={};else sizes.rows={};persist();resizeTableRefresh(table,fields,context);};input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();input.blur();}};input.setAttribute('aria-label',label+'（像素）');}
      const auto=controls.querySelector('[data-table-autofit]');if(auto)auto.onclick=()=>{const minWidth=60,maxWidth=1200;const widths=fields.map(([key,label],i)=>{let longest=String(label||'').length;for(const cell of table.querySelectorAll('tr td:nth-child('+(i+1)+'),tr th:nth-child('+(i+1)+')'))longest=Math.max(longest,String(cell.textContent||'').trim().length);return Math.max(minWidth,Math.min(maxWidth,Math.round(longest*8+28)));});sizes.width=null;sizes.cols={};widths.forEach((width,i)=>{sizes.cols[fields[i][0]]=width;});sizes.height=null;sizes.rows={};for(const row of table.querySelectorAll('tbody tr')){const maxText=Math.max(...[...row.cells].map(cell=>String(cell.textContent||'').trim().length),1);sizes.rows[row.dataset.rowKey||'row-'+[...table.querySelectorAll('tbody tr')].indexOf(row)]=Math.max(28,Math.min(120,28+Math.ceil(maxText/42)*12));}persist();resizeTableRefresh(table,fields,context);};
    }
  }
  function resizeTableRefresh(table,fields,context){table.querySelector('colgroup')?.remove();for(const handle of table.querySelectorAll('.analysis-cell-resize'))handle.remove();resizeTable(table,fields,context);}
  window.IcemenAnalysisUI={compare,header,tooltip,rankControls,readPreference,savePreference,choose,resizeTable};
})();
