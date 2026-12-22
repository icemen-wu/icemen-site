const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

test('full review merge retains records beyond page one and isolates direct product identities', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zhio-review-build-'));
  try {
    const full = path.join(root, 'full'), fallback = path.join(root, 'fallback');
    fs.mkdirSync(full); fs.mkdirSync(fallback);
    const items = Array.from({ length: 61 }, (_, i) => ({ id: `review-${i}`, date: '2026-12-21', stars: 5, title: 'Sehr stabil', body: '' }));
    const data = { productId: 'A', collectionProductId: 'shared', identityEvidence: { verified: true }, publicCount: 61, paginationComplete: true, coverage: 'complete', items };
    fs.writeFileSync(path.join(full, 'A.json'), JSON.stringify(data));
    fs.writeFileSync(path.join(fallback, 'A.json'), JSON.stringify({ ...data, coverage: 'partial', items: items.slice(0, 30) }));
    fs.writeFileSync(path.join(full, 'shared.json'), JSON.stringify({ ...data, productId: 'shared', publicCount: 0, items: [] }));
    fs.writeFileSync(path.join(full, 'missing.json'), JSON.stringify({ productId: 'missing', items: [], publicCount: 0, errors: ['HTTP 404'] }));
    fs.writeFileSync(path.join(full, 'unverified.json'), JSON.stringify({ ...data, productId: 'unverified', identityEvidence: { verified: false } }));
    const out = path.join(root, 'out.json');
    execFileSync(process.execPath, [path.join(__dirname, 'build-zhio-review-merge.cjs'), full, out, `--fallback=${fallback}`]);
    const result = JSON.parse(fs.readFileSync(out, 'utf8'));
    assert.equal(result.A.reviewSamples.length, 61);
    assert.equal(result.A.reviewCoverage.status, 'complete');
    assert.equal(result.A.reviewSamples[60].id, 'review-60');
    assert.ok(!result.A.reviewSamples[0].reviewTags.includes('仅评分无正文'), 'title-only reviews contain text');
    assert.equal(result.SHARED.reviewSamples.length, 0, 'direct identity wins over another target alias');
    assert.ok(result.SHARED.linkTags.includes('暂无公开评论'));
    assert.equal(result.MISSING.publicCount, null, 'unavailable pages do not become zero reviews');
    assert.equal(result.MISSING.reviewCoverage.status, 'unavailable');
    assert.equal(result.MISSING.reviewCoverage.reason, '源站评论页返回 404');
    assert.ok(result.MISSING.linkTags.includes('评论暂未获取'));
    assert.equal(result.UNVERIFIED, undefined, 'unverified comment content is never published');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
