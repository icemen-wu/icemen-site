import test from 'node:test';
import assert from 'node:assert/strict';
import { pbkdf2Sync } from 'node:crypto';
import worker, { AuthState } from '../auth-service/src/index.js';

class Storage {
  values = new Map(); alarm = null;
  async get(key) { return structuredClone(this.values.get(key)); }
  async put(key, value) {
    if (typeof key === 'string') this.values.set(key, structuredClone(value));
    else for (const [k, v] of Object.entries(key)) this.values.set(k, structuredClone(v));
  }
  async list({ prefix }) { return new Map([...this.values].filter(([k]) => k.startsWith(prefix)).map(([k,v]) => [k, structuredClone(v)])); }
  async transaction(callback) { const previous = structuredClone(this.values); try { return await callback(this); } catch (error) { this.values = previous; throw error; } }
  async getAlarm() { return this.alarm; }
  async setAlarm(value) { this.alarm = value; }
}

test('public card routes persist favorites and ordering through the authenticated Worker', async () => {
  const storage = new Storage(), password = 'Fixture-only-password', salt = 'ab'.repeat(16);
  const secrets = { INITIAL_PASSWORD_SALT: salt, INITIAL_PASSWORD_HASH: pbkdf2Sync(password, Buffer.from(salt, 'hex'), 100000, 32, 'sha256').toString('hex') };
  const ctx = { storage, blockConcurrencyWhile: callback => callback() };
  let object = new AuthState(ctx, secrets), token = '';
  const env = { AUTH_STATE: { idFromName: name => { assert.equal(name, 'icemen-global-auth-v1'); return name; }, get: () => object } };
  const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
  async function call(path, body, { authenticated = true, origin = 'https://icemen.bond', method = body ? 'POST' : 'GET' } = {}) {
    const headers = { Origin: origin };
    if (authenticated && token) headers.Authorization = 'Bearer ' + token;
    if (body) headers['Content-Type'] = 'application/json';
    const response = await worker.fetch(new Request('https://api.icemen.bond' + path, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) }), env);
    return { status: response.status, data: await response.json() };
  }
  assert.equal((await call('/api/cards/organize', {}, { authenticated: false })).status, 401);
  assert.equal((await call('/api/cards/organize', undefined)).status, 405);
  assert.equal((await call('/api/cards/organize', {}, { origin: 'https://untrusted.example' })).status, 403);
  const login = await call('/api/login', { password }); assert.equal(login.status, 200); token = login.data.token;
  for (let n = 1; n <= 2; n++) {
    assert.equal((await call('/api/cards/save', { id: id(n), baseRevision: 0, requestId: id(n+10), kind: 'link', title: 'Card '+n, description: '', url: 'https://example.com/'+n })).status, 200);
  }
  const favorite = { id: id(1), baseRevision: 1, requestId: id(20), favorite: true };
  let saved = await call('/api/cards/organize', favorite);
  assert.equal(saved.status, 200); assert.equal(saved.data.item.favorite, true); assert.equal(saved.data.item.revision, 2);
  saved = await call('/api/cards/organize', favorite); assert.equal(saved.data.item.revision, 2, 'retries must not write twice');
  saved = await call('/api/cards/organize', { id: id(2), baseRevision: 1, requestId: id(21), position: 0 });
  assert.equal(saved.status, 200); assert.equal(saved.data.item.position, 0);
  object = new AuthState(ctx, secrets);
  const refreshed = await call('/api/cards'); assert.equal(refreshed.status, 200);
  assert.equal(refreshed.data.items.find(c => c.id === id(1)).favorite, true);
  assert.equal([...refreshed.data.items].sort((a,b) => a.position-b.position)[0].id, id(2));
  const stale = await call('/api/cards/organize', { id: id(1), baseRevision: 1, requestId: id(22), favorite: false });
  assert.equal(stale.status, 409); assert.equal(stale.data.error, 'revision_conflict');
  assert.equal((await call('/api/cards')).data.items.find(c => c.id === id(1)).favorite, true);
  const initialModules=(await call('/api/cards')).data.modules;
  assert.deepEqual(initialModules.names,['']);
  const create={action:'create',name:'资料模块',baseRevision:initialModules.revision,requestId:id(30)};
  let moduleResult=await call('/api/cards/modules',create);assert.equal(moduleResult.status,200);
  assert.ok(moduleResult.data.modules.names.includes('资料模块'));
  assert.equal((await call('/api/cards/modules',create)).data.modules.revision,1,'module retry is idempotent');
  object=new AuthState(ctx,secrets);
  assert.ok((await call('/api/cards')).data.modules.names.includes('资料模块'),'empty module survives restart');
  const moved=await call('/api/cards/organize',{id:id(1),baseRevision:2,requestId:id(31),group:'资料模块',position:-1000});
  assert.equal(moved.status,200);assert.equal(moved.data.item.favorite,true);
  const renamed=await call('/api/cards/modules',{action:'rename',oldName:'资料模块',name:'项目资料',baseRevision:1,requestId:id(32)});
  assert.equal(renamed.status,200);assert.equal(renamed.data.items.find(c=>c.id===id(1)).group,'项目资料');
  assert.equal(renamed.data.items.find(c=>c.id===id(1)).favorite,true);
  assert.equal((await call('/api/cards/modules',{action:'rename',oldName:'',name:'项目资料',baseRevision:2,requestId:id(33)})).status,409,'duplicate names cannot merge modules accidentally');
  assert.equal((await call('/api/cards/modules',{action:'create',name:'旧版请求',baseRevision:0,requestId:id(34)})).status,409);
  object=new AuthState(ctx,secrets);
  const final=(await call('/api/cards')).data;
  assert.ok(final.modules.names.includes('项目资料'));assert.ok(!final.modules.names.includes('资料模块'));
  assert.equal(final.items.find(c=>c.id===id(1)).group,'项目资料');
  assert.equal((await call('/api/cards/modules',create,{authenticated:false})).status,401);

  storage.values.delete('workspace-modules'); // Simulate cards saved before module metadata existed.
  assert.equal((await call('/api/cards/organize',{id:id(2),baseRevision:2,requestId:id(40),group:'项目资料'})).status,200);
  object=new AuthState(ctx,secrets);
  assert.ok((await call('/api/cards')).data.modules.names.includes(''),'moving the last legacy card preserves its empty source module');
  assert.equal((await call('/api/cards/organize',{id:id(2),baseRevision:3,requestId:id(41),group:''})).status,200);
  assert.equal((await call('/api/cards/save',{id:id(3),baseRevision:0,requestId:id(42),kind:'note',title:'文案',body:'保留正文'})).status,200);
  const defaultRename=await call('/api/cards/modules',{action:'rename',oldName:'',name:'常用入口',baseRevision:0,requestId:id(43)});
  assert.equal(defaultRename.status,200);
  assert.equal(defaultRename.data.items.find(c=>c.id===id(2)).group,'常用入口');
  assert.equal(defaultRename.data.items.find(c=>c.id===id(3)).group,'常用入口');
  assert.equal((await call('/api/cards/item?id='+id(3))).data.item.body,'保留正文');
  assert.ok(!defaultRename.data.modules.names.includes(''));
  assert.equal((await call('/api/cards/modules',{action:'create',name:'  ',baseRevision:1,requestId:id(44)})).status,400);
  const resize={action:'resize',name:'常用入口',size:{span:6,height:360},baseRevision:1,requestId:id(50)};
  assert.equal((await call('/api/cards/modules',resize)).status,200);
  assert.equal((await call('/api/cards/modules',resize)).data.modules.revision,2,'module resize retries are idempotent');
  const moduleMove=await call('/api/cards/modules',{action:'move',name:'常用入口',target:'项目资料',after:false,baseRevision:2,requestId:id(51)});
  assert.deepEqual(moduleMove.data.modules.names,['常用入口','项目资料']);
  const renameSized=await call('/api/cards/modules',{action:'rename',oldName:'常用入口',name:'常用模块',baseRevision:3,requestId:id(52)});
  assert.deepEqual(renameSized.data.modules.layout,[{name:'常用模块',span:6,height:360}]);
  assert.equal((await call('/api/cards/modules',{...resize,baseRevision:4,name:'常用模块',size:{span:0,height:999999},requestId:id(53)})).status,400);
  const currentCard=(await call('/api/cards/item?id='+id(2))).data.item;
  const sized=await call('/api/cards/organize',{id:id(2),baseRevision:currentCard.revision,requestId:id(54),size:{width:2,height:340}});
  assert.equal(sized.status,200);assert.deepEqual(sized.data.item.size,{width:2,height:340});
  assert.equal((await call('/api/cards/save',{id:id(2),baseRevision:sized.data.item.revision,requestId:id(55),title:'修改标题',kind:'link',url:'https://example.com',group:'常用模块'})).status,200);
  object=new AuthState(ctx,secrets);
  const layoutReload=(await call('/api/cards')).data;
  assert.deepEqual(layoutReload.modules.names,['常用模块','项目资料']);
  assert.deepEqual(layoutReload.modules.layout,[{name:'常用模块',span:6,height:360}]);
  assert.deepEqual(layoutReload.items.find(c=>c.id===id(2)).size,{width:2,height:340},'editing and restarting preserves card dimensions');
  const cardRevision=layoutReload.items.find(c=>c.id===id(2)).revision;
  assert.equal((await call('/api/cards/organize',{id:id(2),baseRevision:cardRevision,requestId:id(56),size:{width:7,height:340}})).status,400);
  assert.deepEqual((await call('/api/cards')).data.items.find(c=>c.id===id(2)).size,{width:2,height:340},'invalid dimensions cannot change a saved card');
  assert.equal((await call('/api/cards/modules',{...resize,name:'常用模块',requestId:id(57)})).status,409,'stale layout cannot overwrite another device');
  const transaction=storage.transaction.bind(storage);let concurrentWrite=true;
  storage.transaction=async callback=>{
    if(concurrentWrite){concurrentWrite=false;const key='workspace-card:'+id(2),latest=storage.values.get(key);storage.values.set(key,{...latest,title:'另一设备已修改',revision:latest.revision+1});}
    return transaction(callback);
  };
  assert.equal((await call('/api/cards/organize',{id:id(2),baseRevision:cardRevision,requestId:id(58),size:{width:3,height:500}})).status,409,'a change during validation is rechecked inside the write transaction');
  assert.equal((await call('/api/cards/item?id='+id(2))).data.item.title,'另一设备已修改');
  storage.transaction=transaction;
  let modulesNow=(await call('/api/cards')).data.modules;
  const viewRequest={action:'view',name:'常用模块',view:'icons',baseRevision:modulesNow.revision,requestId:id(60)};
  const iconView=await call('/api/cards/modules',viewRequest);assert.equal(iconView.status,200);
  assert.deepEqual(iconView.data.modules.layout,[{name:'常用模块',span:6,height:360,view:'icons'}]);
  assert.equal((await call('/api/cards/modules',viewRequest)).data.modules.revision,iconView.data.modules.revision,'view retries are idempotent');
  const resizeIcons=await call('/api/cards/modules',{action:'resize',name:'常用模块',size:{span:4,height:400},baseRevision:iconView.data.modules.revision,requestId:id(61)});
  assert.equal(resizeIcons.data.modules.layout[0].view,'icons','resizing preserves display mode');
  const renameIcons=await call('/api/cards/modules',{action:'rename',oldName:'常用模块',name:'图标模块',baseRevision:resizeIcons.data.modules.revision,requestId:id(62)});
  assert.deepEqual(renameIcons.data.modules.layout,[{name:'图标模块',span:4,height:400,view:'icons'}]);
  const note=(await call('/api/cards/item?id='+id(3))).data.item;
  const saveNote={id:note.id,kind:note.kind,title:'我的图标标题',body:note.body,group:note.group,baseRevision:note.revision,requestId:id(63),icon:{type:'text',value:'🚀'}};
  let iconSave=await call('/api/cards/save',saveNote);assert.equal(iconSave.status,200);assert.deepEqual(iconSave.data.item.icon,{type:'text',value:'🚀'});
  const {icon,...legacyEdit}=saveNote;
  iconSave=await call('/api/cards/save',{...legacyEdit,baseRevision:iconSave.data.item.revision,requestId:id(64)});
  assert.equal(iconSave.data.item.icon.value,'🚀','older clients preserve custom icons when the field is absent');
  const imageIcon={type:'image',value:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jGvUAAAAASUVORK5CYII='};
  iconSave=await call('/api/cards/save',{...saveNote,icon:imageIcon,baseRevision:iconSave.data.item.revision,requestId:id(65)});
  assert.equal(iconSave.status,200);
  object=new AuthState(ctx,secrets);
  const iconReload=(await call('/api/cards')).data;
  assert.equal(iconReload.modules.layout[0].view,'icons');assert.deepEqual(iconReload.items.find(c=>c.id===note.id).icon,imageIcon);
  assert.equal((await call('/api/cards/item?id='+note.id)).data.item.body,note.body,'icon edits preserve the full note');
  assert.equal((await call('/api/cards/save',{...saveNote,icon:{type:'image',value:'data:image/svg+xml;base64,PHN2Zz4='},baseRevision:iconSave.data.item.revision,requestId:id(66)})).status,400);
  assert.equal((await call('/api/cards/modules',{...viewRequest,name:'图标模块',view:'invalid',baseRevision:renameIcons.data.modules.revision,requestId:id(68)})).status,400);
  const cleared=await call('/api/cards/save',{...saveNote,icon:null,baseRevision:iconSave.data.item.revision,requestId:id(67)});
  assert.equal(cleared.status,200);assert.equal(cleared.data.item.icon,undefined,'reset clears a custom icon');
});
