const test = require('node:test');
const assert = require('node:assert/strict');
const { collectReviews, aggregate, periodKey, matchesProductTag, productMetrics, tooltipPosition, sellingTags, countCommentTags, productReviewSource, sortProductRows, reviewTopics, commentTags, tagKind, displayTag, aspectTopic } = require('../assets/zhio-analytics.js');

test('date filtering applies to individual reviews, including shared offer samples', () => {
  const shared = { date: '2026-12-21', stars: 5, author: 'A', body: 'Good', city: 'Berlin' };
  const rows = [{ price: 10, reviewSamples: [{ ...shared, date: '2026-12-20' }, shared] }, { price: 11, reviewSamples: [shared] }];
  const reviews = collectReviews(rows, '2026-12-21', '2026-12-21');
  assert.equal(reviews.length, 1);
  assert.deepEqual(aggregate(reviews), [{ date: '2026-12-21', reviews: 1, sales: 20, revenue: 200, unpriced: 0 }]);
});

test('day gaps are filled and a single day remains a valid point', () => {
  const reviews = [{ date: '2026-12-01', row: { price: 15 } }, { date: '2026-12-03', row: { price: null } }];
  const list = aggregate(reviews, 'day', '2026-12-01', '2026-12-03');
  assert.equal(list.length, 3);
  assert.equal(list[1].reviews, 0);
  assert.equal(list[2].unpriced, 1);
  assert.equal(aggregate(reviews, 'day', '2026-12-01', '2026-12-01').length, 1);
  assert.deepEqual(aggregate(reviews, 'day', '2026-12-04', '2026-12-01'), []);
});

test('calendar week, month and year rollovers aggregate without truncating periods', () => {
  assert.equal(periodKey('2027-01-03', 'week'), '2026-12-28');
  const reviews = [{ date: '2026-12-31', row: { price: 10 } }, { date: '2027-01-01', row: { price: 20 } }];
  assert.equal(aggregate(reviews, 'week').length, 1);
  assert.equal(aggregate(reviews, 'week')[0].revenue, 600);
  assert.equal(aggregate(reviews, 'month').length, 2);
  assert.equal(aggregate(reviews, 'year').length, 2);
});

test('product and comment tag scopes intersect dates without losing shared product reviews', () => {
  const shared = { date: '2026-12-21', body: 'Stable', reviewTags: ['质量/做工'] };
  const rows = [
    { id: 'A', linkTags: ['有评论正文'], reviewTags: ['评论量高'], reviewSamples: [shared, { date: '2026-12-20', body: 'Assembly', reviewTags: ['组装/安装'] }] },
    { id: 'B', reviewSamples: [shared] }
  ];
  assert.equal(matchesProductTag(rows[0], { scope: 'link', value: '评论量高' }), true);
  assert.equal(matchesProductTag(rows[1], { scope: 'link', value: '评论量高' }), false);
  assert.equal(matchesProductTag(rows[1], { scope: 'review', value: '质量/做工' }), true);
  assert.equal(matchesProductTag(rows[0], { scope: 'review', value: '组装/安装' }, '2026-12-21'), false);
  assert.equal(collectReviews(rows, '', '', '质量/做工').length, 1);
  assert.equal(collectReviews(rows, '2026-12-22', '', '质量/做工').length, 0);
  const selected = collectReviews(rows.filter((row) => row.id === 'B'), '', '', '质量/做工');
  assert.equal(selected.length, 1);
  assert.equal(selected[0].row.id, 'B');
});

test('tooltip tracks both cursor axes and flips inside viewport edges', () => {
  assert.deepEqual(tooltipPosition(100, 100, 225, 140, 1000, 700), { left: 116, top: 116 });
  assert.deepEqual(tooltipPosition(200, 200, 225, 140, 1000, 700), { left: 216, top: 216 });
  assert.deepEqual(tooltipPosition(990, 690, 225, 140, 1000, 700), { left: 749, top: 534 });
  const mobile = tooltipPosition(300, 650, 225, 140, 320, 680);
  assert.ok(mobile.left >= 8 && mobile.left + 225 <= 312);
  assert.ok(mobile.top >= 8 && mobile.top + 140 <= 672);
});

test('product columns switch from public totals to the same date and tag selection', () => {
  const row = { price: 12.5, reviewCount: 358, rating: 4.5, estimatedSales: 7160, salesAmount: 89500,
    reviewSamples: [{ id: '1', date: '2026-12-20', stars: 5, reviewTags: ['质量/做工'] }, { id: '2', date: '2026-12-21', stars: 3, reviewTags: ['质量/做工'] }, { id: '3', date: '2026-12-21', stars: 1, reviewTags: ['尺寸/空间'] }] };
  assert.equal(productMetrics(row).count, 358);
  assert.deepEqual(productMetrics(row, '2026-12-21', '2026-12-21'), { count: 2, rating: 2, sales: 40, revenue: 500, scoped: true });
  assert.deepEqual(productMetrics(row, '2026-12-21', '', '质量/做工'), { count: 1, rating: 3, sales: 20, revenue: 250, scoped: true });
  assert.deepEqual(productMetrics(row, '2026-12-22'), { count: 0, rating: null, sales: 0, revenue: 0, scoped: true });
  assert.equal(collectReviews([row]).length, 3, 'single product all-comments source remains independent of global selection');
});

test('filtered product comments preserve date and tag while all comments ignore both', () => {
  const row = { id: 'A', reviewSamples: [
    { id: 'old', date: '2020-01-01', stars: 5, title: 'Old', reviewTags: ['质量/做工'] },
    { id: 'new', date: '2026-12-04', stars: 5, body: 'New', reviewTags: ['质量/做工'] },
    { id: 'rating', date: '2026-12-04', stars: 4, reviewTags: ['仅评分无正文'] }
  ] };
  assert.equal(productReviewSource(row, 'all', '2026-12-04', '2026-12-04', '质量/做工').length, 3);
  assert.deepEqual(productReviewSource(row, 'filtered', '2026-12-04', '2026-12-04', '质量/做工').map((r) => r.id), ['new']);
  assert.equal(productReviewSource(row, 'filtered', '2026-12-04', '2026-12-04').length, 2);
  assert.equal(productReviewSource(row, 'filtered', '2027-01-01').length, 0);
});

test('comment counts follow the selected dates and stay separate from product selling points', () => {
  const row = { analysis: { rawFeatures: ['滚轮移动', '伸缩/扩展', '滚轮移动'] }, reviewSamples: [
    { id: 'old', date: '2020-01-01', body: 'Montage war einfach', reviewTags: ['组装/安装'] },
    { id: 'new', date: '2026-12-04', title: 'Stable', reviewTags: ['质量/做工'] },
    { id: 'rating', date: '2026-12-04', stars: 4, reviewTags: ['质量/做工'] }
  ] };
  assert.deepEqual(sellingTags(row), ['滚轮移动', '伸缩/扩展']);
  const tags = new Map(countCommentTags(collectReviews([row], '2026-12-04', '2026-12-04')));
  assert.equal(tags.get('只评分无评论'), 1);
  assert.equal(tags.get('未归类主题'), 1);
  assert.equal(tags.has('组装/安装'), false);
  assert.equal(matchesProductTag(row, { scope: 'selling', value: '滚轮移动' }), true);
  assert.equal(matchesProductTag(row, { scope: 'selling', value: '质量/做工' }), false);
});

test('review tags follow the category-monitor topic rules on German text', () => {
  const positive = { id: 'p1', stars: 5, title: 'Sehr stabil', body: 'Der Schrank ist in 10 Minuten aufgebaut, sehr stabil und bietet viel Stauraum.' };
  const hits = reviewTopics(positive).map((item) => item.topic);
  assert.ok(hits.includes('稳定性与承重'));
  assert.ok(hits.includes('安装与说明'));
  assert.ok(hits.includes('收纳与容量'));
  assert.ok(!hits.includes('物流与包装'));
  assert.equal(reviewTopics(positive).find((item) => item.topic === '稳定性与承重').negative, false);

  const negative = { id: 'n1', stars: 2, body: 'Leider ist die Platte verzogen und es gibt Kratzer, die Montage war ein Albtraum.' };
  const bad = reviewTopics(negative);
  const quality = bad.find((item) => item.topic === '质量与耐用');
  assert.ok(quality);
  assert.equal(quality.negative, true);

  const softNegative = { id: 'n2', stars: 5, body: 'Alles gut, keine Kratzer und nichts wackelt.' };
  const soft = reviewTopics(softNegative);
  assert.ok(!soft.some((item) => item.negative), 'negated flaws must not count as negative');

  const ratingOnly = { id: 'r1', stars: 4 };
  assert.deepEqual(commentTags(ratingOnly), ['只评分无评论']);
  assert.deepEqual(commentTags(positive), ['好评·稳固不晃', '好评·安装省事', '好评·收纳能装']);
  assert.deepEqual(commentTags(negative).filter((tag) => tag.startsWith('中差评·')), commentTags(negative), 'low-star reviews must carry 中差评 labels');
  assert.ok(commentTags(negative).some((tag) => /^中差评·(漆面划痕|板材变形开裂|安装)/.test(tag)), 'negative labels must name the concrete defect');
  assert.equal(tagKind('中差评·质量与耐用'), 'neg');
  assert.equal(tagKind('好评·稳定性与承重'), 'pos');
  assert.equal(tagKind('只评分无评论'), 'score');
  assert.equal(displayTag('中差评·质量与耐用'), '质量与耐用');
  assert.equal(displayTag('只评分无评论'), '只评分无评论');
  assert.equal(aspectTopic('中差评·漆面划痕'), '质量与耐用');
  assert.equal(aspectTopic('好评·收纳能装'), '收纳与容量');
  assert.equal(aspectTopic('中差评·质量与耐用'), '质量与耐用');
});

test('product sorting uses scoped numeric values across all rows and leaves missing values last', () => {
  const rows = [
    { id: 'ZO10', title: '商品10', price: 0, reviewCount: 100, reviewSamples: [{ id: 'a', date: '2026-12-04', stars: 1 }] },
    { id: 'ZO2', title: '商品2', price: 9, reviewCount: 10, reviewSamples: [{ id: 'b', date: '2026-12-04', stars: 5 }, { id: 'c', date: '2026-12-04', stars: 4 }] },
    { id: 'ZO3', title: '商品3', price: null, reviewCount: null, reviewSamples: [] }
  ];
  const ids = (list) => list.map((row) => row.id);
  assert.deepEqual(ids(sortProductRows(rows, 'price', 'asc')), ['ZO10', 'ZO2', 'ZO3']);
  assert.deepEqual(ids(sortProductRows(rows, 'price', 'desc')), ['ZO2', 'ZO10', 'ZO3']);
  assert.deepEqual(ids(sortProductRows(rows, 'reviews', 'desc')), ['ZO10', 'ZO2', 'ZO3']);
  const scoped = (row) => productMetrics(row, '2026-12-04', '2026-12-04');
  assert.deepEqual(ids(sortProductRows(rows, 'reviews', 'desc', scoped)), ['ZO2', 'ZO10', 'ZO3']);
  assert.deepEqual(ids(sortProductRows(rows, 'rating', 'asc', scoped)), ['ZO10', 'ZO2', 'ZO3']);
  assert.deepEqual(ids(sortProductRows(rows, 'revenue', 'desc', scoped)), ['ZO2', 'ZO10', 'ZO3']);
  assert.deepEqual(ids(sortProductRows(rows, 'title', 'asc')), ['ZO2', 'ZO3', 'ZO10']);
  assert.deepEqual(ids(rows), ['ZO10', 'ZO2', 'ZO3'], 'display sorting does not mutate the source order');
});
