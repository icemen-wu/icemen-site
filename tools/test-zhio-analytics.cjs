const test = require('node:test');
const assert = require('node:assert/strict');
const { collectReviews, aggregate, periodKey } = require('../assets/zhio-analytics.js');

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
