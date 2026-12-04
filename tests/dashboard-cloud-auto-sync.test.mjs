import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { setImmediate } from 'node:timers';

// Run the actual dashboard adapter with isolated storage, network and timers.
// These scenarios never read or publish a production document.
const repo = new URL('../', import.meta.url);
const adapter = await fs.readFile(new URL('assets/dashboard-cloud-sync.js', repo), 'utf8');
const exported = adapter.replace(/  startupCheck = initialize\(\)\.catch\(error => \{ message\(error.message, 'error'\); refreshButtons\(\); \}\);\s*\}\)\(\);\s*$/, `
  globalThis.review = {
    initialize, fingerprint, acceptCloud, loadCloud, saveCloud, pollCloud,
    autoSyncTick, refreshConnection, markDirty, makeInterface,
    setBackup(fn) { writeBackup = fn; },
    setState(v) {
      if ('dirty' in v) dirty = v.dirty;
      if ('generation' in v) generation = v.generation;
      if ('revision' in v) revision = v.revision;
      if ('remoteRevision' in v) remoteRevision = v.remoteRevision;
      if ('apiBase' in v) apiBase = v.apiBase;
      if ('initialized' in v) initialized = v.initialized;
      if ('baseline' in v) baseline = v.baseline;
      if ('needsFullLoad' in v) needsFullLoad = v.needsFullLoad;
      if ('saveBusy' in v) saveBusy = v.saveBusy;
      if ('loadBusy' in v) loadBusy = v.loadBusy;
      if ('pollBusy' in v) pollBusy = v.pollBusy;
      if ('autoSyncBusy' in v) autoSyncBusy = v.autoSyncBusy;
      if ('startupCheck' in v) startupCheck = v.startupCheck;
    },
    get state() { return { dirty, generation, revision, remoteRevision, baseline,
      pendingRequest, saveBusy, loadBusy, pollBusy, autoSyncBusy, needsFullLoad, retryTimer }; },
    get message() { return ui?.status.textContent; },
    get saveButton() { return ui?.save; },
    get loginDialog() { return ui?.loginDialog; }
  };
})();`);
assert.notEqual(exported, adapter, 'The test hook must replace only the startup call');

class Storage {
  values = new Map();
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}
class Node {
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase(); this.dataset = {}; this.children = [];
    this.listeners = {}; this.textContent = ''; this.value = '';
  }
  append(...nodes) { this.children.push(...nodes); }
  setAttribute(key, value) { this[key] = value; }
  addEventListener(key, fn) { this.listeners[key] = fn; }
  replaceChildren(...nodes) { this.children = nodes; }
  focus() {}
  showModal() { this.open = true; }
  close() { this.open = false; }
}
const sessionKey = 'icemen.navigation.access';
const metadataKey = 'icemen.operating-dashboard-cloud.v1';
const plain = value => JSON.parse(JSON.stringify(value));
const fixture = (count = 25, sourceName = '预算明细.xlsx') => ({
  schemaVersion: 1, sourceName,
  rows: Array.from({ length: count }, (_, i) => ({
    '月份': '2027' + String(i % 12 + 1).padStart(2, '0'),
    '月销量': i + 1, '月销售额(CNY)': (i + 1) * 123.45,
    '赛盒利润': i % 2 ? -10 : 30, '平台': i % 2 ? 'Amazon' : 'OTTO',
    '型号': '型号' + i, '自定义字段': i % 3 ? null : true
  }))
});
const response = (body, status = 200) => ({
  ok: status >= 200 && status < 300, status, json: async () => structuredClone(body)
});
const cloud = (document, revision = 7) => ({
  exists: true, revision, updatedAt: '2026-12-04T01:00:00.000Z', document
});
function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}
async function until(fn) {
  for (let i = 0; i < 200; i++) {
    if (fn()) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  throw Error('Asynchronous boundary was not reached');
}
function harness({ stored = false, document: initial = fixture(), metadata } = {}) {
  const ids = new Map(), events = {}, listeners = new Set(), timers = new Map(), intervals = [];
  const backups = [];
  let current = structuredClone(initial), applies = 0, importing = false;
  const get = id => { if (!ids.has(id)) ids.set(id, new Node()); return ids.get(id); };
  get('dashboardSaveBtn').textContent = '保存并发布';
  const header = new Node('header');
  const document = {
    visibilityState: 'visible', head: new Node('head'), body: new Node('body'),
    getElementById: get, createElement: tag => new Node(tag),
    querySelector: () => header, addEventListener: (key, fn) => { events[key] = fn; }
  };
  const bridge = {
    capture: () => structuredClone(current), hasStoredData: () => stored,
    isImporting: () => importing, subscribe: fn => listeners.add(fn),
    apply(value) { current = structuredClone(value); applies++; listeners.forEach(fn => fn()); return true; }
  };
  const context = vm.createContext({
    console, structuredClone, TextEncoder, TextDecoder, URL, Uint8Array, Date, Math,
    crypto: webcrypto, document, AbortController, localStorage: new Storage(),
    sessionStorage: new Storage(),
    setTimeout(fn, delay) { const id = {}; timers.set(id, { fn, delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
    setInterval(fn, delay) { intervals.push({ fn, delay }); return intervals.length; },
    confirm: () => true, location: { hostname: '127.0.0.1', protocol: 'http:' },
    fetch: async () => { throw Error('Unmocked network request'); }, IcemenOperatingDashboard: bridge
  });
  context.window = context;
  context.addEventListener = (key, fn) => { events[key] = fn; };
  context.sessionStorage.setItem(sessionKey, JSON.stringify({ token: 'fixture-session', until: Date.now() + 3600000 }));
  if (metadata) context.localStorage.setItem(metadataKey, JSON.stringify(metadata));
  vm.runInContext(exported, context);
  const review = context.review;
  review.makeInterface();
  review.setState({ apiBase: 'https://sync.fixture', initialized: true, needsFullLoad: false });
  review.setBackup(async value => { backups.push(plain(value)); });
  return {
    context, review, events, ids, get, intervals, backups, document,
    current: () => plain(current), get applies() { return applies; },
    setDoc(value) { current = structuredClone(value); review.markDirty(); },
    setImporting(value) { importing = value; },
    runRetry() {
      const id = review.state.retryTimer;
      assert(id, 'A retry must be scheduled');
      const timer = timers.get(id); timers.delete(id); timer.fn();
    }
  };
}
let passed = 0;
async function test(name, run) { await run(); passed++; console.log('PASS ' + name); }

await test('Opening backs up a dirty local document and loads the latest cloud contents without confirmation', async () => {
  const before = fixture(25, '未保存的本机数据.xlsx'), latest = fixture(7, '其他电脑最新版.xlsx');
  const h = harness({ stored: true, document: before, metadata: { revision: 3, dirty: true, baseline: 'older-baseline' } });
  h.context.confirm = () => { throw Error('Opening must not require confirmation'); };
  const calls = [];
  h.context.fetch = async (url, options) => {
    calls.push({ url, method: options?.method });
    return response(cloud(latest));
  };
  await h.review.initialize();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'GET');
  assert.deepEqual(h.backups, [before]);
  assert.deepEqual(h.current(), latest);
  assert.equal(h.review.state.revision, 7);
  assert.equal(h.review.state.dirty, false);
  assert.match(h.review.message, /未保存修改已备份/);
});

await test('Opening refreshes the full cloud document even when persisted revision is unchanged', async () => {
  const previous = fixture(4), modified = fixture(8), latest = fixture(5, '云端同版本.xlsx');
  const sample = harness();
  const baseline = await sample.review.fingerprint(previous);
  const h = harness({ stored: true, document: modified, metadata: { revision: 7, dirty: false, baseline } });
  h.context.fetch = async () => response(cloud(latest, 7));
  await h.review.initialize();
  assert.deepEqual(h.backups, [modified]);
  assert.deepEqual(h.current(), latest);
  assert.equal(h.review.state.dirty, false);
});

await test('One sixty-second timer checks for changes and automatically publishes the full data', async () => {
  const h = harness({ document: fixture(2184) });
  h.context.fetch = async () => response(cloud(h.current()));
  await h.review.initialize();
  assert.equal(h.intervals.length, 1);
  assert.equal(h.intervals[0].delay, 60000);
  h.setDoc(fixture(2184, '更新预算.xlsx'));
  const calls = [], posts = [];
  h.context.fetch = async (url, options) => {
    calls.push(options.method);
    if (options.method === 'POST') {
      posts.push(JSON.parse(options.body)); return response({ ok: true, revision: 8 });
    }
    assert(url.endsWith('?metadata=1'));
    return response({ exists: true, revision: 7 });
  };
  h.intervals[0].fn();
  await until(() => h.review.state.revision === 8 && !h.review.state.autoSyncBusy);
  assert.deepEqual(calls, ['GET', 'POST']);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].baseRevision, 7);
  assert.equal(posts[0].document.rows.length, 2184);
  assert.equal(posts[0].document.rows[2183]['型号'], '型号2183');
  assert.equal(posts[0].document.rows[0]['自定义字段'], true);
  assert.equal(h.review.state.dirty, false);
});

await test('A clean minute only checks metadata and does not publish again', async () => {
  const h = harness(); h.review.setState({ revision: 7, remoteRevision: 7, dirty: false });
  const calls = [];
  h.context.fetch = async (url, options) => { calls.push(options.method); return response({ exists: true, revision: 7 }); };
  await h.review.autoSyncTick(); await h.review.saveCloud({ automatic: true });
  assert.deepEqual(calls, ['GET']);
  assert.equal(h.review.state.dirty, false);
});

await test('A dirty marker with unchanged contents clears without creating a cloud revision', async () => {
  const h = harness();
  h.review.setState({ revision: 7, remoteRevision: 7, baseline: await h.review.fingerprint(h.current()) });
  h.review.markDirty();
  let posts = 0;
  h.context.fetch = async (url, options) => {
    if (options.method === 'POST') posts++;
    return response({ exists: true, revision: 7 });
  };
  await h.review.autoSyncTick();
  assert.equal(posts, 0); assert.equal(h.review.state.dirty, false);
});

await test('The minute check backs up dirty local data before loading a newer remote revision', async () => {
  const before = fixture(9), latest = fixture(3, '其他电脑更新.xlsx');
  const h = harness({ document: before }); h.review.setState({ revision: 7, remoteRevision: 7, dirty: true });
  const calls = [];
  h.context.fetch = async (url, options) => {
    calls.push(options.method);
    return response(url.endsWith('?metadata=1') ? { exists: true, revision: 8 } : cloud(latest, 8));
  };
  await h.review.autoSyncTick();
  assert.deepEqual(calls, ['GET', 'GET']);
  assert.deepEqual(h.backups, [before]); assert.deepEqual(h.current(), latest);
  assert.equal(h.review.state.revision, 8); assert.equal(h.review.state.dirty, false);
});

await test('A failed metadata check prevents automatic publication and preserves the dirty document', async () => {
  const h = harness(); h.review.setState({ revision: 7, remoteRevision: 7, dirty: true });
  const before = h.current(), methods = [];
  h.context.fetch = async (url, options) => { methods.push(options.method); throw Error('offline'); };
  await h.review.autoSyncTick();
  assert.deepEqual(methods, ['GET']); assert.deepEqual(h.current(), before);
  assert.equal(h.review.state.dirty, true); assert.equal(h.review.state.revision, 7);
  assert.equal(h.review.state.autoSyncBusy, false);
});

await test('Invalid or stale metadata cannot authorize an automatic upload', async () => {
  for (const metadata of [
    {}, { exists: true }, { exists: true, revision: 0 }, { exists: true, revision: 6 },
    { exists: false, revision: 7 }, { exists: 'true', revision: 7 }
  ]) {
    const h = harness(); h.review.setState({ revision: 7, remoteRevision: 7, dirty: true });
    const methods = [];
    h.context.fetch = async (url, options) => { methods.push(options.method); return response(metadata); };
    await h.review.autoSyncTick();
    assert.deepEqual(methods, ['GET'], JSON.stringify(metadata));
    assert.equal(h.review.state.dirty, true);
  }
});

await test('Missing initial cloud load is resolved before an automatic upload is considered', async () => {
  const h = harness(), latest = fixture(6, '启动云端.xlsx');
  h.review.setState({ revision: 3, remoteRevision: 3, dirty: true, needsFullLoad: true });
  const methods = [];
  h.context.fetch = async (url, options) => { methods.push(options.method); return response(cloud(latest, 8)); };
  await h.review.saveCloud({ automatic: true });
  assert.deepEqual(methods, ['GET']); assert.equal(h.backups.length, 1);
  assert.deepEqual(h.current(), latest); assert.equal(h.review.state.dirty, false);
});

await test('Busy saves, loads, metadata checks and imports prevent automatic network operations', async () => {
  for (const state of [{ saveBusy: true }, { loadBusy: true }, { pollBusy: true }, { importing: true }, { logout: true }]) {
    const h = harness(); h.review.setState({ dirty: true, revision: 7, remoteRevision: 7, ...state });
    if (state.importing) h.setImporting(true);
    if (state.logout) h.context.sessionStorage.removeItem(sessionKey);
    let requests = 0;
    h.context.fetch = async () => { requests++; throw Error('Network operation must be skipped'); };
    await h.review.autoSyncTick(); await h.review.saveCloud({ automatic: true });
    assert.equal(requests, 0, JSON.stringify(state));
    assert.equal(h.review.loginDialog.open, undefined, 'Automatic synchronization cannot open a login dialog');
    assert.equal(h.review.state.dirty, true);
  }
});

await test('Overlapping automatic ticks cannot duplicate metadata checks or publication', async () => {
  const h = harness(); h.review.setState({ revision: 7, remoteRevision: 7, dirty: true });
  const checking = deferred(), resume = deferred(); let checks = 0, posts = 0;
  h.context.fetch = async (url, options) => {
    if (options.method === 'POST') { posts++; return response({ ok: true, revision: 8 }); }
    checks++; checking.resolve(); return resume.promise;
  };
  const first = h.review.autoSyncTick(); await checking.promise;
  await h.review.autoSyncTick();
  assert.equal(checks, 1); assert.equal(h.review.state.autoSyncBusy, true);
  resume.resolve(response({ exists: true, revision: 7 })); await first;
  assert.equal(checks, 1); assert.equal(posts, 1);
  assert.equal(h.review.state.autoSyncBusy, false); assert.equal(h.review.state.dirty, false);
});

await test('An Excel import that starts during metadata checking defers publication', async () => {
  const h = harness(); h.review.setState({ revision: 7, remoteRevision: 7, dirty: true });
  const checking = deferred(), resume = deferred(); let posts = 0;
  h.context.fetch = async (url, options) => {
    if (options.method === 'POST') { posts++; return response({ ok: true, revision: 8 }); }
    checking.resolve(); return resume.promise;
  };
  const tick = h.review.autoSyncTick(); await checking.promise;
  h.setImporting(true); resume.resolve(response({ exists: true, revision: 7 })); await tick;
  assert.equal(posts, 0); assert.equal(h.review.state.dirty, true);
});

await test('Data imported during a POST remains dirty for the next minute', async () => {
  const h = harness(); h.review.setState({ revision: 7, remoteRevision: 7, dirty: true });
  const uploading = deferred(), resume = deferred(); let sent;
  h.context.fetch = async (url, options) => {
    sent = JSON.parse(options.body); uploading.resolve(); return resume.promise;
  };
  const saving = h.review.saveCloud({ automatic: true }); await uploading.promise;
  const newer = fixture(42, '上传期间新导入.xlsx'); h.setDoc(newer);
  resume.resolve(response({ ok: true, revision: 8 })); await saving;
  assert.equal(sent.document.rows.length, 25); assert.deepEqual(h.current(), newer);
  assert.equal(h.review.state.revision, 8); assert.equal(h.review.state.dirty, true);
});

await test('An uncertain committed save replays exactly before checking metadata, retaining newer edits', async () => {
  const h = harness(); h.review.setState({ revision: 7, remoteRevision: 7, dirty: true });
  const original = h.current(), originalFingerprint = await h.review.fingerprint(original);
  const calls = [], posts = []; let loseResponse = true;
  h.context.fetch = async (url, options) => {
    calls.push(options.method);
    if (options.method !== 'POST') return response({ exists: true, revision: 8 });
    posts.push(JSON.parse(options.body));
    if (loseResponse) throw Error('Server committed; response was lost');
    return response({ ok: true, revision: posts.length === 2 ? 8 : 9 });
  };
  await h.review.saveCloud();
  assert.equal(posts.length, 1); assert.equal(h.review.state.revision, 7);
  assert.equal(h.review.state.pendingRequest.requestId, posts[0].requestId);
  const newer = fixture(36, '丢失响应之后新修改.xlsx'); h.setDoc(newer);
  calls.length = 0; loseResponse = false;
  await h.review.autoSyncTick();
  assert.deepEqual(calls, ['POST'], 'Replay must precede metadata that might report our unacknowledged commit');
  assert.deepEqual(posts[1], posts[0]); assert.deepEqual(posts[1].document, original);
  assert.equal(h.review.state.revision, 8); assert.equal(h.review.state.baseline, originalFingerprint);
  assert.equal(h.review.state.pendingRequest, null); assert.equal(h.review.state.dirty, true);
  assert.deepEqual(h.current(), newer);
  calls.length = 0; await h.review.autoSyncTick();
  assert.deepEqual(calls, ['GET', 'POST']); assert.equal(posts.length, 3);
  assert.equal(posts[2].baseRevision, 8); assert.notEqual(posts[2].requestId, posts[0].requestId);
  assert.deepEqual(posts[2].document, newer);
  assert.equal(h.review.state.revision, 9); assert.equal(h.review.state.dirty, false);
});

await test('A real revision conflict backs up local contents and loads cloud without replaying the rejected POST', async () => {
  const before = fixture(25), latest = fixture(4, '竞争保存的云端.xlsx'), h = harness({ document: before });
  h.review.setState({ revision: 7, remoteRevision: 7, dirty: true });
  const methods = [];
  h.context.fetch = async (url, options) => {
    methods.push(options.method);
    if (options.method === 'POST') return response({ error: 'revision_conflict' }, 409);
    return response(cloud(latest, 8));
  };
  await h.review.saveCloud({ automatic: true });
  assert.deepEqual(methods, ['POST', 'GET']); assert.deepEqual(h.backups, [before]);
  assert.deepEqual(h.current(), latest); assert.equal(h.review.state.pendingRequest, null);
  assert.equal(h.review.state.revision, 8); assert.equal(h.review.state.dirty, false);
});

await test('Cloud replacement cannot overwrite an Excel import made while the cloud request was pending', async () => {
  const h = harness(), requested = deferred(), resume = deferred();
  h.context.fetch = async () => { requested.resolve(); return resume.promise; };
  const loading = h.review.loadCloud(true); await requested.promise;
  const newer = fixture(31, '读取云端时导入.xlsx'); h.setDoc(newer);
  resume.resolve(response(cloud(fixture(5), 8)));
  assert.equal(await loading, false); assert.deepEqual(h.current(), newer);
  assert.equal(h.applies, 0); assert.equal(h.review.state.dirty, true);
});

await test('Cloud replacement stops when local data changes during its backup', async () => {
  const h = harness(), backingUp = deferred(), resume = deferred();
  h.review.setBackup(async () => { backingUp.resolve(); await resume.promise; });
  const loading = h.review.acceptCloud(cloud(fixture(5), 8), true, 0); await backingUp.promise;
  const newer = fixture(33, '备份时新导入.xlsx'); h.setDoc(newer); resume.resolve();
  assert.equal(await loading, false); assert.deepEqual(h.current(), newer); assert.equal(h.applies, 0);
});

await test('Manual save remains wired and can immediately publish even a clean document', async () => {
  const h = harness(); h.review.setState({ revision: 7, remoteRevision: 7, dirty: false });
  let sent;
  h.context.fetch = async (url, options) => { sent = JSON.parse(options.body); return response({ ok: true, revision: 8 }); };
  assert.equal(h.review.saveButton, h.get('dashboardSaveBtn'));
  assert.match(h.review.saveButton.textContent, /保存并发布/);
  h.review.saveButton.listeners.click();
  await until(() => h.review.state.revision === 8 && !h.review.state.saveBusy);
  assert.equal(sent.baseRevision, 7); assert.deepEqual(sent.document, h.current());
  assert.equal(h.review.state.dirty, false);
});

await test('Local file mode keeps local data without starting a cloud timer', async () => {
  const h = harness(); const before = h.current();
  h.context.location.protocol = 'file:';
  h.review.setState({ apiBase: '', initialized: false }); let requests = 0;
  h.context.fetch = async () => { requests++; throw Error('Local file must not access cloud'); };
  await h.review.initialize(); await h.review.autoSyncTick();
  assert.equal(requests, 0); assert.equal(h.intervals.length, 0); assert.deepEqual(h.current(), before);
});

await test('The published inline adapter matches the tested source', async () => {
  const html = await fs.readFile(new URL('欧亚2027经营驾驶舱-类似版.html', repo), 'utf8');
  const inline = Array.from(html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g), match => match[1])
    .find(script => script.includes('__icemenDashboardCloudSyncInstalled'));
  assert(inline, 'The cockpit must keep its inline cloud adapter');
  assert.equal(inline.trim(), adapter.trim(), 'Deploy the same adapter that passed these tests');
});

console.log('Completed ' + passed + ' dashboard automatic cloud synchronization scenarios.');
