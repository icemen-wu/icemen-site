// Private content stays in the existing Durable Object, never in Pages/Git.
const CARD='workspace-card:', ASSET='workspace-asset:', DATA='workspace-asset-data:';
export const FILE_LIMIT=100*1024*1024, UPLOAD_CHUNK=1024*1024;
const STORAGE_CHUNK=64*1024, QUOTA=2*1024*1024*1024, DAY=86400000, TRASH_DAYS=30;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const media={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',mp4:'video/mp4',webm:'video/webm',mov:'video/quicktime',m4v:'video/mp4'};
const PRESETS=['dashboard','rocket','research','folder','note','camera'];
const THEMES=['auto','plain','sky','mint','peach','lilac','rose','cloud','leaf','planet'];
const publicCard=c=>{const {requestId,requestHash,baseRevision,...item}=c;return item;};
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
function validId(value,fail){if(typeof value!=='string'||!UUID.test(value))fail(400,'invalid_id','卡片或附件标识无效。');return value;}
function field(value,max,label,fail,required=false){
  if(typeof value!=='string'||value.length>max||(required&&!value.trim()))fail(400,'invalid_field',label+'内容无效或过长。');return value;
}
function assetInfo(a){return {id:a.id,filename:a.filename,size:a.size,mime:a.mime,kind:a.kind};}
function cardIcon(value,fail,allowLibrary=true){
  if(value===null)return null;
  if(!value||!['text','image','preset','library'].includes(value.type)||typeof value.value!=='string')fail(400,'invalid_icon','图标格式无效。');
  if(value.type==='preset'){if(!PRESETS.includes(value.value))fail(400,'invalid_icon','推荐图标不存在。');return {type:'preset',value:value.value};}
  if(value.type==='library'){
    if(!allowLibrary||!validLibraryId(value.value))fail(400,'invalid_icon','图标库标识无效。');
    const fallback=cardIcon(value.fallback,fail,false);if(!fallback)fail(400,'invalid_icon','请选择一个图标。');return {type:'library',value:value.value,fallback};
  }
  if(value.type==='text'){
    if(!value.value.trim()||value.value.length>16||/[\u0000-\u001f\u007f]/.test(value.value))fail(400,'invalid_icon','请输入不超过 16 个字符的图标或表情。');
    return {type:'text',value:value.value.trim()};
  }
  if(value.value.length>20000||!/^data:image\/(?:png|jpeg|webp);base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value.value))fail(400,'invalid_icon','请重新选择图标图片。');
  const bytes=Uint8Array.from(atob(value.value.split(',')[1]),c=>c.charCodeAt(0));
  const png=bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71,jpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255,webp=String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP';
  if(!(png||jpeg||webp))fail(400,'invalid_icon','图标图片内容无效。');
  return {type:'image',value:value.value};
}
function validLibraryId(id){return typeof id==='string'&&(UUID.test(id)||PRESETS.some(name=>id==='sys-'+name));}
async function iconLibrary(storage){const saved=await storage.get('workspace-icon-library');return {revision:saved?.revision||0,items:saved?.items||[]};}
async function moduleState(storage,cards){
  const saved=await storage.get('workspace-modules')||{names:[],revision:0};
  const names=[...new Set([...saved.names,...cards.map(c=>c.group||'')])];
  if(!names.length)names.push('');
  return {names,revision:saved.revision,layout:(saved.layout||[]).filter(item=>names.includes(item.name))};
}
async function schedule(storage){const alarm=await storage.getAlarm();if(!alarm||alarm>Date.now()+DAY)await storage.setAlarm(Date.now()+DAY);}
export async function cleanupCards(storage){
  const now=Date.now(),cards=await storage.list({prefix:CARD}),assets=await storage.list({prefix:ASSET});
  for(const [key,c]of cards)if(c.deletedAt&&now-Date.parse(c.deletedAt)>=TRASH_DAYS*DAY){await storage.delete(key);cards.delete(key);}
  const referenced=new Set([...cards.values()].map(c=>c.asset?.id).filter(Boolean));
  for(const [key,a]of assets){
    if(referenced.has(a.id)||now-a.touchedAt<DAY)continue;
    // Metadata remains until all chunks are removed; interrupted cleanup can resume.
    const count=Math.ceil(a.received/STORAGE_CHUNK);
    for(let i=0;i<count;i+=64)await storage.delete(Array.from({length:Math.min(64,count-i)},(_,j)=>DATA+a.id+':'+(i+j)));
    await storage.delete(key);
  }
  if(assets.size||[...cards.values()].some(c=>c.deletedAt))await schedule(storage);
}
export async function handleCards(request,ctx,{readJson,fail,json}){
  const storage=ctx.storage,url=new URL(request.url),path=url.pathname;
  if(path==='/api/cards'&&request.method==='GET'){
    const items=[...(await storage.list({prefix:CARD})).values()].map(c=>({...publicCard(c),body:c.body?.slice(0,180)||''}));
    return json({items,modules:await moduleState(storage,items),iconLibrary:await iconLibrary(storage),limits:{fileBytes:FILE_LIMIT,storageBytes:QUOTA,trashDays:TRASH_DAYS}});
  }
  if(path==='/api/cards/item'){
    const c=await storage.get(CARD+validId(url.searchParams.get('id'),fail));if(!c)fail(404,'card_not_found','卡片不存在。');return json({item:publicCard(c)});
  }
  if(path==='/api/cards/asset'){
    const c=await storage.get(CARD+validId(url.searchParams.get('cardId'),fail)),id=validId(url.searchParams.get('id'),fail),a=await storage.get(ASSET+id);
    if(!c||c.deletedAt||c.asset?.id!==id||!a?.ready)fail(404,'asset_not_found','附件不存在或卡片已删除。');
    let index=0;
    const stream=new ReadableStream({async pull(controller){
      if(index>=Math.ceil(a.size/STORAGE_CHUNK)){controller.close();return;}
      const bytes=await storage.get(DATA+id+':'+index++,{noCache:true});
      if(!(bytes instanceof Uint8Array)){controller.error(new Error('Attachment incomplete'));return;}controller.enqueue(bytes);
    }});
    const headers=new Headers(json({}).headers);headers.set('Content-Type',a.mime);headers.set('Content-Length',String(a.size));
    headers.set('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(a.filename).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16)));
    headers.set('Content-Security-Policy',"default-src 'none'; sandbox");return new Response(stream,{headers});
  }
  const b=await readJson(request);
  if(path==='/api/cards/icons'){
    const requestId=validId(b.requestId,fail),hash=await digest(new TextEncoder().encode(JSON.stringify(b)));
    if(!['upsert','delete','reset'].includes(b.action))fail(400,'invalid_action','图标库操作无效。');
    if(b.action!=='reset'&&!validLibraryId(b.id))fail(400,'invalid_icon','图标标识无效。');
    const name=b.action==='upsert'?field(b.name,40,'图标名称',fail,true).trim():null;
    const icon=b.action==='upsert'?cardIcon(b.icon,fail,false):null;
    if(b.action==='upsert'&&!icon)fail(400,'invalid_icon','请选择图标图片。');
    await storage.transaction(async tx=>{
      const saved=await tx.get('workspace-icon-library')||{revision:0,items:[]};
      if(saved.requestId===requestId){if(saved.requestHash!==hash)fail(409,'request_changed','请求内容已变化。');return;}
      if(b.baseRevision!==saved.revision)fail(409,'revision_conflict','图标库已在其他设备修改，请关闭后刷新重试。');
      let items=[...saved.items];const existing=items.find(item=>item.id===b.id),builtin=b.id?.startsWith('sys-');
      if(b.action==='upsert'){
        if(!builtin&&!existing&&items.filter(item=>!item.id.startsWith('sys-')).length>=100)fail(400,'too_many_icons','最多保存 100 个自定义图标。');
        items=items.filter(item=>item.id!==b.id);items.push({id:b.id,name,icon});
      }else if(b.action==='delete'){
        if(!builtin&&!existing)fail(404,'icon_missing','图标已被移除。');
        const snapshot=existing?.icon||(builtin?{type:'preset',value:b.id.slice(4)}:null);
        for(const [key,c]of await tx.list({prefix:CARD}))if(c.icon?.type==='library'&&c.icon.value===b.id){
          const next={...c,icon:snapshot||c.icon.fallback,revision:c.revision+1,updatedAt:new Date().toISOString()};delete next.requestId;delete next.requestHash;delete next.baseRevision;await tx.put(key,next);
        }
        items=items.filter(item=>item.id!==b.id);if(builtin)items.push({id:b.id,deleted:true});
      }else items=items.filter(item=>!item.id.startsWith('sys-'));
      await tx.put('workspace-icon-library',{revision:saved.revision+1,items,requestId,requestHash:hash});
    });
    return json({iconLibrary:await iconLibrary(storage),items:[...(await storage.list({prefix:CARD})).values()].map(c=>({...publicCard(c),body:c.body?.slice(0,180)||''}))});
  }
  if(path==='/api/cards/modules'){
    const requestId=validId(b.requestId,fail),name=field(b.name,60,'模块名称',fail,['create','rename'].includes(b.action)).trim();
    if(!['create','rename','move','resize','view'].includes(b.action))fail(400,'invalid_action','模块操作无效。');
    const hash=await digest(new TextEncoder().encode(JSON.stringify(b)));
    await storage.transaction(async tx=>{
      const saved=await tx.get('workspace-modules');
      if(saved?.requestId===requestId){if(saved.requestHash!==hash)fail(409,'request_changed','请求内容已变化。');return;}
      const entries=await tx.list({prefix:CARD}),current=await moduleState(tx,[...entries.values()]);
      if(b.baseRevision!==current.revision)fail(409,'revision_conflict','模块已在其他设备修改，请刷新后重试。');
      if(['create','rename'].includes(b.action)&&current.names.includes(name))fail(409,'module_exists','已有同名模块，请换一个名称。');
      let names=[...current.names],layout=[...current.layout];
      if(b.action==='create'){if(names.length>=100)fail(400,'too_many_modules','最多创建 100 个模块。');names.push(name);}
      else if(b.action==='rename'){
        const old=field(b.oldName,60,'原模块名称',fail);
        if(!names.includes(old))fail(409,'module_missing','原模块已变化，请刷新后重试。');
        names=names.map(n=>n===old?name:n);
        layout=layout.map(item=>item.name===old?{...item,name}:item);
        for(const [key,c]of entries)if((c.group||'')===old){
          const next={...c,group:name,revision:c.revision+1,updatedAt:new Date().toISOString()};
          delete next.requestId;delete next.requestHash;delete next.baseRevision;await tx.put(key,next);
        }
      }
      else{
        if(!names.includes(name))fail(409,'module_missing','模块已变化，请刷新后重试。');
        if(b.action==='move'){
          const target=field(b.target,60,'目标模块',fail);
          if(name===target||!names.includes(target)||typeof b.after!=='boolean')fail(400,'invalid_target','请选择其他模块作为移动目标。');
          names=names.filter(n=>n!==name);names.splice(names.indexOf(target)+(b.after?1:0),0,name);
        }else if(b.action==='resize'){
          const {span,height}=b.size||{};
          if(!Number.isInteger(span)||span<3||span>12||!Number.isInteger(height)||(height!==0&&(height<240||height>1600)))fail(400,'invalid_size','模块大小无效。');
          const old=layout.find(item=>item.name===name);layout=layout.filter(item=>item.name!==name);layout.push({...old,name,span,height});
        }else{
          if(!['cards','icons'].includes(b.view))fail(400,'invalid_view','展示方式无效。');
          const old=layout.find(item=>item.name===name)||{span:12,height:0};layout=layout.filter(item=>item.name!==name);layout.push({...old,name,view:b.view});
        }
      }
      await tx.put('workspace-modules',{names,layout,revision:current.revision+1,requestId,requestHash:hash});
    });
    const items=[...(await storage.list({prefix:CARD})).values()].map(c=>({...publicCard(c),body:c.body?.slice(0,180)||''}));
    return json({items,modules:await moduleState(storage,items)});
  }
  if(path==='/api/cards/asset/start'){
    const id=validId(b.id,fail),cardId=validId(b.cardId,fail),filename=field(b.filename,200,'文件名',fail,true);
    if(/[\\/\u0000-\u001f\u007f]/.test(filename)||!Number.isSafeInteger(b.size)||b.size<1||b.size>FILE_LIMIT)fail(400,'invalid_file','请选择非空且不超过 100 MB 的文件。');
    const existing=await storage.get(ASSET+id);
    if(existing){
      if(existing.filename!==filename||existing.cardId!==cardId||existing.size!==b.size)fail(409,'upload_changed','上传内容已变化，请重新选择文件。');
      return json({asset:assetInfo(existing),received:existing.received,ready:existing.ready,chunkBytes:UPLOAD_CHUNK});
    }
    const assets=await storage.list({prefix:ASSET});
    if([...assets.values()].reduce((s,a)=>s+a.size,0)+b.size>QUOTA)fail(413,'storage_full','云端附件空间已满（2 GB），请清理不再需要的附件后重试。');
    const mime=media[filename.split('.').pop().toLowerCase()]||'application/octet-stream';
    const a={id,cardId,filename,size:b.size,mime,kind:mime.startsWith('image/')?'image':mime.startsWith('video/')?'video':'file',received:0,ready:false,touchedAt:Date.now()};
    await schedule(storage);await storage.put(ASSET+id,a);return json({asset:assetInfo(a),received:0,ready:false,chunkBytes:UPLOAD_CHUNK});
  }
  if(path==='/api/cards/asset/chunk'){
    const id=validId(b.id,fail),a=await storage.get(ASSET+id);if(!a)fail(404,'upload_expired','上传已过期，请重新选择文件。');
    if(!Number.isSafeInteger(b.offset)||b.offset<0||b.offset%UPLOAD_CHUNK||typeof b.contentBase64!=='string'||b.contentBase64.length>Math.ceil(UPLOAD_CHUNK/3)*4||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(b.contentBase64))fail(400,'invalid_chunk','附件分块无效。');
    const bytes=Uint8Array.from(atob(b.contentBase64),c=>c.charCodeAt(0)),hash=await digest(bytes);
    if(a.lastOffset===b.offset&&a.lastHash===hash)return json({received:a.received,ready:a.ready});
    if(a.ready||b.offset!==a.received||bytes.length!==Math.min(UPLOAD_CHUNK,a.size-a.received))fail(409,'upload_conflict','上传进度已变化，请重试上传。');
    const next={...a,received:a.received+bytes.length,lastOffset:b.offset,lastHash:hash,touchedAt:Date.now(),ready:a.received+bytes.length===a.size};
    await storage.transaction(async tx=>{
      const batch={};for(let i=0;i<bytes.length;i+=STORAGE_CHUNK)batch[DATA+id+':'+((b.offset+i)/STORAGE_CHUNK)]=bytes.slice(i,i+STORAGE_CHUNK);
      await tx.put(batch);await tx.put(ASSET+id,next);
    });return json({received:next.received,ready:next.ready});
  }
  const id=validId(b.id,fail),requestId=validId(b.requestId,fail);
  if(!Number.isSafeInteger(b.baseRevision)||b.baseRevision<0)fail(400,'invalid_revision','卡片版本无效。');
  const previous=await storage.get(CARD+id),requestHash=await digest(new TextEncoder().encode(JSON.stringify({path,...b})));
  if(previous?.requestId===requestId){
    if(previous.requestHash!==requestHash)fail(409,'request_changed','请求内容已变化，请重新保存。');return json({item:publicCard(previous)});
  }
  if((previous?.revision||0)!==b.baseRevision)fail(409,'revision_conflict','此卡片已在其他设备修改。当前草稿仍保留，请复制文案并重新打开最新卡片后保存。');
  let next;const updatedAt=new Date().toISOString();
  if(path==='/api/cards/save'){
    if(previous?.deletedAt)fail(409,'card_deleted','卡片已被删除，请先从回收站恢复。');
    if(!previous&&(await storage.list({prefix:CARD})).size>=500)fail(400,'too_many_cards','最多保存 500 张卡片（含回收站）。');
    if(!['link','note','file','image','video'].includes(b.kind))fail(400,'invalid_kind','卡片类型无效。');
    next={id,title:field(b.title,80,'名称',fail,true).trim(),description:field(b.description||'',240,'说明',fail),group:field(b.group||'',60,'分组',fail).trim(),favorite:previous?.favorite||false,position:previous?.position??Date.now(),...(previous?.size?{size:previous.size}:{}),kind:b.kind,createdAt:previous?.createdAt||updatedAt};
    const icon=b.icon===undefined?previous?.icon:cardIcon(b.icon,fail);if(icon)next.icon=icon;
    const theme=b.theme===undefined?previous?.theme:b.theme;if(theme!==undefined){if(!THEMES.includes(theme))fail(400,'invalid_theme','卡片风格无效。');next.theme=theme;}
    if(b.kind==='link'){
      field(b.url,2048,'网址',fail,true);let target;try{target=new URL(b.url);}catch{fail(400,'invalid_url','请输入完整的网址，例如 https://example.com。');}
      if(!['https:','http:'].includes(target.protocol)||target.username||target.password)fail(400,'invalid_url','仅支持不包含账号密码的 HTTP 或 HTTPS 网址。');next.url=target.href;
    }else if(b.kind==='note')next.body=field(b.body,20000,'文案',fail,true);
    else{
      const a=await storage.get(ASSET+validId(b.assetId,fail));
      if(!a?.ready||a.cardId!==id||(b.kind!=='file'&&a.kind!==b.kind))fail(400,'invalid_asset','附件尚未完整上传，或类型不匹配。');next.asset=assetInfo(a);
    }
  }else{
    if(!previous)fail(404,'card_not_found','卡片不存在。');next={...previous};
    if(path==='/api/cards/delete')next.deletedAt=previous.deletedAt||updatedAt;
    else if(path==='/api/cards/restore'){if(!previous.deletedAt)fail(409,'not_deleted','卡片已恢复。');delete next.deletedAt;}
    else if(path==='/api/cards/organize'){
      if(previous.deletedAt)fail(409,'card_deleted','卡片已被删除。');
      if(b.title!==undefined)next.title=field(b.title,80,'名称',fail,true).trim();
      if(b.group!==undefined)next.group=field(b.group,60,'分组',fail).trim();
      if(b.favorite!==undefined){if(typeof b.favorite!=='boolean')fail(400,'invalid_favorite','收藏状态无效。');next.favorite=b.favorite;}
      if(b.position!==undefined){if(typeof b.position!=='number'||!Number.isFinite(b.position)||Math.abs(b.position)>1e15)fail(400,'invalid_position','排序位置无效。');next.position=b.position;}
      if(b.size!==undefined){const {width,height}=b.size||{};if(!Number.isInteger(width)||width<1||width>6||!Number.isInteger(height)||height<220||height>1200)fail(400,'invalid_size','卡片大小无效。');next.size={width,height};}
    }
    else fail(404,'not_found','接口不存在。');
  }
  Object.assign(next,{updatedAt,revision:b.baseRevision+1,baseRevision:b.baseRevision,requestId,requestHash});
  await schedule(storage);await storage.transaction(async tx=>{
    const latest=await tx.get(CARD+id);
    if(latest?.requestId===requestId&&latest.requestHash===requestHash)return;
    if((latest?.revision||0)!==b.baseRevision)fail(409,'revision_conflict','此卡片已在其他设备修改，请刷新后重试。');
    // Keep discovered legacy modules even when their last card moves away.
    const entries=await tx.list({prefix:CARD}),saved=await tx.get('workspace-modules');
    const modules=await moduleState(tx,[...entries.values(),next]);
    await tx.put('workspace-modules',{...saved,...modules});
    if(previous?.asset&&previous.asset.id!==next.asset?.id){const old=await tx.get(ASSET+previous.asset.id);if(old)await tx.put(ASSET+old.id,{...old,touchedAt:Date.now()});}
    await tx.put(CARD+id,next);
  });return json({item:publicCard(next)});
}
