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
});
