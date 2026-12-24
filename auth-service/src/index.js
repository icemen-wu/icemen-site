import { GitHubFiles, GitHubError, MAX_UPLOAD_JSON_BYTES } from './github.js';
import { handlePriceData } from './cloud-documents.js';
import { handleDashboardData } from './dashboard-documents.js';
import { handleCards, cleanupCards } from './cards.js';
import { handleWorkspaceData,hasAnalyticsAccess } from './workspace-data.js';
import { handleOtto, isOttoError } from './otto-data.js';
import { handleOttoAnalysis } from './otto-analysis.js';
import { handleOttoOperations } from './otto-operations.js';
import { handleOperationLogs } from './operation-logs.js';
import { translateReview, translateReviewBatch, translateReviewBatchFallback } from './market-translation.js';
import { handleModulePasswords } from './module-passwords.js';
export { OttoKnowledgeState } from './otto-knowledge.js';

const ALLOWED_ORIGINS = new Set([
  'https://icemen.bond',
  'http://127.0.0.1:8778',
]);
const SESSION_MS = 8 * 60 * 60 * 1000;
const PBKDF2_ITERATIONS = 100000;
const MAX_JSON_BYTES = 4096;
const FAILURE_WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILURES = 10;
const MAX_RATE_ENTRIES = 10000;
const encoder = new TextEncoder();

class ApiError extends Error {
  constructor(status, code, message, headers = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

function jsonResponse(request, data, status = 200, extraHeaders = {}) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Origin',
    ...extraHeaders,
  });
  const origin = request.headers.get('Origin');
  if (ALLOWED_ORIGINS.has(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
  }
  return new Response(JSON.stringify(data), { status, headers });
}

function errorResponse(request, error) {
  if (error instanceof ApiError || error instanceof GitHubError || isOttoError(error)) {
    return jsonResponse(request, { error: error.code, message: error.message }, error.status, error.headers);
  }
  // Never include request data, stored credentials, or exception details.
  return jsonResponse(request, { error: 'service_unavailable', message: '服务暂时不可用，请稍后重试。' }, 503);
}

function checkOrigin(request, requireOrigin = false) {
  const origin = request.headers.get('Origin');
  if ((requireOrigin && !origin) || (origin && !ALLOWED_ORIGINS.has(origin))) {
    throw new ApiError(403, 'origin_not_allowed', '不允许此网站调用。');
  }
}

function preflight(request) {
  checkOrigin(request, true);
  const method = request.headers.get('Access-Control-Request-Method');
  const requestedHeaders = (request.headers.get('Access-Control-Request-Headers') || '')
    .split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
  if ((method && !['GET', 'POST'].includes(method)) ||
      requestedHeaders.some(value => !['authorization', 'content-type'].includes(value))) {
    throw new ApiError(403, 'preflight_not_allowed', '不允许此请求。');
  }
  const response = jsonResponse(request, null);
  response.headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  response.headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  response.headers.set('Access-Control-Max-Age', '600');
  return new Response(null, { status: 204, headers: response.headers });
}

function route(request) {
  const pathname = new URL(request.url).pathname;
  const methods = {
    '/api/health': 'GET',
    '/api/login': 'POST',
    '/api/session': 'GET',
    '/api/module-session': 'GET',
    '/api/market/translate': 'POST',
    '/api/market/translate-batch': 'POST',
    '/api/market/module-translate-batch': 'POST',
    '/api/password': 'POST',
    '/api/github/status': 'GET',
    '/api/github/connect': 'POST',
    '/api/files': 'GET',
    '/api/files/rename': 'POST',
    '/api/files/upload': 'POST',
    '/api/files/delete': 'POST',
    '/api/publish-status': 'GET',
    '/api/data/price-calculator': ['GET', 'POST'],
    '/api/data/operating-dashboard': ['GET', 'POST'],
    '/api/cards': 'GET',
    '/api/cards/item': 'GET',
    '/api/cards/asset': 'GET',
    '/api/cards/save': 'POST',
    '/api/cards/delete': 'POST',
    '/api/cards/restore': 'POST',
    '/api/cards/organize': 'POST',
    '/api/cards/modules': 'POST',
    '/api/cards/icons': 'POST',
    '/api/cards/asset/start': 'POST',
    '/api/cards/asset/chunk': 'POST',
    '/api/module-passwords': ['GET', 'POST'],
    '/api/module-share': 'POST',
    '/api/module-password/access': 'POST',
    '/api/workspace/profile': ['GET', 'POST'],
    '/api/analytics': 'GET',
    '/api/analytics/sync': 'POST',
    '/api/analytics/data': 'GET',
    '/api/analytics/export': 'GET',
    '/api/analytics/access': 'POST',
    '/api/analytics/bridge/poll': 'POST',
    '/api/analytics/bridge/heartbeat': 'POST',
    '/api/analytics/bridge/result': 'POST',
    '/api/analytics/bridge/day': 'POST',
    '/api/analytics/orders': 'GET',
    '/api/analytics/orders/sync': 'POST',
    '/api/analytics/orders/export': 'GET',
    '/api/analytics/bridge/orders-day': 'POST',
    '/api/analytics/bridge/orders-result': 'POST',
    '/api/otto/status': 'GET',
    '/api/otto/analysis': ['GET', 'POST'],
    '/api/otto/operations': ['GET', 'POST'],
    '/api/otto/operation-logs': ['GET', 'POST'],
    '/api/otto/operations/access': 'POST',
    '/api/otto/test': 'GET',
    '/api/otto/sync': ['GET', 'POST'],
    '/api/otto/ads/campaigns': 'GET',
    '/api/otto/ads/configuration': 'GET',
    '/api/otto/ads/campaign-performance': 'GET',
    '/api/otto/ads/product-performance': 'GET',
    '/api/otto/ads/report': 'POST',
    '/api/otto/ads/report-status': 'GET',
    '/api/knowledge': 'GET',
    '/api/knowledge/image': 'GET',
    '/api/knowledge/import': 'POST',
    '/api/knowledge/links': 'POST',
    '/api/knowledge/translate': 'POST',
  };
  const method = methods[pathname];
  if (!method) throw new ApiError(404, 'not_found', '接口不存在。');
  const allowed = Array.isArray(method) ? method : [method];
  if (!allowed.includes(request.method)) {
    throw new ApiError(405, 'method_not_allowed', '请求方法不支持。', { Allow: allowed.join(', ') });
  }
  checkOrigin(request, request.method === 'POST');
  return pathname;
}

async function readJson(request, maxBytes = MAX_JSON_BYTES) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') || '')) {
    throw new ApiError(415, 'json_required', '请使用 JSON 请求。');
  }
  const length = Number(request.headers.get('Content-Length'));
  if (length > maxBytes) throw new ApiError(413, 'request_too_large', '请求内容过大。');
  if (!request.body) throw new ApiError(400, 'invalid_json', '请求内容无效。');
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new ApiError(413, 'request_too_large', '请求内容过大。');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error();
    return value;
  } catch (_) {
    throw new ApiError(400, 'invalid_json', '请求内容无效。');
  }
}

function hex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

function fromHex(value) {
  if (typeof value !== 'string' || !/^(?:[a-f0-9]{2})+$/i.test(value)) throw new Error('Invalid stored encoding');
  return Uint8Array.from(value.match(/../g), byte => parseInt(byte, 16));
}

function randomHex(length) {
  return hex(crypto.getRandomValues(new Uint8Array(length)));
}

async function passwordHash(password, salt, iterations) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(salt), iterations,
  }, material, 256);
  return hex(new Uint8Array(bits));
}

function equalHex(left, right) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64url(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid token encoding');
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(padded), character => character.charCodeAt(0));
}

function invalidCredentials(status = 401) {
  return new ApiError(status, 'invalid_credentials', '口令不正确。');
}

function invalidSession() {
  return new ApiError(401, 'invalid_session', '登录已失效，请重新进入。');
}

export class AuthState {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.failures = new Map();
    this.queue = Promise.resolve();
    this.ready = ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get('auth');
      if (saved) {
        if (saved.schema !== 1 || !/^[a-f0-9]{32}$/.test(saved.salt) ||
            !/^[a-f0-9]{64}$/.test(saved.hash) || !/^[a-f0-9]{64}$/.test(saved.signingSecret) ||
            saved.iterations !== PBKDF2_ITERATIONS || !Number.isSafeInteger(saved.passwordVersion) || saved.passwordVersion < 1) {
          throw new Error('Invalid stored auth state');
        }
        this.auth = saved;
        return;
      }
      if (!/^[a-f0-9]{32}$/.test(env.INITIAL_PASSWORD_SALT || '') ||
          !/^[a-f0-9]{64}$/.test(env.INITIAL_PASSWORD_HASH || '')) {
        throw new Error('Initial password configuration missing');
      }
      const initial = {
        schema: 1,
        salt: env.INITIAL_PASSWORD_SALT,
        hash: env.INITIAL_PASSWORD_HASH,
        iterations: PBKDF2_ITERATIONS,
        passwordVersion: 1,
        signingSecret: randomHex(32),
      };
      await ctx.storage.put('auth', initial);
      this.auth = initial;
    });
  }

  fetch(request) {
    if(['/api/market/translate','/api/market/translate-batch','/api/market/module-translate-batch'].includes(new URL(request.url).pathname)){
      const validated=this.queue.then(async()=>{
        await this.ready;const pathname=route(request);
        if(pathname==='/api/market/module-translate-batch'){
          const body=await readJson(request,128*1024);
          if(body.moduleId!=='otto-category-monitor')throw new ApiError(403,'invalid_module','仅允许当前市场模块的翻译请求。');
          const saved=await this.ctx.storage.get('workspace-module-passwords'),entry=saved?.items?.['otto-category-monitor'];
          if(entry&&!await this.verifyModuleToken('otto-category-monitor',body.moduleToken,saved.revision))throw new ApiError(401,'module_password_required','请先使用市场模块口令进入。');
          return body;
        }
        await this.session(request);return readJson(request,128*1024);
      });
      this.queue=validated.then(()=>undefined,()=>undefined);
      return validated.then(async body=>{
        try{return await (new URL(request.url).pathname.endsWith('translate-batch')?translateReviewBatch:translateReview)(body,this.ctx.storage,this.env.AI);}
        catch(error){if(new URL(request.url).pathname==='/api/market/module-translate-batch'&&['translation_quota','translation_unavailable','translation_failed'].includes(error.code))return translateReviewBatchFallback(body,this.ctx.storage);throw error;}
      }).then(data=>jsonResponse(request,data)).catch(error=>errorResponse(request,Number.isInteger(error.status)?new ApiError(error.status,error.code,error.message):error));
    }
    if (new URL(request.url).pathname.startsWith('/api/knowledge')) {
      // Validate in order with password changes, then release the auth queue while AI runs.
      const validated = this.queue.then(async () => {
        await this.ready;
        route(request);
        const access = await this.knowledgeAccess(request);
        if (access.module && request.method === 'POST' && new URL(request.url).pathname !== '/api/knowledge/translate') {
          throw new ApiError(403, 'knowledge_read_only', '公开文档库仅允许阅读、搜索、下载和翻译；资料管理请使用工作台登录。');
        }
        if (!this.env.OTTO_KNOWLEDGE) throw new ApiError(503, 'knowledge_not_configured', '知识库服务尚未配置。');
        return this.env.OTTO_KNOWLEDGE.get(this.env.OTTO_KNOWLEDGE.idFromName('otto-helpdesk'));
      });
      this.queue = validated.then(() => undefined, () => undefined);
      return validated.then(object => object.fetch(request)).catch(error => errorResponse(request, error));
    }
    // Serialize authentication changes, including asynchronous PBKDF2 operations.
    const result = this.queue.then(async () => {
      try {
        await this.ready;
        return await this.handle(request);
      } catch (error) {
        return errorResponse(request, error);
      }
    });
    this.queue = result.then(() => undefined, () => undefined);
    return result;
  }

  pruneFailures(now) {
    for (const [key, entry] of this.failures) {
      if (entry.resetAt <= now) this.failures.delete(key);
    }
    while (this.failures.size >= MAX_RATE_ENTRIES) {
      this.failures.delete(this.failures.keys().next().value);
    }
  }

  rateKey(request) {
    return request.headers.get('CF-Connecting-IP') || 'unknown';
  }

  checkRateLimit(key) {
    const now = Date.now();
    this.pruneFailures(now);
    const entry = this.failures.get(key);
    if (entry?.count >= MAX_FAILURES) {
      throw new ApiError(429, 'too_many_attempts', '尝试次数过多，请稍后再试。', {
        'Retry-After': String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))),
      });
    }
  }

  recordFailure(key) {
    const now = Date.now();
    const entry = this.failures.get(key);
    this.failures.set(key, entry && entry.resetAt > now
      ? { count: entry.count + 1, resetAt: entry.resetAt }
      : { count: 1, resetAt: now + FAILURE_WINDOW_MS });
  }

  alarm() {
    const result = this.queue.then(async () => { await this.ready; await cleanupCards(this.ctx.storage); });
    this.queue = result.catch(() => undefined);
    return result;
  }

  async verifyPassword(password) {
    const computed = await passwordHash(password, this.auth.salt, this.auth.iterations);
    return equalHex(computed, this.auth.hash);
  }

  async signingKey() {
    return crypto.subtle.importKey('raw', fromHex(this.auth.signingSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  }

  async makeToken() {
    const now = Date.now();
    const expiresAt = now + SESSION_MS;
    const body = base64url(encoder.encode(JSON.stringify({
      version: this.auth.passwordVersion,
      issuedAt: now,
      expiresAt,
      nonce: randomHex(16),
    })));
    const signature = await crypto.subtle.sign('HMAC', await this.signingKey(), encoder.encode(body));
    return { token: body + '.' + base64url(new Uint8Array(signature)), expiresAt };
  }

  async makeModuleToken(moduleId, revision, expiresAt = Date.now() + SESSION_MS) {
    const now = Date.now();
    const body = base64url(encoder.encode(JSON.stringify({kind:'module',moduleId,revision,issuedAt:now,expiresAt,nonce:randomHex(16)})));
    const signature = await crypto.subtle.sign('HMAC', await this.signingKey(), encoder.encode(body));
    return body + '.' + base64url(new Uint8Array(signature));
  }

  async verifyModuleToken(moduleId, token, revision) {
    try {
      const parts = String(token).split('.'); if(parts.length!==2)return false;
      const valid = await crypto.subtle.verify('HMAC', await this.signingKey(), decodeBase64url(parts[1]), encoder.encode(parts[0])); if(!valid)return false;
      const data = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(decodeBase64url(parts[0])));
      return data.kind==='module'&&data.moduleId===moduleId&&data.revision===revision&&Number.isSafeInteger(data.expiresAt)&&data.expiresAt>Date.now();
    } catch (_) { return false; }
  }

  async makeModuleShareToken(moduleId, revision, days) {
    const now = Date.now(), expiresAt = now + days * 24 * 60 * 60 * 1000;
    const body = base64url(encoder.encode(JSON.stringify({kind:'module-share',moduleId,revision,issuedAt:now,expiresAt,nonce:randomHex(16)})));
    const signature = await crypto.subtle.sign('HMAC', await this.signingKey(), encoder.encode(body));
    return {token:body + '.' + base64url(new Uint8Array(signature)),expiresAt};
  }

  async verifyModuleShareToken(moduleId, token, revision) {
    try {
      const parts = String(token).split('.'); if(parts.length!==2)return false;
      const valid = await crypto.subtle.verify('HMAC', await this.signingKey(), decodeBase64url(parts[1]), encoder.encode(parts[0])); if(!valid)return false;
      const data = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(decodeBase64url(parts[0])));
      if(data.kind!=='module-share'||data.moduleId!==moduleId||data.revision!==revision||!Number.isSafeInteger(data.expiresAt)||data.expiresAt<=Date.now())return false;
      return data;
    } catch (_) { return false; }
  }

  async knowledgeAccess(request) {
    try {
      await this.session(request);
      return { module: false };
    } catch (_) {
      const authorization = request.headers.get('Authorization') || '';
      const match = /^Bearer ([A-Za-z0-9_.-]+)$/.exec(authorization);
      const saved = await this.ctx.storage.get('workspace-module-passwords');
      if (!match || !await this.verifyModuleToken('otto-knowledge', match[1], saved?.revision || 0)) throw invalidSession();
      return { module: true };
    }
  }

  async session(request) {
    const authorization = request.headers.get('Authorization') || '';
    const match = /^Bearer ([A-Za-z0-9_.-]+)$/.exec(authorization);
    if (!match || match[1].length > 2048) throw invalidSession();
    try {
      const parts = match[1].split('.');
      if (parts.length !== 2) throw new Error();
      const valid = await crypto.subtle.verify('HMAC', await this.signingKey(), decodeBase64url(parts[1]), encoder.encode(parts[0]));
      if (!valid) throw new Error();
      const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(decodeBase64url(parts[0])));
      const now = Date.now();
      if (data.version !== this.auth.passwordVersion || !Number.isSafeInteger(data.issuedAt) ||
          !Number.isSafeInteger(data.expiresAt) || data.expiresAt <= now || data.issuedAt > now + 30000 ||
          data.expiresAt - data.issuedAt !== SESSION_MS) throw new Error();
      return data;
    } catch (_) {
      throw invalidSession();
    }
  }

  async handle(request) {
    const pathname = route(request);
    if (pathname === '/api/otto/operations/access') {
      await this.session(request);
      let value=await this.ctx.storage.get('otto:operations:access');
      if(!value||value.version!==this.auth.passwordVersion||value.expiresAt<Date.now()+60000){
        value={token:'operations_'+randomHex(32),expiresAt:Date.now()+SESSION_MS,version:this.auth.passwordVersion};
        await this.ctx.storage.put('otto:operations:access',value);
      }
      return jsonResponse(request,{token:value.token,expiresAt:value.expiresAt});
    }
    if (pathname === '/api/module-passwords' || pathname === '/api/module-share' || pathname === '/api/module-password/access') {
      return handleModulePasswords(request, this.ctx, {
        readJson:value=>readJson(value, 8192), fail:(status,code,message)=>{throw new ApiError(status,code,message);},
        json:(data,status=200)=>jsonResponse(request,data,status), session:requestValue=>this.session(requestValue),
        makeToken:async(moduleId,revision,expiresAt)=>({token:await this.makeModuleToken(moduleId,revision,expiresAt),expiresAt:expiresAt||Date.now()+SESSION_MS}),
        makeShareToken:(moduleId,revision,days)=>this.makeModuleShareToken(moduleId,revision,days),
        verifyShareToken:(moduleId,value,revision)=>this.verifyModuleShareToken(moduleId,value,revision),
        verifyToken:(moduleId,value,revision)=>this.verifyModuleToken(moduleId,value,revision),
      });
    }
    if (pathname === '/api/otto/operations') {
      const value=await this.ctx.storage.get('otto:operations:access');
      const operationAccess=value&&value.version===this.auth.passwordVersion&&value.expiresAt>Date.now()&&request.headers.get('Authorization')==='Bearer '+value.token;
      if(!operationAccess&&(request.method!=='GET'||!await hasAnalyticsAccess(request,this.ctx.storage)))await this.session(request);
      try {
        return await handleOttoOperations(request,this.ctx,{
          readJson:value=>readJson(value,24*1024),env:this.env,
          json:(data,status=200)=>jsonResponse(request,data,status),
        });
      } catch(error) {
        if (typeof error.code==='string' && Number.isInteger(error.status)) throw new ApiError(error.status,error.code,error.message);
        throw error;
      }
    }
    if (pathname === '/api/otto/analysis') {
      if (!await hasAnalyticsAccess(request,this.ctx.storage)) await this.session(request);
      try {
        return await handleOttoAnalysis(request,this.ctx,{
          readJson:value=>readJson(value,4096),env:this.env,
          json:(data,status=200)=>jsonResponse(request,data,status),
        });
      } catch(error) {
        if (typeof error.code==='string' && Number.isInteger(error.status)) throw new ApiError(error.status,error.code,error.message);
        throw error;
      }
    }
    if (pathname === '/api/otto/operation-logs') {
      if (!await hasAnalyticsAccess(request,this.ctx.storage)) await this.session(request);
      let canWrite=false;
      if (request.method!=='GET'){ try{ await this.session(request); canWrite=true; }catch{ throw invalidSession(); } }
      try {
        return await handleOperationLogs(request,this.ctx,{
          readJson:value=>readJson(value,256*1024),
          json:(data,status=200)=>jsonResponse(request,data,status),
          fail:(status,code,message)=>{throw new ApiError(status,code,message);},
          canWrite,
        });
      } catch(error) {
        if (typeof error.code==='string' && Number.isInteger(error.status)) throw new ApiError(error.status,error.code,error.message);
        throw error;
      }
    }
    if (pathname === '/api/workspace/profile' || pathname === '/api/analytics' || pathname.startsWith('/api/analytics/') || pathname === '/api/otto/status' || pathname === '/api/otto/test' || pathname === '/api/otto/sync' || pathname.startsWith('/api/otto/ads/')) {
      if (!pathname.startsWith('/api/analytics/bridge/')) {
        const pageRoute=['/api/analytics','/api/analytics/data','/api/analytics/export','/api/analytics/sync','/api/analytics/orders','/api/analytics/orders/sync','/api/analytics/orders/export','/api/otto/status','/api/otto/test','/api/otto/sync','/api/otto/ads/campaigns','/api/otto/ads/configuration','/api/otto/ads/campaign-performance','/api/otto/ads/product-performance','/api/otto/ads/report','/api/otto/ads/report-status'].includes(pathname);
        const ottoWrite=pathname==='/api/otto/sync'||pathname==='/api/otto/ads/report';
        if(ottoWrite||!pageRoute||!await hasAnalyticsAccess(request,this.ctx.storage))await this.session(request);
      }
      if (pathname === '/api/otto/status' || pathname === '/api/otto/test' || pathname === '/api/otto/sync' || pathname.startsWith('/api/otto/ads/')) {
        return handleOtto(request, this.ctx, {
          readJson:value=>readJson(value, 64*1024),
          fail:(status,code,message)=>{throw new ApiError(status,code,message);},
          json:(data,status=200)=>jsonResponse(request,data,status),
          env:this.env,
        });
      }
      return handleWorkspaceData(request,this.ctx,{
        readJson:value=>readJson(value,24*1024*1024),env:this.env,
        fail:(status,code,message)=>{throw new ApiError(status,code,message);},
        json:(data,status=200)=>jsonResponse(request,data,status),
      });
    }
    if (pathname === '/api/cards' || pathname.startsWith('/api/cards/')) {
      await this.session(request);
      return handleCards(request, this.ctx, {
        readJson: value => readJson(value, 1.5 * 1024 * 1024),
        fail: (status, code, message) => { throw new ApiError(status, code, message); },
        json: (data, status = 200) => jsonResponse(request, data, status),
      });
    }
    if (pathname === '/api/data/operating-dashboard') {
      await this.session(request);
      return handleDashboardData(request, this.ctx, {
        readJson: value => readJson(value, 20 * 1024 * 1024),
        fail: (status, code, message) => { throw new ApiError(status, code, message); },
        json: (data, status = 200) => jsonResponse(request, data, status),
      });
    }
    if (pathname === '/api/data/price-calculator') {
      await this.session(request);
      return handlePriceData(request, this.ctx, {
        readJson: value => readJson(value, 20 * 1024 * 1024),
        fail: (status, code, message) => { throw new ApiError(status, code, message); },
        json: (data, status = 200) => jsonResponse(request, data, status),
      });
    }
    if (['/api/github/status', '/api/github/connect', '/api/files', '/api/files/rename', '/api/files/upload', '/api/files/delete', '/api/publish-status'].includes(pathname)) {
      await this.session(request);
      const github = new GitHubFiles(this.ctx.storage);
      let result;
      if (pathname === '/api/github/status') result = await github.status();
      else if (pathname === '/api/github/connect') result = await github.connect(await readJson(request));
      else if (pathname === '/api/files') result = await github.files();
      else if (pathname === '/api/files/rename') result = await github.rename(await readJson(request));
      else if (pathname === '/api/files/upload') result = await github.upload(await readJson(request, MAX_UPLOAD_JSON_BYTES));
      else if (pathname === '/api/files/delete') result = await github.delete(await readJson(request));
      else result = await github.publishStatus(new URL(request.url).searchParams.get('sha'));
      return jsonResponse(request, result);
    }
    if (pathname === '/api/session') {
      const session = await this.session(request);
      return jsonResponse(request, { ok: true, expiresAt: session.expiresAt });
    }
    if (pathname === '/api/module-session') {
      const moduleId = new URL(request.url).searchParams.get('moduleId');
      if (!['otto-knowledge', 'builtin-erp-analytics', 'otto-market-analytics', 'otto-operations', 'otto-category-monitor'].includes(moduleId)) throw new ApiError(403, 'invalid_module', '模块标识无效。');
      const saved = await this.ctx.storage.get('workspace-module-passwords');
      const authorization = request.headers.get('Authorization') || '';
      const match = /^Bearer ([A-Za-z0-9_.-]+)$/.exec(authorization);
      if (!match || !await this.verifyModuleToken(moduleId, match[1], saved?.revision || 0)) throw invalidSession();
      if (moduleId === 'builtin-erp-analytics' || moduleId === 'otto-market-analytics') {
        const storageKey = 'erp-analytics:page-access-v1';
        let analyticsToken = await this.ctx.storage.get(storageKey);
        if (!analyticsToken) {
          analyticsToken = 'analytics_' + randomHex(32);
          await this.ctx.storage.put(storageKey, analyticsToken);
        }
        return jsonResponse(request, { ok: true, moduleId, analyticsToken });
      }
      if (moduleId === 'otto-operations') {
        let value = await this.ctx.storage.get('otto:operations:access');
        if (!value || value.version !== this.auth.passwordVersion || value.expiresAt < Date.now() + 60000) {
          value = { token: 'operations_' + randomHex(32), expiresAt: Date.now() + SESSION_MS, version: this.auth.passwordVersion };
          await this.ctx.storage.put('otto:operations:access', value);
        }
        const analyticsKey = 'erp-analytics:page-access-v1';
        let analyticsToken = await this.ctx.storage.get(analyticsKey);
        if (!analyticsToken) {
          analyticsToken = 'analytics_' + randomHex(32);
          await this.ctx.storage.put(analyticsKey, analyticsToken);
        }
        return jsonResponse(request, { ok: true, moduleId, operationsToken: value.token, analyticsToken, expiresAt: value.expiresAt });
      }
      if (moduleId === 'otto-category-monitor') return jsonResponse(request, { ok: true, moduleId, moduleToken: match[1] });
      return jsonResponse(request, { ok: true, moduleId });
    }
    if (pathname === '/api/login') {
      const key = this.rateKey(request);
      this.checkRateLimit(key);
      const body = await readJson(request);
      if (typeof body.password !== 'string' || !body.password || body.password.length > 256) {
        throw new ApiError(400, 'invalid_password', '请输入有效口令。');
      }
      if (!await this.verifyPassword(body.password)) {
        this.recordFailure(key);
        throw invalidCredentials();
      }
      this.failures.delete(key);
      return jsonResponse(request, await this.makeToken());
    }
    if (pathname === '/api/password') {
      await this.session(request);
      const key = this.rateKey(request);
      this.checkRateLimit(key);
      const body = await readJson(request);
      if (typeof body.currentPassword !== 'string' || !body.currentPassword || body.currentPassword.length > 256 ||
          typeof body.newPassword !== 'string') {
        throw new ApiError(400, 'invalid_password', '请输入当前口令与新口令。');
      }
      const length = body.newPassword.length;
      if (length < 8 || length > 64 || !body.newPassword.trim()) {
        throw new ApiError(400, 'invalid_new_password', '新口令须为 8–64 个字符，且不能全为空白。');
      }
      if (!await this.verifyPassword(body.currentPassword)) {
        this.recordFailure(key);
        throw invalidCredentials(403);
      }
      if (body.newPassword === body.currentPassword) {
        throw new ApiError(400, 'password_unchanged', '新口令须与当前口令不同。');
      }
      const salt = randomHex(16);
      const updated = {
        ...this.auth,
        salt,
        hash: await passwordHash(body.newPassword, salt, PBKDF2_ITERATIONS),
        passwordVersion: this.auth.passwordVersion + 1,
        signingSecret: randomHex(32),
      };
      await this.ctx.storage.put('auth', updated);
      this.auth = updated;
      this.failures.clear();
      return jsonResponse(request, { ok: true, requiresLogin: true });
    }
    throw new ApiError(404, 'not_found', '接口不存在。');
  }
}

export default {
  async fetch(request, env) {
    try {
      if (request.method === 'OPTIONS') return preflight(request);
      const pathname = route(request);
      if (pathname === '/api/health') return jsonResponse(request, { ok: true });
      const id = env.AUTH_STATE.idFromName('icemen-global-auth-v1');
      return await env.AUTH_STATE.get(id).fetch(request);
    } catch (error) {
      return errorResponse(request, error);
    }
  },
};
