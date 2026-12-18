(() => {
  'use strict';
  const $=id=>document.getElementById(id), labels={link:'网址',file:'文件',image:'图片',video:'视频',note:'文案'};
  const marks={link:'↗',file:'▤',image:'▧',video:'▷',note:'文'};
  const recommendedIcons=[['dashboard','晴空看板','sky'],['rocket','活力火箭','peach'],['research','薄荷对话','mint'],['folder','奶油文件夹','peach'],['note','紫藤笔记','lilac'],['camera','桃粉相机','rose']].map(([id,name,tone])=>({id:'sys-'+id,name,tone,icon:{type:'preset',value:id}}));
  const cardThemes=[['auto','推荐配色'],['plain','纯净白'],['sky','晴空蓝'],['mint','薄荷绿'],['peach','奶油杏'],['lilac','薰衣草'],['rose','蜜桃粉'],['cloud','云朵伙伴'],['leaf','绿芽伙伴'],['planet','星球伙伴']];
  const node=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;};
  const size=n=>n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB';
  const fileKind=name=>/\.(png|jpe?g|gif|webp)$/i.test(name)?'image':/\.(mp4|webm|mov|m4v)$/i.test(name)?'video':'file';
  const safeUrl=value=>{try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}};
  window.IcemenCards=class {
    constructor({request,assetRequest,announce,expire,active}) {
      Object.assign(this,{request,assetRequest,announce,expire,active});this.items=[];this.filter='all';this.group='all';this.query='';this.generation=0;this.previewGeneration=0;this.busy=false;this.loading=false;this.hasLoaded=false;this.loadedAt=0;
      this.modules={names:[''],revision:0};
      this.iconLibrary={revision:0,items:[]};
      $('icons-manage').onclick=()=>this.openIconLibrary(false);$('card-icon-library').onclick=()=>this.openIconLibrary(true);
      $('icon-library-close').onclick=()=>{if(!this.busy)$('icon-library').close();};$('icon-library').addEventListener('cancel',e=>{if(this.busy)e.preventDefault();});
      $('icon-library-form').onsubmit=e=>{e.preventDefault();this.saveLibraryUpload();};$('icon-library-cancel-replace').onclick=()=>this.resetLibraryForm();
      $('icon-library-reset').onclick=()=>this.changeLibrary({action:'reset'});
      for(const [theme,label]of cardThemes){const b=node('button','card-theme-choice',label);b.type='button';b.dataset.theme=theme;b.title=label;b.onclick=()=>{this.themeDraft=theme;this.renderThemeOptions();};$('card-theme-options').append(b);}
      this.editing=false;
      const renameDialog=node('dialog','cards-dialog card-rename-dialog');renameDialog.id='card-rename-dialog';renameDialog.innerHTML='<form><h2>重命名卡片</h2><label for="card-rename-input">卡片名称</label><input id="card-rename-input" maxlength="80" required><p class="cards-feedback" id="card-rename-feedback" role="status"></p><div class="cards-dialog-actions"><button class="secondary-button" type="button" id="card-rename-cancel">取消</button><button class="primary-button" type="submit" id="card-rename-save">保存名称</button></div></form>';document.body.append(renameDialog);
      $('card-rename-cancel').onclick=()=>{if(!this.busy)renameDialog.close();};
      renameDialog.oncancel=e=>{if(this.busy)e.preventDefault();};
      renameDialog.querySelector('form').onsubmit=e=>{e.preventDefault();this.saveRename();};
      $('cards-edit-toggle').onclick=()=>{if(this.busy||this.iconLoading)return;this.editing=!this.editing;this.render();};
      $('card-icon-text').oninput=()=>{this.iconDraft=$('card-icon-text').value.trim()?{type:'text',value:$('card-icon-text').value.trim()}:null;this.iconSerial=(this.iconSerial||0)+1;this.iconLoading=false;$('card-save').disabled=false;$('card-icon-file').value='';this.renderIconPreview();};
      $('card-icon-file').onchange=()=>this.readIconFile();
      $('card-icon-reset').onclick=()=>{this.iconSerial=(this.iconSerial||0)+1;this.iconLoading=false;$('card-save').disabled=false;this.iconDraft=null;$('card-icon-text').value='';$('card-icon-file').value='';this.renderIconPreview();};
      document.addEventListener('pointermove',e=>this.updateReorder(e),{passive:false});
      document.addEventListener('pointerup',e=>this.finishReorder(e));
      document.addEventListener('pointercancel',e=>{if(this.reorder?.pointerType!=='touch'&&this.reorder?.pointerId===e.pointerId)this.clearReorder();});
      document.addEventListener('touchmove',e=>{const drag=this.reorder,t=[...e.changedTouches].find(t=>t.identifier===drag?.pointerId);if(drag?.pointerType!=='touch'||!t)return;if(drag.touchReady)e.preventDefault();this.updateReorder({pointerId:t.identifier,clientX:t.clientX,clientY:t.clientY,touchEvent:true,preventDefault:()=>e.preventDefault()});},{passive:false});
      document.addEventListener('touchend',e=>{const drag=this.reorder;if(drag?.pointerType==='touch'&&[...e.changedTouches].some(t=>t.identifier===drag.pointerId)){if(drag.started)e.preventDefault();this.finishReorder({pointerId:drag.pointerId});}},{passive:false});
      document.addEventListener('touchcancel',()=>{if(this.reorder?.pointerType==='touch')this.clearReorder();});
      document.addEventListener('click',e=>{if(e.detail&&performance.now()<(this.suppressCardClickUntil||0)){e.preventDefault();e.stopImmediatePropagation();this.suppressCardClickUntil=0;}},true);
      $('modules-add').onclick=()=>this.editModule();
      $('module-cancel').onclick=()=>$('module-editor').close();
      $('module-editor').addEventListener('cancel',e=>{if(this.busy)e.preventDefault();});
      $('module-form').onsubmit=e=>{e.preventDefault();this.saveModule();};
      for(const [value,label]of Object.entries({all:'全部',favorite:'收藏',...labels,trash:'回收站'})){
        const b=node('button','cards-filter',label);b.type='button';b.dataset.filter=value;b.setAttribute('aria-pressed',String(value==='all'));
        b.onclick=()=>{this.filter=value;this.render();};$('cards-filters').append(b);
      }
      for(const [value,label]of Object.entries(labels)){
        const b=node('button','',label);b.type='button';b.dataset.kind=value;b.onclick=()=>this.setKind(value);$('card-types').append(b);
      }
      $('cards-add').onclick=$('cards-empty-add').onclick=()=>this.edit();$('cards-refresh').onclick=()=>this.load(false,true);
      $('card-editor-close').onclick=$('card-cancel').onclick=()=>this.closeEditor();
      $('card-editor').addEventListener('cancel',e=>{e.preventDefault();this.closeEditor();});
      $('card-form').onsubmit=e=>{e.preventDefault();this.save();};
      $('card-file').onchange=()=>{const f=$('card-file').files[0];this.upload=null;if(f&&!$('card-title').value)$('card-title').value=f.name.replace(/\.[^.]+$/,'').slice(0,80);$('card-existing-file').textContent=f?f.name+' · '+size(f.size):this.editItem?.asset?.filename||'';};
      $('card-preview-close').onclick=()=>$('card-preview').close();$('card-preview').addEventListener('close',()=>this.clearPreview());
      $('card-preview-edit').onclick=()=>{const item=this.previewItem;$('card-preview').close();if(item)this.edit(item);};
      $('card-copy').onclick=async()=>{try{await navigator.clipboard.writeText(this.previewItem?.body||'');this.announce('文案已复制');}catch{$('card-preview-feedback').textContent='复制失败，请选中文案后手动复制。';}};
      $('card-download').onclick=()=>{if(!this.previewBlob||!this.previewItem)return;const a=node('a');a.href=this.previewBlob;a.download=this.previewItem.asset.filename;document.body.append(a);a.click();a.remove();};
      $('card-delete-cancel').onclick=()=>{if(!this.busy)$('card-delete-dialog').close();};
      $('card-delete-dialog').addEventListener('cancel',e=>{if(this.busy)e.preventDefault();});
      $('card-delete-confirm').onclick=()=>this.remove();
      window.addEventListener('beforeunload',e=>{if(this.busy||this.layoutGesture?.started||this.dirty()){e.preventDefault();e.returnValue='';}});
      document.addEventListener('visibilitychange',()=>{if(!document.hidden&&this.active()&&!this.busy&&!$('card-editor').open)this.load(true);});
      setInterval(()=>{if(this.active()&&!document.hidden&&!this.busy&&!$('card-editor').open)this.load(true);},60000);
    }
    reset(){if($('card-rename-dialog')?.open)$('card-rename-dialog').close();this.clearReorder();this.clearLayoutGesture();this.editing=false;this.iconLibrary={revision:0,items:[]};this.libraryRevision=0;this.iconSerial=(this.iconSerial||0)+1;this.iconLoading=false;this.iconDraft=null;this.generation++;this.previewGeneration++;this.items=[];this.modules={names:[''],revision:0};this.moduleOldName=undefined;this.busy=false;this.loading=false;this.hasLoaded=false;this.loadedAt=0;this.editItem=null;this.upload=null;this.pending=null;this.filter='all';this.group='all';this.query='';for(const id of ['card-editor','card-preview','card-delete-dialog','module-editor','icon-library'])if($(id)?.open)$(id).close();$('module-form')?.reset();$('module-save').disabled=false;$('module-cancel').disabled=false;this.clearPreview();$('card-form')?.reset();$('cards-grid')?.replaceChildren();}
    clearPreview(){this.previewGeneration++;if(this.previewBlob)URL.revokeObjectURL(this.previewBlob);this.previewBlob=null;this.previewItem=null;$('card-preview-content').querySelectorAll('video').forEach(v=>{v.pause();v.removeAttribute('src');v.load();});$('card-preview-content').replaceChildren();}
    status(text,error=false){$('cards-sync').textContent=text;$('cards-sync').classList.toggle('is-error',error);}
    error(e,target){if(e.status===401){this.expire();return;}$(target).textContent=e.message||'操作失败，请重试。';}
    async retry(path,body,g){for(let attempt=0;;attempt++){if(g!==this.generation)throw new Error('登录状态已变化');try{return await this.request(path,body,undefined,120000);}catch(e){if(e.status&&e.status<500||attempt>=2)throw e;await new Promise(r=>setTimeout(r,700*(attempt+1)));}}}
    async load(quiet=false,force=false){
      if(this.loading||this.busy||this.reorder||this.layoutGesture)return;
      if(!force&&this.hasLoaded&&Date.now()-this.loadedAt<30000){this.render();return;}
      this.loading=true;const g=this.generation;$('cards-refresh').disabled=true;if(!quiet)this.status('正在读取云端…');
      try{const r=await this.request('/api/cards');if(g!==this.generation)return;if(!Array.isArray(r.items))throw new Error('云端卡片数据格式异常，请刷新重试。');this.items=r.items;this.modules=r.modules||{names:[...new Set(r.items.map(c=>c.group||''))],revision:0};this.iconLibrary=r.iconLibrary||{revision:0,items:[]};this.hasLoaded=true;this.loadedAt=Date.now();this.render();this.status('已与云端同步 · '+this.items.filter(c=>!c.deletedAt).length+' 张卡片');}
      catch(e){if(g!==this.generation)return;this.status('读取云端失败，可点击刷新重试',true);this.error(e,'cards-sync');}
      finally{if(g===this.generation){this.loading=false;$('cards-refresh').disabled=false;$('modules-add').disabled=false;}}
    }
    search(q){this.query=q.trim().toLocaleLowerCase();this.render();}
    render(){
      this.clearReorder();
      this.clearLayoutGesture();
      const groups=this.moduleNames();
      $('cards-grid').classList.toggle('is-editing',this.editing);
      $('cards-edit-toggle').textContent=this.editing?'完成编辑':'开启编辑';$('cards-edit-toggle').setAttribute('aria-pressed',String(this.editing));$('cards-edit-toggle').disabled=this.busy;
      $('cards-add').hidden=false;$('modules-add').hidden=!this.editing;$('card-preview-edit').hidden=!this.editing;
      $('icons-manage').hidden=!this.editing;$('icons-manage').disabled=this.busy;
      const list=this.items.filter(c=>(this.filter==='trash'?!!c.deletedAt:!c.deletedAt)&&(this.filter==='all'||this.filter==='trash'||this.filter==='favorite'&&c.favorite||c.kind===this.filter)&&[c.title,c.description,c.group,c.url,c.body,c.asset?.filename].join(' ').toLocaleLowerCase().includes(this.query)).sort((a,b)=>(a.position??Date.parse(a.createdAt))-(b.position??Date.parse(b.createdAt)));
      const sections=groups.map((group,index)=>{
        const section=node('section','card-module');section.dataset.group=group;
        section.dataset.tone=['sky','mint','lilac','peach'][index%4];
        const icons=this.moduleSize(group).view==='icons';section.classList.toggle('module-icon-view',icons);
        const header=node('div','card-module-heading'),title=node('h2','',this.moduleLabel(group));
        const mover=node('button','module-move-handle','⠿');mover.type='button';mover.title='拖动移动模块，也可按方向键';mover.setAttribute('aria-label','移动模块'+this.moduleLabel(group));mover.disabled=this.busy;
        this.bindLayoutHandle(mover,section,'module-move',group);header.append(mover);
        const members=list.filter(c=>(c.group||'')===group);header.append(title,node('span','module-count',String(members.length)));
        const actions=node('div','module-actions'),rename=node('button','module-rename','重命名'),add=node('button','module-add','＋ 添加卡片');
        const view=node('button','module-view-toggle',icons?'切换卡片':'切换图标');view.type='button';view.disabled=this.busy;view.setAttribute('aria-label',this.moduleLabel(group)+(icons?'切换卡片':'切换图标'));view.setAttribute('aria-pressed',String(icons));view.onclick=()=>this.changeModuleLayout({action:'view',name:group,view:icons?'cards':'icons'});
        rename.type=add.type='button';rename.hidden=add.hidden=!this.editing;rename.disabled=add.disabled=this.busy;rename.onclick=()=>this.editModule(group);add.onclick=()=>this.edit(undefined,group);actions.append(view,rename,add);header.append(actions);
        const grid=node('div','module-cards');grid.dataset.group=group;grid.append(...members.map(c=>this.card(c)));
        if(!members.length){const empty=node('p','module-empty',this.query||this.filter!=='all'?'没有匹配的卡片':'拖动卡片到这里，或添加一张卡片');grid.append(empty);}
        section.append(header,grid,this.resizeHandle(section,'module-resize',group));return section;
      });
      $('cards-grid').replaceChildren(...sections);$('cards-empty').hidden=true;
      $('cards-empty-title').textContent=this.query?'没有找到匹配的卡片':this.filter==='trash'?'回收站是空的':'把常用内容放在这里';
      $('cards-empty-description').textContent=this.filter==='trash'?'删除的卡片在这里保留 30 天，可随时恢复。':this.query?'换个关键词，或切换卡片分类。':'添加网址、上传文件，或写下一段文案。登录后随时继续使用。';
      $('cards-empty-add').hidden=this.filter==='trash'||!!this.query;
      for(const b of $('cards-filters').children){const k=b.dataset.filter;b.setAttribute('aria-pressed',String(k===this.filter));b.textContent=(k==='all'?'全部':k==='trash'?'回收站':k==='favorite'?'收藏':labels[k])+' '+this.items.filter(c=>k==='trash'?c.deletedAt:!c.deletedAt&&(k==='all'||k==='favorite'&&c.favorite||c.kind===k)).length;}
      const groupList=$('card-group-list');if(groupList)groupList.replaceChildren(...groups.map(g=>{const o=node('option');o.value=g;return o;}));
      $('cards-groups')?.replaceChildren();
      $('modules-add').disabled=this.busy||this.loading;
      this.applyLayout();
    }
    moduleSize(name){return {span:12,height:0,view:'cards',...(this.modules.layout||[]).find(item=>item.name===name)};}
    applyLayout(){
      const root=$('cards-grid');if(!root)return;
      const minSpan=Math.min(12,Math.max(3,Math.ceil(300/Math.max(1,root.clientWidth+18)*12)));
      for(const section of root.querySelectorAll('.card-module')){
        const size=this.moduleSize(section.dataset.group),span=Number(section.dataset.previewSpan)||size.span;
        section.style.gridColumn='span '+Math.min(12,Math.max(minSpan,span));
        const height=section.dataset.previewHeight===undefined?size.height:Number(section.dataset.previewHeight);
        section.style.height=height?height+'px':'';
        const icons=size.view==='icons',grid=section.querySelector('.module-cards'),available=Math.max(1,Math.floor((grid.clientWidth+14)/(icons?108:219))),choice=$('cards-columns').value;
        const columns=icons?available:choice==='auto'?available:Math.min(Number(choice),available);
        grid.dataset.columns=String(columns);grid.style.gridTemplateColumns='repeat('+columns+', minmax(0, 1fr))';
        for(const box of grid.querySelectorAll('.workspace-card')){
          const card=this.items.find(c=>c.id===box.dataset.cardId),size=card?.size||{width:1,height:220};
          box.style.gridColumn=icons?'span 1':'span '+Math.min(columns,Number(box.dataset.previewWidth)||size.width);
          box.style.height=icons?'':(Number(box.dataset.previewHeight)||size.height)+'px';
        }
      }
    }
    resizeHandle(box,kind,id){
      const handle=node('button','layout-resize-handle '+(kind==='module-resize'?'module-resize-handle':'card-resize-handle'));
      handle.type='button';handle.disabled=this.busy;handle.title='拖动调整大小；双击恢复默认；方向键微调';
      handle.setAttribute('aria-label','调整'+(kind==='module-resize'?'模块'+this.moduleLabel(id):'卡片'+this.items.find(c=>c.id===id)?.title)+'大小');
      this.bindLayoutHandle(handle,box,kind,id);
      handle.ondblclick=()=>this.resetSize(kind,id);return handle;
    }
    bindLayoutHandle(handle,box,kind,id){
      handle.onpointerdown=e=>this.startLayoutGesture(e,handle,box,kind,id);
      handle.onpointermove=e=>this.updateLayoutGesture(e);
      handle.onpointerup=e=>this.finishLayoutGesture(e);
      handle.onpointercancel=()=>{this.clearLayoutGesture();this.applyLayout();};
      handle.onlostpointercapture=()=>{if(this.layoutGesture?.handle===handle){this.clearLayoutGesture();this.applyLayout();}};
      handle.onkeydown=e=>this.layoutKey(e,kind,id);
    }
    startLayoutGesture(e,handle,box,kind,id){
      if(this.busy||!this.editing||this.loading||this.reorder||this.layoutGesture||e.button!==0)return;
      e.preventDefault();handle.focus();const rect=box.getBoundingClientRect(),module=kind.startsWith('module'),size=module?this.moduleSize(id):this.items.find(c=>c.id===id)?.size||{width:1,height:220};
      const grid=module?$('cards-grid'):box.closest('.module-cards');
      this.layoutGesture={kind,id,handle,box,pointerId:e.pointerId,x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,rect,size:{...size},step:module?(grid.clientWidth+18)/12:(grid.clientWidth+14)/Number(grid.dataset.columns),columns:Number(grid.dataset.columns)||12};
      handle.setPointerCapture(e.pointerId);
    }
    updateLayoutGesture(e){
      const drag=this.layoutGesture;if(!drag||drag.pointerId!==e.pointerId)return;
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.started&&Math.hypot(dx,dy)<5)return;
      e.preventDefault();drag.lastX=e.clientX;drag.lastY=e.clientY;
      if(!drag.started){drag.started=true;document.body.classList.add(drag.kind==='module-move'?'cards-reordering':'layout-resizing');
        if(drag.kind==='module-move'){drag.box.classList.add('is-module-moving');this.scrollLayout(drag);}}
      if(drag.kind==='module-move'){
        $('cards-grid').querySelectorAll('.is-module-before,.is-module-after').forEach(el=>el.classList.remove('is-module-before','is-module-after'));
        const hit=document.elementFromPoint(e.clientX,e.clientY)?.closest('.card-module');drag.target=undefined;
        if(!hit||hit===drag.box)return;
        const r=hit.getBoundingClientRect(),own=drag.box.getBoundingClientRect(),sameRow=Math.abs(own.top-r.top)<30;
        drag.after=sameRow?e.clientX>r.left+r.width/2:e.clientY>r.top+r.height/2;
        drag.target=hit.dataset.group;hit.classList.add(drag.after?'is-module-after':'is-module-before');return;
      }
      const module=drag.kind==='module-resize',height=Math.max(module?240:220,Math.min(module?1600:1200,Math.round((drag.rect.height+dy)/10)*10));
      const widthKey=module?'span':'width',start=module?Math.round((drag.rect.width+18)/drag.step):Math.min(drag.columns,drag.size.width);
      const width=Math.abs(dx)<drag.step/2?drag.size[widthKey]:Math.max(module?3:1,Math.min(module?12:drag.columns,start+Math.round(dx/drag.step)));
      drag.next=module?{span:width,height}:{width,height};
      drag.box.dataset[module?'previewSpan':'previewWidth']=String(width);drag.box.dataset.previewHeight=String(height);this.applyLayout();
    }
    scrollLayout(drag){
      drag.scrollFrame=requestAnimationFrame(()=>{if(this.layoutGesture!==drag)return;const delta=drag.lastY<65?-14:drag.lastY>innerHeight-65?14:0;
        if(delta){window.scrollBy(0,delta);this.updateLayoutGesture({pointerId:drag.pointerId,clientX:drag.lastX,clientY:drag.lastY,preventDefault(){}});}this.scrollLayout(drag);});
    }
    clearLayoutGesture(){
      const drag=this.layoutGesture;this.layoutGesture=null;
      if(drag){cancelAnimationFrame(drag.scrollFrame);delete drag.box.dataset.previewSpan;delete drag.box.dataset.previewWidth;delete drag.box.dataset.previewHeight;drag.box.classList.remove('is-module-moving');if(drag.handle.hasPointerCapture?.(drag.pointerId))drag.handle.releasePointerCapture(drag.pointerId);}
      $('cards-grid')?.querySelectorAll('.is-module-before,.is-module-after').forEach(el=>el.classList.remove('is-module-before','is-module-after'));
      document.body.classList.remove('layout-resizing');if(!this.reorder)document.body.classList.remove('cards-reordering');
    }
    finishLayoutGesture(e){
      const drag=this.layoutGesture;if(!drag||drag.pointerId!==e.pointerId)return;this.clearLayoutGesture();
      if(!drag.started){this.applyLayout();return;}
      if(drag.kind==='module-move'){if(drag.target!==undefined)this.changeModuleLayout({action:'move',name:drag.id,target:drag.target,after:drag.after});}
      else if(drag.next)this.persistSize(drag.kind,drag.id,drag.next);
    }
    async changeModuleLayout(change){
      if(this.busy)return;const g=this.generation,previous=this.modules;this.setBusy(true);
      const body={...change,baseRevision:previous.revision,requestId:crypto.randomUUID()};
      if(change.action==='resize'||change.action==='view')this.modules={...previous,layout:[...(previous.layout||[]).filter(item=>item.name!==change.name),{...this.moduleSize(change.name),name:change.name,...(change.action==='resize'?change.size:{view:change.view})}]};
      else{const names=this.moduleNames().filter(name=>name!==change.name);names.splice(names.indexOf(change.target)+(change.after?1:0),0,change.name);this.modules={...previous,names};}
      this.render();this.status('正在保存布局…');
      try{const r=await this.retry('/api/cards/modules',body,g);if(g!==this.generation)return;this.items=r.items;this.modules=r.modules;this.loadedAt=Date.now();this.status('布局已自动保存');}
      catch(e){if(g===this.generation){this.modules=previous;this.loadedAt=0;this.error(e,'cards-sync');$('cards-sync').classList.add('is-error');}}
      finally{if(g===this.generation){this.setBusy(false);this.render();[...$('cards-grid').querySelectorAll('.card-module')].find(el=>el.dataset.group===change.name)?.querySelector(change.action==='move'?'.module-move-handle':change.action==='view'?'.module-view-toggle':'.module-resize-handle')?.focus({preventScroll:true});}}
    }
    persistSize(kind,id,size){
      if(kind==='module-resize')return this.changeModuleLayout({action:'resize',name:id,size});
      const card=this.items.find(c=>c.id===id);if(card)return this.organize(card,{size});
    }
    resetSize(kind,id){if(this.busy)return;return this.persistSize(kind,id,kind==='module-resize'?{span:12,height:0}:{width:1,height:220});}
    layoutKey(e,kind,id){
      if(e.key==='Escape'){this.clearLayoutGesture();this.applyLayout();return;}
      if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key)||this.busy||this.loading)return;e.preventDefault();
      if(kind==='module-move'){
        const names=this.moduleNames(),at=names.indexOf(id),next=e.key==='Home'?0:e.key==='End'?names.length-1:at+(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1);
        if(next>=0&&next<names.length&&next!==at)this.changeModuleLayout({action:'move',name:id,target:names[next],after:next>at});return;
      }
      if(e.key==='Home'){this.resetSize(kind,id);return;}if(e.key==='End')return;
      const module=kind==='module-resize',card=this.items.find(c=>c.id===id),old=module?this.moduleSize(id):card?.size||{width:1,height:220},key=module?'span':'width';
      const vertical=['ArrowUp','ArrowDown'].includes(e.key),height=vertical?Math.max(module?240:220,Math.min(module?1600:1200,(old.height||300)+(e.key==='ArrowUp'?-20:20))):old.height;
      const size={...old,[key]:Math.max(module?3:1,Math.min(module?12:6,old[key]+(e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0))),height};
      this.persistSize(kind,id,size);
    }
    moduleNames(){const names=[...new Set([...(this.modules?.names||[]),...this.items.map(c=>c.group||'')])];return names.length?names:[''];}
    moduleLabel(name){return name||'常用卡片';}
    editModule(oldName){if(this.busy||!this.editing)return;this.moduleOldName=oldName;$('module-editor-title').textContent=oldName===undefined?'新增模块':'重命名模块';$('module-name').value=oldName===undefined?'':this.moduleLabel(oldName);$('module-feedback').textContent='';$('module-editor').showModal();$('module-name').focus();}
    async saveModule(){
      if(this.busy)return;const name=$('module-name').value.trim();if(!name)return;
      const g=this.generation;this.busy=true;$('module-save').disabled=true;$('module-cancel').disabled=true;
      $('module-feedback').textContent='正在保存…';
      const body={action:this.moduleOldName===undefined?'create':'rename',name,baseRevision:this.modules.revision,requestId:crypto.randomUUID()};if(this.moduleOldName!==undefined)body.oldName=this.moduleOldName;
      try{const r=await this.retry('/api/cards/modules',body,g);if(g!==this.generation)return;this.items=r.items;this.modules=r.modules;this.loadedAt=Date.now();$('module-editor').close();this.status('模块已保存到云端');}
      catch(e){if(g===this.generation){this.error(e,'module-feedback');this.loadedAt=0;}}
      finally{if(g===this.generation){this.busy=false;$('module-save').disabled=false;$('module-cancel').disabled=false;this.render();}}
    }
    libraryEntries(){
      const overrides=this.iconLibrary.items||[],system=recommendedIcons.map(item=>({...item,...overrides.find(saved=>saved.id===item.id)}));
      return [...system,...overrides.filter(item=>!item.id.startsWith('sys-'))].filter(item=>!item.deleted);
    }
    recommendedIcon(c){
      const text=[c.title,c.url,c.description].join(' ').toLowerCase();let id;
      if(c.kind==='note')id='note';else if(c.kind==='file')id='folder';else if(['image','video'].includes(c.kind))id='camera';
      else id=/voc|反馈|决策|评论|调研/.test(text)?'research':/ads|广告|推广|投放/.test(text)?'rocket':'dashboard';
      const entries=this.libraryEntries().filter(item=>item.id.startsWith('sys-'));return entries.find(item=>item.id==='sys-'+id)||entries[0];
    }
    resolvedIcon(icon){
      if(icon?.type!=='library')return icon;
      const saved=this.iconLibrary.items.find(item=>item.id===icon.value),builtin=recommendedIcons.find(item=>item.id===icon.value);
      return saved&&!saved.deleted?saved.icon:saved?.deleted?icon.fallback:builtin?.icon||icon.fallback;
    }
    iconNode(c){
      const icon=this.resolvedIcon(c.icon||this.recommendedIcon(c)?.icon),symbol=node('span','card-symbol');symbol.dataset.kind=c.kind;symbol.setAttribute('aria-hidden','true');
      const preset=icon?.type==='preset'&&recommendedIcons.some(item=>item.icon.value===icon.value);
      if(preset||icon?.type==='image'&&/^data:image\/(png|jpeg|webp);base64,/.test(icon.value)){
        const img=node('img');img.src=preset?'./assets/design/'+icon.value+'.webp':icon.value;img.alt='';img.draggable=false;img.loading='lazy';img.decoding='async';img.onerror=()=>{img.remove();symbol.textContent=marks[c.kind];};symbol.classList.add('has-image');symbol.append(img);
      }else symbol.textContent=icon?.type==='text'?icon.value:marks[c.kind];return symbol;
    }
    renderThemeOptions(){for(const b of $('card-theme-options').children)b.setAttribute('aria-pressed',String(b.dataset.theme===this.themeDraft));}
    cardTheme(c){return c.theme&&c.theme!=='auto'?c.theme:c.kind==='note'?'planet':c.kind==='file'?'cloud':c.kind==='image'?'leaf':this.recommendedIcon(c)?.tone||'sky';}
    openIconLibrary(selecting){
      if(this.busy||!this.editing)return;this.librarySelecting=selecting;this.libraryRevision=this.iconLibrary.revision;this.resetLibraryForm();$('icon-library-feedback').textContent='';$('icon-library').querySelector('.icon-library-subtitle').textContent=selecting?'点击图标，应用到当前卡片':'管理系统推荐与我的图标，编辑卡片时即可选用';for(const el of $('icon-library').querySelectorAll('input,button'))el.disabled=false;this.renderLibrary();$('icon-library').showModal();
    }
    renderLibrary(){
      const entries=this.libraryEntries(),root=$('icon-library-grid');root.replaceChildren();
      for(const [type,title]of [['system','系统推荐'],['custom','我的图标']]){
        const section=node('section','icon-library-section'),heading=node('h3','',title),grid=node('div','icon-library-tiles');section.append(heading,grid);
        for(const entry of entries.filter(item=>item.id.startsWith('sys-')===(type==='system'))){
          const tile=node('div','icon-library-item');tile.dataset.iconId=entry.id;
          const pick=node('button','icon-library-pick');pick.type='button';pick.disabled=this.busy||!this.librarySelecting;pick.setAttribute('aria-label','选择'+entry.name);pick.append(this.iconNode({kind:'link',icon:entry.icon}),node('span','',entry.name));
          pick.onclick=()=>{if(this.busy||!this.librarySelecting)return;this.iconDraft={type:'library',value:entry.id,fallback:structuredClone(entry.icon)};this.iconSerial=(this.iconSerial||0)+1;this.iconLoading=false;$('card-icon-text').value='';$('card-icon-file').value='';$('card-save').disabled=false;this.renderIconPreview();$('icon-library').close();};
          const actions=node('div','icon-library-item-actions'),replace=node('button','','替换'),remove=node('button','icon-library-delete','删除');replace.type=remove.type='button';replace.disabled=remove.disabled=this.busy;
          replace.setAttribute('aria-label','替换'+entry.name);remove.setAttribute('aria-label','删除'+entry.name);
          replace.onclick=()=>{this.libraryReplacing=entry;$('icon-library-form-title').textContent='替换图标';$('icon-library-name').value=entry.name;$('icon-library-file').value='';$('icon-library-save').textContent='保存替换';$('icon-library-cancel-replace').hidden=false;$('icon-library-form').scrollIntoView({block:'nearest'});$('icon-library-file').focus();};
          remove.onclick=()=>this.changeLibrary({action:'delete',id:entry.id});actions.append(replace,remove);tile.append(pick,actions);grid.append(tile);
        }
        if(!grid.children.length)grid.append(node('p','icon-library-empty',type==='system'?'点击“恢复系统推荐”重新显示推荐图标。':'上传喜欢的图片，建立自己的图标库。'));root.append(section);
      }
    }
    resetLibraryForm(){this.libraryReplacing=null;$('icon-library-form').reset();$('icon-library-form-title').textContent='新增我的图标';$('icon-library-save').textContent='加入图标库';$('icon-library-cancel-replace').hidden=true;}
    async thumbnail(file){
      if(file.size>10*1024*1024||!/^image\/(png|jpeg|webp|gif)$/.test(file.type))throw new Error('请选择不超过 10 MB 的 PNG、JPG、WebP 或 GIF 图片。');
      let bitmap;try{bitmap=await createImageBitmap(file);}catch{throw new Error('图片无法读取，请换一张图片。');}const canvas=document.createElement('canvas');canvas.width=canvas.height=96;
      const scale=Math.min(96/bitmap.width,96/bitmap.height),w=bitmap.width*scale,h=bitmap.height*scale;
      canvas.getContext('2d').drawImage(bitmap,(96-w)/2,(96-h)/2,w,h);bitmap.close();
      const value=canvas.toDataURL('image/webp',.82);if(value.length>20000)throw new Error('图标过于复杂，请换一张较简单的图片。');return {type:'image',value};
    }
    async saveLibraryUpload(){
      if(this.busy)return;const file=$('icon-library-file').files[0],existing=this.libraryReplacing,g=this.generation;
      if(!file&&!existing){$('icon-library-feedback').textContent='请选择一张图标图片。';return;}
      this.setBusy(true);for(const el of $('icon-library').querySelectorAll('input,button'))el.disabled=true;
      try{const icon=file?await this.thumbnail(file):existing.icon;if(g!==this.generation)return;this.setBusy(false);await this.changeLibrary({action:'upsert',id:existing?.id||crypto.randomUUID(),name:$('icon-library-name').value.trim(),icon});}
      catch(e){if(g===this.generation){this.error(e,'icon-library-feedback');this.setBusy(false);}}
      finally{if(g===this.generation&&!this.busy){for(const el of $('icon-library').querySelectorAll('input,button'))el.disabled=false;this.renderLibrary();}}
    }
    async changeLibrary(change){
      if(this.busy)return;const g=this.generation,snapshot=this.resolvedIcon(this.iconDraft),storedIcon=this.resolvedIcon(this.editItem?.icon);this.setBusy(true);$('icon-library').setAttribute('aria-busy','true');$('icon-library-feedback').textContent='正在保存图标库…';
      for(const el of $('icon-library').querySelectorAll('input,button'))el.disabled=true;
      try{
        const r=await this.retry('/api/cards/icons',{...change,baseRevision:this.libraryRevision,requestId:crypto.randomUUID()},g);if(g!==this.generation)return;
        this.iconLibrary=r.iconLibrary;this.libraryRevision=r.iconLibrary.revision;this.items=r.items;this.loadedAt=Date.now();
        if(change.action==='delete'&&this.iconDraft?.type==='library'&&this.iconDraft.value===change.id)this.iconDraft=snapshot;
        // Rebase only the icon freeze performed by this deletion; keep ordinary stale-edit protection.
        if(change.action==='delete'&&this.editItem?.icon?.type==='library'&&this.editItem.icon.value===change.id){
          const latest=r.items.find(item=>item.id===this.editItem.id),unchanged=latest&&Object.entries(this.editItem).filter(([key])=>!['revision','updatedAt','icon'].includes(key)).every(([key,value])=>JSON.stringify(latest[key])===JSON.stringify(key==='body'?value.slice(0,180):value));
          if(unchanged&&latest.revision===this.editItem.revision+1&&JSON.stringify(latest.icon)===JSON.stringify(storedIcon))this.editItem={...this.editItem,revision:latest.revision,icon:latest.icon};
        }
        this.resetLibraryForm();this.renderIconPreview();$('icon-library-feedback').textContent=change.action==='delete'?'已从图标库移除，已使用的图标已保留。':'图标库已保存到云端';this.status('图标库已与云端同步');
      }catch(e){if(g===this.generation)this.error(e,'icon-library-feedback');}
      finally{if(g===this.generation){this.setBusy(false);$('icon-library').removeAttribute('aria-busy');for(const el of $('icon-library').querySelectorAll('input,button'))el.disabled=false;this.renderLibrary();this.render();}}
    }
    renderIconPreview(){$('card-icon-preview').replaceChildren(this.iconNode({kind:this.kind||'link',icon:this.iconDraft}));}
    async readIconFile(){
      const file=$('card-icon-file').files[0];if(!file)return;const g=this.generation,serial=this.iconSerial=(this.iconSerial||0)+1;
      this.iconLoading=true;$('card-save').disabled=true;$('card-feedback').textContent='正在处理图标…';
      try{
        const icon=await this.thumbnail(file);
        if(g!==this.generation||serial!==this.iconSerial||!$('card-editor').open)return;
        this.iconDraft=icon;$('card-icon-text').value='';this.renderIconPreview();$('card-feedback').textContent='';
      }catch(e){if(g===this.generation&&serial===this.iconSerial)$('card-feedback').textContent=e.name==='InvalidStateError'?'图片无法读取，请换一张图片。':e.message||'图片无法读取，请换一张图片。';}
      finally{if(g===this.generation&&serial===this.iconSerial){this.iconLoading=false;$('card-save').disabled=false;}}
    }
    card(c){
      const box=node('article','workspace-card');box.setAttribute('aria-label',c.title);box.dataset.cardId=c.id;box.tabIndex=0;
      box.dataset.theme=this.cardTheme(c);
      if(!c.deletedAt){
        box.onpointerdown=e=>{if(e.pointerType!=='touch'&&!e.target.closest('select,input,textarea,.card-controls button,.layout-resize-handle'))this.beginReorder(e,box,box,c);};
        box.addEventListener('touchstart',e=>{if(e.touches.length!==1||e.target.closest('select,input,textarea,.card-controls button,.layout-resize-handle'))return;const t=e.touches[0];this.beginReorder({button:0,pointerType:'touch',pointerId:t.identifier,clientX:t.clientX,clientY:t.clientY},box,box,c);},{passive:true});
        box.onlostpointercapture=()=>{if(this.reorder?.box===box&&this.reorder.pointerType!=='touch')this.clearReorder();};
        box.ondragstart=e=>e.preventDefault();
        box.oncontextmenu=e=>{if(this.reorder?.touchReady)e.preventDefault();};
        box.onkeydown=e=>{if(e.key==='Escape'||e.target===box||e.altKey)this.keyboardReorder(e,c);};
      }
      const href=c.kind==='link'&&!c.deletedAt?safeUrl(c.url):null,open=node(href?'a':'button','card-open');
      if(href){open.href=href;open.target='_blank';open.rel='noopener noreferrer';open.draggable=false;}else open.type='button';
      open.onclick=e=>{if(c.deletedAt){e.preventDefault();if(this.editing)this.restore(c);}else if(this.editing){e.preventDefault();this.edit(c);}else if(!href)this.preview(c);};
      const symbol=this.iconNode(c);
      open.append(symbol,node('span','card-name',c.title),node('span','card-description',c.description||(c.kind==='note'?c.body:'点击'+(c.kind==='link'?'打开网址':c.kind==='video'?'播放视频':c.kind==='image'?'查看图片':'查看内容'))));
      open.append(node('span','card-location',c.deletedAt?'已删除 · 点击恢复':c.kind==='link'?(href?new URL(href).hostname:'网址无效'):c.asset?c.asset.filename+' · '+size(c.asset.size):'云端文案'));
      const bottom=node('div','card-bottom'),controls=node('div','card-controls');bottom.append(node('span','card-kind',(c.group?c.group+' · ':'')+(labels[c.kind]||'卡片')),controls);
      if(!c.deletedAt){const move=node('select','card-module-select');move.setAttribute('aria-label','移动'+c.title+'到模块');for(const name of this.moduleNames()){const option=node('option','',this.moduleLabel(name));option.value=name;move.append(option);}move.value=c.group||'';move.disabled=this.busy||!this.editing;move.onchange=()=>this.moveToModule(c.id,move.value);bottom.firstChild.replaceWith(move);}
      if(!c.deletedAt){const star=node('button','card-star'+(c.favorite?' is-favorite':''),c.favorite?'★':'☆');star.type='button';star.title=c.favorite?'取消收藏':'加入收藏';star.setAttribute('aria-label',star.title+c.title);star.setAttribute('aria-pressed',String(!!c.favorite));star.disabled=this.busy;star.onclick=()=>this.organize(c,{favorite:!c.favorite});controls.append(star);}
      if(!c.deletedAt){const rename=node('button','card-rename','重命名');rename.type='button';rename.setAttribute('aria-label','重命名'+c.title);rename.disabled=this.busy;rename.onclick=()=>this.renameCard(c);controls.append(rename);}
      const edit=node('button','card-edit',c.deletedAt?'恢复':'编辑');edit.type='button';edit.hidden=!this.editing;edit.setAttribute('aria-label',(c.deletedAt?'恢复':'编辑')+c.title);edit.disabled=this.busy;edit.onclick=()=>c.deletedAt?this.restore(c):this.edit(c);controls.append(edit);
      if(!c.deletedAt){const del=node('button','card-delete','删除');del.type='button';del.hidden=!this.editing;del.disabled=this.busy;del.setAttribute('aria-label','删除'+c.title);del.onclick=()=>{this.deleteItem=c;$('card-delete-description').textContent='将“'+c.title+'”移入回收站？';$('card-delete-feedback').textContent='';$('card-delete-dialog').showModal();};controls.append(del);}
      box.append(open,bottom);if(!c.deletedAt)box.append(this.resizeHandle(box,'card-resize',c.id));return box;
    }
    beginReorder(e,box,handle,c){
      if(this.busy||this.loading||e.button!==0||this.reorder||this.layoutGesture)return;
      const drag=this.reorder={id:c.id,box,handle,pointerId:e.pointerId,pointerType:e.pointerType,x:e.clientX,y:e.clientY,started:false,target:null,after:false,touchReady:e.pointerType!=='touch'};
      if(!drag.touchReady)drag.pressTimer=setTimeout(()=>{if(this.reorder===drag)drag.touchReady=true;},280);
    }
    updateReorder(e){
      const drag=this.reorder;if(!drag||drag.pointerId!==e.pointerId)return;
      if(drag.pointerType==='touch'&&!e.touchEvent)return;
      if(!drag.touchReady){if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>8)this.clearReorder();return;}
      if(!drag.started&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;
      e.preventDefault();drag.lastX=e.clientX;drag.lastY=e.clientY;
      if(!drag.started){drag.started=true;if(drag.pointerType!=='touch')drag.handle.setPointerCapture(drag.pointerId);drag.box.focus({preventScroll:true});drag.box.classList.add('is-dragging');document.body.classList.add('cards-reordering');this.status('拖动到目标位置后松开，自动保存布局');this.scrollReorder(drag);}
      const root=$('cards-grid');root.querySelectorAll('.is-drop-before,.is-drop-after,.is-module-drop').forEach(el=>el.classList.remove('is-drop-before','is-drop-after','is-module-drop'));
      drag.target=null;drag.targetGroup=undefined;
      const section=[...root.querySelectorAll('.card-module')].find(el=>{const r=el.getBoundingClientRect();return e.clientX>=r.left-15&&e.clientX<=r.right+15&&e.clientY>=r.top&&e.clientY<=r.bottom;});
      if(!section)return;section.classList.add('is-module-drop');drag.targetGroup=section.dataset.group;
      const grid=section.querySelector('.module-cards'),bounds=grid.getBoundingClientRect();
      if(e.clientX<bounds.left-30||e.clientX>bounds.right+30||e.clientY<bounds.top-40||e.clientY>bounds.bottom+40)return;
      const candidates=[...grid.querySelectorAll('.workspace-card')].filter(card=>card!==drag.box).map(card=>{
        const rect=card.getBoundingClientRect(),dx=Math.max(rect.left-e.clientX,0,e.clientX-rect.right),dy=Math.max(rect.top-e.clientY,0,e.clientY-rect.bottom);
        return {card,rect,distance:dx*dx+dy*dy};
      }).sort((a,b)=>a.distance-b.distance);
      const target=candidates[0];if(!target)return;
      const cards=grid.querySelectorAll('.workspace-card'),first=cards[0]?.getBoundingClientRect(),second=cards[1]?.getBoundingClientRect(),singleColumn=!second||Math.abs(second.top-first.top)>5;
      drag.after=singleColumn?e.clientY>target.rect.top+target.rect.height/2:e.clientX>target.rect.left+target.rect.width/2;
      drag.target=target.card.dataset.cardId;target.card.classList.add(drag.after?'is-drop-after':'is-drop-before');
    }
    scrollReorder(drag){
      drag.scrollFrame=requestAnimationFrame(()=>{
        if(this.reorder!==drag)return;const grid=document.elementFromPoint(drag.lastX,drag.lastY)?.closest('.module-cards'),rect=grid?.getBoundingClientRect();let scrolled=false;
        if(grid&&grid.scrollHeight>grid.clientHeight){const step=drag.lastY<rect.top+35?-12:drag.lastY>rect.bottom-35?12:0,before=grid.scrollTop;grid.scrollTop+=step;scrolled=before!==grid.scrollTop;}
        const delta=drag.lastY<65?-14:drag.lastY>innerHeight-65?14:0;
        if(!scrolled&&delta){window.scrollBy(0,delta);scrolled=true;}if(scrolled)this.updateReorder({pointerId:drag.pointerId,clientX:drag.lastX,clientY:drag.lastY,touchEvent:true,preventDefault(){}});
        this.scrollReorder(drag);
      });
    }
    finishReorder(e){
      const drag=this.reorder;if(!drag||drag.pointerId!==e.pointerId)return;const {id,target,targetGroup,after,started}=drag;this.clearReorder();
      if(started&&targetGroup!==undefined)this.moveToModule(id,targetGroup,target,after);else if(started)this.status('已取消移动');
    }
    clearReorder(){
      const drag=this.reorder;this.reorder=null;
      if(drag){clearTimeout(drag.pressTimer);cancelAnimationFrame(drag.scrollFrame);if(drag.started){const until=this.suppressCardClickUntil=performance.now()+350;setTimeout(()=>{if(this.suppressCardClickUntil===until)this.suppressCardClickUntil=0;},0);}drag.box.classList.remove('is-dragging');if(drag.handle.hasPointerCapture?.(drag.pointerId))drag.handle.releasePointerCapture(drag.pointerId);}
      $('cards-grid')?.querySelectorAll('.is-drop-before,.is-drop-after,.is-module-drop').forEach(card=>card.classList.remove('is-drop-before','is-drop-after','is-module-drop'));
      document.body.classList.remove('cards-reordering');
    }
    keyboardReorder(e,c){
      if(e.key==='Escape'){this.clearReorder();return;}if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key))return;e.preventDefault();if(this.busy||this.loading)return;
      const cards=[...$('cards-grid').querySelectorAll('.workspace-card')].filter(card=>(this.items.find(i=>i.id===card.dataset.cardId)?.group||'')===(c.group||'')),index=cards.findIndex(card=>card.dataset.cardId===c.id);if(index<0||cards.length<2)return;
      const top=cards[0].getBoundingClientRect().top,columns=cards.filter(card=>Math.abs(card.getBoundingClientRect().top-top)<5).length;
      const next=e.key==='Home'?0:e.key==='End'?cards.length-1:index+({ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns}[e.key]);
      if(next<0||next>=cards.length||next===index)return;this.move(c.id,cards[next].dataset.cardId,next>index);
    }
    setKind(kind){
      this.kind=kind;for(const b of $('card-types').children)b.setAttribute('aria-pressed',String(b.dataset.kind===kind));
      $('card-link-fields').hidden=kind!=='link';$('card-note-fields').hidden=kind!=='note';$('card-file-fields').hidden=['link','note'].includes(kind);
      $('card-url').required=kind==='link';$('card-body').required=kind==='note';
      $('card-file').accept=kind==='image'?'.png,.jpg,.jpeg,.gif,.webp':kind==='video'?'.mp4,.webm,.mov,.m4v':'';
      $('card-title').placeholder=kind==='link'?'例如：OTTO 卖家后台':kind==='note'?'例如：新品上架文案':'为附件起一个容易找到的名字';
      $('card-file-hint').textContent=(kind==='image'?'支持 PNG、JPG、GIF、WebP。':kind==='video'?'支持 MP4、WebM、MOV、M4V，播放能力取决于浏览器。':'支持文档、表格、压缩包等文件。')+'单个文件最大 100 MB。';this.renderIconPreview();
    }
    draft(){return JSON.stringify([this.kind,$('card-title').value,$('card-description').value,$('card-group').value,$('card-url').value,$('card-body').value,$('card-file').files[0]?.name||'',this.iconDraft,this.themeDraft,$('card-icon-file').files[0]?.name||'']);}
    dirty(){return $('card-editor').open&&this.initialDraft!==this.draft();}
    closeEditor(){if(this.busy)return;if(this.dirty()&&!confirm('还有未保存的修改，确定关闭吗？'))return;this.iconSerial=(this.iconSerial||0)+1;this.iconLoading=false;$('card-editor').close();}
    async edit(item,moduleName=''){
      if(this.busy||(!this.editing&&item))return;const g=this.generation;this.editSerial=(this.editSerial||0)+1;const serial=this.editSerial;
      try{
        if(item)item=(await this.request('/api/cards/item?id='+item.id)).item;
        if(g!==this.generation||serial!==this.editSerial)return;if(item?.deletedAt)throw new Error('卡片已删除，请从回收站恢复。');
        this.editItem=item||{id:crypto.randomUUID(),revision:0};this.upload=null;this.pending=null;$('card-form').reset();
        this.iconSerial=(this.iconSerial||0)+1;this.iconLoading=false;this.iconDraft=item?.icon||null;this.themeDraft=item?.theme||'auto';this.renderThemeOptions();$('card-icon-text').value=this.iconDraft?.type==='text'?this.iconDraft.value:'';
        $('card-editor-title').textContent=item?'编辑卡片':'添加卡片';$('card-title').value=item?.title||'';$('card-description').value=item?.description||'';$('card-group').value=item?item.group||'':moduleName;$('card-url').value=item?.url||'';$('card-body').value=item?.body||'';
        $('card-existing-file').textContent=item?.asset?'当前附件：'+item.asset.filename+'；不选新文件将保留原附件。':'';$('card-feedback').textContent='';$('card-progress').hidden=true;
        this.setBusy(false);this.setKind(item?.kind||'link');this.renderIconPreview();this.initialDraft=this.draft();$('card-editor').showModal();$('card-title').focus();
      }catch(e){if(g===this.generation){this.error(e,'cards-sync');$('cards-sync').classList.add('is-error');}}
    }
    setBusy(value){this.busy=value;for(const el of $('card-form').querySelectorAll('input,textarea,button'))el.disabled=value;$('card-editor-close').disabled=value;$('card-save').textContent=value?'正在保存…':'保存到云端';$('cards-add').disabled=value;$('cards-empty-add').disabled=value;$('cards-refresh').disabled=value;$('modules-add').disabled=value;$('card-delete-confirm').disabled=value;$('card-delete-cancel').disabled=value;$('cards-edit-toggle').disabled=value;}
    async uploadFile(file,g){
      if(!file.size||file.size>100*1048576)throw new Error('请选择非空且不超过 100 MB 的文件。');
      if(this.kind!=='file'&&fileKind(file.name)!==this.kind)throw new Error('请选择与卡片类型匹配的文件。');
      if(!this.upload||this.upload.file!==file)this.upload={id:crypto.randomUUID(),file};
      const state=await this.retry('/api/cards/asset/start',{id:this.upload.id,cardId:this.editItem.id,filename:file.name,size:file.size},g);
      let offset=state.received;$('card-progress').hidden=false;
      while(offset<file.size){
        if(g!==this.generation)throw new Error('登录状态已变化');
        const bytes=new Uint8Array(await file.slice(offset,offset+state.chunkBytes).arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
        const result=await this.retry('/api/cards/asset/chunk',{id:this.upload.id,offset,contentBase64:btoa(binary)},g);offset=result.received;
        if(g!==this.generation)throw new Error('登录状态已变化');const percent=Math.round(offset/file.size*100);$('card-progress').value=percent;$('card-feedback').textContent='正在上传附件 '+percent+'% · '+size(offset)+' / '+size(file.size);
      }return state.asset;
    }
    async save(){
      if(this.busy||this.iconLoading||!this.editItem)return;
      const g=this.generation,body={id:this.editItem.id,baseRevision:this.editItem.revision,kind:this.kind,title:$('card-title').value.trim(),description:$('card-description').value.trim(),group:$('card-group').value.trim(),icon:this.iconDraft,theme:this.themeDraft};
      if(this.kind==='link'){body.url=safeUrl($('card-url').value.trim());if(!body.url){$('card-feedback').textContent='请输入有效的 HTTP 或 HTTPS 网址。';return;}}
      if(this.kind==='note')body.body=$('card-body').value;
      this.setBusy(true);$('card-feedback').textContent='正在保存到云端…';
      try{
        if(!['link','note'].includes(this.kind)){
          const file=$('card-file').files[0],asset=file?await this.uploadFile(file,g):this.editItem.asset;
          if(!asset)throw new Error('请先选择附件。');body.assetId=asset.id;
        }
        if(g!==this.generation)return;const fingerprint=JSON.stringify(body);if(this.pending?.fingerprint!==fingerprint)this.pending={fingerprint,id:crypto.randomUUID()};body.requestId=this.pending.id;
        const r=await this.retry('/api/cards/save',body,g);if(g!==this.generation)return;
        this.items=this.items.filter(c=>c.id!==r.item.id).concat(r.item);this.filter='all';this.initialDraft=this.draft();$('card-editor').close();this.render();this.status('已保存到云端 · 其他设备登录后可查看');this.announce('卡片已保存到云端');
      }catch(e){if(g===this.generation)this.error(e,'card-feedback');}
      finally{if(g===this.generation){this.setBusy(false);this.render();}}
    }
    async remove(){
      if(this.busy||!this.deleteItem)return;const c=this.deleteItem,g=this.generation;this.setBusy(true);$('card-delete-feedback').textContent='正在移入回收站…';
      try{const r=await this.retry('/api/cards/delete',{id:c.id,baseRevision:c.revision,requestId:crypto.randomUUID()},g);if(g!==this.generation)return;this.items=this.items.filter(i=>i.id!==c.id).concat(r.item);$('card-delete-dialog').close();this.render();this.status('已移入回收站 · 30 天内可恢复');}
      catch(e){if(g===this.generation)this.error(e,'card-delete-feedback');}finally{if(g===this.generation){this.setBusy(false);this.render();}}
    }
    async restore(c){
      if(this.busy)return;const g=this.generation;this.setBusy(true);
      try{const r=await this.retry('/api/cards/restore',{id:c.id,baseRevision:c.revision,requestId:crypto.randomUUID()},g);if(g!==this.generation)return;this.items=this.items.filter(i=>i.id!==c.id).concat(r.item);this.render();this.status('卡片已恢复');}
      catch(e){if(g===this.generation)this.error(e,'cards-sync');}finally{if(g===this.generation){this.setBusy(false);this.render();}}
    }
    renameCard(c){
      if(this.busy)return;this.renameItem=c;$('card-rename-input').value=c.title;$('card-rename-feedback').textContent='';$('card-rename-dialog').showModal();$('card-rename-input').focus();$('card-rename-input').select();
    }
    async saveRename(){
      if(this.busy||!this.renameItem)return;const title=$('card-rename-input').value.trim();if(!title){$('card-rename-feedback').textContent='请输入卡片名称。';return;}
      if(title===this.renameItem.title){$('card-rename-dialog').close();return;}
      $('card-rename-save').disabled=true;$('card-rename-feedback').textContent='正在保存名称…';
      const current=this.items.find(c=>c.id===this.renameItem.id),saved=current&&await this.organize(current,{title});
      if(saved){$('card-rename-dialog').close();this.announce('卡片名称已保存到云端');}else $('card-rename-feedback').textContent='保存失败，请刷新云端后重试。';
      $('card-rename-save').disabled=false;
    }
    async organize(c,changes){
      if(this.busy)return false;const g=this.generation,isFavorite=typeof changes.favorite==='boolean';
      const previous=this.items;if(changes.size)this.items=this.items.map(item=>item.id===c.id?{...item,size:changes.size}:item);
      this.setBusy(true);this.status(isFavorite?'正在保存收藏…':changes.position!==undefined||changes.size?'正在保存布局…':'正在保存分组…');this.render();
      try{
        const r=await this.retry('/api/cards/organize',{id:c.id,baseRevision:c.revision,requestId:crypto.randomUUID(),...changes},g);if(g!==this.generation)return false;
        if(!r.item||r.item.id!==c.id)throw new Error('保存结果异常，请刷新后核对。');
        this.items=this.items.map(i=>i.id===c.id?r.item:i);this.loadedAt=Date.now();
        const message=isFavorite?(r.item.favorite?'已加入收藏':'已取消收藏'):changes.title!==undefined?'卡片名称已保存到云端':changes.position!==undefined||changes.size?'布局已自动保存':'分组已保存到云端';this.status(message);if(isFavorite)this.announce(message);return true;
      }
      catch(e){if(g===this.generation){if(changes.size)this.items=previous;this.error(e,'cards-sync');$('cards-sync').classList.add('is-error');this.loadedAt=0;}return false;}
      finally{if(g===this.generation){this.setBusy(false);this.render();if(isFavorite||changes.size)$('cards-grid')?.querySelector('[data-card-id="'+c.id+'"] '+(isFavorite?'.card-star':'.card-resize-handle'))?.focus({preventScroll:true});}}
    }
    async renameGroup(){
      const old=this.group,name=prompt('新分组名称',old);if(name===null)return;const next=name.trim();if(!next||next.length>60||next===old)return;
      for(const c of this.items.filter(i=>!i.deletedAt&&i.group===old)){if(!await this.organize(c,{group:next})){this.announce('分组尚未全部保存，请刷新后重试。');return false;}}
      this.group=next;this.render();
    }
    async move(sourceId,targetId,after=false){
      const target=this.items.find(c=>c.id===targetId);if(target)return this.moveToModule(sourceId,target.group||'',targetId,after);
    }
    async moveToModule(sourceId,group,targetId=null,after=false){
      if(this.busy)return;const source=this.items.find(i=>i.id===sourceId);if(!source)return;
      const ordered=this.items.filter(i=>!i.deletedAt&&(i.group||'')===group).sort((a,b)=>(a.position??Date.parse(a.createdAt))-(b.position??Date.parse(b.createdAt)));
      const without=ordered.filter(i=>i.id!==sourceId),targetIndex=without.findIndex(i=>i.id===targetId);const at=targetIndex<0?without.length:targetIndex+(after?1:0);
      const before=without[at-1],target=without[at],left=before?(before.position??Date.parse(before.createdAt)):target?(target.position??Date.parse(target.createdAt))-1000:Date.now(),right=target?(target.position??Date.parse(target.createdAt)):left+1000;
      await this.organize(source,{group,position:(left+right)/2});
      $('cards-grid')?.querySelector('[data-card-id="'+sourceId+'"]')?.focus({preventScroll:true});
    }
    async preview(c){
      this.clearPreview();const g=this.generation,p=this.previewGeneration;this.previewItem=c;
      $('card-preview-title').textContent=c.title;$('card-preview-description').textContent=c.description||'';$('card-preview-feedback').textContent='正在从云端读取…';$('card-copy').hidden=true;$('card-download').hidden=true;$('card-preview-edit').disabled=true;$('card-preview').showModal();
      try{
        const item=(await this.request('/api/cards/item?id='+c.id)).item;if(g!==this.generation||p!==this.previewGeneration)return;if(item.deletedAt)throw new Error('卡片已移入回收站。');this.previewItem=item;
        if(item.kind==='note'){$('card-preview-content').append(node('div','cards-note',item.body));$('card-copy').hidden=false;}
        else if(item.asset){
          $('card-preview-feedback').textContent='正在下载 '+size(item.asset.size)+'，完成后可预览或另存…';
          const blob=await this.assetRequest('/api/cards/asset?cardId='+item.id+'&id='+item.asset.id);
          if(g!==this.generation||p!==this.previewGeneration)return;this.previewBlob=URL.createObjectURL(blob);$('card-download').hidden=false;
          if(['image','video'].includes(item.asset.kind)){
            const media=node(item.asset.kind==='image'?'img':'video','cards-preview-media');media.src=this.previewBlob;
            if(item.asset.kind==='image')media.alt=item.title;else{media.controls=true;media.playsInline=true;media.preload='metadata';}
            media.onerror=()=>{$('card-preview-feedback').textContent='浏览器无法预览该格式，请下载附件查看。';};$('card-preview-content').append(media);
          }else $('card-preview-content').append(node('p','',item.asset.filename+' · '+size(item.asset.size)+'。点击下方按钮下载查看。'));
        }else if(item.kind==='link'){const href=safeUrl(item.url);if(href){const a=node('a','',item.url);a.href=href;a.target='_blank';a.rel='noopener noreferrer';$('card-preview-content').append(a);}}
        $('card-preview-feedback').textContent='';$('card-preview-edit').disabled=false;
      }catch(e){if(g===this.generation&&p===this.previewGeneration)this.error(e,'card-preview-feedback');}
    }
  };
})();
