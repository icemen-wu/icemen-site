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
  function sortProductRows(rows, key = 'id', direction = 'asc', metricsFor = (row) => productMetrics(row)) {
    const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });
    const numeric = ['price', 'reviews', 'rating', 'sales', 'revenue'].includes(key);
    const values = new Map(rows.map((row) => {
      const metrics = ['reviews', 'rating', 'sales', 'revenue'].includes(key) ? metricsFor(row) : null;
      const value = key === 'reviews' ? metrics.count : metrics ? metrics[key]
        : key === 'selling' ? row.analysis?.selling : key === 'brand' ? [row.brand, row.category].filter(Boolean).join(' · ') : row[key];
      return [row, value];
    }));
    return [...rows].sort((a, b) => {
      const av = values.get(a), bv = values.get(b);
      const missing = (v) => v == null || v === '' || (numeric && !Number.isFinite(Number(v)));
      if (missing(av) !== missing(bv)) return missing(av) ? 1 : -1;
      const order = missing(av) ? 0 : numeric ? Number(av) - Number(bv) : collator.compare(String(av), String(bv));
      return order * (direction === 'desc' ? -1 : 1) || collator.compare(String(a.id), String(b.id));
    });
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

  /* ---- Multi-condition review scope ---- */
  function hasText(review) { return Boolean(String(review.body || '').trim() || String(review.title || '').trim()); }
  function starBucket(stars) { const value = Number(stars); return value <= 2 ? 'low' : value === 3 ? 'mid' : value >= 4 ? 'high' : ''; }
  function reviewMatches(review, scope = {}) {
    if (scope.from && (!review.date || review.date < scope.from)) return false;
    if (scope.to && (!review.date || review.date > scope.to)) return false;
    if (scope.stars) {
      if (scope.stars === 'text') { if (!hasText(review)) return false; }
      else if (scope.stars !== starBucket(review.stars)) return false;
    }
    if (scope.body === 'text' && !hasText(review)) return false;
    if (scope.body === 'rating' && hasText(review)) return false;
    if (scope.cities && scope.cities.length && !scope.cities.includes(String(review.city || '').trim() || '未提供')) return false;
    if (scope.tags && scope.tags.length) {
      const tags = review.reviewTags || [];
      if (scope.tagMode === 'all' ? !scope.tags.every((tag) => tags.includes(tag)) : !scope.tags.some((tag) => tags.includes(tag))) return false;
    }
    return true;
  }
  function scopeActive(scope = {}) {
    return Boolean(scope.from || scope.to || scope.stars || scope.body || (scope.tags && scope.tags.length) || (scope.cities && scope.cities.length));
  }
  function collectScoped(rows, scope = {}) {
    const unique = new Map();
    rows.forEach((row) => (row.reviewSamples || []).forEach((review) => {
      if (!reviewMatches(review, scope)) return;
      const key = review.id || JSON.stringify([review.date, review.stars, review.author, review.city, review.title, review.body]);
      if (!unique.has(key)) unique.set(key, { ...review, row });
    }));
    return [...unique.values()];
  }
  function scopedMetrics(row, scope = {}) {
    if (!scopeActive(scope)) {
      return { count: row.reviewCount, rating: row.rating, sales: row.estimatedSales, revenue: row.salesAmount, scoped: false, bodies: null };
    }
    const reviews = collectScoped([row], scope);
    const stars = reviews.map((review) => Number(review.stars)).filter((value) => value >= 1 && value <= 5);
    const count = reviews.length;
    return {
      count,
      rating: stars.length ? stars.reduce((sum, value) => sum + value, 0) / stars.length : null,
      sales: count * 20,
      revenue: row.price != null && Number.isFinite(Number(row.price)) ? count * 20 * Number(row.price) : null,
      scoped: true,
      bodies: reviews.filter(hasText).length
    };
  }
  function aggregateByKey(reviews, unit = 'month', keyOf = (review) => review.row.id, scope = {}) {
    const groups = new Map();
    const collect = (review) => {
      if (!reviewMatches(review, { from: scope.from, to: scope.to })) return null;
      if (!review.date) return null;
      const key = keyOf(review);
      if (key == null) return null;
      const period = periodKey(review.date, unit);
      if (!groups.has(key)) groups.set(key, new Map());
      const bucket = groups.get(key);
      const item = bucket.get(period) || { period, reviews: 0, sales: 0, revenue: 0 };
      item.reviews++; item.sales += 20;
      if (review.row.price != null && Number.isFinite(Number(review.row.price))) item.revenue += 20 * Number(review.row.price);
      bucket.set(period, item);
      return period;
    };
    const periods = new Set();
    reviews.forEach((review) => { const period = collect(review); if (period) periods.add(period); });
    if (!periods.size) return { periods: [], series: new Map() };
    const sorted = [...periods].sort();
    const cursor = new Date(sorted[0] + 'T00:00:00Z');
    const end = sorted[sorted.length - 1];
    const timeline = [];
    while (cursor.toISOString().slice(0, 10) <= end) {
      timeline.push(cursor.toISOString().slice(0, 10));
      if (unit === 'year') cursor.setUTCFullYear(cursor.getUTCFullYear() + 1);
      else if (unit === 'month') cursor.setUTCMonth(cursor.getUTCMonth() + 1);
      else cursor.setUTCDate(cursor.getUTCDate() + (unit === 'week' ? 7 : 1));
    }
    const series = new Map();
    groups.forEach((bucket, key) => {
      series.set(key, timeline.map((period) => bucket.get(period) || { period, reviews: 0, sales: 0, revenue: 0 }));
    });
    return { periods: timeline, series };
  }
  function cityStats(reviews) {
    const groups = new Map();
    reviews.forEach((review) => {
      const city = String(review.city || '').trim() || '未提供';
      const item = groups.get(city) || { city, count: 0, bodies: 0, low: 0, stars: 0, rated: 0, sales: 0 };
      item.count++; item.sales += 20;
      if (hasText(review)) item.bodies++;
      const stars = Number(review.stars);
      if (stars >= 1 && stars <= 5) { item.stars += stars; item.rated++; }
      if (stars >= 1 && stars <= 2) item.low++;
      groups.set(city, item);
    });
    return [...groups.values()]
      .map((item) => ({ ...item, avg: item.rated ? item.stars / item.rated : null }))
      .sort((a, b) => b.count - a.count || a.city.localeCompare(b.city, 'de'));
  }
  function starCounts(reviews) {
    const counts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, unknown: 0 };
    reviews.forEach((review) => {
      const stars = Number(review.stars);
      if (stars >= 1 && stars <= 5) counts[stars]++; else counts.unknown++;
    });
    return counts;
  }
  function tagStats(rows, reviews) {
    const selling = new Map(), reviewTags = new Map();
    rows.forEach((row) => sellingTags(row).forEach((tag) => selling.set(tag, (selling.get(tag) || 0) + 1)));
    reviews.forEach((review) => commentTags(review).forEach((tag) => reviewTags.set(tag, (reviewTags.get(tag) || 0) + 1)));
    const brandCount = (tag, sellingTag) => new Set(rows.filter((row) => sellingTag ? sellingTags(row).includes(tag) : (row.reviewSamples || []).some((review) => commentTags(review).includes(tag))).map((row) => row.brand).filter(Boolean)).size;
    const medianPrice = (tag, sellingTag) => {
      const prices = rows.filter((row) => sellingTag ? sellingTags(row).includes(tag) : (row.reviewSamples || []).some((review) => commentTags(review).includes(tag))).map((row) => Number(row.price)).filter(Number.isFinite).sort((a, b) => a - b);
      return prices.length ? prices[Math.floor((prices.length - 1) / 2)] : null;
    };
    return {
      selling: [...selling].map(([tag, count]) => ({ tag, count, type: 'selling', brands: brandCount(tag, true), median: medianPrice(tag, true), reviews: null })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh')),
      review: [...reviewTags].map(([tag, count]) => ({ tag, count, type: 'review', brands: brandCount(tag, false), median: medianPrice(tag, false), reviews: count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh'))
    };
  }
  const api = { collectReviews, matchesProductTag, productMetrics, tooltipPosition, periodKey, aggregate, sellingTags, commentTags, countCommentTags, productReviewSource, sortProductRows,
    hasText, starBucket, reviewMatches, scopeActive, collectScoped, scopedMetrics, aggregateByKey, cityStats, starCounts, tagStats };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ZhioAnalytics = api;
})(typeof window === 'undefined' ? globalThis : window);
