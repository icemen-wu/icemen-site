(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const state = { data: null, rows: [], page: 1, reviews: [], reviewPage: 1, productTag: null, reviewProduct: '', reviewScope: 'filtered' };
  const money = (value) => Number.isFinite(Number(value)) ? `€${Number(value).toFixed(2)}` : '—';
  const median = (values) => { const list = values.filter(Number.isFinite).sort((a, b) => a - b); return list.length ? list[Math.floor((list.length - 1) / 2)] : null; };
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
  const rowText = (row) => [row.id, row.title, row.brand, row.category, row.module, row.type, row.analysis?.selling, row.analysis?.advantage, row.analysis?.use].filter(Boolean).join(' ').toLocaleLowerCase();
  const percent = (n, d) => d ? `${Math.round(n / d * 100)}%` : '0%';

  function setOptions(select, values, placeholder, selected) {
    const options = [`<option value="">${placeholder}</option>`].concat(values.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`));
    select.innerHTML = options.join('');
    if (values.includes(selected)) select.value = selected;
  }

  const globalFilterFields = [
    ['module', '大板块'], ['brand', '品牌'], ['category', '细分类'], ['query', '关键词'],
    ['min-price', '最低价格 EUR'], ['max-price', '最高价格 EUR'], ['min-reviews', '最少评论数'],
    ['min-rating', '最低评分'], ['review-from', '评论起始日期'], ['review-to', '评论截止日期'], ['sort', '商品排序', 'count-desc']
  ];
  const trendFilterFields = [['trend-range', '趋势日期范围', 'all'], ['trend-unit', '趋势粒度', 'day'], ['trend-metric', '趋势指标', 'all']];
  const reviewFilterFields = [['reviews-query', '评论搜索'], ['reviews-stars', '评论星级'], ['reviews-tag', '评论标签'], ['reviews-city', '评论城市'], ['reviews-content', '评论内容', 'all'], ['reviews-sort', '评论排序', 'newest']];

  function renderActiveFilters() {
    const inReviews = document.querySelector('[data-panel="reviews"]').classList.contains('active');
    const inOverview = document.querySelector('[data-panel="overview"]').classList.contains('active');
    const ignoresGlobal = inReviews && state.reviewProduct && state.reviewScope === 'all';
    const chips = [];
    const add = (key, label, value, ignored = false) => chips.push(`<button type="button" class="active-filter${ignored ? ' filter-not-applied' : ''}" data-clear-filter="${escapeHtml(key)}" aria-label="取消${escapeHtml(label)}：${escapeHtml(value)}">${escapeHtml(label)}：${escapeHtml(value)}${ignored ? '（当前全部评论不应用）' : ''}<span aria-hidden="true">×</span></button>`);
    const addFields = (fields, ignored = false) => fields.forEach(([id, label, baseline = '']) => {
      const field = $(id); if (field.value === baseline || field.value === '') return;
      add(id, label, field.tagName === 'SELECT' ? field.selectedOptions[0].textContent : field.value, ignored);
    });
    addFields(globalFilterFields, ignoresGlobal);
    if (state.productTag) add('product-tag', state.productTag.scope === 'review' ? '评论标签' : state.productTag.scope === 'selling' ? '卖点标签' : '链接标签', state.productTag.value, ignoresGlobal);
    if (inOverview) addFields(trendFilterFields);
    if (inReviews) {
      if (state.reviewProduct) add('review-product', state.reviewScope === 'all' ? '商品全部评论' : '商品筛选内评论', state.reviewProduct);
      addFields(reviewFilterFields);
    }
    $('active-product-filters').innerHTML = `<strong>当前条件</strong>${chips.length ? chips.join('') + '<button type="button" class="clear-all-filters" data-clear-filter="all">清空全部 ×</button>' : '<span class="muted">未添加筛选条件</span>'}`;
  }

  function clearActiveFilter(event) {
    const button = event.target.closest('[data-clear-filter]'); if (!button) return;
    const key = button.dataset.clearFilter;
    if (key === 'all') { resetAllFilters(); return; }
    if (key === 'product-tag') state.productTag = null;
    else if (key === 'review-product') state.reviewProduct = '';
    else {
      const config = [...globalFilterFields, ...trendFilterFields, ...reviewFilterFields].find(([id]) => id === key);
      if (!config) return;
      $(key).value = config[2] || '';
    }
    updateCategoryOptions(); state.page = 1; render();
  }

  function resetAllFilters() {
    state.productTag = null; state.reviewProduct = ''; state.reviewScope = 'filtered';
    [...globalFilterFields, ...trendFilterFields, ...reviewFilterFields].forEach(([id, , baseline = '']) => { $(id).value = baseline; });
    state.page = 1; state.reviewPage = 1; updateCategoryOptions(); render();
  }

  function filters() {
    const minValue = $('min-price').value.trim(); const maxValue = $('max-price').value.trim();
    const minReviewsValue = $('min-reviews').value.trim(); const minRatingValue = $('min-rating').value.trim();
    return { module: $('module').value, brand: $('brand').value, category: $('category').value, query: $('query').value.trim().toLocaleLowerCase(), min: minValue ? Number(minValue) : NaN, max: maxValue ? Number(maxValue) : NaN, minReviews: minReviewsValue ? Number(minReviewsValue) : NaN, minRating: minRatingValue ? Number(minRatingValue) : NaN, reviewFrom: $('review-from').value, reviewTo: $('review-to').value };
  }

  function filteredRows() {
    const f = filters();
    const rows = state.data.rows.filter((row) => {
      const price = Number(row.price);
      const selectedMetrics = metricsFor(row);
      const samples = row.reviewSamples || [];
      const reviewDateMatch = (!f.reviewFrom && !f.reviewTo) || samples.some((review) => review.date && (!f.reviewFrom || review.date >= f.reviewFrom) && (!f.reviewTo || review.date <= f.reviewTo));
      return analytics.matchesProductTag(row, state.productTag, f.reviewFrom, f.reviewTo) && (!f.module || row.module === f.module) && (!f.brand || row.brand === f.brand) && (!f.category || row.category === f.category) && (!f.query || rowText(row).includes(f.query)) && (!Number.isFinite(f.min) || price >= f.min) && (!Number.isFinite(f.max) || price <= f.max) && (!Number.isFinite(f.minReviews) || (Number.isFinite(selectedMetrics.count) && selectedMetrics.count >= f.minReviews)) && (!Number.isFinite(f.minRating) || (Number.isFinite(selectedMetrics.rating) && selectedMetrics.rating >= f.minRating)) && reviewDateMatch;
    });
    const sort = productSort();
    return analytics.sortProductRows(rows, sort.key, sort.direction, metricsFor);
  }

  const productSortFields = [
    ['title', '产品', false], ['brand', '品牌 · 细分类', false], ['category', '细分类', false], ['module', '大板块', false],
    ['price', '标价 EUR', true], ['reviews', '评论数', true], ['rating', '评分', true],
    ['sales', '预估销量', true], ['revenue', '销售额 EUR', true], ['selling', '卖点与分析', false]
  ];

  function productSort() {
    const value = $('sort').value;
    if (value === 'count-desc') return { key: 'id', direction: 'asc' };
    const split = value.lastIndexOf('-');
    return { key: value.slice(0, split), direction: value.slice(split + 1) };
  }

  function updateProductSortHeaders() {
    const selected = productSort();
    document.querySelectorAll('[data-product-sort]').forEach((button) => {
      const key = button.dataset.productSort;
      const active = selected.key === key;
      const initial = productSortFields.find(([field]) => field === key)?.[2] ? 'desc' : 'asc';
      const shown = active ? selected.direction : initial;
      const next = active ? selected.direction === 'asc' ? 'desc' : 'asc' : initial;
      const label = button.querySelector('.sort-label').textContent;
      button.querySelector('.sort-arrow').textContent = shown === 'asc' ? '↑' : '↓';
      button.closest('th').setAttribute('aria-sort', active ? shown === 'asc' ? 'ascending' : 'descending' : 'none');
      button.classList.toggle('sorted', active);
      button.setAttribute('aria-label', `${label}${active ? `，当前${shown === 'asc' ? '升序' : '降序'}` : ''}；点击${next === 'asc' ? '升序' : '降序'}排列`);
      button.title = `${active ? `当前${shown === 'asc' ? '升序' : '降序'}；` : ''}点击${next === 'asc' ? '升序' : '降序'}排列`;
    });
  }

  function bindProductSorting() {
    $('sort').innerHTML = '<option value="count-desc">默认顺序</option>' + productSortFields.flatMap(([key, label]) => ['asc','desc'].map((direction) => `<option value="${key}-${direction}">${escapeHtml(label)}${direction === 'asc' ? '升序 ↑' : '降序 ↓'}</option>`)).join('');
    document.querySelectorAll('[data-product-sort]').forEach((button) => button.addEventListener('click', () => {
      const current = productSort(), key = button.dataset.productSort;
      const direction = current.key === key ? current.direction === 'asc' ? 'desc' : 'asc' : productSortFields.find(([field]) => field === key)?.[2] ? 'desc' : 'asc';
      $('sort').value = `${key}-${direction}`;
      state.rows = analytics.sortProductRows(state.rows, key, direction, metricsFor);
      state.page = 1; renderProducts(state.rows); renderActiveFilters();
    }));
  }

  function updateCategoryOptions() {
    const f = filters(); const current = $('category').value;
    const values = [...new Set(state.data.rows.filter((row) => (!f.module || row.module === f.module) && (!f.brand || row.brand === f.brand)).map((row) => row.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh'));
    setOptions($('category'), values, '全部细分类', current);
  }

  function renderKpis(rows) {
    const scoped = Boolean(filters().reviewFrom || filters().reviewTo || state.productTag?.scope === 'review');
    if (scoped) rows = rows.map((row) => { const values = metricsFor(row); return { ...row, reviewCount: values.count, rating: values.rating, salesAmount: values.revenue }; });
    const prices = rows.map((row) => Number(row.price));
    const reviewCounts = rows.map((row) => row.reviewCount).filter(Number.isFinite);
    const ratings = rows.map((row) => row.rating).filter(Number.isFinite);
    const cats = new Set(rows.map((row) => row.category).filter(Boolean));
    const modules = new Set(rows.map((row) => row.module).filter(Boolean));
    const revenue = rows.map((row) => Number(row.salesAmount)).filter(Number.isFinite).reduce((sum, value) => sum + value, 0);
    const cards = [
      ['产品链接', rows.length.toLocaleString(), `${percent(rows.length, state.data.totals.links)} / 总链接`],
      [scoped ? '筛选内已采集评论数' : '公开累计评论数', reviewCounts.reduce((sum, value) => sum + value, 0).toLocaleString(), scoped ? '按商品统计筛选内评论' : `${reviewCounts.length.toLocaleString()} 条有公开评论数`],
      ['预估销量', (reviewCounts.reduce((sum, value) => sum + value, 0) * 20).toLocaleString(), '评论数 × 20'],
      [scoped ? '筛选内预估销售额' : '预估累计销售额', money(revenue), '预估销量 × 标价'],
      ['平均评分', ratings.length ? `${(ratings.reduce((sum, value) => sum + value, 0) / ratings.length).toFixed(2)} / 5` : '—', `${ratings.length.toLocaleString()} 条有评分`],
      ['覆盖大板块', modules.size, `${state.data.totals.modules} 个专题`],
      ['细分类', cats.size, '标题映射分析品类'],
      ['标价中位数', money(median(prices)), '页面标价 / ab 起价'],
    ];
    $('kpis').innerHTML = cards.map(([label, value, note]) => `<div class="kpi"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong><small>${escapeHtml(note)}</small></div>`).join('');
  }

  function renderCharts(rows) {
    const byModule = [...new Set(state.data.modules.map((item) => item.name))].map((name) => ({ name, count: rows.filter((row) => row.module === name).length })).filter((item) => item.count).sort((a, b) => b.count - a.count);
    const maxModule = Math.max(1, ...byModule.map((item) => item.count));
    $('module-chart').innerHTML = byModule.map((item) => `<button class="bar-row${$('module').value === item.name ? ' selected' : ''}" aria-pressed="${$('module').value === item.name}" data-module-filter="${escapeHtml(item.name)}" title="筛选 ${escapeHtml(item.name)}"><span class="bar-label">${escapeHtml(item.name)}</span><span class="bar-track"><span class="bar-fill" style="width:${item.count / maxModule * 100}%"></span></span><span class="bar-value">${item.count}</span></button>`).join('') || '<p class="muted">当前筛选没有板块数据。</p>';
    $('module-chart').querySelectorAll('[data-module-filter]').forEach((button) => button.addEventListener('click', () => { $('module').value = $('module').value === button.dataset.moduleFilter ? '' : button.dataset.moduleFilter; updateCategoryOptions(); state.page = 1; render(); }));
    const bands = [['€0–20', 0, 20], ['€20–50', 20, 50], ['€50–100', 50, 100], ['€100–200', 100, 200], ['€200+', 200, Infinity]].map(([label, min, max]) => ({ label, count: rows.filter((row) => Number.isFinite(Number(row.price)) && Number(row.price) >= min && Number(row.price) < max).length }));
    const maxBand = Math.max(1, ...bands.map((item) => item.count));
    $('price-chart').innerHTML = bands.map((item) => `<div class="bar-row"><span class="bar-label">${item.label}</span><span class="bar-track"><span class="bar-fill" style="width:${item.count / maxBand * 100}%"></span></span><span class="bar-value">${item.count}</span></div>`).join('');
  }

  function renderCategoryTable(rows) {
    const groups = new Map();
    rows.forEach((row) => { const item = groups.get(row.category) || { name: row.category, rows: [] }; item.rows.push(row); groups.set(row.category, item); });
    const sorted = [...groups.values()].sort((a, b) => b.rows.length - a.rows.length).slice(0, 20);
    $('category-table').innerHTML = sorted.map((item) => { const reviews = item.rows.map((row) => metricsFor(row).count).filter(Number.isFinite); const ratings = item.rows.map((row) => metricsFor(row).rating).filter(Number.isFinite); return `<tr><td><button class="category-link" data-category-filter="${escapeHtml(item.name)}">${escapeHtml(item.name)}</button></td><td class="num">${item.rows.length}</td><td class="num">${money(median(item.rows.map((row) => Number(row.price))))}</td><td class="num">${reviews.reduce((sum, value) => sum + value, 0).toLocaleString()}</td><td class="num">${ratings.length ? (ratings.reduce((sum, value) => sum + value, 0) / ratings.length).toFixed(2) : '—'}</td></tr>`; }).join('') || '<tr><td colspan="5" class="muted">暂无数据</td></tr>';
    $('category-table').querySelectorAll('[data-category-filter]').forEach((button) => button.addEventListener('click', () => { $('category').value = $('category').value === button.dataset.categoryFilter ? '' : button.dataset.categoryFilter; state.page = 1; render(); }));
  }

  function renderBrandTable(rows) {
    const groups = new Map();
    rows.forEach((row) => { const item = groups.get(row.brand) || { name: row.brand, rows: [] }; item.rows.push(row); groups.set(row.brand, item); });
    const sorted = [...groups.values()].sort((a, b) => b.rows.length - a.rows.length);
    $('brand-table').innerHTML = sorted.map((item) => `<tr><td>${escapeHtml(item.name)}</td><td class="num">${item.rows.length}</td><td>${new Set(item.rows.map((row) => row.category)).size}</td><td>${item.rows.filter((row) => row.store).length}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">暂无数据</td></tr>';
  }

  function tagButton(tag, scope, count, ratio = '') {
    return `<button type="button" class="tiny-tag${state.productTag?.value === tag && state.productTag.scope === scope ? ' selected' : ''}" data-product-tag="${escapeHtml(tag)}" data-tag-scope="${scope}" aria-pressed="${state.productTag?.value === tag && state.productTag.scope === scope}">${escapeHtml(tag)}${count == null ? '' : `<b>${count.toLocaleString()}</b>`}${ratio ? `<small>${ratio}</small>` : ''}</button>`;
  }

  function productTagGroups(row) {
    const f = filters();
    const selected = analytics.collectReviews([row], f.reviewFrom, f.reviewTo, state.productTag?.scope === 'review' ? state.productTag.value : '');
    const mode = $('product-tag-display').value;
    const comments = analytics.countCommentTags(selected);
    return `${mode !== 'review' ? `<section class="product-tag-group selling-tags"><h4>卖点标签</h4>${analytics.sellingTags(row).map((tag) => tagButton(tag, 'selling')).join('') || '<span class="muted">暂无卖点标签</span>'}</section>` : ''}${mode !== 'selling' ? `<section class="product-tag-group comment-tags"><h4>评论标签 <small>${selected.length.toLocaleString()} 条评论</small></h4>${comments.map(([tag, count]) => tagButton(tag, 'review', count)).join('') || '<span class="muted">筛选内暂无评论标签</span>'}</section>` : ''}`;
  }

  function renderReviewTagSummary(rows) {
    const selling = new Map(); rows.forEach((row) => analytics.sellingTags(row).forEach((tag) => selling.set(tag, (selling.get(tag) || 0) + 1)));
    const mode = $('product-tag-display').value;
    $('review-tag-summary').innerHTML = `${mode !== 'review' ? `<section class="selling-tags"><h3>卖点标签 <small>占筛选内 ${rows.length.toLocaleString()} 条商品链接</small></h3><div class="tag-summary">${[...selling].sort((a,b) => b[1]-a[1]).map(([tag,count]) => tagButton(tag, 'selling', count, percent(count,rows.length))).join('') || '<span class="muted">暂无卖点标签</span>'}</div></section>` : ''}${mode !== 'selling' ? `<section class="comment-tags"><h3>评论标签 <small>占筛选内 ${state.reviews.length.toLocaleString()} 条去重评论</small></h3><div class="tag-summary">${analytics.countCommentTags(state.reviews).map(([tag,count]) => tagButton(tag, 'review', count, percent(count,state.reviews.length))).join('') || '<span class="muted">筛选内暂无评论标签</span>'}</div></section>` : ''}`;
  }

  function renderModuleTable(rows) {
    const groups = new Map();
    rows.forEach((row) => { const item = groups.get(row.module) || { name: row.module, rows: [] }; item.rows.push(row); groups.set(row.module, item); });
    const sorted = [...groups.values()].sort((a, b) => b.rows.length - a.rows.length);
    $('module-table').innerHTML = sorted.map((item) => { const prices = item.rows.map((row) => Number(row.price)); const brands = [...new Set(item.rows.map((row) => row.brand).filter(Boolean))].join(' · '); return `<tr><td><button class="module-link" data-module-filter="${escapeHtml(item.name)}">${escapeHtml(item.name)}</button></td><td class="num">${item.rows.length}</td><td>${new Set(item.rows.map((row) => row.category)).size}</td><td class="num">${money(Math.min(...prices.filter(Number.isFinite)))}</td><td class="num">${money(median(prices))}</td><td class="num">${money(Math.max(...prices.filter(Number.isFinite)))}</td><td>${escapeHtml(brands)}</td></tr>`; }).join('') || '<tr><td colspan="7" class="muted">暂无数据</td></tr>';
    $('module-table').querySelectorAll('[data-module-filter]').forEach((button) => button.addEventListener('click', () => { $('module').value = $('module').value === button.dataset.moduleFilter ? '' : button.dataset.moduleFilter; updateCategoryOptions(); state.page = 1; render(); }));
  }

  function renderBrandBenchmark(rows) {
    const groups = new Map();
    rows.forEach((row) => { const item = groups.get(row.brand) || { name: row.brand, rows: [] }; item.rows.push(row); groups.set(row.brand, item); });
    const sorted = [...groups.values()].sort((a, b) => b.rows.length - a.rows.length);
    $('brand-benchmark').innerHTML = sorted.map((item) => { const prices = item.rows.map((row) => Number(row.price)); return `<tr><td>${escapeHtml(item.name)}</td><td class="num">${item.rows.length}</td><td>${new Set(item.rows.map((row) => row.module)).size}</td><td>${new Set(item.rows.map((row) => row.category)).size}</td><td class="num">${money(Math.min(...prices.filter(Number.isFinite)))}</td><td class="num">${money(median(prices))}</td><td class="num">${money(Math.max(...prices.filter(Number.isFinite)))}</td></tr>`; }).join('') || '<tr><td colspan="7" class="muted">暂无数据</td></tr>';
  }

  const analytics = window.ZhioAnalytics;
  const metrics = { reviews: { label: '评论数', color: '#6484d4', format: (v) => v.toLocaleString() }, sales: { label: '预估销量', color: '#499d8b', format: (v) => v.toLocaleString() }, revenue: { label: '预估销售额 EUR', color: '#df965b', format: money } };
  const hasReviewText = (review) => Boolean((review.body || '').trim() || (review.title || '').trim());
  const reviewTags = analytics.commentTags;

  function renderTrend() {
    state.trend = [];
    let reviews = state.reviews.filter((review) => review.date);
    const f = filters();
    if (f.reviewFrom && f.reviewTo && f.reviewFrom > f.reviewTo) {
      $('trend-note').textContent = '起始日期不能晚于截止日期。'; $('trend-chart').innerHTML = ''; return;
    }
    const latest = reviews.reduce((max, review) => review.date > max ? review.date : max, '');
    const range = $('trend-range').value;
    let from = f.reviewFrom;
    const to = f.reviewTo || latest;
    if (range !== 'all' && to) {
      const start = new Date(to + 'T00:00:00Z'); start.setUTCDate(start.getUTCDate() - Number(range) + 1);
      const date = start.toISOString().slice(0, 10); from = from && from > date ? from : date;
    }
    const unit = $('trend-unit').value;
    const list = analytics.aggregate(reviews, unit, from, to);
    state.trend = list;
    if (!list.length) { $('trend-note').textContent = '当前筛选没有可绘制的评论样本。'; $('trend-chart').innerHTML = '<p class="empty-state">请调整日期范围或产品筛选条件。</p>'; return; }
    const count = list.reduce((sum, item) => sum + item.reviews, 0);
    $('trend-note').textContent = `${from || list[0].date} 至 ${to} · ${count.toLocaleString()} 条去重样本 · ${list.length} 个时间点 · 悬停、点击或用方向键查看数据`;
    const keys = $('trend-metric').value === 'all' ? Object.keys(metrics) : [$('trend-metric').value];
    const width = Math.max(760, Math.min(2400, list.length * 6)); const height = 260;
    const left = 78, right = width - 24, top = 23, bottom = 218;
    const x = (index) => list.length === 1 ? (left + right) / 2 : left + index * (right - left) / (list.length - 1);
    $('trend-chart').innerHTML = keys.map((key) => {
      const metric = metrics[key]; const max = Math.max(1, ...list.map((item) => item[key]));
      const y = (value) => bottom - value / max * (bottom - top);
      const grid = Array.from({ length: 5 }, (_, i) => { const value = max * i / 4; return `<line x1="${left}" y1="${y(value)}" x2="${right}" y2="${y(value)}" stroke="#e7edf5"/><text x="${left - 10}" y="${y(value) + 4}" text-anchor="end">${key === 'revenue' ? '€' : ''}${new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 }).format(value)}</text>`; }).join('');
      const step = Math.max(1, Math.ceil(list.length / 6));
      const labels = list.map((item, index) => (index % step === 0 || index === list.length - 1) ? `<text x="${x(index)}" y="246" text-anchor="${index === 0 ? 'start' : index === list.length - 1 ? 'end' : 'middle'}">${escapeHtml(unit === 'year' ? item.date.slice(0, 4) : unit === 'month' ? item.date.slice(0, 7) : item.date)}</text>` : '').join('');
      const points = list.map((item, index) => `${x(index)},${y(item[key])}`).join(' ');
      return `<section class="line-card"><div class="line-heading"><h3><i style="background:${metric.color}"></i>${metric.label}</h3><strong>${metric.format(list.reduce((sum, item) => sum + item[key], 0))}<small>区间合计</small></strong></div><div class="line-scroll"><svg class="line-svg" data-metric="${key}" viewBox="0 0 ${width} ${height}" style="min-width:${width > 1000 ? width : 0}px" tabindex="0" role="img" aria-label="${metric.label}折线图，${list[0].date} 至 ${to}；左右方向键查看时间点">${grid}${labels}<polyline points="${points}" fill="none" stroke="${metric.color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${list.length === 1 ? `<circle cx="${x(0)}" cy="${y(list[0][key])}" r="4" fill="${metric.color}"/>` : ''}<line class="hover-guide" x1="0" x2="0" y1="${top}" y2="${bottom}" stroke="#91a3bb" stroke-dasharray="4 3" visibility="hidden"/><circle class="hover-dot" r="5" fill="${metric.color}" stroke="white" stroke-width="2" visibility="hidden"/></svg></div><div class="line-tooltip" role="status" hidden></div></section>`;
    }).join('');
    $('trend-chart').querySelectorAll('.line-svg').forEach((svg) => {
      let active = 0;
      const card = svg.closest('.line-card'); const tooltip = card.querySelector('.line-tooltip');
      const max = Math.max(1, ...list.map((point) => point[svg.dataset.metric]));
      function show(index, event) {
        const changed = tooltip.hidden || active !== Math.min(list.length - 1, Math.max(0, index));
        active = Math.min(list.length - 1, Math.max(0, index));
        const item = list[active]; const key = svg.dataset.metric;
        const guide = svg.querySelector('.hover-guide'); guide.setAttribute('x1', x(active)); guide.setAttribute('x2', x(active)); guide.setAttribute('visibility', 'visible');
        const dot = svg.querySelector('.hover-dot'); dot.setAttribute('cx', x(active)); dot.setAttribute('cy', bottom - item[key] / max * (bottom - top)); dot.setAttribute('visibility', 'visible');
        const label = unit === 'week' ? `${item.date} 起的一周` : unit === 'month' ? item.date.slice(0, 7) : unit === 'year' ? item.date.slice(0, 4) : item.date;
        if (changed) tooltip.innerHTML = `<b>${escapeHtml(label)}</b>${Object.entries(metrics).map(([metricKey, metric]) => `<span><i style="background:${metric.color}"></i>${metric.label}<strong>${metric.format(item[metricKey])}</strong></span>`).join('')}${item.unpriced ? `<small>${item.unpriced} 条缺标价，未计入销售额</small>` : ''}`;
        tooltip.hidden = false;
        const box = svg.getBoundingClientRect();
        const anchor = svg.querySelector('.hover-dot').getBoundingClientRect();
        const position = analytics.tooltipPosition(event ? event.clientX : anchor.left + anchor.width / 2, event ? event.clientY : Math.max(box.top, anchor.top), tooltip.offsetWidth, tooltip.offsetHeight, document.documentElement.clientWidth, window.innerHeight);
        tooltip.style.left = `${position.left}px`; tooltip.style.top = `${position.top}px`;
      }
      function pointer(event) { const box = svg.getBoundingClientRect(); const position = (event.clientX - box.left) / box.width * width; show(list.length === 1 ? 0 : Math.round((position - left) / (right - left) * (list.length - 1)), event); }
      svg.addEventListener('pointermove', pointer); svg.addEventListener('click', pointer);
      svg.addEventListener('pointerleave', () => { tooltip.hidden = true; svg.querySelector('.hover-guide').setAttribute('visibility', 'hidden'); svg.querySelector('.hover-dot').setAttribute('visibility', 'hidden'); });
      svg.addEventListener('focus', () => show(active));
      svg.addEventListener('keydown', (event) => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) { event.preventDefault(); show(event.key === 'Home' ? 0 : event.key === 'End' ? list.length - 1 : active + (event.key === 'ArrowLeft' ? -1 : 1)); } });
      svg.addEventListener('blur', () => { tooltip.hidden = true; });
      card.querySelector('.line-scroll').addEventListener('scroll', () => { tooltip.hidden = true; });
    });
  }

  function reviewSource() {
    if (!state.reviewProduct) return state.reviews;
    const row = state.data.rows.find((row) => row.id === state.reviewProduct);
    if (!row || (state.reviewScope === 'filtered' && !state.rows.some((item) => item.id === row.id))) return [];
    const f = filters();
    return analytics.productReviewSource(row, state.reviewScope, f.reviewFrom, f.reviewTo, state.productTag?.scope === 'review' ? state.productTag.value : '');
  }

  function metricsFor(row) {
    if (state.metrics?.has(row.id)) return state.metrics.get(row.id);
    const f = filters();
    const values = analytics.productMetrics(row, f.reviewFrom, f.reviewTo, state.productTag?.scope === 'review' ? state.productTag.value : '');
    state.metrics?.set(row.id, values); return values;
  }

  function coverageText(row) {
    const coverage = row.reviewCoverage || {};
    const count = (row.reviewSamples || []).length;
    const total = Number.isFinite(coverage.publicCount) ? coverage.publicCount : row.reviewCount;
    return `已采集 ${count.toLocaleString()} / ${Number.isFinite(total) ? total.toLocaleString() : '未知'} 条 · ${coverage.status === 'complete' ? '完整' : count ? '待补齐' : '暂未获取'}${coverage.reason ? ` · ${coverage.reason}` : ''}`;
  }

  function filteredReviews(ignoreTag = false) {
    const query = $('reviews-query').value.trim().toLocaleLowerCase(); const stars = $('reviews-stars').value;
    const city = $('reviews-city').value.trim().toLocaleLowerCase(); const tag = $('reviews-tag').value; const content = $('reviews-content').value;
    return reviewSource().filter((review) => (!stars || Number(review.stars) === Number(stars)) && (!city || (review.city || '').toLocaleLowerCase().includes(city)) && (ignoreTag || !tag || reviewTags(review).includes(tag)) && (content === 'all' || (content === 'text' ? hasReviewText(review) : !hasReviewText(review))) && (!query || [review.body, review.title, review.author, review.row.title, review.row.id].filter(Boolean).join(' ').toLocaleLowerCase().includes(query))).sort((a, b) => {
      const sort = $('reviews-sort').value;
      if (sort === 'low' || sort === 'high') return (Number(a.stars) - Number(b.stars)) * (sort === 'low' ? 1 : -1) || String(b.date).localeCompare(String(a.date));
      return String(a.date).localeCompare(String(b.date)) * (sort === 'oldest' ? 1 : -1);
    });
  }

  function renderReviews() {
    const product = state.data.rows.find((row) => row.id === state.reviewProduct);
    $('reviews-product-filter').innerHTML = product ? `<span>仅查看商品：${escapeHtml(product.id)} · ${escapeHtml(product.title)}<br>${state.reviewScope === 'all' ? '该商品全部已采集评论，不受全局日期或标签限制' : '该商品筛选内评论，跟随全局日期、标签等筛选'}；${escapeHtml(coverageText(product))}</span><button type="button" id="clear-review-product" aria-label="取消指定商品筛选">取消商品筛选 ×</button>` : '';
    const rows = filteredReviews(); state.filteredReviews = rows;
    const size = Number($('reviews-size').value); const pages = Math.max(1, Math.ceil(rows.length / size)); state.reviewPage = Math.min(state.reviewPage, pages);
    const start = (state.reviewPage - 1) * size;
    $('reviews-summary').textContent = `当前 ${rows.length.toLocaleString()} 条 / ${product ? '指定商品' : '产品筛选'}内 ${reviewSource().length.toLocaleString()} 条去重评论样本 · ${rows.filter(hasReviewText).length.toLocaleString()} 条含文字 · 第 ${rows.length ? start + 1 : 0}–${Math.min(start + size, rows.length)} 条`;
    const counts = new Map(); filteredReviews(true).forEach((review) => reviewTags(review).forEach((tag) => counts.set(tag, (counts.get(tag) || 0) + 1)));
    $('reviews-tags').innerHTML = [...counts].sort((a, b) => b[1] - a[1]).map(([tag, count]) => `<button type="button" class="review-tag${$('reviews-tag').value === tag ? ' selected' : ''}" data-review-tag="${escapeHtml(tag)}" aria-pressed="${$('reviews-tag').value === tag}"><b>${escapeHtml(tag)}</b><em>${count}</em></button>`).join('');
    $('reviews-list').innerHTML = rows.slice(start, start + size).map((review) => `<article class="comment-card"><div class="comment-top"><span class="comment-stars">${'★'.repeat(Math.max(0, Math.min(5, Number(review.stars) || 0)))} <small>${escapeHtml(review.stars || '—')} / 5</small></span><time>${escapeHtml(review.date || '日期未知')}</time></div><a class="comment-product" href="${escapeHtml(review.row.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(review.row.title)} ↗</a><div class="review-meta">${escapeHtml(review.row.brand)} · ${escapeHtml(review.row.category)} · ${escapeHtml(review.city || '城市未提供')} · ${escapeHtml(review.author || '匿名')}</div>${review.title ? `<h3>${escapeHtml(review.title)}</h3>` : ''}${review.body ? `<p class="comment-body">${escapeHtml(review.body)}</p>` : `<p class="muted">${review.title ? '该记录仅提供评论标题，没有单独正文。' : '仅评分，未提供文字评论。'}</p>`}<div>${reviewTags(review).map((tag) => `<button class="tiny-tag" type="button" data-review-tag="${escapeHtml(tag)}">${escapeHtml(tag)}</button>`).join('')}</div></article>`).join('') || '<p class="empty-state">没有符合条件的评论，请调整筛选。</p>';
    $('reviews-page').textContent = `${state.reviewPage} / ${pages}`; $('reviews-prev').disabled = state.reviewPage <= 1; $('reviews-next').disabled = state.reviewPage >= pages; renderActiveFilters();
  }

  function downloadCsv(headers, rows, name) {
    const csv = [headers, ...rows].map((row) => row.map((value) => `"${String(value ?? '').replace(/^[=+@-]/, "'$&").replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function selectProductTag(value, scope) {
    state.productTag = state.productTag?.value === value && state.productTag?.scope === scope ? null : { value, scope };
    state.page = 1; state.reviewProduct = '';
    if (scope === 'review') $('reviews-content').value = 'all';
    render();
  }

  function bindProductExplorer() {
    $('product-table').addEventListener('toggle', (event) => {
      const detail = event.target.closest('[data-preview-product]');
      if (detail?.open) renderReviewPreview(detail);
    }, true);
    $('product-table').addEventListener('click', (event) => {
      const more = event.target.closest('[data-preview-more]');
      if (more) { renderReviewPreview(more.closest('details'), Number(more.dataset.previewMore)); return; }
      const tag = event.target.closest('[data-product-tag]');
      if (tag) { selectProductTag(tag.dataset.productTag, tag.dataset.tagScope); return; }
      const button = event.target.closest('[data-product-reviews]');
      if (!button) return;
      state.reviewProduct = button.dataset.productReviews; state.reviewScope = button.dataset.reviewScope || 'all';
      ['reviews-query', 'reviews-stars', 'reviews-tag', 'reviews-city'].forEach((id) => $(id).value = '');
      $('reviews-content').value = 'all'; state.reviewPage = 1;
      document.querySelector('[data-tab="reviews"]').click();
      document.querySelector('.tabs').scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
    document.addEventListener('click', (event) => { const tag = event.target.closest('#review-tag-summary [data-product-tag]'); if (tag) selectProductTag(tag.dataset.productTag, tag.dataset.tagScope); });
    $('active-product-filters').addEventListener('click', clearActiveFilter);
    $('reviews-product-filter').addEventListener('click', (event) => { if (event.target.closest('#clear-review-product')) { state.reviewProduct = ''; state.reviewPage = 1; renderReviews(); } });
    window.addEventListener('scroll', () => document.querySelectorAll('.line-tooltip').forEach((tooltip) => { tooltip.hidden = true; }), { passive: true });
    window.addEventListener('resize', () => document.querySelectorAll('.line-tooltip').forEach((tooltip) => { tooltip.hidden = true; }));
    bindProductColumnWidths(); bindProductSorting();
  }

  function renderReviewPreview(detail, limit = 10) {
    const row = state.data.rows.find((item) => item.id === detail.dataset.previewProduct);
    if (!row) return;
    const f = filters();
    const reviews = analytics.collectReviews([row], f.reviewFrom, f.reviewTo, state.productTag?.scope === 'review' ? state.productTag.value : '');
    detail.querySelector('.review-preview').innerHTML = reviews.slice(0, limit).map((review) => `<article class="review-item"><div class="review-meta">${escapeHtml(review.date || '日期未知')} · ${escapeHtml(review.stars || '—')}★ · ${escapeHtml(reviewTags(review).join('、'))}</div>${review.title ? `<strong>${escapeHtml(review.title)}</strong>` : ''}${review.body ? `<p>${escapeHtml(review.body)}</p>` : '<p class="muted">未提供单独正文</p>'}</article>`).join('') + (reviews.length > limit ? `<button type="button" class="view-product-reviews" data-preview-more="${limit + 20}">再显示 20 条（已显示 ${limit} / ${reviews.length}）</button>` : '');
  }

  function bindProductColumnWidths() {
    const table = document.querySelector('.product-table');
    const defaults = [82, 300, 150, 140, 105, 95, 95, 105, 130, 280, 330, 360, 130];
    const minimums = [76, 160, 100, 100, 85, 75, 75, 85, 100, 140, 180, 180, 100];
    const storageKey = 'zhio-product-column-widths-v1';
    let widths = [...defaults];
    try { const saved = JSON.parse(localStorage.getItem(storageKey)); if (Array.isArray(saved) && saved.length === defaults.length) widths = saved.map((value, i) => Number.isFinite(value) ? Math.min(900, Math.max(minimums[i], value)) : defaults[i]); } catch (_) { /* Storage may be unavailable. */ }
    const group = document.createElement('colgroup');
    group.innerHTML = defaults.map(() => '<col>').join(''); table.prepend(group);
    const columns = [...group.children];
    const apply = () => { columns.forEach((column, i) => column.style.width = `${widths[i]}px`); table.style.width = `${widths.reduce((sum, value) => sum + value, 0)}px`; };
    const save = () => { try { localStorage.setItem(storageKey, JSON.stringify(widths)); } catch (_) { /* Keep resizing available without storage. */ } };
    table.querySelectorAll('th').forEach((header, index) => {
      const handle = document.createElement('span'); handle.className = 'column-resizer'; handle.tabIndex = 0; handle.setAttribute('role', 'separator'); handle.setAttribute('aria-orientation', 'vertical'); handle.setAttribute('aria-label', `调整${header.querySelector('.sort-label')?.textContent || header.textContent}列宽`); handle.title = '拖动调整列宽；双击恢复此列；方向键微调';
      const update = (value) => { widths[index] = Math.max(minimums[index], Math.min(900, value)); apply(); handle.setAttribute('aria-valuenow', String(Math.round(widths[index]))); };
      handle.setAttribute('aria-valuemin', minimums[index]); handle.setAttribute('aria-valuemax', '900'); handle.setAttribute('aria-valuenow', widths[index]);
      handle.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        event.preventDefault(); event.stopPropagation();
        const startX = event.clientX, startWidth = widths[index];
        handle.setPointerCapture(event.pointerId); document.body.classList.add('resizing-columns');
        const move = (e) => update(startWidth + e.clientX - startX);
        const finish = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', finish); handle.removeEventListener('pointercancel', finish); handle.removeEventListener('lostpointercapture', finish); document.body.classList.remove('resizing-columns'); save(); };
        handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', finish); handle.addEventListener('pointercancel', finish); handle.addEventListener('lostpointercapture', finish);
      });
      handle.addEventListener('dblclick', () => { update(defaults[index]); save(); });
      handle.addEventListener('keydown', (event) => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); update(widths[index] + (event.key === 'ArrowLeft' ? -10 : 10)); save(); } });
      header.append(handle);
    });
    $('reset-columns').addEventListener('click', () => { widths = [...defaults]; apply(); table.querySelectorAll('.column-resizer').forEach((handle, i) => handle.setAttribute('aria-valuenow', widths[i])); save(); });
    apply();
  }

  function bindAnalytics() {
    ['trend-metric', 'trend-unit', 'trend-range'].forEach((id) => $(id).addEventListener('change', () => { renderTrend(); renderActiveFilters(); }));
    ['reviews-query', 'reviews-stars', 'reviews-tag', 'reviews-city', 'reviews-content', 'reviews-sort', 'reviews-size'].forEach((id) => $(id).addEventListener(id.includes('query') || id.includes('city') ? 'input' : 'change', () => { state.reviewPage = 1; renderReviews(); }));
    document.querySelector('[data-panel="reviews"]').addEventListener('click', (event) => { const button = event.target.closest('[data-review-tag]'); if (!button) return; $('reviews-tag').value = $('reviews-tag').value === button.dataset.reviewTag ? '' : button.dataset.reviewTag; state.reviewPage = 1; renderReviews(); });
    $('reviews-prev').addEventListener('click', () => { state.reviewPage--; renderReviews(); }); $('reviews-next').addEventListener('click', () => { state.reviewPage++; renderReviews(); });
    $('reviews-reset').addEventListener('click', () => { state.reviewProduct = ''; ['reviews-query', 'reviews-stars', 'reviews-tag', 'reviews-city'].forEach((id) => $(id).value = ''); $('reviews-content').value = 'all'; $('reviews-sort').value = 'newest'; state.reviewPage = 1; renderReviews(); });
    $('reviews-export').addEventListener('click', () => downloadCsv(['日期', '星级', '标题', '评论正文', '评论标签', '城市', '作者', '品牌', '品类', '产品ID', '产品链接'], filteredReviews().map((review) => [review.date, review.stars, review.title, review.body, reviewTags(review).join('；'), review.city, review.author, review.row.brand, review.row.category, review.row.id, review.row.href]), '致欧科技_筛选评论.csv'));
    $('trend-export').addEventListener('click', () => downloadCsv(['周期起始日期', '评论数_样本', '预估销量_评论乘20', '预估销售额EUR_目录标价', '缺失标价样本数'], (state.trend || []).map((item) => [item.date, item.reviews, item.sales, item.revenue.toFixed(2), item.unpriced]), '致欧科技_趋势.csv'));
  }

  function renderProducts(rows) {
    const pageSize = Number($('page-size').value); const pages = Math.max(1, Math.ceil(rows.length / pageSize)); state.page = Math.min(state.page, pages); const start = (state.page - 1) * pageSize; const list = rows.slice(start, start + pageSize);
    const scoped = Boolean(filters().reviewFrom || filters().reviewTo || state.productTag?.scope === 'review');
    $('result-count').textContent = `当前筛选 ${rows.length.toLocaleString()} 条 · ${scoped ? '评论数、评分、预估销量与销售额按筛选内已采集评论计算' : '数值为所选商品的公开累计数据'}；采集完整度见各商品标注`;
    document.querySelectorAll('.product-table [data-metric-heading]').forEach((head) => { head.textContent = `${scoped ? '筛选' : '累计'}${head.dataset.metricHeading}`; });
    updateProductSortHeaders();
    $('product-table').innerHTML = list.map((row) => { const values = metricsFor(row); const analysis = row.analysis || {}; const detail = [analysis.selling, analysis.advantage, analysis.use].filter(Boolean).join('；'); const tags = productTagGroups(row); const f = filters(); const reviews = analytics.productReviewSource(row, 'filtered', f.reviewFrom, f.reviewTo, state.productTag?.scope === 'review' ? state.productTag.value : '');  const reviewHtml = reviews.length ? `<details class="review-details" data-preview-product="${escapeHtml(row.id)}"><summary>筛选内评论 ${reviews.length} 条 · 展开预览</summary><div class="review-preview"></div></details>` : '<span class="muted">当前筛选暂无评论</span>'; return `<tr><td><img class="product-img" src="${escapeHtml(row.image || '')}" alt="${escapeHtml(row.brand || '')}" loading="lazy" onerror="this.removeAttribute('src');this.alt='暂无主图';"></td><td><div class="product-title" title="${escapeHtml(row.title)}">${escapeHtml(row.title || '未命名产品')}</div><div class="product-sub">${escapeHtml(row.id)} · ${escapeHtml(row.type || '')}</div></td><td>${escapeHtml(row.brand || '未标注')}<div class="product-sub">${escapeHtml(row.category || '未分类')}</div></td><td>${escapeHtml(row.module)}</td><td class="num">${money(row.price)}<div class="product-sub">${escapeHtml(row.starting ? 'ab 起价' : '页面标价')}</div></td><td class="num">${Number.isFinite(values.count) ? values.count.toLocaleString() : '待补'}</td><td class="num">${Number.isFinite(values.rating) ? `${values.rating.toFixed(2)} / 5` : '待补'}</td><td class="num">${Number.isFinite(values.sales) ? values.sales.toLocaleString() : '待补'}</td><td class="num">${Number.isFinite(values.revenue) ? money(values.revenue) : '待补'}</td><td>${tags}</td><td><button type="button" class="view-product-reviews" data-product-reviews="${escapeHtml(row.id)}">查看此商品全部评论（${(row.reviewSamples || []).length}） →</button><p class="review-coverage">${escapeHtml(coverageText(row))}</p><button type="button" class="view-product-reviews filtered-review-button" data-product-reviews="${escapeHtml(row.id)}" data-review-scope="filtered">查看筛选内评论（${reviews.length.toLocaleString()}） →</button>${reviewHtml}</td><td class="selling">${detail ? `<strong>${escapeHtml(analysis.selling || '')}</strong><br>${escapeHtml([analysis.advantage, analysis.use].filter(Boolean).join('；'))}` : '—'}</td><td><a class="source-link" href="${escapeHtml(row.href)}" target="_blank" rel="noopener noreferrer">打开 OTTO ↗</a></td></tr>`; }).join('') || '<tr><td colspan="13" class="muted">当前筛选暂无产品。</td></tr>';
    $('page-info').textContent = `${state.page} / ${pages}`; $('prev').disabled = state.page <= 1; $('next').disabled = state.page >= pages;
  }

  function render() {
    state.metrics = new Map();
    const rows = filteredRows(); state.rows = rows; const f = filters(); const selectedIds = new Set(rows.map((row) => row.id)); state.reviews = analytics.collectReviews(state.data.rows.filter((row) => selectedIds.has(row.id)), f.reviewFrom, f.reviewTo, state.productTag?.scope === 'review' ? state.productTag.value : ''); state.reviewPage = 1; renderKpis(rows); renderCharts(rows); renderTrend(); renderCategoryTable(rows); renderReviewTagSummary(rows); renderModuleTable(rows); renderBrandBenchmark(rows); renderProducts(rows); if (document.querySelector('[data-panel="reviews"]').classList.contains('active')) renderReviews();
    renderActiveFilters();
    const reviews = rows.map((row) => metricsFor(row).count).filter(Number.isFinite); const revenue = rows.map((row) => metricsFor(row).revenue).filter(Number.isFinite).reduce((sum, value) => sum + value, 0); $('filter-summary').textContent = `已筛选 ${rows.length.toLocaleString()} 条产品链接 · ${new Set(rows.map((row) => row.module)).size} 个大板块 · ${new Set(rows.map((row) => row.category)).size} 个细分类 · 评论数 ${reviews.reduce((sum, value) => sum + value, 0).toLocaleString()} · 预估销量 ${(reviews.reduce((sum, value) => sum + value, 0) * 20).toLocaleString()} · 销售额 ${money(revenue)}`;
  }

  function exportCsv() {
    const rows = state.rows; const headers = ['记录ID', '大板块', '品牌', '细分类', '类型', '标价EUR', '价格口径', '评论数', '评分', '预估销量', '销售额EUR', '卖点标签', '评论标签', '筛选评论正文', '标题', '中文买点', '优势与用途', '链接'];
    const body = rows.map((row) => { const values = metricsFor(row); return [row.id, row.module, row.brand, row.category, row.type, row.price, row.starting ? 'ab起价' : '页面标价', values.count, values.rating, values.sales, values.revenue, analytics.sellingTags(row).join('；'), analytics.countCommentTags(analytics.collectReviews([row], filters().reviewFrom, filters().reviewTo, state.productTag?.scope === 'review' ? state.productTag.value : '')).map(([tag,count]) => `${tag}（${count}）`).join('；'), analytics.collectReviews([row], filters().reviewFrom, filters().reviewTo, state.productTag?.scope === 'review' ? state.productTag.value : '').map((review) => [review.date, review.title, review.body].filter(Boolean).join('：')).join(' | '), row.title, row.analysis?.selling, row.analysis?.advantage, row.href]; });
    const csv = [headers, ...body].map((line) => line.map((value) => `"${String(value ?? '').replace(/^[=+@-]/, "'$&").replace(/"/g, '""')}"`).join(',')).join('\r\n'); const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `致欧科技_OTTO专题分析_${new Date().toISOString().slice(0, 10)}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function bind() {
    ['module', 'brand', 'category', 'query', 'min-price', 'max-price', 'min-reviews', 'min-rating', 'review-from', 'review-to', 'sort'].forEach((id) => {
      let timer;
      $(id).addEventListener($(id).tagName === 'SELECT' ? 'change' : 'input', () => {
        const update = () => { if (id !== 'category') updateCategoryOptions(); state.page = 1; render(); };
        if (id === 'query') { clearTimeout(timer); timer = setTimeout(update, 180); } else update();
      });
    });
    try { const saved = localStorage.getItem('zhio-product-tag-display'); if (['both','review','selling'].includes(saved)) $('product-tag-display').value = saved; } catch (_) {}
    $('summary-tag-display').value = $('product-tag-display').value;
    ['product-tag-display', 'summary-tag-display'].forEach((id) => $(id).addEventListener('change', () => {
      const mode = $(id).value; $('product-tag-display').value = mode; $('summary-tag-display').value = mode;
      try { localStorage.setItem('zhio-product-tag-display', mode); } catch (_) {}
      renderProducts(state.rows); renderReviewTagSummary(state.rows);
    }));
    $('page-size').addEventListener('change', () => { state.page = 1; renderProducts(state.rows); }); $('prev').addEventListener('click', () => { if (state.page > 1) { state.page -= 1; renderProducts(state.rows); } }); $('next').addEventListener('click', () => { state.page += 1; renderProducts(state.rows); }); $('reset').addEventListener('click', resetAllFilters); $('export').addEventListener('click', exportCsv);
    document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => { document.querySelectorAll('.tab').forEach((item) => item.classList.toggle('active', item === tab)); document.querySelectorAll('.tab-panel').forEach((panel) => panel.classList.toggle('active', panel.dataset.panel === tab.dataset.tab)); if (tab.dataset.tab === 'reviews') renderReviews(); renderActiveFilters(); }));
  }

  async function loadReviewParts(manifest) {
    let loaded = 0;
    const parts = await Promise.all(manifest.parts.map(async (file) => {
      const partResponse = await fetch(`./data/zhio-technology/${file}?v=${encodeURIComponent(manifest.updatedAt)}`);
      if (!partResponse.ok) throw new Error('评论分片读取失败');
      const part = await partResponse.json();
      $('loading').textContent = `基础数据已显示，正在后台加载评论 ${++loaded} / ${manifest.parts.length}…`;
      return part;
    }));
    const records = Object.assign({}, ...parts);
    state.data.rows.forEach((row) => { row.reviewSamples = records[row.id] || []; });
    setOptions($('reviews-tag'), [...new Set(state.data.rows.flatMap((row) => (row.reviewSamples || []).flatMap(reviewTags)))].sort((a,b) => a.localeCompare(b,'zh')), '全部标签');
    $('loading').textContent = `已加载 ${state.data.totals.links.toLocaleString()} 条唯一链接，评分/评论数覆盖 ${state.data.totals.reviewCountAvailable.toLocaleString()} 条，已加载 ${state.data.reviewMeta?.collection?.uniqueReviews?.toLocaleString() || 0} 条去重评论（${state.data.reviewMeta?.collection?.records?.toLocaleString() || 0} 条商品关联记录），${state.data.reviewMeta?.collection?.coverage?.complete || 0} 个商品已完整采集，${state.data.reviewMeta?.collection?.coverage?.partial || 0} 个待补齐，${state.data.reviewMeta?.collection?.coverage?.unavailable || 0} 个暂未获取，源工作簿日期 ${state.data.sourceDate}。`;
    render();
  }

  async function init() {
    try {
      const response = await fetch('./data/zhio-technology/catalog.json?v=20261222-fullreviews2', { cache: 'default' }); if (!response.ok) throw new Error('数据文件读取失败'); state.data = await response.json();
      state.data.rows.forEach((row) => { row.reviewSamples = []; });
      setOptions($('module'), state.data.modules.map((item) => item.name), '全部大板块'); setOptions($('brand'), state.data.brands, '全部品牌'); updateCategoryOptions();
      $('reviews-updated').textContent = state.data.reviewMeta?.collection?.updatedAt ? `评论更新 ${new Date(state.data.reviewMeta.collection.updatedAt).toLocaleString('zh-CN', { hour12: false })}` : '';
      $('source-date').textContent = state.data.sourceDate; $('snapshot-date').textContent = `数据快照 ${state.data.dataSnapshot}`; $('refresh-date').textContent = `分析与首图 ${state.data.revisedAt}`; $('coverage-note').textContent = `已加载 ${state.data.totals.links.toLocaleString()} 条唯一链接 · ${state.data.totals.modules} 个大板块 · ${state.data.totals.categories} 个分析品类 · 评论数覆盖 ${state.data.totals.reviewCountAvailable.toLocaleString()} 条 · 评分覆盖 ${state.data.totals.ratingAvailable.toLocaleString()} 条 · 评论正在后台加载`;
      setOptions($('reviews-tag'), [], '全部标签'); bind(); bindAnalytics(); bindProductExplorer(); render();
      $('loading').textContent = '基础数据已显示，评论正在后台加载…';
      if (state.data.reviewManifest) {
        const manifestResponse = await fetch(`${state.data.reviewManifest}?v=20261222-fullreviews2`);
        if (!manifestResponse.ok) throw new Error('评论目录读取失败');
        const manifest = await manifestResponse.json();
        loadReviewParts(manifest).catch((error) => { $('loading').classList.add('error'); $('loading').textContent = `基础数据已加载，评论加载失败：${error.message}`; });
      }
    } catch (error) { $('loading').classList.add('error'); $('loading').textContent = `加载失败：${error.message}`; }
  }
  init();
})();
