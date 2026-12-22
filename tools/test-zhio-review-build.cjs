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
    const out = path.join(root, 'out.json');
    execFileSync(process.execPath, [path.join(__dirname, 'build-zhio-review-merge.cjs'), full, out, `--fallback=${fallback}`]);
    const result = JSON.parse(fs.readFileSync(out, 'utf8'));
    assert.equal(result.A.reviewSamples.length, 61);
    assert.equal(result.A.reviewCoverage.status, 'complete');
    assert.equal(result.A.reviewSamples[60].id, 'review-60');
    assert.ok(!result.A.reviewSamples[0].reviewTags.includes('仅评分无正文'), 'title-only reviews contain text');
    assert.equal(result.SHARED.reviewSamples.length, 0, 'direct identity wins over another target alias');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
