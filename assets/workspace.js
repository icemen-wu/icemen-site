(() => {
  'use strict';
  const SESSION_KEY = 'icemen.navigation.access', FAVORITES_KEY = 'icemen.navigation.favorites.v2', LAYOUT_KEY = 'icemen.navigation.layout';
  const $ = id => document.getElementById(id);
  const views = {home:'home',all:'tools',analytics:'analytics',favorites:'favorites',settings:'settings'};
  const hashView = () => Object.keys(views).find(view => '#'+views[view] === location.hash) || 'home';
  const read = key => { try { return localStorage.getItem(key); } catch (_) { return null; } };
  let modules = [], apiBase = '', configLoaded = false, unlocked = false, activeView = 'home', selectedId = '', token = '', modulePasswordState = {revision:0,items:{}};
  let analyticsAccess='',analyticsAccessPending=null;
  let operationsAccess='',operationsAccessPending=null;
  let githubConfigured = false, repositoryHead = '', uploadContext = null, uploadBusy = false, deleteContext = null, deleteBusy = false, fileActionPreparing = false, publishTimer, publishGeneration = 0, dialogPublishSha = '', dialogPublishKind = 'save';
  const MAX_FILE_BYTES = 10 * 1024 * 1024;
  const ALLOWED_FILES = /\.(html?|pdf|txt|csv|xlsx?|docx|pptx|zip|png|jpe?g|webp|gif)$/i;
  let favorites = new Set(), layout = read(LAYOUT_KEY) === 'grid' ? 'grid' : 'list', fileEditing=false, editingToolId='', editRequestId='', editExpectedHead='', suppressToolClickUntil=0, toastTimer, sessionTimer, checkingSession = false, sessionUntil = 0, sessionGeneration = 0;
  try { const saved = JSON.parse(read(FAVORITES_KEY) || '[]'); if (Array.isArray(saved)) favorites = new Set(saved.filter(x => typeof x === 'string')); } catch (_) {}
  if (read('icemen.navigation.favorite.price') === 'true' && read(FAVORITES_KEY) === null) favorites.add('price');
  const cards = new window.IcemenCards({request:requestApi, assetRequest:requestCardAsset, announce,
    expire:()=>lock('登录已过期，请重新进入后查看卡片。'), active:()=>unlocked && (activeView === 'home'||activeView === 'favorites')});
  const profile = new window.IcemenProfile({request:requestApi,announce,expire:()=>lock('登录已过期，请重新进入。')});
  async function requestCardAsset(path) {
    const controller = new AbortController(), timeout = setTimeout(()=>controller.abort(),180000);
    try {
      const response = await fetch(apiBase + path, {headers:{Authorization:'Bearer '+token},credentials:'omit',cache:'no-store',signal:controller.signal});
      if (!response.ok) { const result = await response.json(); const error = new Error(result.message || '附件读取失败'); error.status = response.status; throw error; }
      return await response.blob();
    } finally { clearTimeout(timeout); }
  }
  function announce(message) {
    clearTimeout(toastTimer); $('workspace-status').textContent = message; $('workspace-status').hidden = false;
    toastTimer = setTimeout(() => { $('workspace-status').hidden = true; }, 4000);
  }
  function clearPasswordForm() {
    $('password-form').reset(); $('password-message').textContent = '';
    ['current-password', 'new-password', 'confirm-password'].forEach(id => $(id).removeAttribute('aria-invalid'));
  }
  function lock(message = '', success = false) {
    operationsAccess='';
    cards.reset(); profile.reset();
    unlocked = false; token = ''; sessionUntil = 0; sessionGeneration++; clearInterval(sessionTimer); clearTimeout(publishTimer); publishGeneration++;
    try { sessionStorage.removeItem(SESSION_KEY); } catch (_) {}
    $('login-view').hidden = false; $('workspace-view').hidden = true; $('access-form').reset();
    $('access-password').removeAttribute('aria-invalid'); $('access-error').textContent = message;
    $('access-error').classList.toggle('success', success); clearPasswordForm(); $('github-connect-form').reset();
    if ($('upload-dialog').open) $('upload-dialog').close();
    if ($('delete-dialog').open) $('delete-dialog').close();
    uploadContext = null; deleteContext = null;
    document.title = 'ICEMEN · 工作台';
  }
  async function requestApi(path, body, sessionToken = token, timeoutMs = 15000) {
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers = {}; if (body) headers['Content-Type'] = 'application/json'; if (sessionToken) headers.Authorization = 'Bearer ' + sessionToken;
      const response = await fetch(apiBase + path, {method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined, cache:'no-store', credentials:'omit', signal:controller.signal});
      let result; try { result = await response.json(); } catch (_) { throw new Error('口令服务返回异常，请稍后重试。'); }
      if (!response.ok) { const error = new Error(result.message || result.error || '服务暂时不可用，请稍后重试。'); error.status = response.status; error.code = result.error; throw error; }
      return result;
    } catch (error) {
      if (error.name === 'AbortError' || error instanceof TypeError) throw new Error('无法连接服务，请检查网络后重试。');
      throw error;
    } finally { clearTimeout(timeout); }
  }
  async function loadModulePasswordState() {
    const result = await requestApi('/api/module-passwords');
    modulePasswordState = result && typeof result === 'object' ? result : {revision:0,items:{}};
    return modulePasswordState;
  }
  function renderModulePasswordRows() {
    const list = $('module-password-list'); list.replaceChildren();
    for (const item of modules) {
      const protectedModule = !!modulePasswordState.items?.[item.id]?.protected;
      const row = make('div','module-password-row'); row.dataset.moduleId=item.id;
      const title=make('div'); title.append(make('strong','',item.name),make('small','',item.path.replace(/^\.\//,'')));
      const mode=document.createElement('select'); mode.dataset.moduleMode=''; mode.setAttribute('aria-label',item.name+'访问方式'); mode.innerHTML='<option value="public">公开访问（无口令）</option><option value="protected">需要口令</option>'; mode.value=protectedModule?'protected':'public';
      const input=document.createElement('input'); input.type='password'; input.maxLength=64; input.autocomplete='new-password'; input.dataset.modulePassword=''; input.placeholder=protectedModule?'输入新口令；留空保持原口令':'设置口令（留空保持公开）'; input.disabled=!protectedModule;
      mode.onchange=()=>{input.disabled=mode.value!=='protected';if(mode.value==='public')input.value='';};
      const share=make('div','module-share-controls');
      const days=document.createElement('select'); days.dataset.shareDays=''; days.setAttribute('aria-label',item.name+'专属链接有效期'); for(const value of [1,7,30,60,90,180,365]){const option=document.createElement('option');option.value=String(value);option.textContent=value+' 天';if(value===30)option.selected=true;days.append(option);}
      const generate=make('button','secondary-button','生成专属链接');generate.type='button';
      const output=document.createElement('input');output.type='text';output.readOnly=true;output.placeholder='生成后显示专属链接';output.dataset.shareLink='';
      const copy=make('button','secondary-button','复制');copy.type='button';copy.disabled=true;
      const status=make('small','share-status','链接到期后需重新验证模块口令');
      generate.onclick=async()=>{generate.disabled=true;copy.disabled=true;status.textContent='正在生成…';try{const result=await requestApi('/api/module-share',{moduleId:item.id,days:Number(days.value)});const url=new URL(item.path,location.origin+'/');url.hash='share='+result.token;output.value=url.href;copy.disabled=false;status.textContent='有效期至 '+new Date(result.expiresAt).toLocaleString('zh-CN',{hour12:false});}catch(error){status.textContent=error.message||'生成失败，请重试。';}finally{generate.disabled=false;}};
      copy.onclick=async()=>{if(!output.value)return;try{await navigator.clipboard.writeText(output.value);status.textContent='专属链接已复制。';}catch{output.focus();output.select();status.textContent='请手动复制已选中的链接。';}};
      share.append(days,generate,output,copy,status);row.append(title,mode,input,share);list.append(row);
    }
  }
  async function openModulePasswords() {
    if (!unlocked) return; const dialog=$('module-password-dialog'); $('module-password-feedback').textContent='正在读取模块状态…'; $('module-password-save').disabled=true;
    try { await loadModulePasswordState(); renderModulePasswordRows(); $('module-password-feedback').textContent='在这里设置模块访问方式和口令；选择有效期后即可生成专属链接。'; dialog.showModal(); }
    catch(error){ $('module-password-feedback').textContent=error.message; if(error.status===401)lock('登录已过期，请重新进入。'); }
    finally { $('module-password-save').disabled=false; }
  }
  async function saveModulePasswords() {
    if (!unlocked) return; const dialog=$('module-password-dialog'),button=$('module-password-save'); button.disabled=true; dialog.setAttribute('aria-busy','true'); $('module-password-feedback').textContent='正在保存…';
    try {
      for (const row of dialog.querySelectorAll('.module-password-row')) {
        const mode=row.querySelector('[data-module-mode]').value,input=row.querySelector('[data-module-password]'),protectedNow=!!modulePasswordState.items?.[row.dataset.moduleId]?.protected;
        if(mode==='protected'&&!protectedNow&&!input.value)throw new Error('请为要保护的模块设置口令，或选择公开访问。');
        const body={moduleId:row.dataset.moduleId}; if(mode==='public')body.password=''; else if(input.value)body.password=input.value;
        const result=await requestApi('/api/module-passwords',body); modulePasswordState=result;
      }
      $('module-password-feedback').textContent='模块设置已保存。清空为公开访问后，新的链接访问无需输入口令。'; dialog.close();
    } catch(error){ $('module-password-feedback').textContent=error.message; if(error.status===401)lock('登录已过期，请重新进入。'); }
    finally {button.disabled=false;dialog.removeAttribute('aria-busy');}
  }
  async function checkSession() {
    if (!unlocked) return;
    if (Date.now() >= sessionUntil) { lock('登录已过期，请重新进入。'); return; }
    if (!apiBase || checkingSession) return; checkingSession = true;
    const generation = sessionGeneration, checkedToken = token;
    try { await requestApi('/api/session', undefined, checkedToken); } catch (error) { if (error.status === 401 && unlocked && generation === sessionGeneration && checkedToken === token) lock('口令已更新或登录已过期，请重新进入。'); }
    finally { checkingSession = false; }
  }
  function enter(saved) {
    unlocked = true; token = saved.token || ''; sessionUntil = saved.until; sessionGeneration++;
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(saved)); } catch (_) {}
    $('login-view').hidden = true; $('workspace-view').hidden = false; $('access-form').reset(); $('access-error').textContent = ''; route(hashView(),false);
    clearInterval(sessionTimer); sessionTimer = setInterval(checkSession, 30000);
    refreshGitHubState();
    profile.load();
    ensureAnalyticsAccess().catch(()=>{});
  }
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'icon'); svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(svg.namespaceURI, 'use'); use.setAttribute('href', '#i-' + name); svg.append(use); return svg;
  }
  function make(tag, className, text) { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; }
  const toolsEditButton=make('button','secondary-button','开启编辑');toolsEditButton.id='tools-edit-toggle';toolsEditButton.type='button';$('upload-create').after(toolsEditButton);
  toolsEditButton.onclick=()=>{fileEditing=!fileEditing;if(fileEditing)layout='grid';renderFiles();};
  const toolDialog=make('dialog','cards-dialog');toolDialog.id='tool-card-editor';toolDialog.innerHTML='<form id="tool-card-form"><h2>编辑工具卡片</h2><label for="tool-card-name">名称</label><input id="tool-card-name" maxlength="120" required><label for="tool-card-description">卡片文字</label><textarea id="tool-card-description" rows="4" maxlength="2000"></textarea><label for="tool-card-width">卡片宽度</label><select id="tool-card-width"><option value="4">标准</option><option value="6">中等</option><option value="8">加宽</option><option value="12">整行</option></select><label for="tool-card-height">卡片高度</label><select id="tool-card-height"><option value="300">紧凑</option><option value="360">标准</option><option value="460">加高</option><option value="600">大卡片</option></select><p class="cards-feedback" id="tool-card-feedback" role="status"></p><div class="cards-dialog-actions"><button class="secondary-button" type="button" id="tool-card-cancel">取消</button><button class="primary-button" type="submit" id="tool-card-save">保存修改</button></div></form>';document.body.append(toolDialog);
  $('tool-card-cancel').onclick=()=>{if(!fileActionBusy())toolDialog.close();};toolDialog.oncancel=e=>{if(fileActionBusy())e.preventDefault();};$('tool-card-form').onsubmit=e=>{e.preventDefault();saveToolEditor();};
  function fileArtwork(item) {
    if (item.id === 'otto-operations') return 'dashboard';
    if (item.view === 'analytics' || /驾驶舱|看板|dashboard/i.test(item.name)) return 'dashboard';
    if (/测算|表格|预算|\.xlsx?$/i.test(item.name + ' ' + item.path)) return 'note';
    if (/\.(png|jpe?g|webp|gif)$/i.test(item.path)) return 'camera';
    return 'folder';
  }
  function fileIllustration(item) {
    const img = make('img'); img.src = './assets/design/' + fileArtwork(item) + '.webp'; img.alt = ''; img.width = 64; img.height = 64; return img;
  }
  function normalizeModules(data) {
    if (!Array.isArray(data.modules)) throw new Error('navigation.json 需要包含 modules 数组。');
    const ids = new Set();
    const files = data.modules.map(item => {
      if (!item || !/^[a-z0-9][a-z0-9-]*$/.test(item.id || '') || ids.has(item.id)) throw new Error('模块 id 需唯一，且仅包含小写字母、数字和连字符。');
      if (typeof item.name !== 'string' || !item.name.trim() || typeof item.path !== 'string' || !item.path.trim()) throw new Error('模块需要填写 name 和 path。');
      const url = new URL(item.path, location.href);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('模块路径必须为网页地址或文件相对路径。');
      ids.add(item.id); return {id:item.id, name:item.name, path:item.path, view:['otto','knowledge','market','analytics'].includes(item.view) ? item.view : undefined, description:String(item.description || ''), category:String(item.category || '工具与资料'), tags:Array.isArray(item.tags) ? item.tags.filter(x => typeof x === 'string') : [], cardSize:item.cardSize};
    });
    // Keep backward compatibility with older navigation files while making the
    // dashboard a normal module when it is present in navigation.json. That
    // lets the same move/resize persistence used by other cards apply to it.
    const builtin={id:'builtin-erp-analytics',name:'数据面板',path:'./data-panel.html',view:'analytics',description:'查看 ERP 销售、利润与退款分析，支持数据同步和明细下载。',category:'经营工具',tags:['ERP','运营分析','销售与退款'],cardSize:{width:1,height:240,span:3}};
    return files.some(item=>item.id===builtin.id)?files:[...files,builtin];
  }
  function pageAccess(){return analyticsAccess||read('icemen.analytics.page.access.v1')||'';}
  function ensureAnalyticsAccess(){
    if(analyticsAccessPending)return analyticsAccessPending;
    const generation=sessionGeneration;
    const pending=requestApi('/api/analytics/access',{}).then(result=>{if(!unlocked||generation!==sessionGeneration)throw new Error('请重新登录后打开数据面板。');analyticsAccess=result.token;try{localStorage.setItem('icemen.analytics.page.access.v1',result.token);}catch(_){}buildModules();renderFiles();return result.token;}).finally(()=>{if(analyticsAccessPending===pending)analyticsAccessPending=null;});
    analyticsAccessPending=pending;return pending;
  }
  function ensureOperationsAccess(){
    if(operationsAccessPending)return operationsAccessPending;
    const generation=sessionGeneration;
    operationsAccessPending=requestApi('/api/otto/operations/access',{}).then(result=>{if(!unlocked||generation!==sessionGeneration)throw new Error('请重新登录后打开运营工作台。');operationsAccess=result.token;buildModules();renderFiles();return result.token;}).finally(()=>operationsAccessPending=null);
    return operationsAccessPending;
  }
  function moduleHref(item){const access=pageAccess();return item.view&&!['knowledge','market'].includes(item.view)&&/^analytics_[a-f0-9]{64}$/.test(access)?item.path+'#access='+access+(item.id==='otto-operations'&&operationsAccess?'&operations='+encodeURIComponent(operationsAccess):''):item.path;}
  function openTool(item){
    if(['knowledge','market'].includes(item.view)){location.assign(item.path);return;}
    if(!item.view||/^analytics_[a-f0-9]{64}$/.test(pageAccess())&&(item.id!=='otto-operations'||operationsAccess)){window.open(moduleHref(item),'_blank','noopener,noreferrer');return;}
    const opened=window.open('about:blank','_blank');if(!opened){announce('请允许本站打开新标签页。');return;}opened.opener=null;
    Promise.all([ensureAnalyticsAccess(),...(item.id==='otto-operations'?[ensureOperationsAccess()]:[])]).then(()=>{if(!opened.closed)opened.location.replace(moduleHref(item));}).catch(error=>{opened.close();announce(error.message);});
  }
  function openModule(event,item){if(['knowledge','market'].includes(item.view)){event.preventDefault();openTool(item);return;}if(item.view){$('details-panel').classList.remove('is-open');if(!/^analytics_[a-f0-9]{64}$/.test(pageAccess())||item.id==='otto-operations'&&!operationsAccess){event.preventDefault();openTool(item);}}}
  function buildModules() {
    $('module-nav').replaceChildren(); modules.forEach(item => {
      const link = make('a', 'module-item'); link.href = moduleHref(item);link.target='_blank';link.rel='noopener noreferrer'; link.title = item.name; if(item.view){link.dataset.view=item.view;if(activeView===item.view)link.setAttribute('aria-current','page');} link.addEventListener('click',event=>openModule(event,item));link.append(icon('file'), make('span', 'nav-label', item.name)); $('module-nav').append(link);
    });
  }
  function updateDetails(item) {
    $('detail-name').textContent = item.name; $('detail-description').textContent = item.description; $('detail-open').href = moduleHref(item);$('detail-open').target='_blank';$('detail-open').rel='noopener noreferrer';
    $('detail-open').onclick=event=>openModule(event,item);
    $('details-panel').querySelector('.detail-symbol').replaceChildren(fileIllustration(item));
    $('detail-description').hidden = !item.description;
    $('detail-location').textContent = item.category; $('detail-filename').textContent = item.path.replace(/^\.\//, '');
    try { $('detail-filename').textContent = decodeURI($('detail-filename').textContent); } catch (_) {}
    $('detail-tags').replaceChildren(...item.tags.map(tag => make('span', '', tag)));
    $('detail-tags').hidden = !item.tags.length;
    const favorite = favorites.has(item.id); $('detail-favorite').classList.toggle('is-favorite', favorite);
    $('detail-favorite').setAttribute('aria-pressed', String(favorite)); $('detail-favorite').setAttribute('aria-label', (favorite ? '取消收藏' : '收藏') + item.name); $('detail-favorite').title = favorite ? '取消收藏' : '收藏';
    $('detail-type').textContent = fileType(item.path);
    $('detail-open').querySelector('span').textContent = ['knowledge','market'].includes(item.view) ? (item.view==='market'?'打开类目监测':'打开文档库') : item.view ? '打开数据面板' : /\.html?$/i.test(item.path) ? '打开工具' : '打开文件';
    $('detail-update').hidden=!!item.view; $('detail-delete').hidden=!!item.view;
    if(item.view)$('detail-filename').textContent='独立数据面板页面';
    $('detail-update').disabled = fileActionBusy(); $('detail-delete').disabled = fileActionBusy();
  }
  function selectFile(id) { selectedId = id; renderFiles(); $('details-panel').hidden = false; $('details-panel').classList.add('is-open'); }
  function toggleFavorite(id) {
    const next = new Set(favorites); if (next.has(id)) next.delete(id); else next.add(id);
    try { localStorage.setItem(FAVORITES_KEY, JSON.stringify([...next])); favorites = next; renderFiles(); announce(next.has(id) ? '已加入收藏' : '已取消收藏'); }
    catch (_) { announce('浏览器未允许保存收藏，请检查本站存储权限。'); }
  }
  function toolColumns(){return matchMedia('(max-width: 680px)').matches?4:matchMedia('(max-width: 1000px)').matches?8:12;}
  function toolSpan(item){return Math.max(3,Math.min(toolColumns(),item.cardSize?.span||Math.max(1,Math.min(3,item.cardSize?.width||1))*4));}
  function startToolMove(event,row,item){
    if(!fileEditing||layout!=='grid'||fileActionBusy()||event.button!==0)return;
    const grid=$('file-items'),origin=[...grid.children].map(card=>card.dataset.fileId),startX=event.clientX,startY=event.clientY;
    let started=false,target=null,after=false,lastX=startX,lastY=startY,frame=0;
    row.setPointerCapture(event.pointerId);
    const update=()=>{frame=0;if(!started)return;grid.querySelectorAll('.is-drop-before,.is-drop-after').forEach(card=>card.classList.remove('is-drop-before','is-drop-after'));
      const bounds=grid.getBoundingClientRect(),own=row.getBoundingClientRect();target=null;if(lastX<bounds.left-25||lastX>bounds.right+25||lastY<bounds.top-30||lastY>bounds.bottom+30||lastX>=own.left&&lastX<=own.right&&lastY>=own.top&&lastY<=own.bottom)return;
      const choices=[...grid.querySelectorAll('.file-row')].filter(card=>card!==row).map(card=>{const rect=card.getBoundingClientRect(),dx=Math.max(rect.left-lastX,0,lastX-rect.right),dy=Math.max(rect.top-lastY,0,lastY-rect.bottom);return {card,rect,distance:dx*dx+dy*dy};}).sort((a,b)=>a.distance-b.distance);
      const choice=choices[0];if(!choice)return;target=choice.card;const sameRow=Math.abs(own.top-choice.rect.top)<30;
      after=sameRow?lastX>choice.rect.left+choice.rect.width/2:lastY>choice.rect.top+choice.rect.height/2;target.classList.add(after?'is-drop-after':'is-drop-before');};
    const move=e=>{if(e.pointerId!==event.pointerId)return;lastX=e.clientX;lastY=e.clientY;if(!started&&Math.hypot(lastX-startX,lastY-startY)<6)return;
      if(!started){started=true;row.classList.add('is-moving');document.body.classList.add('tool-cards-moving');}e.preventDefault();if(!frame)frame=requestAnimationFrame(update);};
    const finish=e=>{if(e.pointerId!==event.pointerId)return;cancelAnimationFrame(frame);if(started)update();row.removeEventListener('pointermove',move);row.removeEventListener('pointerup',finish);row.removeEventListener('pointercancel',finish);
      row.classList.remove('is-moving');document.body.classList.remove('tool-cards-moving');grid.querySelectorAll('.is-drop-before,.is-drop-after').forEach(card=>card.classList.remove('is-drop-before','is-drop-after'));
      if(row.hasPointerCapture(event.pointerId))row.releasePointerCapture(event.pointerId);if(!started)return;suppressToolClickUntil=performance.now()+350;
      if(e.type==='pointerup'&&target){after?target.after(row):target.before(row);const next=[...grid.children].map(card=>card.dataset.fileId);if(next.some((id,index)=>id!==origin[index]))moveToolCard(item.id,target.dataset.fileId,after);}};
    row.addEventListener('pointermove',move);row.addEventListener('pointerup',finish);row.addEventListener('pointercancel',finish);
  }
  function startToolResize(event,row,item){
    if(!fileEditing||layout!=='grid'||fileActionBusy()||event.button!==0)return;event.preventDefault();event.stopPropagation();
    const handle=event.currentTarget,grid=$('file-items'),columns=toolColumns(),gap=parseFloat(getComputedStyle(grid).columnGap)||0,step=(grid.clientWidth+gap)/columns;
    const initial={width:item.cardSize?.width||1,span:toolSpan(item),height:item.cardSize?.height||Math.round(row.getBoundingClientRect().height)};
    let size={...initial},frame=0,lastX=event.clientX,lastY=event.clientY;const startX=lastX,startY=lastY;handle.setPointerCapture(event.pointerId);row.classList.add('is-resizing');
    const preview=()=>{frame=0;size={width:initial.width,span:Math.max(Math.min(3,columns),Math.min(columns,initial.span+Math.round((lastX-startX)/step))),height:Math.max(240,Math.min(900,Math.round((initial.height+lastY-startY)/10)*10))};row.style.gridColumn='span '+size.span;row.style.height=size.height+'px';};
    const move=e=>{if(e.pointerId!==event.pointerId)return;lastX=e.clientX;lastY=e.clientY;e.preventDefault();if(!frame)frame=requestAnimationFrame(preview);};
    const finish=e=>{if(e.pointerId!==event.pointerId)return;cancelAnimationFrame(frame);preview();handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',finish);handle.removeEventListener('pointercancel',finish);
      row.classList.remove('is-resizing');if(handle.hasPointerCapture(event.pointerId))handle.releasePointerCapture(event.pointerId);
      if(e.type==='pointerup'&&(size.span!==initial.span||size.height!==initial.height))resizeToolCard(item.id,size);else{row.style.gridColumn='span '+initial.span;row.style.height=initial.height+'px';}};
    handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',finish);handle.addEventListener('pointercancel',finish);
  }
  function createRow(item) {
    const row = make('article', 'file-row' + (selectedId === item.id ? ' is-selected' : '')); row.dataset.fileId = item.id; row.setAttribute('aria-label', item.name);
    row.dataset.artwork = fileArtwork(item);
    const nameBox = make('div', 'file-name'), select = make('button', 'file-icon'); select.type = 'button'; select.setAttribute('aria-label', '查看' + item.name + '详情'); select.setAttribute('aria-pressed', String(selectedId === item.id)); select.append(fileIllustration(item)); select.addEventListener('click', () => {if(item.view){$('details-panel').classList.remove('is-open');openTool(item);}else selectFile(item.id);});
    const nameText = make('div', 'file-name-text'), link = make('a', 'file-title', item.name); link.href = moduleHref(item);link.target='_blank';link.rel='noopener noreferrer'; nameText.append(link, make('p', 'file-description', item.description || fileType(item.path) + ' · ' + item.category)); nameBox.append(select, nameText);
    link.addEventListener('click',event=>openModule(event,item));
    if(item.view){row.classList.add('file-tool');select.setAttribute('aria-label','打开'+item.name);select.removeAttribute('aria-pressed');}
    const star = make('button', 'icon-button favorite-button' + (favorites.has(item.id) ? ' is-favorite' : '')); star.type = 'button'; star.title = favorites.has(item.id) ? '取消收藏' : '收藏'; star.setAttribute('aria-label', (favorites.has(item.id) ? '取消收藏' : '收藏') + item.name); star.setAttribute('aria-pressed', String(favorites.has(item.id))); star.append(icon('star')); star.addEventListener('click', () => toggleFavorite(item.id));
    const actions = make('div', 'file-actions'), rename = make('button', 'file-update tool-card-edit', '编辑'), update = make('button', 'file-update', '更新'), remove = make('button', 'file-update file-delete', '删除');
    rename.type='button';rename.setAttribute('aria-label','编辑'+item.name);rename.disabled=fileActionBusy();rename.hidden=!fileEditing||item.id.startsWith('builtin-');rename.addEventListener('click',()=>openToolEditor(item.id));
    update.type = 'button'; update.setAttribute('aria-label', '更新' + item.name); update.disabled = fileActionBusy();
    remove.type = 'button'; remove.setAttribute('aria-label', '删除' + item.name); remove.disabled = fileActionBusy();
    update.addEventListener('click', () => openUpload('update', item.id)); remove.addEventListener('click', () => openDelete(item.id)); actions.append(rename);if(!item.view)actions.append(update, remove);actions.append(star);
    row.append(nameBox, make('span', 'file-type', fileType(item.path)), make('span', 'file-location', item.category), actions); row.addEventListener('click', event => { if (!event.target.closest('a,button')) {if(item.view){$('details-panel').classList.remove('is-open');openTool(item);}else selectFile(item.id);} });
    row.addEventListener('click',event=>{if(performance.now()<suppressToolClickUntil){event.preventDefault();event.stopImmediatePropagation();}},true);
    if(fileEditing&&layout==='grid'){
      const resize=make('button','tool-resize-handle','↘');resize.type='button';resize.setAttribute('aria-label','拖动调整'+item.name+'的大小');resize.title='拖动调整卡片宽度与高度';
      resize.addEventListener('pointerdown',event=>startToolResize(event,row,item));resize.addEventListener('click',event=>event.stopPropagation());row.append(resize);
      row.addEventListener('pointerdown',event=>{if(!event.target.closest('button,a,input,select,textarea'))startToolMove(event,row,item);});row.ondragstart=event=>event.preventDefault();
    }
    if(layout==='grid'){row.style.gridColumn='span '+toolSpan(item);row.style.height=Math.max(240,Math.min(900,item.cardSize?.height||300))+'px';}
    return row;
  }
  function renderFiles() {
    if (activeView === 'analytics') { $('details-panel').hidden=true; return; }
    if (activeView === 'home') { $('details-panel').hidden = true; $('clear-search').hidden = !$('workspace-search').value; cards.search($('workspace-search').value); return; }
    if (activeView === 'favorites') cards.search($('workspace-search').value);
    const query = $('workspace-search').value.trim().toLocaleLowerCase();
    const visible = modules.filter(item => (activeView !== 'favorites' || favorites.has(item.id)) && [item.name,item.description,item.category,item.path,...item.tags].join(' ').toLocaleLowerCase().includes(query));
    if (!visible.some(item => item.id === selectedId)) selectedId = visible[0]?.id || '';
    $('file-items').replaceChildren(...visible.map(createRow)); $('file-items').dataset.layout = layout; $('file-items').classList.toggle('is-grid', layout === 'grid');$('file-items').classList.toggle('is-editing',fileEditing);toolsEditButton.textContent=fileEditing?'完成编辑':'开启编辑';toolsEditButton.setAttribute('aria-pressed',String(fileEditing));
    ['list','grid'].forEach(value => { $('view-' + value).classList.toggle('is-active', layout === value); $('view-' + value).setAttribute('aria-pressed', String(layout === value)); });
    $('clear-search').hidden = !query || activeView === 'settings'; $('result-count').textContent = visible.length + ' 项'; $('list-footer-count').textContent = '共 ' + visible.length + ' 项'; $('empty-state').hidden = visible.length > 0;
    $('empty-title').textContent = query ? '没有找到相关文件' : (activeView === 'favorites' ? '还没有收藏' : '还没有工具'); $('empty-description').textContent = query ? '试试其他关键词。' : (activeView === 'favorites' ? '点击文件旁的星标，把常用工具收藏到这里。' : '点击“上传文件”添加工具与资料。');
    $('details-panel').hidden = activeView === 'settings' || !visible.length; const selected = visible.find(item => item.id === selectedId); if (selected) updateDetails(selected);
  }
  function route(view,updateHistory=true) {
    if (!unlocked) return; if(view==='analytics'){location.assign('./data-panel.html');return;} const previousView=activeView; activeView = view;
    if(updateHistory&&location.hash!=='#'+views[view])history.pushState(null,'','#'+views[view]);
    $('workspace-view').querySelector('.workspace-main').dataset.view = view;
    const labels = {home:['主页','','我的卡片'], all:['工具与资料','集中访问工作中需要的工具与文件。','全部文件'], analytics:['数据面板','','运营数据'], favorites:['收藏','把常用工具放在手边。','我的收藏'], settings:['设置','管理工作台的访问口令。','设置']};
    const [title,description,listTitle] = labels[view]; $('page-title').closest('.page-heading').hidden = view === 'home'; $('workspace-search-home').hidden = view === 'home'; $('page-title').textContent = title; $('page-description').textContent = description; $('breadcrumb-current').textContent = title; $('list-title-label').textContent = listTitle;
    $('files-view').hidden = view === 'settings' || view === 'home'; $('cards-view').hidden = view !== 'home' && view !== 'favorites'; $('settings-view').hidden = view !== 'settings'; $('workspace-search').disabled = view === 'settings'; $('workspace-search').placeholder = view === 'settings' ? '返回工具与资料后搜索' : view === 'home' ? '搜索卡片名称、说明与网址' : '搜索工具与资料'; $('workspace-search').setAttribute('aria-label',view === 'home' ? '搜索卡片' : '搜索工具与资料'); if (view !== 'settings') { clearPasswordForm(); $('github-connect-form').reset(); }
    const searchBox=$('workspace-search').closest('.search-box');(view==='home' ? $('cards-search-slot') : $('workspace-search-home')).append(searchBox);
    if(view==='favorites'){cards.filter='favorite';cards.group='all';}else if(view==='home'&&previousView!==view){cards.filter='all';}cards.render();
    ['home','all','favorites','settings'].forEach(name => { const current=name===view||(name==='all'&&view==='analytics');$('nav-' + name).classList.toggle('is-active',current); if (current) $('nav-' + name).setAttribute('aria-current','page'); else $('nav-' + name).removeAttribute('aria-current'); });
    document.querySelectorAll('#module-nav [data-view]').forEach(link=>{if(link.dataset.view===view)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');});
    document.title = title + ' · ICEMEN 工作台'; renderFiles(); if (view === 'home'||view==='favorites') cards.load();
  }
  window.addEventListener('hashchange',()=>{if(unlocked){$('workspace-search').value='';$('details-panel').classList.remove('is-open');route(hashView(),false);}});
  ['home','favorites','settings'].forEach(view => $('nav-' + view).addEventListener('click', () => { $('workspace-search').value = ''; $('details-panel').classList.remove('is-open'); route(view); }));
  let toolsExpanded = read('icemen.tools.expanded') === 'true';
  function applyToolsExpanded(){ $('module-nav').hidden=!toolsExpanded; $('nav-all').setAttribute('aria-expanded',String(toolsExpanded)); }
  $('nav-all').addEventListener('click',()=>{
    if(activeView !== 'all') {
      toolsExpanded=true; $('workspace-search').value=''; $('details-panel').classList.remove('is-open'); route('all');
    } else toolsExpanded=!toolsExpanded;
    try{localStorage.setItem('icemen.tools.expanded',String(toolsExpanded));}catch(_){}applyToolsExpanded();
  });
  applyToolsExpanded();
  $('workspace-search').addEventListener('input', renderFiles); $('clear-search').addEventListener('click', () => { $('workspace-search').value = ''; renderFiles(); $('workspace-search').focus(); });
  document.addEventListener('keydown', event => { if (unlocked && !['settings','analytics'].includes(activeView) && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); $('workspace-search').focus(); } if (event.key === 'Escape') $('details-panel').classList.remove('is-open'); });
  ['list','grid'].forEach(value => $('view-' + value).addEventListener('click', () => { layout = value; try { localStorage.setItem(LAYOUT_KEY,layout); } catch (_) {} renderFiles(); }));
  $('detail-close')?.addEventListener('click', () => $('details-panel').classList.remove('is-open')); $('detail-favorite').addEventListener('click', () => { if (selectedId) toggleFavorite(selectedId); });
  $('access-password').addEventListener('input', () => { $('access-password').removeAttribute('aria-invalid'); $('access-error').textContent = ''; $('access-error').classList.remove('success'); });
  $('access-form').addEventListener('submit', async event => {
    event.preventDefault(); const submit = $('access-submit'); if (submit.disabled || !configLoaded) return; submit.disabled = true;
    try {
      const result = await requestApi('/api/login',{password:$('access-password').value},'');
      enter({token:result.token,until:result.expiresAt});
      $('page-title').focus();
    } catch (error) {
      $('access-error').textContent = error.message || '暂时无法进入，请稍后重试。'; $('access-error').classList.remove('success');
      if (error.status === 401) { $('access-password').value = ''; $('access-password').setAttribute('aria-invalid','true'); $('access-password').focus(); }
    } finally { submit.disabled = false; }
  });
  $('access-logout').addEventListener('click', () => { lock(); $('access-password').focus(); });
  $('module-passwords-open').addEventListener('click', openModulePasswords);
  $('module-password-save').addEventListener('click', saveModulePasswords);
  ['module-password-cancel','module-password-close'].forEach(id => $(id).addEventListener('click', () => $('module-password-dialog').close()));
  function passwordError(id,message) { $(id).setAttribute('aria-invalid','true'); $('password-message').textContent = message; $(id).focus(); }
  ['current-password','new-password','confirm-password'].forEach(id => $(id).addEventListener('input', () => { $(id).removeAttribute('aria-invalid'); $('password-message').textContent = ''; }));
  $('password-form').addEventListener('submit', async event => {
    event.preventDefault(); if (!unlocked || $('password-save').disabled) return;
    if (!apiBase) { $('password-message').textContent = '统一口令服务尚未连接，连接后即可保存。'; return; }
    const next = $('new-password').value; if (next.length < 8 || next.length > 64 || !next.trim()) { passwordError('new-password','新口令需要 8–64 个字符，且不能全为空格。'); return; }
    if (next !== $('confirm-password').value) { passwordError('confirm-password','两次输入的新口令不一致。'); return; }
    $('password-save').disabled = true;
    try { await requestApi('/api/password',{currentPassword:$('current-password').value,newPassword:next}); lock('统一口令已更新，所有设备需使用新口令重新进入。',true); $('access-password').focus(); }
    catch (error) { if (error.status === 401) lock('登录已过期，请重新进入后修改口令。'); else $('password-message').textContent = error.message; }
    finally { $('password-save').disabled = false; }
  });
  window.addEventListener('storage', event => { if (event.key === FAVORITES_KEY || event.key === null) { try { const saved = JSON.parse(read(FAVORITES_KEY) || '[]'); favorites = new Set(Array.isArray(saved) ? saved : []); } catch (_) { favorites = new Set(); } if (unlocked) renderFiles(); } });
  window.addEventListener('pageshow', () => { if (unlocked) checkSession(); }); document.addEventListener('visibilitychange', () => { if (!document.hidden && unlocked) checkSession(); });
  function fileType(path) {
    if(path==='./data-panel.html')return '数据面板';
    const extension = path.split('.').pop().toLowerCase();
    if (['html','htm'].includes(extension)) return 'HTML 页面';
    if (['png','jpg','jpeg','webp','gif'].includes(extension)) return '图片';
    return ({pdf:'PDF 文档',xlsx:'Excel 表格',xls:'Excel 表格',csv:'CSV 表格',docx:'Word 文档',pptx:'演示文稿',zip:'压缩文件',txt:'文本文件'})[extension] || '文件';
  }
  function fileSize(bytes) { return bytes < 1024 * 1024 ? (bytes / 1024).toFixed(1) + ' KB' : (bytes / (1024 * 1024)).toFixed(2) + ' MB'; }
  function fileActionBusy() { return uploadBusy || deleteBusy || fileActionPreparing; }
  async function loadRepositoryFiles() {
    const generation = sessionGeneration, checkedToken = token;
    const result = await requestApi('/api/files');
    if (!unlocked || generation !== sessionGeneration || checkedToken !== token) return result;
    modules = normalizeModules({modules:result.modules}); repositoryHead = result.headSha; buildModules(); renderFiles(); loadModulePasswordState().catch(()=>{});
    return result;
  }
  function openToolEditor(moduleId){
    if(!unlocked||fileActionBusy())return;const item=modules.find(entry=>entry.id===moduleId);if(!item||item.id.startsWith('builtin-'))return;
    editingToolId=moduleId;editRequestId='';editExpectedHead='';$('tool-card-name').value=item.name;$('tool-card-description').value=item.description||'';
    const span=item.cardSize?.span||Math.max(1,Math.min(3,item.cardSize?.width||1))*4,width=$('tool-card-width'),height=$('tool-card-height');
    width.querySelector('.custom-size')?.remove();height.querySelector('.custom-size')?.remove();
    if(![4,6,8,12].includes(span)){const option=make('option','custom-size','自定义 · '+span+'/12');option.value=String(span);width.append(option);}width.value=String(span);
    const currentHeight=item.cardSize?.height||360;if(![300,360,460,600].includes(currentHeight)){const option=make('option','custom-size','自定义 · '+currentHeight+'px');option.value=String(currentHeight);height.append(option);}height.value=String(currentHeight);
    $('tool-card-feedback').textContent='';toolDialog.showModal();$('tool-card-name').focus();
  }
  async function saveToolEditor(){
    if(!unlocked||fileActionBusy()||!editingToolId)return;
    const name=$('tool-card-name').value.trim(),description=$('tool-card-description').value.trim();if(!name){$('tool-card-feedback').textContent='请输入卡片名称。';return;}
    const size={width:Math.max(1,Math.min(3,Math.round(Number($('tool-card-width').value)/4))),span:Number($('tool-card-width').value),height:Number($('tool-card-height').value)};
    const generation=sessionGeneration;fileActionPreparing=true;$('tool-card-save').disabled=true;$('tool-card-feedback').textContent='正在保存到 GitHub…';renderFiles();
    try{
      if(!githubConfigured){const state=await requestApi('/api/github/status');if(!unlocked||generation!==sessionGeneration)return;githubConfigured=!!state.configured;
        if(!githubConfigured){$('tool-card-feedback').textContent='请先在设置中连接 GitHub 仓库。';return;}}
      if(!editExpectedHead){await loadRepositoryFiles();if(!unlocked||generation!==sessionGeneration)return;editExpectedHead=repositoryHead;editRequestId=crypto.randomUUID();}
      const result=await requestApi('/api/files/rename',{moduleId:editingToolId,name,description,size,expectedHead:editExpectedHead,requestId:editRequestId},token,120000);
      if(!unlocked||generation!==sessionGeneration)return;
      modules=normalizeModules({modules:result.modules});repositoryHead=result.sha;buildModules();toolDialog.close();renderFiles();announce('卡片已保存，网页发布后可在其他设备查看。');
    }catch(error){if(unlocked&&generation===sessionGeneration){$('tool-card-feedback').textContent=error.message||'保存失败，请重试。';if(error.code==='head_changed'){editExpectedHead='';editRequestId='';}if(error.status===401)lock('登录已过期，请重新进入。');}}
    finally{fileActionPreparing=false;$('tool-card-save').disabled=false;if(unlocked)renderFiles();}
  }
  async function persistToolLayout(change,message){
    if(!unlocked||fileActionBusy())return;const generation=sessionGeneration;fileActionPreparing=true;announce('正在保存布局…');
    try{
      if(!githubConfigured){const state=await requestApi('/api/github/status');if(!unlocked||generation!==sessionGeneration)return;githubConfigured=!!state.configured;if(!githubConfigured){announce('请先在设置中连接 GitHub 仓库。');return;}}
      const latest=await requestApi('/api/files');if(!unlocked||generation!==sessionGeneration)return;
      const result=await requestApi('/api/files/rename',{...change,expectedHead:latest.headSha,requestId:crypto.randomUUID()},token,120000);
      if(!unlocked||generation!==sessionGeneration)return;modules=normalizeModules({modules:result.modules});repositoryHead=result.sha;buildModules();announce(message);
    }catch(error){if(unlocked&&generation===sessionGeneration)announce(error.message||'布局保存失败，已恢复原位置。');}
    finally{fileActionPreparing=false;if(unlocked)renderFiles();}
  }
  function moveToolCard(moduleId,targetId,after){return persistToolLayout({moduleId,targetId,after},'卡片位置已保存。');}
  function resizeToolCard(moduleId,size){return persistToolLayout({moduleId,size},'卡片大小已保存。');}
  async function refreshGitHubState() {
    const generation = sessionGeneration;
    try {
      const state = await requestApi('/api/github/status');
      if (!unlocked || generation !== sessionGeneration) return;
      githubConfigured = !!state.configured;
      $('github-status').textContent = githubConfigured ? '已连接 icemen-wu/icemen-site' : '尚未连接仓库';
      $('github-connect-submit').textContent = githubConfigured ? '更新连接' : '连接仓库';
      if (githubConfigured) {
        await loadRepositoryFiles();
        if (!unlocked || generation !== sessionGeneration) return;
        let pending; try { pending = JSON.parse(sessionStorage.getItem('icemen.navigation.pendingPublish') || 'null'); } catch (_) {}
        if (pending?.sha) pollPublication(pending.sha, Date.now(), false, publishGeneration, sessionGeneration, pending.kind === 'delete' ? 'delete' : 'save');
      }
    } catch (error) {
      if (!unlocked || generation !== sessionGeneration) return;
      $('github-status').textContent = '暂时无法读取连接状态';
      $('github-message').textContent = error.message;
    }
  }
  $('github-connect-form').addEventListener('submit', async event => {
    event.preventDefault(); if (!unlocked || $('github-connect-submit').disabled) return;
    $('github-connect-submit').disabled = true; $('github-message').textContent = '正在验证仓库权限…';
    try {
      await requestApi('/api/github/connect', {token:$('github-token').value.trim()}, token, 45000);
      $('github-connect-form').reset(); githubConfigured = true;
      $('github-status').textContent = '已连接 icemen-wu/icemen-site'; $('github-connect-submit').textContent = '更新连接';
      $('github-message').textContent = '连接成功，可以直接上传、更新和删除文件。'; await loadRepositoryFiles();
    } catch (error) {
      $('github-message').textContent = error.message;
      if (error.status === 401) lock('登录已过期，请重新进入。');
    } finally { $('github-connect-submit').disabled = false; }
  });
  async function openUpload(mode, moduleId) {
    if(modules.find(item=>item.id===moduleId)?.view)return;
    if (!unlocked || fileActionBusy()) return;
    const generation = sessionGeneration; fileActionPreparing = true; $('upload-create').disabled = true; renderFiles();
    try {
      if (!githubConfigured) {
        const state = await requestApi('/api/github/status'); if (!unlocked || generation !== sessionGeneration) return; githubConfigured = !!state.configured;
        if (!githubConfigured) { route('settings'); $('github-message').textContent = '请先连接 GitHub 仓库，之后就能在这里上传文件。'; $('github-token').focus(); return; }
      }
      await loadRepositoryFiles();
      if (!unlocked || generation !== sessionGeneration) return;
      const item = mode === 'update' ? modules.find(entry => entry.id === moduleId) : null;
      if (mode === 'update' && !item) throw new Error('文件入口已变更，请刷新列表后重试。');
      clearTimeout(publishTimer); publishGeneration++; dialogPublishSha = ''; dialogPublishKind = 'save';
      uploadContext = {mode, moduleId, expectedHead:repositoryHead, requestId:crypto.randomUUID(), item};
      $('upload-form').reset(); $('upload-title').textContent = mode === 'update' ? '更新文件' : '上传文件';
      $('upload-target').textContent = item ? '将替换：' + item.name + '（' + item.path.replace(/^\.\//,'') + '）' : '选择文件并填写名称，发布后会自动添加到导航。';
      $('upload-metadata').hidden = mode === 'update'; $('upload-metadata').querySelectorAll('input,textarea,select').forEach(input => { input.disabled = mode === 'update'; });
      $('upload-category').value = '经营工具'; $('upload-file-info').textContent = '';
      $('upload-message').textContent = ''; $('upload-progress').hidden = true; $('upload-deploy-link').hidden = true;
      $('upload-submit').textContent = mode === 'update' ? '更新并发布' : '上传并发布';
      $('upload-submit').disabled = false; $('upload-cancel').disabled = false; $('upload-close').disabled = false;
      $('upload-dialog').showModal();
    } catch (error) { if (unlocked && generation === sessionGeneration) { announce(error.message); if (error.status === 401) lock('登录已过期，请重新进入。'); } }
    finally { fileActionPreparing = false; $('upload-create').disabled = fileActionBusy(); if (unlocked) renderFiles(); }
  }
  $('upload-create').addEventListener('click', () => openUpload('create'));
  $('detail-update').addEventListener('click', () => { if (selectedId) openUpload('update',selectedId); });
  $('detail-delete').addEventListener('click', () => { if (selectedId) openDelete(selectedId); });
  ['upload-cancel','upload-close'].forEach(id => $(id).addEventListener('click', () => { if (!uploadBusy) $('upload-dialog').close(); }));
  $('upload-dialog').addEventListener('cancel', event => { if (uploadBusy) event.preventDefault(); });
  function resetRequestId() { if (uploadContext) uploadContext.requestId = crypto.randomUUID(); }
  ['upload-name','upload-description','upload-category'].forEach(id => $(id).addEventListener('input',resetRequestId));
  $('upload-file').addEventListener('change', () => {
    resetRequestId(); const file = $('upload-file').files[0]; $('upload-message').textContent = '';
    $('upload-file-info').textContent = file ? file.name + ' · ' + fileSize(file.size) : '';
    if (file && uploadContext?.mode === 'create' && !$('upload-name').value) $('upload-name').value = file.name.replace(/\.[^.]+$/,'');
  });
  async function openDelete(moduleId) {
    if(modules.find(item=>item.id===moduleId)?.view)return;
    if (!unlocked || fileActionBusy()) return;
    const generation = sessionGeneration; fileActionPreparing = true; $('upload-create').disabled = true; renderFiles();
    try {
      if (!githubConfigured) {
        const state = await requestApi('/api/github/status'); if (!unlocked || generation !== sessionGeneration) return; githubConfigured = !!state.configured;
        if (!githubConfigured) { route('settings'); $('github-message').textContent = '请先连接 GitHub 仓库，之后就能删除文件。'; $('github-token').focus(); return; }
      }
      await loadRepositoryFiles();
      if (!unlocked || generation !== sessionGeneration) return;
      const item = modules.find(entry => entry.id === moduleId);
      if (!item) throw new Error('文件入口已变更，请刷新列表后重试。');
      clearTimeout(publishTimer); publishGeneration++; dialogPublishSha = ''; dialogPublishKind = 'delete';
      deleteContext = { moduleId, expectedHead:repositoryHead, requestId:crypto.randomUUID(), item };
      let displayPath = item.path.replace(/^\.\//,''); try { displayPath = decodeURIComponent(displayPath); } catch (_) {}
      $('delete-form').reset(); $('delete-name').textContent = item.name; $('delete-filename').textContent = displayPath;
      $('delete-message').textContent = ''; $('delete-progress').hidden = true; $('delete-deploy-link').hidden = true;
      $('delete-submit').textContent = '删除并发布'; $('delete-submit').disabled = true; $('delete-cancel').textContent = '取消'; $('delete-cancel').disabled = false; $('delete-close').disabled = false; $('delete-confirm').disabled = false;
      $('delete-dialog').showModal(); $('delete-cancel').focus();
    } catch (error) { if (unlocked && generation === sessionGeneration) { announce(error.message); if (error.status === 401) lock('登录已过期，请重新进入。'); } }
    finally { fileActionPreparing = false; $('upload-create').disabled = fileActionBusy(); if (unlocked) renderFiles(); }
  }
  ['delete-cancel','delete-close'].forEach(id => $(id).addEventListener('click', () => { if (!deleteBusy) { deleteContext = null; $('delete-dialog').close(); } }));
  $('delete-dialog').addEventListener('cancel', event => { if (deleteBusy) event.preventDefault(); else deleteContext = null; });
  $('delete-confirm').addEventListener('change', () => { $('delete-submit').disabled = deleteBusy || !deleteContext || !$('delete-confirm').checked; });
  $('delete-form').addEventListener('submit', async event => {
    event.preventDefault(); if (!deleteContext || fileActionBusy() || !unlocked || !$('delete-confirm').checked) return;
    const context = deleteContext, generation = sessionGeneration, checkedToken = token;
    deleteBusy = true; $('upload-create').disabled = true; $('delete-submit').disabled = true; $('delete-cancel').disabled = true; $('delete-close').disabled = true; $('delete-confirm').disabled = true;
    $('delete-dialog').setAttribute('aria-busy','true'); $('delete-progress').hidden = false; $('delete-progress').removeAttribute('value'); $('delete-message').textContent = '正在删除文件和导航入口…'; renderFiles();
    try {
      const result = await requestApi('/api/files/delete', { moduleId:context.moduleId, expectedHead:context.expectedHead, expectedPath:context.item.path, requestId:context.requestId }, checkedToken, 120000);
      if (!unlocked || generation !== sessionGeneration || deleteContext !== context) return;
      dialogPublishSha = result.sha; dialogPublishKind = 'delete'; publishGeneration++;
      try { sessionStorage.setItem('icemen.navigation.pendingPublish',JSON.stringify({sha:result.sha,kind:'delete'})); } catch (_) {}
      deleteContext = null; modules = modules.filter(item => item.id !== context.moduleId); favorites.delete(context.moduleId);
      try { localStorage.setItem(FAVORITES_KEY,JSON.stringify([...favorites])); } catch (_) {}
      buildModules(); renderFiles(); $('delete-submit').textContent = '已删除'; $('delete-cancel').textContent = '关闭';
      $('delete-deploy-link').href = 'https://github.com/icemen-wu/icemen-site/actions'; $('delete-deploy-link').hidden = false;
      try { await loadRepositoryFiles(); } catch (_) { if (unlocked && generation === sessionGeneration) announce('删除已保存，稍后刷新列表即可查看。'); }
      if (!unlocked || generation !== sessionGeneration) return;
      pollPublication(result.sha,Date.now(),true,publishGeneration,generation,'delete');
    } catch (error) {
      if (!unlocked || generation !== sessionGeneration || deleteContext !== context) return;
      if (error.status === 401) { lock('登录已过期，请重新进入后删除。'); return; }
      $('delete-message').textContent = error.message;
      if (error.status === 409) {
        deleteContext = null; $('delete-message').textContent += ' 请关闭此窗口，核对最新文件后重新点击删除。';
        try { await loadRepositoryFiles(); } catch (_) {}
      }
      $('delete-progress').hidden = true;
    } finally {
      deleteBusy = false; $('upload-create').disabled = fileActionBusy();
      if (unlocked && generation === sessionGeneration) {
        $('delete-dialog').removeAttribute('aria-busy'); $('delete-cancel').disabled = false; $('delete-close').disabled = false;
        $('delete-confirm').disabled = !deleteContext; $('delete-submit').disabled = !deleteContext || !$('delete-confirm').checked;
      }
      if (unlocked) renderFiles();
    }
  });
  function readFileBase64(file) {
    return new Promise((resolve,reject) => {
      const reader = new FileReader(); reader.onerror = () => reject(new Error('文件读取失败，请重新选择。'));
      reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
      reader.readAsDataURL(file);
    });
  }
  function publicationMessage(message, finished = false, sha = '') {
    const prefix = dialogPublishKind === 'delete' ? 'delete' : 'upload';
    if ($(prefix + '-dialog').open && sha === dialogPublishSha) { $(prefix + '-message').textContent = message; $(prefix + '-progress').hidden = false; if (finished) $(prefix + '-progress').value = 100; else $(prefix + '-progress').removeAttribute('value'); }
    else announce(message);
  }
  async function pollPublication(sha, startedAt, interactive = true, generation = publishGeneration, session = sessionGeneration, kind = 'save') {
    clearTimeout(publishTimer); if (!unlocked || generation !== publishGeneration || session !== sessionGeneration) return;
    try {
      const result = await requestApi('/api/publish-status?sha=' + encodeURIComponent(sha));
      if (!unlocked || generation !== publishGeneration || session !== sessionGeneration) return;
      const prefix = kind === 'delete' ? 'delete' : 'upload', saved = kind === 'delete' ? '文件与导航入口已删除' : '文件已保存';
      if (result.url && dialogPublishSha === sha && dialogPublishKind === kind) { $(prefix + '-deploy-link').href = result.url; $(prefix + '-deploy-link').hidden = false; }
      if (result.status === 'success') {
        try { if (JSON.parse(sessionStorage.getItem('icemen.navigation.pendingPublish') || 'null')?.sha === sha) sessionStorage.removeItem('icemen.navigation.pendingPublish'); } catch (_) {}
        publicationMessage(kind === 'delete' ? '删除已发布，导航入口与网站文件已更新。' : '发布完成，现在可以打开最新文件。',true,sha); return;
      }
      if (result.status === 'failure') { publicationMessage((kind === 'delete' ? '删除已保存到仓库' : '文件已保存到仓库') + '，但网站发布失败。请查看发布记录。',true,sha); return; }
      if (Date.now() - startedAt > 5 * 60 * 1000) { publicationMessage(saved + '，网站仍在发布中，请稍后刷新或查看发布记录。',false,sha); return; }
      if (interactive) publicationMessage(saved + '，正在发布到网站…',false,sha);
      publishTimer = setTimeout(() => pollPublication(sha,startedAt,interactive,generation,session,kind),5000);
    } catch (error) { if (generation === publishGeneration && session === sessionGeneration && unlocked) publicationMessage((kind === 'delete' ? '删除已保存' : '文件已保存') + '；暂时无法读取发布进度，请稍后刷新网站。',false,sha); }
  }
  $('upload-form').addEventListener('submit', async event => {
    event.preventDefault(); if (!uploadContext || fileActionBusy() || !unlocked) return;
    const file = $('upload-file').files[0];
    if (!file) { $('upload-message').textContent = '请先选择文件。'; return; }
    if (!file.size || file.size > MAX_FILE_BYTES) { $('upload-message').textContent = '请选择非空且不超过 10 MB 的文件。'; return; }
    if (!ALLOWED_FILES.test(file.name)) { $('upload-message').textContent = '暂不支持这个文件格式，请选择 HTML、PDF、文档、图片或 ZIP 文件。'; return; }
    if (uploadContext.mode === 'update') {
      const targetExtension = uploadContext.item.path.split('.').pop().toLowerCase(), selectedExtension = file.name.split('.').pop().toLowerCase();
      if (targetExtension !== selectedExtension) { $('upload-message').textContent = '请选择与原文件格式相同的文件（.' + targetExtension + '）。'; return; }
    }
    const context = {...uploadContext}, generation = sessionGeneration, checkedToken = token;
    uploadBusy = true; $('upload-create').disabled = true; $('upload-submit').disabled = true; $('upload-cancel').disabled = true; $('upload-close').disabled = true; renderFiles();
    $('upload-progress').hidden = false; $('upload-progress').removeAttribute('value'); $('upload-message').textContent = '正在读取文件…';
    $('upload-form').querySelectorAll('input,textarea').forEach(input => { input.disabled = true; });
    try {
      const contentBase64 = await readFileBase64(file);
      if (!unlocked || generation !== sessionGeneration) return;
      $('upload-message').textContent = '正在上传并保存到仓库…';
      const result = await requestApi('/api/files/upload',{
        mode:context.mode,moduleId:context.moduleId,filename:file.name,contentBase64,
        ...(context.mode === 'create' ? {name:$('upload-name').value.trim(),description:$('upload-description').value.trim(),category:$('upload-category').value.trim()} : {}),
        expectedHead:context.expectedHead,requestId:context.requestId
      },checkedToken,120000);
      if (!unlocked || generation !== sessionGeneration) return;
      dialogPublishSha = result.sha; dialogPublishKind = 'save'; publishGeneration++;
      try { sessionStorage.setItem('icemen.navigation.pendingPublish',JSON.stringify({sha:result.sha,kind:'save'})); } catch (_) {}
      $('upload-deploy-link').href = 'https://github.com/icemen-wu/icemen-site/actions'; $('upload-deploy-link').hidden = false;
      $('upload-submit').textContent = '已保存'; $('upload-submit').disabled = true; uploadContext = null;
      try { await loadRepositoryFiles(); } catch (_) { if (unlocked && generation === sessionGeneration) announce('文件已保存，稍后刷新列表即可查看。'); }
      if (!unlocked || generation !== sessionGeneration) return;
      if (result.module?.id) selectedId = result.module.id; renderFiles();
      pollPublication(result.sha,Date.now());
    } catch (error) {
      if (!unlocked || generation !== sessionGeneration) return;
      if (error.status === 401) { lock('登录已过期，请重新进入后上传。'); return; }
      $('upload-message').textContent = error.message;
      if (error.status === 409) {
        try {
          await loadRepositoryFiles();
          if (!unlocked || generation !== sessionGeneration) return;
          if (uploadContext?.mode === 'update') {
            const latest = modules.find(item => item.id === uploadContext.moduleId);
            if (!latest || latest.path !== uploadContext.item.path) { uploadContext = null; $('upload-message').textContent = '目标文件路径已被修改，请关闭弹窗后重新选择要更新的文件。'; }
            else uploadContext.item = latest;
          }
          if (uploadContext) { uploadContext.expectedHead = repositoryHead; uploadContext.requestId = crypto.randomUUID(); }
        } catch (_) {}
        $('upload-message').textContent += ' 请核对后再次提交。';
      }
      $('upload-progress').hidden = true; $('upload-submit').disabled = !uploadContext;
    } finally {
      uploadBusy = false; $('upload-create').disabled = fileActionBusy();
      if (unlocked && generation === sessionGeneration) {
        $('upload-cancel').disabled = false; $('upload-close').disabled = false;
        $('upload-form').querySelectorAll('input,textarea').forEach(input => { input.disabled = false; });
        if (context.mode === 'update') $('upload-metadata').querySelectorAll('input,textarea,select').forEach(input => { input.disabled = true; });
      }
      if (unlocked) renderFiles();
    }
  });
  const cardColumnsControl = $('cards-columns'), cardGrid = $('cards-grid');
  if (cardColumnsControl && cardGrid) {
    const savedColumns = read('icemen.cards.columns.v1');
    cardColumnsControl.value = /^[1-6]$/.test(savedColumns || '') ? savedColumns : 'auto';
    function applyCardColumns() {
      cards.applyLayout();
    }
    cardColumnsControl.addEventListener('change', () => {
      try { localStorage.setItem('icemen.cards.columns.v1', cardColumnsControl.value); } catch (_) {}
      applyCardColumns();
    });
    if (typeof ResizeObserver === 'function') new ResizeObserver(applyCardColumns).observe(cardGrid);
    else window.addEventListener('resize', applyCardColumns);
    new MutationObserver(applyCardColumns).observe(cardGrid,{childList:true,subtree:true});
    applyCardColumns();
  }
  async function initialize() {
    try {
      const [navigationResponse,siteResponse] = await Promise.all([fetch('./navigation.json?v=20261217-market1',{cache:'default'}),fetch('./site-config.json',{cache:'default'})]);
      if (!navigationResponse.ok || !siteResponse.ok) throw new Error('无法读取网站配置，请刷新重试。');
      modules = normalizeModules(await navigationResponse.json()); const config = await siteResponse.json();
      if (!config.authApi) throw new Error('尚未配置统一口令服务。');
      if (config.authApi) { const url = new URL(config.authApi); if (url.protocol !== 'https:' && !(location.hostname === '127.0.0.1' && url.hostname === '127.0.0.1' && url.protocol === 'http:')) throw new Error('口令服务需要使用 HTTPS。'); apiBase = url.href.replace(/\/$/,''); }
      configLoaded = true; buildModules(); $('password-scope-note').textContent = apiBase ? '修改后，所有设备统一使用新口令，并需要重新登录。' : '统一口令服务待连接，连接后可修改所有设备共用的口令。';
      let saved; try { saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch (_) {}
      if (saved?.until > Date.now()) {
        if (apiBase && saved.token) { try { await requestApi('/api/session',undefined,saved.token); enter(saved); } catch (error) { lock(error.status === 401 ? '' : error.message); } }
        else lock();
      } else lock(); $('access-submit').disabled = false;
    } catch (error) { $('access-error').textContent = '加载失败：' + error.message; $('access-submit').disabled = true; }
  }
  initialize();
})();
