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
    for(const [direction,text]of [['asc','↑'],['desc','↓']]){const b=node('button','analysis-sort',text);b.type='button';b.setAttribute('aria-label',label+(direction==='asc'?'升序':'降序'));b.title=b.getAttribute('aria-label');b.setAttribute('aria-pressed',String(sort===key&&order===direction));b.onclick=()=>change(key,direction);wrap.append(b);}th.append(wrap);return th;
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
  window.IcemenAnalysisUI={compare,header,tooltip,rankControls};
})();
