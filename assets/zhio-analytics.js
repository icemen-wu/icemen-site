(function (root) {
  'use strict';
  function matchesProductTag(row, tag, from = '', to = '') {
    if (!tag) return true;
    if (tag.scope === 'selling') return sellingTags(row).includes(tag.value);
    return tag.scope === 'review'
      ? (row.reviewSamples || []).some((review) => (review.reviewTags || []).includes(tag.value) && (!from || (review.date && review.date >= from)) && (!to || (review.date && review.date <= to)))
      : [...(row.linkTags || []), ...(row.reviewTags || [])].includes(tag.value);
  }
  function collectReviews(rows, from = '', to = '', tag = '') {
    const unique = new Map();
    rows.forEach((row) => (row.reviewSamples || []).forEach((review) => {
      if ((from && (!review.date || review.date < from)) || (to && (!review.date || review.date > to))) return;
      if (tag && !(review.reviewTags || []).includes(tag)) return;
      const key = review.id || JSON.stringify([review.date, review.stars, review.author, review.city, review.title, review.body, review.seller]);
      if (!unique.has(key)) unique.set(key, { ...review, row });
    }));
    return [...unique.values()];
  }
  function sellingTags(row) {
    const raw = row.analysis?.rawFeatures;
    return [...new Set((Array.isArray(raw) && raw.length ? raw : String(row.analysis?.selling || '').split(/[；;]/)).map((tag) => String(tag).trim()).filter(Boolean))];
  }
  function commentTags(review) {
    return (review.body || '').trim() || (review.title || '').trim()
      ? [...new Set((review.reviewTags || []).filter((tag) => tag !== '仅评分无正文'))]
      : ['仅评分无正文'];
  }
  function countCommentTags(reviews) {
    const counts = new Map();
    reviews.forEach((review) => commentTags(review).forEach((tag) => counts.set(tag, (counts.get(tag) || 0) + 1)));
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'));
  }
  function productReviewSource(row, scope = 'all', from = '', to = '', tag = '') {
    return scope === 'filtered' ? collectReviews([row], from, to, tag) : collectReviews([row]);
  }
  function periodKey(date, unit) {
    if (unit === 'year') return date.slice(0, 4) + '-01-01';
    if (unit === 'month') return date.slice(0, 7) + '-01';
    if (unit === 'week') {
      const d = new Date(date + 'T00:00:00Z');
      d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
      return d.toISOString().slice(0, 10);
    }
    return date;
  }
  function productMetrics(row, from = '', to = '', tag = '') {
    const scoped = Boolean(from || to || tag);
    if (!scoped) return { count: row.reviewCount, rating: row.rating, sales: row.estimatedSales, revenue: row.salesAmount, scoped };
    const reviews = collectReviews([row], from, to, tag);
    const stars = reviews.map((review) => Number(review.stars)).filter((value) => value >= 1 && value <= 5);
    const count = reviews.length, sales = count * 20;
    return { count, rating: stars.length ? stars.reduce((sum, value) => sum + value, 0) / stars.length : null, sales, revenue: row.price != null && Number.isFinite(Number(row.price)) ? sales * Number(row.price) : null, scoped };
  }
  function aggregate(reviews, unit = 'day', from = '', to = '') {
    const groups = new Map();
    reviews.forEach((review) => {
      if (!review.date || (from && review.date < from) || (to && review.date > to)) return;
      const key = periodKey(review.date, unit);
      const item = groups.get(key) || { date: key, reviews: 0, sales: 0, revenue: 0, unpriced: 0 };
      item.reviews++; item.sales += 20;
      if (review.row.price != null && Number.isFinite(Number(review.row.price))) item.revenue += Number(review.row.price) * 20;
      else item.unpriced++;
      groups.set(key, item);
    });
    if (!groups.size) return [];
    const keys = [...groups.keys()].sort();
    const cursor = new Date(periodKey(from || keys[0], unit) + 'T00:00:00Z');
    const end = periodKey(to || keys[keys.length - 1], unit);
    const list = [];
    while (cursor.toISOString().slice(0, 10) <= end) {
      const key = cursor.toISOString().slice(0, 10);
      list.push(groups.get(key) || { date: key, reviews: 0, sales: 0, revenue: 0, unpriced: 0 });
      if (unit === 'year') cursor.setUTCFullYear(cursor.getUTCFullYear() + 1);
      else if (unit === 'month') cursor.setUTCMonth(cursor.getUTCMonth() + 1);
      else cursor.setUTCDate(cursor.getUTCDate() + (unit === 'week' ? 7 : 1));
    }
    return list;
  }
  function tooltipPosition(x, y, width, height, viewportWidth, viewportHeight) {
    const gap = 16, edge = 8;
    const left = x + gap + width <= viewportWidth - edge ? x + gap : x - width - gap;
    const top = y + gap + height <= viewportHeight - edge ? y + gap : y - height - gap;
    return { left: Math.max(edge, Math.min(left, viewportWidth - width - edge)), top: Math.max(edge, Math.min(top, viewportHeight - height - edge)) };
  }
  const api = { collectReviews, matchesProductTag, productMetrics, tooltipPosition, periodKey, aggregate, sellingTags, commentTags, countCommentTags, productReviewSource };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ZhioAnalytics = api;
})(typeof window === 'undefined' ? globalThis : window);
