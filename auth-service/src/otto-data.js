const PREFIX = 'otto-market:';
const TOKEN_KEY = PREFIX + 'access-token';
const META_KEY = PREFIX + 'meta';
const BASE_URL = 'https://api.otto.market';
const DEFAULT_SCOPE = 'advertising-services orders products';
const MAX_BODY_BYTES = 64 * 1024;
const ADS_CONFIG_KEY = PREFIX + 'ads-config';
const ADS_CONFIG_TTL = 30 * 60 * 1000;
const CPC_PREFIX = 'otto-analysis:v1:cpc:';
const centsOf = value => { const n = Number(value?.amount ?? value); return Number.isFinite(n) ? n / 100 : null; };

// 通用分页拉取：nextCursor 或 _links.next.href 两种分页方式都兼容。
async function paginatedOtto(env, storage, base, arrayKey, scope) {
  const items = [];
  let next = base, seen = new Set(), pages = 0;
  while (next) {
    if (seen.has(next) || pages >= 60) break;
    seen.add(next);
    const pg = await ottoFetch(env, storage, next, {}, scope);
    for (const it of pg[arrayKey] || []) items.push(it);
    pages++;
    if (pg.nextCursor) {
      const u = new URL(next, BASE_URL); u.searchParams.set('cursor', pg.nextCursor); next = u.pathname + u.search;
    } else if (pg._links?.next?.href) {
      const t = new URL(pg._links.next.href, BASE_URL);
      if (t.origin !== BASE_URL) break;
      next = t.pathname + t.search;
    } else next = null;
  }
  return items;
}

async function fetchOtto(path, options) {
  let target=new URL(path,BASE_URL),init={...options,redirect:'manual'};
  for(let i=0;i<4;i++){
    const response=await fetch(target.href,init);
    if(![301,302,303,307,308].includes(response.status))return response;
    const href=response.headers.get('Location');if(!href)throw new Error('invalid_redirect');
    const next=new URL(href,target);
    if(next.origin!==BASE_URL||next.username||next.password)throw new Error('invalid_redirect');
    if(response.status===303){init={...init,method:'GET',body:undefined};}
    target=next;
  }
  throw new Error('too_many_redirects');
}

class OttoError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value + 'T00:00:00Z'));
}

function dateRange(value) {
  const now = new Date();
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
  const fallbackTo = end.toISOString().slice(0, 10);
  const fallbackFrom = new Date(end.getTime() - 6 * 86400000).toISOString().slice(0, 10);
  const from = value?.from || fallbackFrom;
  const to = value?.to || fallbackTo;
  if (!validDate(from) || !validDate(to) || from > to || (Date.parse(to) - Date.parse(from)) / 86400000 > 89) {
    throw new OttoError(400, 'invalid_range', '日期范围必须有效，且不超过 90 天。');
  }
  return { from, to };
}

function jsonHeaders() {
  return { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
}

function safeJson(value) {
  if (value && typeof value === 'object') return value;
  return { value: value ?? null };
}

async function readResponse(response) {
  const text = await response.text();
  if (text.length > 8*1024*1024) throw new OttoError(502, 'otto_response_too_large', 'OTTO 返回内容过大。');
  try { return text ? JSON.parse(text) : null; } catch (_) { return { raw: text.slice(0, 2000) }; }
}

function oauthErrorHint(result) {
  const code = typeof result?.error === 'string' ? result.error : '';
  const description = typeof result?.error_description === 'string' ? result.error_description : '';
  const clean = value => value.replace(/[^a-zA-Z0-9_. -]/g, '').slice(0, 100).trim();
  return clean([code, description].filter(Boolean).join(': '));
}

function apiErrorHint(result) {
  const first = Array.isArray(result?.errors) ? result.errors[0] : null;
  const value = result?.error || result?.title || result?.message || first?.code || first?.title || first?.message || '';
  return String(value).replace(/[^a-zA-Z0-9_. -]/g, '').slice(0, 100).trim();
}

async function accessToken(env, storage, requiredScope) {
  if (!env.OTTO_CLIENT_ID || !env.OTTO_CLIENT_SECRET) {
    throw new OttoError(503, 'otto_credentials_missing', 'OTTO Live 应用尚未配置完整。');
  }
  const tokenKey = requiredScope ? TOKEN_KEY + ':' + requiredScope : TOKEN_KEY;
  const cached = await storage.get(tokenKey);
  if (cached?.accessToken && Number.isSafeInteger(cached.expiresAt) && cached.expiresAt > Date.now() + 60000) {
    return cached.accessToken;
  }
  const requestedScope = requiredScope || env.OTTO_SCOPES || DEFAULT_SCOPE;
  const scopes = requiredScope || env.OTTO_SCOPES ? [requestedScope] : [requestedScope, 'advertising-services', 'orders', 'products'];
  let lastHint = '';
  for (const scope of scopes) {
    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: env.OTTO_CLIENT_ID,
      client_secret: env.OTTO_CLIENT_SECRET,
      scope,
    });
    let response;
    try {
      response = await fetchOtto('/v1/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body, signal: AbortSignal.timeout(20000),
      });
    } catch (error) {
      const kind = ['TimeoutError','AbortError','TypeError'].includes(error.name) ? error.name : 'network';
      throw new OttoError(502, 'otto_unreachable', `无法连接 OTTO 授权服务（${kind}）。`);
    }
    const result = await readResponse(response);
    if (response.ok && typeof result?.access_token === 'string') {
      const expiresIn = Number(result.expires_in);
      const expiresAt = Date.now() + (Number.isFinite(expiresIn) && expiresIn > 60 ? expiresIn * 1000 : 1800 * 1000);
      const granted = typeof result.scope === 'string' ? result.scope : scope;
      if (requiredScope && !granted.split(/\s+/).includes(requiredScope)) throw new OttoError(403, 'otto_scope_denied', `OTTO 未授予 ${requiredScope} 权限。`);
      await storage.put(tokenKey, { accessToken: result.access_token, expiresAt, scope: granted });
      await remember(storage, { scope, lastError: null });
      return result.access_token;
    }
    lastHint = oauthErrorHint(result);
    if (requiredScope && /invalid_scope/i.test(lastHint)) throw new OttoError(403, 'otto_scope_denied', `请在 OPC Live 应用开通 ${requiredScope} 权限。`);
    if (requiredScope || env.OTTO_SCOPES || !/invalid_scope/i.test(lastHint)) break;
  }
  const suffix = lastHint ? `（OTTO 返回：${lastHint}）` : '';
  throw new OttoError(502, 'otto_auth_failed', `OTTO 授权失败，请检查 Live 应用权限和凭据${suffix}。`);
}

export async function checkOttoScope(env,storage,scope){await accessToken(env,storage,scope);return true;}

export async function ottoFetch(env, storage, path, options = {}, requiredScope, asText = false) {
  if (!path.startsWith('/v') || path.startsWith('//')) throw new OttoError(400, 'invalid_api_path', '接口路径无效。');
  const token = await accessToken(env, storage, requiredScope);
  const headers = new Headers(options.headers || {});
  headers.set('Authorization', 'Bearer ' + token);
  // Some OTTO endpoints negotiate HAL JSON and reject application/json.
  headers.set('Accept', headers.get('Accept') || '*/*');
  headers.set('X-Request-Timestamp', new Date().toISOString());
  let response;
  try {
    response = await fetchOtto(path, { ...options, headers, signal: AbortSignal.timeout(25000) });
  } catch (_) {
    throw new OttoError(502, 'otto_unreachable', '无法连接 OTTO API。');
  }
  if (response.status === 401) {
    await storage.delete(TOKEN_KEY);
    if (requiredScope) await storage.delete(TOKEN_KEY + ':' + requiredScope);
    throw new OttoError(502, 'otto_token_expired', 'OTTO 访问令牌已失效，请稍后重试。');
  }
  if (response.ok && asText) {
    const chunks = [], reader = response.body.getReader(); let size = 0;
    while (true) { const {done,value} = await reader.read(); if(done) break; size += value.length; if(size > 30*1024*1024){await reader.cancel();throw new OttoError(502,'otto_response_too_large','报表超过 30 MiB，请缩小日期范围。');} chunks.push(value); }
    const bytes = new Uint8Array(size); let at=0; for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length;} return new TextDecoder().decode(bytes);
  }
  const result = await readResponse(response);
  if (!response.ok) {
    if (response.status === 429) throw new OttoError(429, 'otto_rate_limited', 'OTTO API 当前限流，请稍后再试。');
    if (response.status === 403) {
      await storage.delete(TOKEN_KEY);
      if (requiredScope) await storage.delete(TOKEN_KEY + ':' + requiredScope);
      throw new OttoError(403, 'otto_scope_denied', `当前 OTTO 应用没有 ${requiredScope || '此接口'} 所需权限。`);
    }
    const hint = apiErrorHint(result);
    throw new OttoError(502, 'otto_api_error', `OTTO API 返回 HTTP ${response.status}${hint ? `：${hint}` : ''}。`);
  }
  return result;
}

function query(params) {
  const result = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') result.set(key, value);
  return result.toString();
}

function reportPath(type) {
  if (!['campaign', 'product', 'keyword'].includes(type)) throw new OttoError(400, 'invalid_report_type', '不支持的 OTTO 报表类型。');
  return '/v1/spa-reporting/' + type + '-performance';
}

async function meta(storage) {
  const value = await storage.get(META_KEY);
  return value || { configuredAt: null, lastSuccessAt: null, lastError: null, scope: null };
}

async function remember(storage, update) {
  const current = await meta(storage);
  await storage.put(META_KEY, { ...current, ...update });
}

function publicStatus(env, value) {
  return {
    configured: Boolean(env.OTTO_CLIENT_ID && env.OTTO_CLIENT_SECRET),
    environment: 'production',
    storeCount: 1,
    source: 'OTTO Market API',
    ...value,
  };
}

export async function handleOtto(request, ctx, { readJson, fail, json, env }) {
  const storage = ctx.storage;
  const url = new URL(request.url);
  const path = url.pathname;
  if (path === '/api/otto/status') {
    const value = await meta(storage);
    return json(publicStatus(env, value));
  }
  if (path === '/api/otto/test') {
    try {
      await storage.delete(TOKEN_KEY);
      await accessToken(env, storage);
      const updated = { lastSuccessAt: new Date().toISOString(), lastError: null, scope: env.OTTO_SCOPES || DEFAULT_SCOPE };
      await remember(storage, updated);
      return json(publicStatus(env, updated));
    } catch (error) {
      await remember(storage, { lastError: error.code || 'otto_error' });
      throw error;
    }
  }
  if (path === '/api/otto/ads/campaigns') {
    const params = query({
      limit: url.searchParams.get('limit') || undefined,
      page: url.searchParams.get('page') || undefined,
      status: url.searchParams.get('status') || undefined,
    });
    const basePath = '/v1/sponsored-product-ads/campaigns';
    let next = basePath + (params ? '?' + params : '');
    const campaigns = [], seen = new Set(), ids = new Set();
    let pages = 0;
    while (next) {
      if (seen.has(next) || pages >= 100) throw new OttoError(502, 'otto_pagination_incomplete', '广告活动分页未完成，请稍后重试。');
      seen.add(next);
      const page = await ottoFetch(env, storage, next);
      if (!Array.isArray(page?.campaigns)) throw new OttoError(502, 'otto_invalid_campaigns', 'OTTO 广告活动返回格式不符，未作为空数据处理。');
      for (const campaign of page.campaigns) {
        if (!campaign.campaignId || ids.has(campaign.campaignId)) throw new OttoError(502, 'otto_pagination_incomplete', '广告活动列表重复或缺少标识，请重新读取。');
        ids.add(campaign.campaignId); campaigns.push(campaign);
      }
      pages++;
      const href = page._links?.next?.href;
      if (href) {
        const target = new URL(href, BASE_URL);
        if (target.origin !== BASE_URL || target.pathname !== basePath || target.username || target.password) throw new OttoError(502, 'otto_invalid_next', 'OTTO 分页链接无效。');
        next = target.pathname + target.search;
      } else if (page.nextCursor) {
        next = basePath + '?' + query({limit: url.searchParams.get('limit') || '50', cursor: page.nextCursor});
      } else next = null;
    }
    const result = {campaigns, total: campaigns.length, pages, complete: true};
    await remember(storage, { lastSuccessAt: new Date().toISOString(), lastError: null, scope: env.OTTO_SCOPES || DEFAULT_SCOPE });
    return json({ source: 'OTTO Market API', data: safeJson(result) });
  }
  if (path === '/api/otto/ads/configuration') {
    const cached = await storage.get(ADS_CONFIG_KEY);
    if (cached?.data && Number.isFinite(cached.savedAt) && Date.now() - cached.savedAt < ADS_CONFIG_TTL) {
      return json({ source: 'OTTO Market API', data: { ...cached.data, cached: true, updatedAt: new Date(cached.savedAt).toISOString() } });
    }
    const scope = 'advertising-services';
    let campaignItems = [];
    try {
      campaignItems = await paginatedOtto(env, storage, '/v1/sponsored-product-ads/campaigns?limit=100', 'campaigns', scope);
    } catch (error) { throw error; }
    const targets = [], keywords = [], errors = [], cpcKeys = new Set();
    for (const c of campaignItems) {
      let campaignTargets = [];
      try {
        campaignTargets = await paginatedOtto(env, storage, '/v1/sponsored-product-ads/campaigns/' + encodeURIComponent(c.campaignId) + '/targets?limit=100', 'targets', scope);
      } catch (error) { errors.push({ campaignId: c.campaignId, stage: 'targets', message: String(error?.message || error) }); continue; }
      for (const t of campaignTargets) {
        targets.push({ campaignId: c.campaignId, targetId: t.targetId, sku: t.sku || '', bid: centsOf(t.bid) });
        if (t.sku) cpcKeys.add(t.sku);
        let targetKeywords = [];
        try {
          targetKeywords = await paginatedOtto(env, storage, '/v1/sponsored-product-ads/campaigns/' + encodeURIComponent(c.campaignId) + '/targets/' + encodeURIComponent(t.targetId) + '/keywords?limit=100', 'keywords', scope);
        } catch (error) { errors.push({ campaignId: c.campaignId, targetId: t.targetId, stage: 'keywords', message: String(error?.message || error) }); continue; }
        for (const k of targetKeywords) {
          keywords.push({ campaignId: c.campaignId, targetId: t.targetId, keywordId: k.keywordId, keyword: k.keyword || '', matchType: k.matchType || '', keywordType: k.keywordType || '', bid: centsOf(k.bid) });
        }
      }
    }
    const cpc = {};
    for (const sku of cpcKeys) {
      const cc = await storage.get(CPC_PREFIX + sku);
      if (cc?.row?.status === 'ok') cpc[sku] = { lowerBound: cc.row.lowerBound, recommendation: cc.row.recommendation, upperBound: cc.row.upperBound };
    }
    const data = {
      campaigns: campaignItems.map(c => ({ campaignId: c.campaignId, name: c.name, status: c.status, startDate: c.startDate, endDate: c.endDate, budget: centsOf(c.budget), budgetType: c.budgetType, pacing: c.pacing, campaignType: c.campaignType })),
      targets, keywords, cpc, errors,
      updatedAt: new Date().toISOString(),
      basis: 'target/keyword bid 与活动预算原始为整数欧分，已 ÷100 换算为 EUR；CPC 建议取自 SKU 出价建议缓存，活动与关键词层级官方不提供建议出价。',
    };
    await storage.put(ADS_CONFIG_KEY, { data, savedAt: Date.now() });
    await remember(storage, { lastSuccessAt: new Date().toISOString(), lastError: null, scope: env.OTTO_SCOPES || DEFAULT_SCOPE });
    return json({ source: 'OTTO Market API', data });
  }
  if (path === '/api/otto/ads/campaign-performance' || path === '/api/otto/ads/product-performance') {
    const range = dateRange(Object.fromEntries(url.searchParams));
    const params = { fromDate: range.from, toDate: range.to };
    if (path.endsWith('campaign-performance')) params.campaignId = url.searchParams.get('campaignId') || undefined;
    else { params.campaignId = url.searchParams.get('campaignId') || undefined; params.sku = url.searchParams.get('sku') || undefined; }
    const apiPath = path.endsWith('campaign-performance') ? '/v1/spa-reporting/campaign-performance' : '/v1/spa-reporting/product-performance';
    const result = await ottoFetch(env, storage, apiPath + '?' + query(params));
    await remember(storage, { lastSuccessAt: new Date().toISOString(), lastError: null, scope: env.OTTO_SCOPES || DEFAULT_SCOPE });
    return json({ source: 'OTTO Market API', range, data: safeJson(result) });
  }
  if (path === '/api/otto/ads/report') {
    const body = await readJson(request, MAX_BODY_BYTES);
    const type = body?.type;
    const range = dateRange(body);
    if (!body?.configuration || typeof body.configuration !== 'object') fail(400, 'invalid_report', '请提供 OTTO 报表配置。');
    const result = await ottoFetch(env, storage, reportPath(type), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: String(body.name || 'ICEMEN OTTO Report').slice(0, 120), fromDate: range.from, toDate: range.to, configuration: body.configuration }),
    });
    await remember(storage, { lastSuccessAt: new Date().toISOString(), lastError: null, scope: env.OTTO_SCOPES || DEFAULT_SCOPE });
    return json({ source: 'OTTO Market API', range, data: safeJson(result) }, 202);
  }
  if (path === '/api/otto/ads/report-status') {
    const type = url.searchParams.get('type');
    const reportId = url.searchParams.get('reportId');
    if (!reportId || reportId.length > 200) fail(400, 'invalid_report_id', '报表编号无效。');
    const result = await ottoFetch(env, storage, reportPath(type) + '/status?reportId=' + encodeURIComponent(reportId));
    return json({ source: 'OTTO Market API', data: safeJson(result) });
  }
  if (path === '/api/otto/sync') {
    const body = request.method === 'POST' ? await readJson(request, MAX_BODY_BYTES) : Object.fromEntries(url.searchParams);
    const range = dateRange(body);
    const result = { range, status: 'ready', message: 'OTTO 接口已配置；请使用广告活动或报表配置开始同步。', source: 'OTTO Market API' };
    await remember(storage, { lastSuccessAt: new Date().toISOString(), lastError: null, scope: env.OTTO_SCOPES || DEFAULT_SCOPE });
    return json(result);
  }
  fail(404, 'not_found', 'OTTO 接口不存在。');
}

export function isOttoError(error) { return error instanceof OttoError; }
