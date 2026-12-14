(() => {
  'use strict';
  const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
  const collator=new Intl.Collator('zh-CN',{numeric:true});
  function compare(a,b,key,order='desc'){
    const x=a[key],y=b[key];if(x===null||x===undefined)return y===null||y===undefined?0:1;if(y===null||y===undefined)return -1;
    return (order==='asc'?1:-1)*(typeof x==='number'&&typeof y==='number'?x-y:collator.compare(String(x),String(y)))||collator.compare(String(a.name??a.group_name??a.id??''),String(b.name??b.group_name??b.id??''));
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
  function releaseTable(table){table._rowView?.destroy();delete table._rowView;table.removeAttribute('aria-rowcount');table.classList.remove('analysis-virtual-table');}
  // Retain every result for filtering/export; only mount rows around the scroll viewport.
  function tableRows(table,fields,rows,createRow,{context='',resizable=true,text=(row,key)=>row[key]??''}={}){
    releaseTable(table);const body=table.tBodies[0],viewport=table.closest('.analytics-table-scroll');
    if(rows.length<=200||!viewport){if(rows.length)body.replaceChildren(...rows.map(createRow));if(resizable)resizeTable(table,fields,context);return;}
    let offsets,heights,frame=0,first=-1,last=-1,disposed=false;
    const rowKey=row=>String(row.key??row.id??row.group_name??row.name??''),settingsKey=table.id+':'+context;
    const settings=()=>resizable?readPreference('icemen.analysis.table-sizes.v1',{})?.[settingsKey]||{}:{};
    const measure=()=>{const sizes=settings(),bulk=Number.isFinite(sizes.height)?sizes.height:36;offsets=new Float64Array(rows.length+1);heights=new Float64Array(rows.length);for(let i=0;i<rows.length;i++){const saved=sizes.rows?.[rowKey(rows[i])];heights[i]=Math.max(31,Math.min(400,Number.isFinite(saved)?saved:bulk));offsets[i+1]=offsets[i]+heights[i];}};
    const find=y=>{let low=0,high=rows.length;while(low<high){const mid=(low+high)>>>1;if(offsets[mid+1]<=y)low=mid+1;else high=mid;}return Math.min(rows.length-1,low);};
    const spacer=height=>{const row=node('tr','analysis-virtual-spacer'),cell=node('td');row.setAttribute('aria-hidden','true');row.style.height=height+'px';cell.colSpan=fields.length;cell.style.height=height+'px';row.append(cell);return row;};
    const draw=(force=false)=>{
      if(disposed||!table.tHead||!table.isConnected)return;
      const top=Math.max(0,viewport.scrollTop-table.tHead.offsetHeight),height=viewport.clientHeight||520,start=Math.max(0,find(top)-12),end=Math.min(rows.length,find(top+height)+13);
      if(!force&&start===first&&end===last)return;first=start;last=end;
      const focus=table.contains(document.activeElement)?document.activeElement.getAttribute('aria-label'):null,fragment=document.createDocumentFragment();
      if(start)fragment.append(spacer(offsets[start]));
      for(let i=start;i<end;i++){const row=createRow(rows[i],i);row.style.height=heights[i]+'px';row.setAttribute('aria-rowindex',String(i+2));fragment.append(row);}
      if(end<rows.length)fragment.append(spacer(offsets[rows.length]-offsets[end]));
      body.replaceChildren(fragment);
      if(resizable){table.querySelector('colgroup')?.remove();for(const handle of table.tHead.querySelectorAll('.analysis-cell-resize'))handle.remove();resizeTable(table,fields,context);}
      if(focus)for(const handle of table.querySelectorAll('.analysis-cell-resize'))if(handle.getAttribute('aria-label')===focus){handle.focus({preventScroll:true});break;}
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;draw();});};
    const observer=typeof ResizeObserver==='function'?new ResizeObserver(schedule):null;
    table._rowView={rows,text,rowKey,refresh(){measure();draw(true);},destroy(){disposed=true;cancelAnimationFrame(frame);viewport.removeEventListener('scroll',schedule);observer?.disconnect();}};
    table.classList.add('analysis-virtual-table');table.setAttribute('aria-rowcount',String(rows.length+1));viewport.addEventListener('scroll',schedule,{passive:true});observer?.observe(viewport);measure();draw(true);
  }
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
    const handle=(cell,axis,label,value,update,reset,initialValue)=>{const grip=node('span','analysis-cell-resize analysis-cell-resize-'+axis);grip.tabIndex=0;grip.setAttribute('role','separator');grip.setAttribute('aria-orientation',axis==='col'?'vertical':'horizontal');grip.setAttribute('aria-label',label);grip.title=label+'；双击恢复默认；方向键微调';
      const apply=v=>{const next=Math.round(Math.max(axis==='col'?60:28,Math.min(axis==='col'?1200:400,v)));update(next);grip.setAttribute('aria-valuenow',String(next));};grip.setAttribute('aria-valuenow',String(initialValue??value()));grip.setAttribute('aria-valuemin',axis==='col'?'60':'28');grip.setAttribute('aria-valuemax',axis==='col'?'1200':'400');
      grip.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation();const start=axis==='col'?e.clientX:e.clientY,initial=value();grip.setPointerCapture(e.pointerId);table.classList.add('analysis-cell-resizing');const move=e=>apply(initial+(axis==='col'?e.clientX:e.clientY)-start),end=()=>{table.classList.remove('analysis-cell-resizing');grip.removeEventListener('pointermove',move);grip.removeEventListener('pointerup',end);grip.removeEventListener('pointercancel',end);persist();if(axis==='row')table._rowView?.refresh();};grip.addEventListener('pointermove',move);grip.addEventListener('pointerup',end);grip.addEventListener('pointercancel',end);};
      grip.onclick=e=>e.stopPropagation();grip.ondblclick=e=>{e.preventDefault();e.stopPropagation();reset();persist();if(axis==='row')table._rowView?.refresh();};grip.onkeydown=e=>{const keys=axis==='col'?['ArrowLeft','ArrowRight']:['ArrowUp','ArrowDown'];if(!keys.includes(e.key))return;e.preventDefault();e.stopPropagation();apply(value()+(e.key===keys[1]?8:-8));persist();if(axis==='row')table._rowView?.refresh();};cell.append(grip);
    };
    [...table.tHead.rows[0].cells].forEach((cell,i)=>handle(cell,'col','调整'+fields[i][1]+'列宽',()=>widths[i],v=>{widths[i]=v;sizes.cols[fields[i][0]]=v;setWidths();},()=>{delete sizes.cols[fields[i][0]];widths[i]=bulkWidth??(fields[i][0]==='name'?230:160);setWidths();}));
    for(const row of [table.tHead.rows[0],...table.tBodies[0].rows]){if(!row.cells.length||row.cells[0].colSpan>1)continue;const key=row.parentElement.tagName==='THEAD'?'__header':row.dataset.rowKey;if(!key)continue;const saved=sizes.rows[key]??bulkHeight;if(Number.isFinite(saved))row.style.height=Math.max(28,Math.min(400,saved))+'px';handle(row.cells[0],'row','调整'+(key==='__header'?'表头':row.cells[0].textContent)+'行高',()=>row.getBoundingClientRect().height,v=>{row.style.height=v+'px';sizes.rows[key]=v;},()=>{delete sizes.rows[key];row.style.height=bulkHeight?bulkHeight+'px':'';},saved??36);}
    const controls=document.querySelector('[data-table-size="'+table.id+'"]');if(controls){for(const [dimension,label,min,max]of [['width','全部列宽',60,1200],['height','全部行高',28,400]]){const input=controls.querySelector('[data-table-'+dimension+']');if(!input)continue;input.value=sizes[dimension]??'';input.onchange=()=>{if(!input.checkValidity()||!input.value){input.reportValidity();return;}const value=Number(input.value);if(!Number.isFinite(value)||value<min||value>max)return;sizes[dimension]=Math.round(value);if(dimension==='width')sizes.cols={};else sizes.rows={};persist();resizeTableRefresh(table,fields,context);};input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();input.blur();}};input.setAttribute('aria-label',label+'（像素）');}
      const auto=controls.querySelector('[data-table-autofit]');if(auto)auto.onclick=()=>{
        const view=table._rowView,records=view?.rows||[...table.tBodies[0].rows],widths=fields.map(([,label])=>String(label||'').length);
        sizes.width=null;sizes.cols={};sizes.height=40;sizes.rows={};
        for(const [index,row]of records.entries()){let longest=1;for(let i=0;i<fields.length;i++){const length=String(view?view.text(row,fields[i][0]):row.cells[i]?.textContent||'').trim().length;widths[i]=Math.max(widths[i],length);longest=Math.max(longest,length);}const height=Math.max(28,Math.min(120,28+Math.ceil(longest/42)*12));if(height!==40)sizes.rows[view?view.rowKey(row):row.dataset.rowKey||'row-'+index]=height;}
        widths.forEach((length,i)=>{sizes.cols[fields[i][0]]=Math.max(60,Math.min(1200,Math.round(length*8+28)));});persist();resizeTableRefresh(table,fields,context);
      };
    }
  }
  function resizeTableRefresh(table,fields,context){if(table._rowView){table._rowView.refresh();return;}table.querySelector('colgroup')?.remove();for(const handle of table.querySelectorAll('.analysis-cell-resize'))handle.remove();resizeTable(table,fields,context);}
  window.IcemenAnalysisUI={compare,header,tooltip,rankControls,readPreference,savePreference,choose,resizeTable,tableRows,releaseTable};
})();
