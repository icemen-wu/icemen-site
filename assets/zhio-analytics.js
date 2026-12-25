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
  /* ---- 评论标签：与「4. 类目监测」同款规则 ----
     1) 有标题/正文的评论：按德语原文命中主题，一条评论可同时带多个标签
     2) 只有星级没有文字：单列「只评分无评论」
     3) 每个主题再判一次负面表述（用于标签明细里的差评占比与痛点词） */
  const REVIEW_TOPICS = [
    ['质量与耐用', /qualit(?:ä|ae)t|verarbeit|defekt|kaputt|haltbar|rost\w*|bruch|gerissen|reißt|ausgebrochen|verzogen|verbogen|zerkratzt|kratzer|schief|krumm/i],
    ['材质与做工', /material|holz\w*|metall|kunststoff|stoff\w*|leder|samt|velour|beschichtung|massiv|mdf|spanplatte|edelstahl|verchromt|pulverbeschichtet/i],
    ['安装与说明', /montage|aufbau|anleitung|zusammenbau|zusammengebaut|aufgebaut|anschrauben|schraub\w*|werkzeug|aufbauzeit|minuten/i],
    ['尺寸与空间', /abmess|\bmaß|\bmaße|breite|länge|laenge|höhe|hoehe|tiefe|\bcm\b|passgenau|passt|platzangebot/i],
    ['外观与设计', /aussehen|aussieht|optik|farbe|farb\w*|design|schön|schick|stil|modern|holzoptik|elegant/i],
    ['价格与性价比', /preis|günstig|guenstig|teuer|geld|preis[- ]?leistung|wertig|billig/i],
    ['物流与包装', /liefer|versand|verpack|transport|paket|dhl|hermes|zustell|spedition|beschädigt angekommen/i],
    ['收纳与容量', /stauraum|fächer|faecher|schublad|regal\w*|kapazität|kapazitaet|verstau|aufbewahr|geräumig|viel platz/i],
    ['稳定性与承重', /stabil|standfest|belastbar|tragkraft|traglast|belastung|kippt|wackelt|schwankt|hält bombe|hält was/i],
    ['清洁与维护', /reinigen|reinigung|pflege|abwisch|abwaschbar|waschbar|fleck\w*|staub\w*|sauber/i],
    ['功能与使用', /funktion|funktioniert|benutz|nutz\w*|praktisch|handhab|einfach zu|komfort|bequem|alltag/i],
    ['售后与客服', /service|kundendienst|reklam|retour|rücksend|ruecksend|garantie|ersatz|kontakt|antwort/i],
    ['气味与材质安全', /geruch|riecht|gestank|chemisch|schadstoff|giftig|ausdünst/i]
  ];
  const NEGATIVE_PATTERN = /\b(?:schlecht\w*|defekt|kaputt|enttäusch\w*|problem\w*|mangel\w*|mängel|macken|fehler\w*|fehlproduktion\w*|zu teuer|leider|bricht|gerissen|rost\w*|kratzer\w*|zerkratzt|verschrammt|verzogen|verbogen|eingedellt|dell\w*|abgeplatzt|verzerrt|falsch\w*|wackel\w*|quietsch\w*|knarr\w*|klemmt|fehlt|fehlende|stinkt|riecht (?:stark|unangenehm|chemisch)|fleck\w*|unzufrieden|unding|schadhaft|schief|hohl\w*|instabil)\b|\bnicht\s+(?:gut|schön|schick|stabil|zufrieden|empfehlenswert|empfehlen|in Ordnung|ok)\b/i;
  const POSITIVE_PATTERN = /\b(?:gut|sehr gut|super|toll|perfekt|schön|zufrieden|empfehl\w*|stabil|robust|praktisch|einfach|prima|top|klasse)\b/i;
  const DEFECT_TOKEN = 'wackel\\w*|quietsch\\w*|knarr\\w*|klemmt|rost\\w*|kratzer\\w*|zerkratzt|defekt|kaputt|problem\\w*|mängel|mangel\\w*|macken|fehler|bricht|gerissen|verzogen|verbogen|fleck\\w*|stinkt';
  const NEGATION_TOKEN = 'nicht|nichts|kein(?:e|en|er|es|em)?|ohne';
  function stripNegations(text) {
    return text
      .replace(/(?:kein(?:e|en|er|es)?|ohne)\s+(?:Problem\w*|Macken|Mängel|Fehler|Kratzer)/gi, ' ')
      .replace(/problemlos/gi, ' ')
      .replace(/nicht\s+(?:nur|schlecht)/gi, ' ')
      .replace(new RegExp(`(?:${DEFECT_TOKEN})[^.!?;]{0,24}?(?:${NEGATION_TOKEN})`, 'gi'), ' ')
      .replace(new RegExp(`(?:${NEGATION_TOKEN})\\s+[^.!?;]{0,24}?(?:${DEFECT_TOKEN})`, 'gi'), ' ');
  }
  const DEFECT_WORDS = ['Kratzer', 'Rost', 'verzogen', 'verbogen', 'gerissen', 'gebrochen', 'wackelt', 'quietscht', 'knarrt', 'klemmt', 'fehlt', 'fehlende Teile', 'Bohrungen', 'schief', 'stinkt', 'Flecken', 'splittert', 'hält nicht', 'zu dünn', 'Bruch'];
  function reviewText(review) { return [review.title, review.body].map((value) => String(value || '').trim()).filter(Boolean).join('. '); }
  function reviewTopics(review) {
    if (!hasText(review)) return [];
    const text = reviewText(review);
    const clauses = text.split(/(?<=[.!?;,])\s+|\s+(?:aber|jedoch|allerdings)\s+/i);
    const hits = [];
    REVIEW_TOPICS.forEach(([topic, pattern]) => {
      if (!pattern.test(text)) return;
      const index = Math.max(0, clauses.findIndex((item) => pattern.test(item)));
      const window = stripNegations([clauses[index] || text, clauses[index + 1] || ''].join(' '));
      const lowStar = Number(review.stars) >= 1 && Number(review.stars) <= 2;
      const negative = NEGATIVE_PATTERN.test(window) || (lowStar && !POSITIVE_PATTERN.test(window));
      hits.push({ topic, negative, section: (clauses[index] || text).slice(0, 160) });
    });
    return hits;
  }
  function normalizeReviewTags(reviews) {
    let tagged = 0;
    reviews.forEach((review) => {
      if (!hasText(review)) { review.reviewTopics = []; review.reviewTags = ['只评分无评论']; return; }
      const topics = reviewTopics(review);
      review.reviewTopics = topics;
      review.reviewTags = topics.length
        ? [...new Set(topics.map((item) => (item.negative ? NEG_PREFIX : POS_PREFIX) + item.topic))]
        : ['未归类主题'];
      tagged += 1;
    });
    return { total: reviews.length, tagged };
  }
  const NEG_PREFIX = '中差评·';
  const POS_PREFIX = '好评·';
  function tagKind(label) {
    if (String(label).startsWith(NEG_PREFIX)) return 'neg';
    if (String(label).startsWith(POS_PREFIX)) return 'pos';
    if (label === '只评分无评论') return 'score';
    return 'unknown';
  }
  function displayTag(label) { return String(label).replace(/^(?:中差评|好评)·/, ''); }
  function commentTags(review) {
    if (!hasText(review)) return ['只评分无评论'];
    if (Array.isArray(review.reviewTopics)) {
      return review.reviewTopics.length
        ? [...new Set(review.reviewTopics.map((item) => (item.negative ? NEG_PREFIX : POS_PREFIX) + item.topic))]
        : ['未归类主题'];
    }
    const topics = reviewTopics(review);
    return topics.length ? [...new Set(topics.map((item) => (item.negative ? NEG_PREFIX : POS_PREFIX) + item.topic))] : ['未归类主题'];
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
    const selling = new Map();
    rows.forEach((row) => sellingTags(row).forEach((tag) => selling.set(tag, (selling.get(tag) || 0) + 1)));
    const reviewMap = new Map();
    reviews.forEach((review) => {
      const key = review.row;
      const topics = Array.isArray(review.reviewTopics) ? review.reviewTopics : [];
      const tagList = commentTags(review);
      const stars = Number(review.stars);
      const low = stars >= 1 && stars <= 2;
      const body = reviewText(review).toLowerCase();
      tagList.forEach((tag) => {
        const kind = tagKind(tag);
        const item = reviewMap.get(tag) || { tag, kind, count: 0, low: 0, negative: 0, brands: new Set(), prices: [], defects: new Map() };
        item.count++;
        if (low) item.low++;
        const hit = topics.find((entry) => entry.topic === displayTag(tag));
        if (kind === 'neg' || (hit && hit.negative)) {
          item.negative++;
          DEFECT_WORDS.forEach((word) => { if (body.includes(word.toLowerCase())) item.defects.set(word, (item.defects.get(word) || 0) + 1); });
        }
        if (key?.brand) item.brands.add(key.brand);
        const price = Number(key?.price);
        if (Number.isFinite(price)) item.prices.push(price);
        reviewMap.set(tag, item);
      });
    });
    const sellingRows = [...selling].map(([tag, count]) => ({ tag, count, type: 'selling', brands: brandCountBy('selling', tag, rows), median: medianPriceBy('selling', tag, rows), reviews: null }));
    const reviewRows = [...reviewMap.values()].map((item) => ({
      tag: item.tag,
      kind: item.kind,
      display: displayTag(item.tag),
      count: item.count,
      type: 'review',
      brands: item.brands.size,
      median: item.prices.length ? [...item.prices].sort((a, b) => a - b)[Math.floor((item.prices.length - 1) / 2)] : null,
      reviews: item.count,
      low: item.low,
      lowShare: item.count ? item.low / item.count : null,
      negative: item.negative,
      negativeShare: item.count ? item.negative / item.count : null,
      defects: [...item.defects].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([word, hits]) => `${word} ${hits}`)
    }));
    return {
      selling: sellingRows.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh')),
      review: reviewRows.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh'))
    };
  }
  function brandCountBy(kind, tag, rows) {
    return new Set(rows.filter((row) => sellingTags(row).includes(tag)).map((row) => row.brand).filter(Boolean)).size;
  }
  function medianPriceBy(kind, tag, rows) {
    const prices = rows.filter((row) => sellingTags(row).includes(tag)).map((row) => Number(row.price)).filter(Number.isFinite).sort((a, b) => a - b);
    return prices.length ? prices[Math.floor((prices.length - 1) / 2)] : null;
  }
  const api = { collectReviews, matchesProductTag, productMetrics, tooltipPosition, periodKey, aggregate, sellingTags, commentTags, countCommentTags, productReviewSource, sortProductRows,
    hasText, starBucket, reviewMatches, scopeActive, collectScoped, scopedMetrics, aggregateByKey, cityStats, starCounts, tagStats,
    reviewTopics, normalizeReviewTags, REVIEW_TOPICS, tagKind, displayTag, NEG_PREFIX, POS_PREFIX };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ZhioAnalytics = api;
})(typeof window === 'undefined' ? globalThis : window);
