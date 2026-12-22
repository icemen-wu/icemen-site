const STORE = 'workspace-module-passwords';
const ITERATIONS = 100000;
const ID = /^[a-z0-9][a-z0-9-]{0,99}$/;
const encoder = new TextEncoder();
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
const fromHex = value => Uint8Array.from(value.match(/../g), x => parseInt(x, 16));
async function hash(password, salt) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({name:'PBKDF2', hash:'SHA-256', salt:fromHex(salt), iterations:ITERATIONS}, key, 256);
  return hex(new Uint8Array(bits));
}
function same(a, b) { if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false; let n=0; for(let i=0;i<a.length;i++) n|=a.charCodeAt(i)^b.charCodeAt(i); return n===0; }
function id(value, fail) { if (typeof value !== 'string' || !ID.test(value)) fail(400, 'invalid_module', '模块标识无效。'); return value; }
function publicState(saved) { return {revision:saved?.revision||0, items:Object.fromEntries(Object.entries(saved?.items||{}).map(([key,value])=>[key,{protected:true,updatedAt:value.updatedAt}]))}; }
export async function handleModulePasswords(request, ctx, {readJson, fail, json, session, makeToken, verifyToken, makeShareToken, verifyShareToken}) {
  const path = new URL(request.url).pathname;
  if (path === '/api/module-passwords' && request.method === 'GET') {
    await session(request); return json(publicState(await ctx.storage.get(STORE)));
  }
  if (path === '/api/module-passwords' && request.method === 'POST') {
    await session(request); const body = await readJson(request), moduleId = id(body.moduleId, fail);
    if (body.password !== undefined && (typeof body.password !== 'string' || body.password.length > 64)) fail(400, 'invalid_password', '模块口令最多 64 个字符。');
    const saved = await ctx.storage.get(STORE) || {revision:0,items:{}}; const items = {...saved.items};
    if (body.password !== undefined) {
      const password = body.password.trim();
      if (!password) delete items[moduleId];
      else items[moduleId] = {salt:hex(crypto.getRandomValues(new Uint8Array(16))),hash:null,iterations:ITERATIONS,updatedAt:new Date().toISOString()};
      if (password) items[moduleId].hash = await hash(password, items[moduleId].salt);
    }
    const next = {revision:(saved.revision||0)+1,items}; await ctx.storage.put(STORE,next); return json(publicState(next));
  }
  if (path === '/api/module-share' && request.method === 'POST') {
    await session(request);
    const body = await readJson(request), moduleId = id(body.moduleId, fail), days = Number(body.days);
    if (!Number.isInteger(days) || days < 1 || days > 3650) fail(400, 'invalid_share_expiry', '专属链接有效期须为 1–3650 天。');
    const saved = await ctx.storage.get(STORE), issued = await makeShareToken(moduleId, saved?.revision || 0, days);
    return json({moduleId,token:issued.token,expiresAt:issued.expiresAt,days});
  }
  if (path === '/api/module-password/access' && request.method === 'POST') {
    const body = await readJson(request), moduleId = id(body.moduleId, fail), saved = await ctx.storage.get(STORE), entry = saved?.items?.[moduleId];
    const share = typeof body.share === 'string' ? await verifyShareToken(moduleId, body.share, saved?.revision || 0) : false;
    if (share) {
      const issued = await makeToken(moduleId, saved?.revision || 0, share.expiresAt);
      return json({allowed:true,protected:!!entry,token:issued.token,expiresAt:issued.expiresAt});
    }
    if (body.requirePassword && !entry) fail(401, 'module_password_required', '专属链接已过期；该模块未设置模块口令，请从工作台生成新的专属链接。');
    if (!entry) {
      const issued = await makeToken(moduleId, saved?.revision || 0);
      return json({allowed:true,protected:false,token:issued.token,expiresAt:issued.expiresAt});
    }
    if (typeof body.token === 'string' && await verifyToken(moduleId, body.token, saved.revision)) return json({allowed:true,protected:true});
    if (typeof body.password !== 'string' || !body.password || body.password.length > 64 || !same(await hash(body.password, entry.salt), entry.hash)) fail(401, 'module_password_required', '请输入模块口令。');
    const issued = await makeToken(moduleId, saved.revision);
    return json({allowed:true,protected:true,token:issued.token,expiresAt:issued.expiresAt});
  }
  fail(404, 'not_found', '接口不存在。');
}
