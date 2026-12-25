(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const A = window.ZhioAnalytics;
  const DATA_VERSION = '20261225-zhio14';
  const PLAN_KEY = 'zhio-filter-plans-v1';
  const TAG_MODE_KEY = 'zhio-product-tag-display-v2';
  const COLUMN_KEY = 'zhio-product-column-widths-v1';
  const RAIL_KEY = 'zhio-filter-rail-v1';

  const state = {
    data: null, rows: [], reviews: [], reviewsReady: false,
    chosen: { module: [], brand: [], category: [], selling: [], reviewTag: [], city: [] },
    page: 1, reviewPage: 1, cityLimit: 20, matrixMetric: 'links', categoryLimit: 20,
    reviewProduct: '', reviewScopeMode: 'filtered',
    metrics: new Map(), scope: {}, filters: {},
    multiValues: { module: [], brand: [], category: [], selling: [], reviewTag: [], city: [] },
    trend: { level: 'all', selected: [], unit: 'month', metric: 'reviews', range: '365' },
    trendRows: null, trendSeries: null, filterTags: [], cityRows: [], tagOrder: null
  };

  const fmtNum = (value) => Number.isFinite(Number(value)) ? Number(value).toLocaleString('zh-CN') : '—';
  const money = (value) => Number.isFinite(Number(value)) ? `€${Number(value).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—';
  const moneyShort = (value) => {
    if (!Number.isFinite(Number(value))) return '—';
    const n = Number(value);
    if (Math.abs(n) >= 1e6) return `€${(n / 1e6).toFixed(2)}M`;
    if (Math.abs(n) >= 1e4) return `€${(n / 1e3).toFixed(1)}K`;
    return money(n);
  };
  const pct = (n, d) => d ? `${(n / d * 100).toFixed(1)}%` : '0%';
  const median = (values) => {
    const list = values.map(Number).filter(Number.isFinite).sort((a, b) => a - b);
    return list.length ? list[Math.floor((list.length - 1) / 2)] : null;
  };
  const sum = (values) => values.filter(Number.isFinite).reduce((total, value) => total + value, 0);
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
  const fold = (value) => String(value ?? '').toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const tokens = (value) => fold(value).split(/[\s,，、;；/]+/).filter(Boolean);
  const matchTokens = (text, list) => !list.length || list.some((token) => fold(text).includes(token));
  const zhSort = (a, b) => String(a).localeCompare(String(b), 'zh-CN', { numeric: true });
  const rowText = (row) => [row.id, row.title, row.brand, row.category, row.module, row.type,
    row.analysis?.selling, row.analysis?.advantage, row.analysis?.use, row.analysis?.spec, row.analysis?.size].filter(Boolean).join(' ');

  /* ---------------- filters ---------------- */
  const numberField = (id) => { const raw = $(id).value.trim(); return raw === '' ? NaN : Number(raw); };

  function readFilters() {
    return {
      q: $('query').value.trim(), codes: tokens($('codes').value),
      modules: state.chosen.module, brands: state.chosen.brand, categories: state.chosen.category,
      selling: state.chosen.selling, reviewTags: state.chosen.reviewTag, cities: state.chosen.city,
      tagMode: $('tag-mode').value,
      min: numberField('min-price'), max: numberField('max-price'),
      minReviews: numberField('min-reviews'), maxReviews: numberField('max-reviews'),
      minRating: numberField('min-rating'), maxRating: numberField('max-rating'),
      from: $('review-from').value, to: $('review-to').value,
      stars: $('review-stars').value, body: $('body-status').value,
      priceStatus: $('price-status').value, coverage: $('coverage-status').value
    };
  }
  function readScope() {
    const f = state.filters || readFilters();
    return { from: f.from, to: f.to, stars: f.stars, body: f.body, cities: f.cities, tags: f.reviewTags, tagMode: f.tagMode };
  }

  function metricsFor(row) {
    let values = state.metrics.get(row.id);
    if (!values) { values = A.scopedMetrics(row, state.scope); state.metrics.set(row.id, values); }
    return values;
  }

  function baseMatch(row, f) {
    if (f.modules.length && !f.modules.includes(row.module)) return false;
    if (f.brands.length && !f.brands.includes(row.brand)) return false;
    if (f.categories.length && !f.categories.includes(row.category)) return false;
    if (f.q) { const list = tokens(f.q); if (!matchTokens(rowText(row), list)) return false; }
    if (f.codes.length && !f.codes.some((code) => fold(row.id).includes(code) || fold(rowText(row)).includes(code))) return false;
    const price = Number(row.price);
    if (Number.isFinite(f.min) && !(Number.isFinite(price) && price >= f.min)) return false;
    if (Number.isFinite(f.max) && !(Number.isFinite(price) && price <= f.max)) return false;
    if (f.priceStatus === 'known' && !Number.isFinite(price)) return false;
    if (f.priceStatus === 'missing' && Number.isFinite(price)) return false;
    const coverage = row.reviewCoverage?.status;
    if (f.coverage === 'complete' && coverage !== 'complete') return false;
    if (f.coverage === 'partial' && coverage !== 'partial') return false;
    if (f.coverage === 'unavailable' && coverage !== 'unavailable') return false;
    if (f.coverage === 'image' && row.image) return false;
    if (f.selling.length) {
      const tags = A.sellingTags(row);
      const ok = f.tagMode === 'all' ? f.selling.every((tag) => tags.includes(tag)) : f.selling.some((tag) => tags.includes(tag));
      if (!ok) return false;
    }
    if (f.reviewTags.length) {
      const rowTags = new Set();
      (row.reviewSamples || []).forEach((review) => {
        if (f.from && (!review.date || review.date < f.from)) return;
        if (f.to && (!review.date || review.date > f.to)) return;
        (review.reviewTags || []).forEach((tag) => rowTags.add(tag));
      });
      const ok = f.tagMode === 'all' ? f.reviewTags.every((tag) => rowTags.has(tag)) : f.reviewTags.some((tag) => rowTags.has(tag));
      if (!ok) return false;
    }
    if (f.cities.length) {
      const cityList = [...new Set((row.reviewSamples || []).filter((review) => (!f.from || (review.date && review.date >= f.from)) && (!f.to || (review.date && review.date <= f.to)))
        .map((review) => String(review.city || '').trim() || '未提供'))];
      if (!cityList.some((city) => f.cities.includes(city))) return false;
    }
    return true;
  }

  const productSortFields = [
    ['title', '产品', false], ['brand', '品牌 · 细分类', false], ['category', '细分类', false], ['module', '大板块', false],
    ['price', '标价 EUR', true], ['reviews', '评论数', true], ['rating', '评分', true],
    ['sales', '预估销量', true], ['revenue', '销售额 EUR', true], ['selling', '卖点与参数', false]
  ];
  function currentSort() {
    const value = $('sort').value;
    if (value === 'count-desc' || !value) return { key: 'id', direction: 'asc' };
    const split = value.lastIndexOf('-');
    return { key: value.slice(0, split), direction: value.slice(split + 1) };
  }
  function filterRows() {
    const f = state.filters;
    const out = [];
    for (const row of state.data.rows) {
      if (!baseMatch(row, f)) continue;
      const m = metricsFor(row);
      if (Number.isFinite(f.minReviews) && !(Number.isFinite(m.count) && m.count >= f.minReviews)) continue;
      if (Number.isFinite(f.maxReviews) && !(Number.isFinite(m.count) && m.count <= f.maxReviews)) continue;
      if (Number.isFinite(f.minRating) && !(Number.isFinite(m.rating) && m.rating >= f.minRating)) continue;
      if (Number.isFinite(f.maxRating) && !(Number.isFinite(m.rating) && m.rating <= f.maxRating)) continue;
      out.push(row);
    }
    const sort = currentSort();
    return A.sortProductRows(out, sort.key, sort.direction, metricsFor);
  }

  /* ---------------- multi select ---------------- */
  const multiDefs = [
    { key: 'module', label: '大板块' },
    { key: 'brand', label: '品牌' },
    { key: 'category', label: '细分类' },
    { key: 'selling', label: '卖点标签' },
    { key: 'reviewTag', label: '评论标签' },
    { key: 'city', label: '评论城市' }
  ];

  function collectMultiValues() {
    const data = state.data;
    const selling = new Map();
    data.rows.forEach((row) => A.sellingTags(row).forEach((tag) => selling.set(tag, (selling.get(tag) || 0) + 1)));
    const cities = new Map();
    data.rows.forEach((row) => (row.reviewSamples || []).forEach((review) => {
      const city = String(review.city || '').trim() || '未提供';
      cities.set(city, (cities.get(city) || 0) + 1);
    }));
    const tags = new Map();
    data.rows.forEach((row) => (row.reviewSamples || []).forEach((review) => (review.reviewTags || []).forEach((tag) => tags.set(tag, (tags.get(tag) || 0) + 1))));
    state.multiValues = {
      module: data.modules.map((item) => item.name),
      brand: [...data.brands],
      category: [...new Set(data.rows.map((row) => row.category).filter(Boolean))].sort(zhSort),
      selling: [...selling].sort((a, b) => b[1] - a[1]).map(([tag]) => tag),
      reviewTag: [...tags].sort((a, b) => b[1] - a[1]).map(([tag]) => tag),
      city: [...cities].sort((a, b) => b[1] - a[1]).slice(0, 500).map(([city]) => city)
    };
  }

  function buildMultiPanels() {
    const host = $('multi-filters');
    host.replaceChildren();
    multiDefs.forEach((def) => {
      const selected = state.chosen[def.key];
      const values = state.multiValues[def.key] || [];
      const details = document.createElement('details');
      details.className = 'multi';
      details.dataset.multi = def.key;
      details.innerHTML = `<summary>${escapeHtml(def.label)}<small class="selected-count">${selected.length ? `${selected.length} 项` : '全部'}</small></summary><input type="search" class="multi-search" placeholder="搜索${escapeHtml(def.label)}；空格分词按或匹配" aria-label="搜索${escapeHtml(def.label)}"><div class="multi-options"></div>`;
      const list = details.querySelector('.multi-options');
      const search = details.querySelector('input');
      const draw = () => {
        const list_ = tokens(search.value);
        const checked = state.chosen[def.key] || [];
        const shown = values.filter((value) => matchTokens(value, list_));
        list.innerHTML = shown.length ? shown.map((value) => `<label><input type="checkbox" value="${escapeHtml(value)}"${checked.includes(value) ? ' checked' : ''}><span title="${escapeHtml(value)}">${escapeHtml(value)}</span><small data-count="${escapeHtml(value)}"></small></label>`).join('')
          : `<p class="multi-empty">没有匹配项</p>`;
        updateMultiCounts();
      };
      search.addEventListener('input', draw);
      list.addEventListener('change', (event) => {
        const input = event.target.closest('input[type=checkbox]');
        if (!input) return;
        const set = new Set(state.chosen[def.key]);
        if (input.checked) set.add(input.value); else set.delete(input.value);
        state.chosen[def.key] = [...set];
        details.querySelector('.selected-count').textContent = set.size ? `${set.size} 项` : '全部';
        scheduleRender();
      });
      details.addEventListener('toggle', () => { if (details.open) draw(); });
      host.append(details);
      details._draw = draw;
    });
    updateMultiCounts();
  }

  function refreshMulti(key) {
    const details = document.querySelector(`[data-multi="${key}"]`);
    if (!details || !details._draw) return;
    details._draw();
    details.querySelector('.selected-count').textContent = state.chosen[key].length ? `${state.chosen[key].length} 项` : '全部';
  }

  function syncMultiChecks() {
    document.querySelectorAll('[data-multi]').forEach((details) => {
      const key = details.dataset.multi;
      const selected = state.chosen[key] || [];
      let selectedVisible = false;
      details.querySelectorAll('input[type=checkbox]').forEach((input) => {
        input.checked = selected.includes(input.value);
        if (input.checked) selectedVisible = true;
      });
      details.querySelector('.selected-count').textContent = selected.length ? `${selected.length} 项` : '全部';
      if (selected.length && !selectedVisible && !details.open) details.open = true;
    });
  }

  function updateMultiCounts() {
    if (!state.data) return;
    const rowCounts = { module: new Map(), brand: new Map(), category: new Map() };
    const sellCounts = new Map();
    state.rows.forEach((row) => {
      [['module', row.module], ['brand', row.brand], ['category', row.category]].forEach(([key, value]) => {
        if (!value) return;
        rowCounts[key].set(value, (rowCounts[key].get(value) || 0) + 1);
      });
      A.sellingTags(row).forEach((tag) => sellCounts.set(tag, (sellCounts.get(tag) || 0) + 1));
    });
    const tagCounts = new Map(), cityCounts = new Map();
    state.reviews.forEach((review) => {
      A.commentTags(review).forEach((tag) => tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1));
      const city = String(review.city || '').trim() || '未提供';
      cityCounts.set(city, (cityCounts.get(city) || 0) + 1);
    });
    document.querySelectorAll('[data-multi]').forEach((details) => {
      const key = details.dataset.multi;
      details.querySelectorAll('[data-count]').forEach((node) => {
        const value = node.dataset.count;
        const count = key === 'module' || key === 'brand' || key === 'category' ? rowCounts[key].get(value)
          : key === 'selling' ? sellCounts.get(value) : key === 'reviewTag' ? tagCounts.get(value) : cityCounts.get(value);
        node.textContent = count ? count.toLocaleString() : '0';
      });
    });
  }

  /* ---------------- 大板块切换 ---------------- */
  function renderSwitcher() {
    const host = $('module-switcher');
    if (!state.data) return;
    const selected = state.chosen.module;
    const items = [`<button type="button" data-module-switch="" class="${selected.length ? '' : 'active'}" aria-pressed="${selected.length ? 'false' : 'true'}">全部大板块<small>${state.data.totals.links.toLocaleString()}</small></button>`];
    const counts = new Map();
    state.data.rows.forEach((row) => counts.set(row.module, (counts.get(row.module) || 0) + 1));
    state.data.modules.forEach((item) => {
      const active = selected.length === 1 && selected[0] === item.name;
      items.push(`<button type="button" data-module-switch="${escapeHtml(item.name)}" class="${active ? 'active' : ''}" aria-pressed="${active}">${escapeHtml(item.name)}<small>${(counts.get(item.name) || 0).toLocaleString()}</small></button>`);
    });
    host.innerHTML = items.join('');
  }

  /* ---------------- active filters ---------------- */
  function renderActiveFilters() {
    const f = state.filters || {};
    const chips = [];
    const push = (label, key, value, text) => chips.push(`<button type="button" class="active-filter" data-clear-key="${escapeHtml(key)}" data-clear-value="${escapeHtml(value ?? '')}" aria-label="取消条件 ${escapeHtml(label)}">${escapeHtml(label)}${text ? `：${escapeHtml(text)}` : ''}<span aria-hidden="true">×</span></button>`);
    state.chosen.module.forEach((value) => push('大板块', 'module', value, value));
    state.chosen.brand.forEach((value) => push('品牌', 'brand', value, value));
    state.chosen.category.forEach((value) => push('细分类', 'category', value, value));
    state.chosen.selling.forEach((value) => push('卖点标签', 'selling', value, value));
    state.chosen.reviewTag.forEach((value) => push('评论标签', 'reviewTag', value, value));
    state.chosen.city.forEach((value) => push('评论城市', 'city', value, value));
    if (f.q) push('关键词', 'query', '', $('query').value.trim());
    if ($('codes').value.trim()) push('编号', 'codes', '', $('codes').value.trim());
    if (Number.isFinite(f.min) || Number.isFinite(f.max)) push('标价', 'price', '', `€${Number.isFinite(f.min) ? f.min : '不限'}–${Number.isFinite(f.max) ? f.max : '不限'}`);
    if (Number.isFinite(f.minReviews) || Number.isFinite(f.maxReviews)) push('评论数', 'reviews', '', `${Number.isFinite(f.minReviews) ? f.minReviews : '不限'}–${Number.isFinite(f.maxReviews) ? f.maxReviews : '不限'}`);
    if (Number.isFinite(f.minRating) || Number.isFinite(f.maxRating)) push('评分', 'rating', '', `${Number.isFinite(f.minRating) ? f.minRating : '不限'}–${Number.isFinite(f.maxRating) ? f.maxRating : '不限'}`);
    if (f.from) push('评论起始', 'review-from', '', f.from);
    if (f.to) push('评论截止', 'review-to', '', f.to);
    if (f.stars) push('星级', 'review-stars', '', $('review-stars').selectedOptions[0].textContent);
    if (f.body) push('正文', 'body-status', '', $('body-status').selectedOptions[0].textContent);
    if (f.priceStatus) push('标价覆盖', 'price-status', '', $('price-status').selectedOptions[0].textContent);
    if (f.coverage) push('采集覆盖', 'coverage-status', '', $('coverage-status').selectedOptions[0].textContent);
    if (f.tagMode === 'all' && (f.selling.length || f.reviewTags.length)) push('标签匹配', 'tag-mode', '', '同时满足全部');
    if (state.reviewProduct) push('指定产品', 'review-product', '', state.reviewProduct);
    const host = $('active-product-filters');
    host.innerHTML = `<strong>当前条件</strong>${chips.length ? chips.join('') + '<button type="button" class="clear-all-filters" data-clear-key="all">清空全部 ×</button>' : '<span class="muted">未添加筛选条件，当前显示全部 1,147 条链接</span>'}`;
  }

  function clearFilter(key, value) {
    if (key === 'all') { resetFilters(); return; }
    if (['module', 'brand', 'category', 'selling', 'reviewTag', 'city'].includes(key)) {
      state.chosen[key] = state.chosen[key].filter((item) => item !== value);
      syncMultiChecks();
      scheduleRender(true);
      return;
    }
    if (key === 'review-product') { state.reviewProduct = ''; scheduleRender(true); return; }
    if (key === 'price') { $('min-price').value = ''; $('max-price').value = ''; $('price-band').value = ''; scheduleRender(true); return; }
    if (key === 'reviews') { $('min-reviews').value = ''; $('max-reviews').value = ''; scheduleRender(true); return; }
    if (key === 'rating') { $('min-rating').value = ''; $('max-rating').value = ''; scheduleRender(true); return; }
    const field = $(key);
    if (!field) return;
    if (field.tagName === 'SELECT') field.value = key === 'review-stars' || key === 'body-status' || key === 'price-status' || key === 'coverage-status' ? '' : field.options[0].value;
    else field.value = '';
    if (key === 'min-price' || key === 'max-price') $('price-band').value = '';
    scheduleRender(true);
  }

  function resetFilters() {
    state.chosen = { module: [], brand: [], category: [], selling: [], reviewTag: [], city: [] };
    ['query', 'codes', 'min-price', 'max-price', 'min-reviews', 'max-reviews', 'min-rating', 'max-rating', 'review-from', 'review-to'].forEach((id) => { $(id).value = ''; });
    ['price-band', 'review-stars', 'body-status', 'price-status', 'coverage-status'].forEach((id) => { $(id).value = ''; });
    $('tag-mode').value = 'any';
    $('sort').value = 'count-desc';
    state.reviewProduct = ''; state.page = 1; state.reviewPage = 1;
    syncMultiChecks();
    scheduleRender(true);
  }

  /* ---------------- KPI ---------------- */
  function renderKpis(rows) {
    const scoped = A.scopeActive(state.scope);
    const reviewCount = scoped ? state.reviews.length : sum(rows.map((row) => Number(row.reviewCount)));
    const bodySource = state.reviews;
    const bodyCount = bodySource.filter(A.hasText).length;
    const ratings = rows.map((row) => metricsFor(row).rating).filter(Number.isFinite);
    const sales = reviewCount * 20;
    const revenue = sum(rows.map((row) => metricsFor(row).revenue));
    const cards = [
      ['产品链接', fmtNum(rows.length), `占全部 ${pct(rows.length, state.data.totals.links)} · 共 ${state.data.totals.links.toLocaleString()} 条`],
      [scoped ? '筛选内去重评论' : '公开累计评论数', fmtNum(reviewCount), scoped ? `样本区间 ${state.filters.from || '最早'} – ${state.filters.to || '最新'}` : `${fmtNum(rows.filter((row) => Number.isFinite(Number(row.reviewCount))).length)} 条链接有公开评论数`],
      ['评论正文条数', state.reviewsReady ? fmtNum(bodyCount) : '加载中', state.reviewsReady ? `占${scoped ? '筛选内' : '已采集'}评论 ${pct(bodyCount, state.reviews.length)}；其余为仅评分` : '评论数据加载后自动更新'],
      ['预估销量', fmtNum(sales), '评论数 × 20'],
      ['预估销售额', moneyShort(revenue), '预估销量 × 页面标价'],
      ['平均评分', ratings.length ? `${(sum(ratings) / ratings.length).toFixed(2)} / 5` : '—', `${ratings.length.toLocaleString()} 条链接有评分`],
      ['标价中位数', money(median(rows.map((row) => row.price))), `最低 ${money(Math.min(...rows.map((row) => Number(row.price)).filter(Number.isFinite)))}`],
      ['覆盖细分类', fmtNum(new Set(rows.map((row) => row.category).filter(Boolean)).size), `${new Set(rows.map((row) => row.module).filter(Boolean)).size} 个大板块`]
    ];
    $('kpis').innerHTML = cards.map(([label, value, note]) => `<div class="kpi"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong><small>${escapeHtml(note)}</small></div>`).join('');
  }

  /* ---------------- overview ---------------- */
  function renderModuleChart(rows) {
    const counts = new Map();
    rows.forEach((row) => counts.set(row.module, (counts.get(row.module) || 0) + 1));
    const list = [...counts].sort((a, b) => b[1] - a[1]);
    const max = Math.max(1, ...list.map((item) => item[1]));
    $('module-chart').innerHTML = list.map(([name, count]) => `<button type="button" class="bar-row${state.chosen.module.includes(name) ? ' selected' : ''}" aria-pressed="${state.chosen.module.includes(name)}" data-module-filter="${escapeHtml(name)}" title="筛选 ${escapeHtml(name)}"><span class="bar-label">${escapeHtml(name)}</span><span class="bar-track"><span class="bar-fill" style="width:${count / max * 100}%"></span></span><span class="bar-value">${count.toLocaleString()}</span></button>`).join('') || '<p class="muted">当前筛选没有板块数据。</p>';
  }

  function renderPriceChart(rows) {
    const bands = [['€0–20', 0, 20], ['€20–50', 20, 50], ['€50–100', 50, 100], ['€100–200', 100, 200], ['€200 以上', 200, Infinity]];
    const list = bands.map(([label, min, max]) => {
      const subset = rows.filter((row) => Number.isFinite(Number(row.price)) && Number(row.price) >= min && Number(row.price) < max);
      return { label, count: subset.length, revenue: sum(subset.map((row) => metricsFor(row).revenue)), median: median(subset.map((row) => row.price)) };
    });
    const max = Math.max(1, ...list.map((item) => item.count));
    $('price-chart').innerHTML = list.map((item) => `<div class="bar-row"><span class="bar-label">${item.label}</span><span class="bar-track"><span class="bar-fill" style="width:${item.count / max * 100}%"></span></span><span class="bar-value">${item.count}</span><span class="bar-sub">预估销售额 ${moneyShort(item.revenue)} · 中位价 ${money(item.median)}</span></div>`).join('');
  }

  function renderCategoryTable(rows) {
    const groups = new Map();
    rows.forEach((row) => {
      const key = row.category || '未分类';
      const item = groups.get(key) || { name: key, rows: [] };
      item.rows.push(row); groups.set(key, item);
    });
    const sorted = [...groups.values()].sort((a, b) => b.rows.length - a.rows.length || zhSort(a.name, b.name));
    const limit = state.categoryLimit;
    const shown = limit ? sorted.slice(0, limit) : sorted;
    $('category-table').innerHTML = shown.map((item) => {
      const reviews = sum(item.rows.map((row) => Number(metricsFor(row).count)));
      const ratings = item.rows.map((row) => metricsFor(row).rating).filter(Number.isFinite);
      const sales = sum(item.rows.map((row) => Number(metricsFor(row).sales)));
      const revenue = sum(item.rows.map((row) => metricsFor(row).revenue));
      return `<tr><td><button type="button" class="category-link" data-category-filter="${escapeHtml(item.name)}">${escapeHtml(item.name)}</button></td><td class="num">${item.rows.length}</td><td class="num">${money(median(item.rows.map((row) => row.price)))}</td><td class="num">${fmtNum(reviews)}</td><td class="num">${ratings.length ? (sum(ratings) / ratings.length).toFixed(2) : '—'}</td><td class="num">${fmtNum(sales)}</td><td class="num">${money(revenue)}</td></tr>`;
    }).join('') || '<tr><td colspan="7" class="table-empty">当前筛选没有细分类数据。</td></tr>';
  }

  function renderModuleTable(rows) {
    const groups = new Map();
    rows.forEach((row) => {
      const key = row.module || '未归属';
      const item = groups.get(key) || { name: key, rows: [] };
      item.rows.push(row); groups.set(key, item);
    });
    const sorted = [...groups.values()].sort((a, b) => b.rows.length - a.rows.length);
    $('module-table').innerHTML = sorted.map((item) => {
      const reviews = sum(item.rows.map((row) => Number(metricsFor(row).count)));
      const ratings = item.rows.map((row) => metricsFor(row).rating).filter(Number.isFinite);
      return `<tr><td><button type="button" class="module-link" data-module-filter="${escapeHtml(item.name)}">${escapeHtml(item.name)}</button></td><td class="num">${item.rows.length}</td><td class="num">${new Set(item.rows.map((row) => row.category)).size}</td><td class="num">${money(median(item.rows.map((row) => row.price)))}</td><td class="num">${fmtNum(reviews)}</td><td class="num">${ratings.length ? (sum(ratings) / ratings.length).toFixed(2) : '—'}</td><td class="num">${fmtNum(reviews * 20)}</td><td class="num">${money(sum(item.rows.map((row) => metricsFor(row).revenue)))}</td></tr>`;
    }).join('') || '<tr><td colspan="8" class="table-empty">当前筛选没有板块数据。</td></tr>';
  }

  /* ---------------- modules tab ---------------- */
  function renderBrandTable(rows) {
    const groups = new Map();
    rows.forEach((row) => {
      const key = row.brand || '未标注';
      const item = groups.get(key) || { name: key, rows: [] };
      item.rows.push(row); groups.set(key, item);
    });
    const sorted = [...groups.values()].sort((a, b) => b.rows.length - a.rows.length);
    $('brand-benchmark').innerHTML = sorted.map((item) => {
      const prices = item.rows.map((row) => Number(row.price)).filter(Number.isFinite);
      const ratings = item.rows.map((row) => metricsFor(row).rating).filter(Number.isFinite);
      const reviews = sum(item.rows.map((row) => Number(metricsFor(row).count)));
      return `<tr><td><button type="button" class="brand-link" data-brand-filter="${escapeHtml(item.name)}">${escapeHtml(item.name)}</button></td><td class="num">${item.rows.length}</td><td class="num">${new Set(item.rows.map((row) => row.module)).size}</td><td class="num">${new Set(item.rows.map((row) => row.category)).size}</td><td class="num">${money(Math.min(...prices))}</td><td class="num">${money(median(prices))}</td><td class="num">${money(Math.max(...prices))}</td><td class="num">${fmtNum(reviews)}</td><td class="num">${ratings.length ? (sum(ratings) / ratings.length).toFixed(2) : '—'}</td><td class="num">${fmtNum(reviews * 20)}</td><td class="num">${money(sum(item.rows.map((row) => metricsFor(row).revenue)))}</td></tr>`;
    }).join('') || '<tr><td colspan="11" class="table-empty">当前筛选没有品牌数据。</td></tr>';
  }

  function renderMatrix(rows) {
    const brands = [...new Set(rows.map((row) => row.brand || '未标注'))].sort(zhSort);
    const modules = [...new Set(rows.map((row) => row.module || '未归属'))];
    const order = state.data.modules.map((item) => item.name).filter((name) => modules.includes(name)).concat(modules.filter((name) => !state.data.modules.some((item) => item.name === name)));
    const metric = state.matrixMetric;
    const valueOf = (list) => {
      if (metric === 'links') return list.length;
      if (metric === 'reviews') return sum(list.map((row) => Number(metricsFor(row).count)));
      if (metric === 'sales') return sum(list.map((row) => Number(metricsFor(row).sales)));
      return sum(list.map((row) => metricsFor(row).revenue));
    };
    const format = (value) => metric === 'revenue' ? moneyShort(value) : fmtNum(value);
    const head = `<tr><th>大板块</th>${brands.map((brand) => `<th class="num">${escapeHtml(brand)}</th>`).join('')}<th class="num">合计</th></tr>`;
    $('brand-matrix-head').innerHTML = head;
    const body = order.map((moduleName) => {
      const subset = rows.filter((row) => (row.module || '未归属') === moduleName);
      return `<tr><td>${escapeHtml(moduleName)}</td>${brands.map((brand) => { const cell = subset.filter((row) => (row.brand || '未标注') === brand); return `<td class="num matrix-cell">${cell.length ? format(valueOf(cell)) : '<span class="muted">—</span>'}</td>`; }).join('')}<td class="num matrix-cell matrix-total">${format(valueOf(subset))}</td></tr>`;
    });
    body.push(`<tr class="matrix-total"><td>合计</td>${brands.map((brand) => { const cell = rows.filter((row) => (row.brand || '未标注') === brand); return `<td class="num matrix-cell matrix-total">${format(valueOf(cell))}</td>`; }).join('')}<td class="num matrix-cell matrix-total">${format(valueOf(rows))}</td></tr>`);
    $('brand-matrix-body').innerHTML = body.join('') || '<tr><td colspan="3" class="table-empty">当前筛选没有数据。</td></tr>';
  }

  function renderModulePriceTable(rows) {
    const groups = new Map();
    rows.forEach((row) => {
      const key = row.module || '未归属';
      const item = groups.get(key) || { name: key, rows: [] };
      item.rows.push(row); groups.set(key, item);
    });
    const sorted = [...groups.values()].sort((a, b) => b.rows.length - a.rows.length);
    $('module-price-table').innerHTML = sorted.map((item) => {
      const prices = item.rows.map((row) => Number(row.price)).filter(Number.isFinite);
      const ratings = item.rows.map((row) => metricsFor(row).rating).filter(Number.isFinite);
      const moduleScope = { ...state.scope, cities: [] };
      const reviews = A.collectScoped(item.rows, moduleScope);
      const low = reviews.filter((review) => A.starBucket(review.stars) === 'low').length;
      const bodies = reviews.filter(A.hasText).length;
      return `<tr><td>${escapeHtml(item.name)}</td><td class="num">${item.rows.length}</td><td class="num">${money(Math.min(...prices))}</td><td class="num">${money(median(prices))}</td><td class="num">${money(Math.max(...prices))}</td><td class="num">${ratings.length ? (sum(ratings) / ratings.length).toFixed(2) : '—'}</td><td class="num">${fmtNum(low)}</td><td class="num">${pct(low, reviews.length)}</td><td class="num">${fmtNum(bodies)}</td></tr>`;
    }).join('') || '<tr><td colspan="9" class="table-empty">当前筛选没有板块数据。</td></tr>';
  }

  /* ---------------- tags tab ---------------- */
  function tagOrderMap() {
    if (state.tagOrder) return state.tagOrder;
    const sell = new Map(), rev = new Map();
    (state.data?.rows || []).forEach((row) => {
      A.sellingTags(row).forEach((tag) => sell.set(tag, (sell.get(tag) || 0) + 1));
      (row.reviewSamples || []).forEach((review) => (review.reviewTags || []).forEach((tag) => rev.set(tag, (rev.get(tag) || 0) + 1)));
    });
    const sorted = (map) => [...map].sort((a, b) => b[1] - a[1] || zhSort(a[0], b[0])).map(([tag]) => tag);
    state.tagOrder = { selling: sorted(sell), reviewTag: sorted(rev) };
    return state.tagOrder;
  }
  function renderTags(rows) {
    const stats = A.tagStats(rows, state.reviews);
    const modalSelling = state.chosen.selling, modalReview = state.chosen.reviewTag;
    const order = tagOrderMap();
    const byOrder = (list, sequence, selected) => {
      const rank = (item) => { const index = sequence.indexOf(item.tag); return index < 0 ? 9999 : index; };
      const generic = (item) => (A.displayTag(item.tag) === A.aspectTopic(item.tag) ? 1 : 0);
      // 排序主键是评论数（当前筛选内条次数），数量相同再看具体点优先、再按固定顺序，避免刷新后位置跳动
      return [...list].sort((a, b) => {
        const pa = selected.includes(a.tag) ? 0 : 1, pb = selected.includes(b.tag) ? 0 : 1;
        return pa - pb || b.count - a.count || generic(a) - generic(b) || rank(a) - rank(b);
      });
    };
    const kindOf = (item) => (item.type === 'selling' ? 'selling' : item.kind || 'unknown');
    const neg = stats.review.filter((item) => item.kind === 'neg');
    const pos = stats.review.filter((item) => item.kind === 'pos');
    const rest = stats.review.filter((item) => !['neg', 'pos'].includes(item.kind));
    $('tag-count').textContent = `卖点 ${stats.selling.length} 个 · 中差评标签 ${neg.length} 个 · 好评标签 ${pos.length} 个 · 无评论标签 ${rest.length} 个 · 两栏可卡内滚动`;
    $('page-tag-basis').textContent = `分母：当前筛选 ${rows.length.toLocaleString()} 条链接；每条链接每个标签计一次。`;
    $('review-tag-basis').textContent = `分母：当前筛选 ${state.reviews.length.toLocaleString()} 条去重评论；中差评 ${fmtNum(neg.reduce((sum, item) => sum + item.count, 0))} 条次、好评 ${fmtNum(pos.reduce((sum, item) => sum + item.count, 0))} 条次，一条评论可同时命中多个标签。`;
    const barHtml = (item, denominator, groupTotal) => {
      const share = groupTotal && groupTotal !== denominator ? pct(item.count, groupTotal) : pct(item.count, denominator);
      const scaled = groupTotal && groupTotal !== denominator ? groupTotal : denominator;
      return `<div class="tag-bar kind-${kindOf(item)}"><button type="button" data-tag-scope="${item.type === 'selling' ? 'selling' : 'reviewTag'}" data-tag-value="${escapeHtml(item.tag)}" aria-pressed="${(item.type === 'selling' ? modalSelling : modalReview).includes(item.tag)}" title="${escapeHtml(item.tag)}｜占全量 ${pct(item.count, denominator)}"><span>${kindOf(item) === 'neg' ? '<i class="mark">✕</i>' : kindOf(item) === 'pos' ? '<i class="mark">✓</i>' : ''}${escapeHtml(A.displayTag(item.tag))}</span><span class="tag-meta">${fmtNum(item.count)} · ${share}</span></button><div class="track"><i style="width:${scaled ? Math.min(100, item.count / scaled * 100) : 0}%"></i></div></div>`;
    };
    const bars = (list, denominator) => list.map((item) => barHtml(item, denominator)).join('') || '<p class="muted">当前范围暂无标签。</p>';
    $('selling-tag-bars').innerHTML = bars(byOrder(stats.selling, order.selling, modalSelling), rows.length);
    const section = (title, list, note, kind, groupScope) => {
      if (!list.length) return '';
      const total = list.reduce((sum, item) => sum + item.count, 0);
      return `<section class="tag-group kind-${kind}"><h4 class="tag-sub kind-${kind}">${title}<span>${list.length} 个 · ${fmtNum(total)} 条次 · ${groupScope}${note ? ` · ${note}` : ''}</span></h4>${list.map((item) => barHtml(item, state.reviews.length, total)).join('')}</section>`;
    };
    $('review-tag-bars').innerHTML = [
      section('中差评标签', byOrder(neg, order.reviewTag, modalReview), '具体到部件与故障现象', 'neg', '分母为中差评条次'),
      section('好评标签', byOrder(pos, order.reviewTag, modalReview), '具体到优点', 'pos', '分母为好评条次'),
      section('只评分无评论', byOrder(rest.filter((item) => item.tag === '只评分无评论'), order.reviewTag, modalReview), '', 'score', '分母为全部评论'),
      section('未归类主题', byOrder(rest.filter((item) => item.tag !== '只评分无评论'), order.reviewTag, modalReview), '只写笼统好/一般，无法判定具体点', 'unknown', '分母为全部评论')
    ].join('') || '<p class="muted">当前范围暂无评论标签。</p>';
    const typeLabel = { selling: '卖点', neg: '中差评', pos: '好评', score: '只评分', unknown: '未归类' };
    const all = [
      ...stats.selling.map((item) => ({ ...item, type: '卖点', denominator: rows.length })),
      ...stats.review.map((item) => ({ ...item, type: '评论', denominator: state.reviews.length }))
    ].sort((a, b) => b.count - a.count || zhSort(a.tag, b.tag));
    $('tag-table').innerHTML = all.map((item) => `<tr><td><button type="button" class="category-link kind-${kindOf(item)}" data-tag-scope="${item.type === '卖点' ? 'selling' : 'reviewTag'}" data-tag-value="${escapeHtml(item.tag)}" title="${escapeHtml(item.tag)}">${escapeHtml(A.displayTag(item.tag))}</button></td><td>${typeLabel[kindOf(item)] || '评论'}</td><td>${item.topic ? escapeHtml(item.topic) : '—'}</td><td class="num">${fmtNum(item.count)}</td><td class="num">${pct(item.count, item.denominator)}</td><td class="num">${fmtNum(item.brands)}</td><td class="num">${money(item.median)}</td><td class="num">${item.reviews == null ? '—' : fmtNum(item.reviews)}</td><td class="num">${item.lowShare == null ? '—' : pct(item.low, item.count)}</td><td class="num">${item.kind === 'neg' && item.defects?.length && A.displayTag(item.tag) === item.topic ? item.defects.map(escapeHtml).join(' / ') : '—'}</td></tr>`).join('') || '<tr><td colspan="10" class="table-empty">当前筛选没有标签。</td></tr>';
  }

  /* ---------------- trend ---------------- */
  const SERIES_COLORS = ['#5c7fd1', '#61a696', '#eaa36f', '#c07fa0', '#7fa8c9', '#9a8cc9', '#c9a55c', '#6f9f7f'];
  const trendKeyOf = (row) => {
    const level = state.trend.level;
    if (level === 'all') return '__all__';
    if (level === 'product') return row.id;
    return row[level] || '未标注';
  };
  const trendLabelOf = (row) => {
    const level = state.trend.level;
    if (level === 'all') return '全部筛选结果';
    if (level === 'product') return `${row.id} · ${String(row.title || '').slice(0, 28)}`;
    return row[level] || '未标注';
  };
  function trendObjects(rows) {
    const map = new Map();
    rows.forEach((row) => {
      const key = trendKeyOf(row);
      if (!map.has(key)) map.set(key, { key, label: trendLabelOf(row), count: 0, rows: 0 });
      const item = map.get(key);
      item.count += Number(metricsFor(row).count) || 0;
      item.rows += 1;
    });
    return [...map.values()].sort((a, b) => b.count - a.count || zhSort(a.label, b.label));
  }
  function defaultTrendSelection() {
    const objects = trendObjects(state.rows);
    state.trend.selected = objects.slice(0, state.trend.level === 'product' ? 5 : 3).map((item) => item.key);
    renderTrendChips();
  }
  function renderTrendChips() {
    const objects = trendObjects(state.rows);
    const map = new Map(objects.map((item) => [item.key, item.label]));
    $('trend-selected').innerHTML = state.trend.selected.map((key) => `<button type="button" data-remove-target="${escapeHtml(key)}" title="移除">${escapeHtml(map.get(key) || key)} ×</button>`).join('');
  }
  function showTrendOptions() {
    const input = $('trend-target');
    if (input.disabled) return;
    const objects = trendObjects(state.rows);
    const list = tokens(input.value);
    const matched = objects.filter((item) => matchTokens(item.label, list));
    const host = $('trend-options');
    host.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    host.innerHTML = matched.slice(0, 80).map((item) => `<button type="button" role="option" aria-selected="${state.trend.selected.includes(item.key)}" data-trend-option="${escapeHtml(item.key)}">${state.trend.selected.includes(item.key) ? '✓ ' : ''}${escapeHtml(item.label)} · ${fmtNum(item.count)} 条评论</button>`).join('') || '<p>没有匹配对象</p>';
    if (matched.length > 80) host.innerHTML += `<p>已显示前 80 / ${matched.length} 项，请输入关键词缩小范围；全部匹配项参与统计。</p>`;
    $('trend-match-count').textContent = `匹配 ${matched.length} 个对象 · 已选 ${state.trend.selected.length} 个`;
  }
  function closeTrendOptions() { $('trend-options').hidden = true; $('trend-target').setAttribute('aria-expanded', 'false'); }

  function trendDateRange(reviews) {
    const dates = reviews.map((review) => review.date).filter(Boolean).sort();
    if (!dates.length) return { from: '', to: '' };
    const latest = dates[dates.length - 1];
    let from = state.filters.from;
    const to = state.filters.to || latest;
    if (state.trend.range !== 'all') {
      const start = new Date(to + 'T00:00:00Z');
      start.setUTCDate(start.getUTCDate() - Number(state.trend.range) + 1);
      const limit = start.toISOString().slice(0, 10);
      from = from && from > limit ? from : limit;
    }
    return { from, to };
  }

  function renderTrendTable(periods, series, labels, metric) {
    const head = `<tr><th>周期</th>${labels.map((item) => `<th class="num">${escapeHtml(item.label)}</th>`).join('')}<th class="num">合计</th></tr>`;
    $('trend-table-head').innerHTML = head;
    const valuesOf = (period) => labels.map((item) => (series.get(item.key) || []).find((point) => point.period === period));
    const format = metric === 'revenue' ? moneyShort : fmtNum;
    const body = periods.map((period) => {
      const points = valuesOf(period);
      const total = sum(points.map((point) => point ? point[metric] : 0));
      return `<tr><td>${period}</td>${points.map((point) => `<td class="num">${format(point ? point[metric] : 0)}</td>`).join('')}<td class="num matrix-total">${format(total)}</td></tr>`;
    });
    const totals = labels.map((item) => sum((series.get(item.key) || []).map((point) => point[metric])));
    body.push(`<tr class="matrix-total"><td>合计</td>${totals.map((value) => `<td class="num">${format(value)}</td>`).join('')}<td class="num">${format(sum(totals))}</td></tr>`);
    $('trend-table-body').innerHTML = body.join('');
  }

  function renderTrend() {
    const rows = state.rows;
    const objects = trendObjects(rows);
    const map = new Map(objects.map((item) => [item.key, item]));
    const level = state.trend.level;
    const metric = state.trend.metric;
    const unit = state.trend.unit;
    $('trend-target').disabled = level === 'all';
    $('trend-target').placeholder = level === 'all' ? '当前筛选全部商品合计' : '输入名称或编号；空格分词按或匹配';
    state.trend.selected = state.trend.selected.filter((key) => map.has(key));
    if (level !== 'all' && !state.trend.selected.length) state.trend.selected = objects.slice(0, level === 'product' ? 5 : 3).map((item) => item.key);
    renderTrendChips();
    const keys = level === 'all' ? ['__all__'] : state.trend.selected;
    const labels = keys.map((key, index) => ({ key, label: map.get(key)?.label || key, color: SERIES_COLORS[index % SERIES_COLORS.length] }));
    const range = trendDateRange(state.reviews);
    $('trend-note').textContent = state.reviewsReady
      ? `${range.from || '最早'} 至 ${range.to || '最新'} · ${state.reviews.length.toLocaleString()} 条去重评论可用于趋势 · 当前展示 ${labels.length} 个对象 · 点击图内任意位置查看当期数值`
      : '评论数据仍在后台加载，趋势将在加载完成后自动绘制。';
    $('trend-legend').innerHTML = labels.map((item) => `<span><i style="background:${item.color}"></i>${escapeHtml(item.label)}<b data-trend-total="${escapeHtml(item.key)}">${state.reviews.length ? '…' : '—'}</b></span>`).join('');
    const svg = $('trend-chart');
    if (!state.reviews.length || !labels.length) {
      svg.innerHTML = '';
      svg.setAttribute('viewBox', '0 0 900 300');
      $('trend-table-head').innerHTML = ''; $('trend-table-body').innerHTML = '<tr><td class="table-empty">当前筛选没有可绘制的评论样本。</td></tr>';
      return;
    }
    const subset = state.reviews.filter((review) => level === 'all' || keys.includes(trendKeyOf(review.row)));
    const bundle = A.aggregateByKey(subset, unit, (review) => trendKeyOf(review.row), { from: range.from, to: range.to });
    if (!bundle.periods.length) {
      svg.innerHTML = '';
      $('trend-table-head').innerHTML = ''; $('trend-table-body').innerHTML = '<tr><td class="table-empty">所选对象在时间范围内没有评论样本。</td></tr>';
      return;
    }
    const periods = bundle.periods;
    const series = bundle.series;
    state.trendRows = periods; state.trendSeries = series; state.trendLabels = labels;
    $('trend-legend').querySelectorAll('[data-trend-total]').forEach((node) => {
      const key = node.dataset.trendTotal;
      const values = (series.get(key) || []).map((point) => point[metric]);
      node.textContent = metric === 'revenue' ? moneyShort(sum(values)) : fmtNum(sum(values));
    });
    const width = Math.max(760, Math.min(2600, periods.length * 44));
    const height = 300, left = 64, right = width - 22, top = 18, bottom = height - 48;
    const x = (index) => periods.length === 1 ? (left + right) / 2 : left + index * (right - left) / (periods.length - 1);
    const max = Math.max(1, ...labels.flatMap((item) => (series.get(item.key) || []).map((point) => point[metric])));
    const y = (value) => bottom - value / max * (bottom - top);
    const ticks = 4;
    const grid = Array.from({ length: ticks + 1 }, (_, index) => {
      const value = max * index / ticks;
      return `<line x1="${left}" y1="${y(value)}" x2="${right}" y2="${y(value)}" stroke="#e8eef6"/><text x="${left - 8}" y="${y(value) + 4}" text-anchor="end">${metric === 'revenue' ? moneyShort(value) : fmtNum(Math.round(value))}</text>`;
    }).join('');
    const step = Math.max(1, Math.ceil(periods.length / 8));
    const labelText = (period) => unit === 'year' ? period.slice(0, 4) : unit === 'month' ? period.slice(0, 7) : unit === 'week' ? `${period} 周` : period;
    const xLabels = periods.map((period, index) => (index % step === 0 || index === periods.length - 1)
      ? `<text x="${x(index)}" y="${bottom + 18}" text-anchor="${index === 0 ? 'start' : index === periods.length - 1 ? 'end' : 'middle'}">${escapeHtml(labelText(period))}</text>` : '').join('');
    const lines = labels.map((item) => {
      const points = series.get(item.key) || [];
      const path = points.map((point, index) => `${x(index)},${y(point[metric])}`).join(' ');
      const dots = points.length <= 40 ? points.map((point, index) => `<circle cx="${x(index)}" cy="${y(point[metric])}" r="2.4" fill="${item.color}"/>`).join('') : '';
      return `<polyline points="${path}" fill="none" stroke="${item.color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>${dots}`;
    }).join('');
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.style.minWidth = width > 900 ? `${width}px` : '0';
    svg.innerHTML = `${grid}${xLabels}<line class="hover-guide" x1="0" x2="0" y1="${top}" y2="${bottom}" stroke="#91a3bb" stroke-dasharray="4 3" visibility="hidden"/>${lines}<rect x="${left}" y="${top}" width="${right - left}" height="${bottom - top}" fill="transparent" data-hover-area="1"/>`;
    renderTrendTable(periods, series, labels, metric);
    bindTrendHover(svg, periods, series, labels, metric, x, y, width, left, right);
  }

  function bindTrendHover(svg, periods, series, labels, metric, x, y, width, left, right) {
    const tooltip = $('trend-tooltip');
    let active = 0;
    const format = metric === 'revenue' ? money : fmtNum;
    const show = (index, clientX, clientY) => {
      active = Math.max(0, Math.min(periods.length - 1, index));
      const period = periods[active];
      const guide = svg.querySelector('.hover-guide');
      guide.setAttribute('x1', x(active)); guide.setAttribute('x2', x(active)); guide.setAttribute('visibility', 'visible');
      tooltip.innerHTML = `<b>${escapeHtml(period)}</b>${labels.map((item) => {
        const point = (series.get(item.key) || [])[active] || { reviews: 0, sales: 0, revenue: 0 };
        return `<span><i style="background:${item.color}"></i>${escapeHtml(item.label)}<b>${format(point[metric])}</b></span>`;
      }).join('')}`;
      tooltip.hidden = false;
      const rect = svg.getBoundingClientRect();
      const ratio = rect.width / width;
      const anchorX = clientX ?? rect.left + x(active) * ratio;
      const anchorY = clientY ?? rect.top + 40;
      const position = A.tooltipPosition(anchorX, anchorY, tooltip.offsetWidth, tooltip.offsetHeight, document.documentElement.clientWidth, window.innerHeight);
      tooltip.style.left = `${position.left}px`; tooltip.style.top = `${position.top}px`;
    };
    const area = svg.querySelector('[data-hover-area]');
    const handler = (event) => {
      const rect = svg.getBoundingClientRect();
      const px = (event.clientX - rect.left) / rect.width * width;
      const index = periods.length === 1 ? 0 : Math.round((px - left) / (right - left) * (periods.length - 1));
      show(index, event.clientX, event.clientY);
    };
    area.addEventListener('pointermove', handler);
    area.addEventListener('pointerdown', handler);
    svg.addEventListener('pointerleave', () => {
      tooltip.hidden = true;
      svg.querySelector('.hover-guide').setAttribute('visibility', 'hidden');
    });
    area.addEventListener('focus', () => show(active));
  }

  /* ---------------- products ---------------- */
  function productTagGroups(row) {
    const mode = $('product-tag-display').value;
    const selected = A.collectScoped([row], state.scope);
    const comments = A.countCommentTags(selected);
    const chip = (tag, extra) => {
      const kind = extra.scope === 'selling' ? 'selling' : A.tagKind(tag);
      return `<button type="button" class="tiny-tag kind-${kind}${(extra.scope === 'selling' ? state.chosen.selling : state.chosen.reviewTag).includes(tag) ? ' selected' : ''}" data-product-tag="${escapeHtml(tag)}" data-tag-scope="${extra.scope}" title="${escapeHtml(tag)}">${escapeHtml(A.displayTag(tag))}${extra.count ? `<b>${extra.count.toLocaleString()}</b>` : ''}</button>`;
    };
    const list = (items, scope, limit) => {
      const shown = items.slice(0, limit).map((item) => chip(item.tag || item[0], { scope, count: item.count }));
      const rest = items.length - shown.length;
      return shown.join('') + (rest > 0 ? `<span class="tiny-more" title="${items.length} 个标签，仅显示前 ${limit} 个">+${rest}</span>` : '');
    };
    const sellingTags = A.sellingTags(row).map((tag) => ({ tag }));
    const selling = sellingTags.length ? list(sellingTags, 'selling', 4) : '<span class="muted">暂无卖点标签</span>';
    const byCount = (list) => [...list].sort((a, b) => (A.displayTag(a[0]) === A.aspectTopic(a[0]) ? 1 : 0) - (A.displayTag(b[0]) === A.aspectTopic(b[0]) ? 1 : 0) || b[1] - a[1]);
    const neg = byCount(comments.filter(([tag]) => A.tagKind(tag) === 'neg'));
    const pos = byCount(comments.filter(([tag]) => A.tagKind(tag) === 'pos'));
    const other = comments.filter(([tag]) => !['neg', 'pos'].includes(A.tagKind(tag)));
    const group = (mark, items, cls) => items.length ? `<div class="product-tag-line ${cls}"><em>${mark}</em>${list(items.map(([tag, count]) => ({ tag, count })), 'reviewTag', 3)}</div>` : '';
    const review = comments.length
      ? `${group('✕', neg, 'neg')}${group('✓', pos, 'pos')}${group('·', other, 'flat')}`
      : '<span class="muted">筛选内暂无评论标签</span>';
    return `${mode !== 'review' ? `<section class="product-tag-group selling-tags"><h4>卖点标签 <small>${sellingTags.length}</small></h4>${selling}</section>` : ''}${mode !== 'selling' ? `<section class="product-tag-group comment-tags"><h4>评论标签 <small>${selected.length.toLocaleString()} 条</small></h4>${review}</section>` : ''}`;
  }

  function coverageText(row) {
    const coverage = row.reviewCoverage || {};
    const count = (row.reviewSamples || []).length;
    const total = Number.isFinite(coverage.publicCount) ? coverage.publicCount : row.reviewCount;
    return `已采集 ${count.toLocaleString()} / ${Number.isFinite(total) ? Number(total).toLocaleString() : '未知'} · ${coverage.status === 'complete' ? '完整' : count ? '待补齐' : '暂未获取'}${coverage.publicCount ? ` · 公开 ${coverage.publicCount}` : ''}${coverage.reason ? ` · ${coverage.reason}` : ''}`;
  }

  function renderProducts(rows) {
    const pageSize = Number($('page-size').value);
    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    state.page = Math.min(state.page, pages);
    const start = (state.page - 1) * pageSize;
    const list = rows.slice(start, start + pageSize);
    const scoped = A.scopeActive(state.scope);
    $('result-count').textContent = `当前筛选 ${rows.length.toLocaleString()} 条 · ${scoped ? '评论数、评分、预估销量与销售额按筛选内已采集评论计算' : '数值为所选商品的公开累计数据'}；采集完整度见各商品标注`;
    document.querySelectorAll('.product-table [data-metric-heading]').forEach((head) => { head.textContent = `${scoped ? '筛选' : '累计'}${head.dataset.metricHeading}`; });
    updateSortHeaders();
    $('product-table').innerHTML = list.map((row) => {
      const values = metricsFor(row);
      const analysis = row.analysis || {};
      const spec = [analysis.size, analysis.spec].filter(Boolean).join(' · ');
      const f = state.filters;
      const reviews = state.reviewProduct === row.id ? A.collectScoped([row], { ...state.scope, cities: [], tags: [], stars: '', body: '' }) : A.collectScoped([row], state.scope);
      const preview = reviews.length ? `<details class="review-details" data-preview-product="${escapeHtml(row.id)}"><summary>筛选内 ${reviews.length} 条 · 展开预览</summary><div class="review-preview"></div></details>` : '<span class="muted">当前筛选暂无评论</span>';
      return `<tr><td><img class="product-img" src="${escapeHtml(row.image || '')}" alt="${escapeHtml(row.brand || '')}" loading="lazy" onerror="this.removeAttribute('src');this.alt='暂无主图';"></td><td><div class="product-title" title="${escapeHtml(row.title)}">${escapeHtml(row.title || '未命名产品')}</div><div class="product-sub"><a class="inline-link product-code" href="${escapeHtml(row.href)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(row.title || '')}">${escapeHtml(row.id)} ↗</a> · ${escapeHtml(row.type || '')}</div><div class="product-actions"><a class="inline-link" href="${escapeHtml(row.href)}" target="_blank" rel="noopener noreferrer">OTTO 链接 ↗</a><button type="button" class="inline-link" data-product-reviews="${escapeHtml(row.id)}">评论 ${fmtNum((row.reviewSamples || []).length)} 条 →</button></div></td><td>${escapeHtml(row.brand || '未标注')}<div class="product-sub">${escapeHtml(row.category || '未分类')}</div></td><td>${escapeHtml(row.module || '—')}</td><td class="num">${money(row.price)}<div class="product-sub">${escapeHtml(row.starting ? 'ab 起价' : '页面标价')}</div></td><td class="num">${fmtNum(values.count)}</td><td class="num">${Number.isFinite(values.rating) ? `${values.rating.toFixed(2)} / 5` : '待补'}</td><td class="num">${Number.isFinite(values.sales) ? fmtNum(values.sales) : '待补'}</td><td class="num">${Number.isFinite(values.revenue) ? money(values.revenue) : '待补'}</td><td>${productTagGroups(row)}</td><td><button type="button" class="view-product-reviews" data-product-reviews="${escapeHtml(row.id)}">查看此商品全部评论（${(row.reviewSamples || []).length}） →</button><p class="review-coverage">${escapeHtml(coverageText(row))}</p><button type="button" class="view-product-reviews filtered-review-button" data-product-reviews="${escapeHtml(row.id)}" data-review-scope="filtered">查看筛选内评论（${reviews.length.toLocaleString()}） →</button>${preview}</td><td class="selling">${spec ? `<div class="product-spec">尺寸 / 规格：${escapeHtml(spec)}</div>` : '<span class="muted">未解析规格</span>'}${analysis.advantage ? `<div class="product-spec">${escapeHtml(analysis.advantage)}</div>` : ''}${analysis.use ? `<div class="product-spec">用途：${escapeHtml(analysis.use)}</div>` : ''}</td><td><a class="source-link" href="${escapeHtml(row.href)}" target="_blank" rel="noopener noreferrer">打开 OTTO ↗</a></td></tr>`;
    }).join('') || '<tr><td colspan="13" class="table-empty">当前筛选暂无产品，请调整筛选条件。</td></tr>';
    $('page-info').textContent = `${state.page} / ${pages}`;
    $('prev').disabled = state.page <= 1; $('next').disabled = state.page >= pages;
  }

  function updateSortHeaders() {
    const selected = currentSort();
    document.querySelectorAll('[data-product-sort]').forEach((button) => {
      const key = button.dataset.productSort;
      const active = selected.key === key && $('sort').value !== 'count-desc';
      const initial = productSortFields.find(([field]) => field === key)?.[2] ? 'desc' : 'asc';
      const shown = active ? selected.direction : initial;
      const next = active ? (selected.direction === 'asc' ? 'desc' : 'asc') : initial;
      const label = button.querySelector('.sort-label').textContent;
      button.querySelector('.sort-arrow').textContent = shown === 'asc' ? '↑' : '↓';
      button.closest('th').setAttribute('aria-sort', active ? (shown === 'asc' ? 'ascending' : 'descending') : 'none');
      button.classList.toggle('sorted', active);
      button.setAttribute('aria-label', `${label}${active ? `，当前${shown === 'asc' ? '升序' : '降序'}` : ''}；点击${next === 'asc' ? '升序' : '降序'}排列`);
      button.title = `${active ? `当前${shown === 'asc' ? '升序' : '降序'}；` : ''}点击${next === 'asc' ? '升序' : '降序'}排列`;
    });
  }

  function bindProductColumnWidths() {
    const table = document.querySelector('.product-table');
    const defaults = [68, 236, 124, 104, 92, 84, 78, 92, 108, 210, 200, 262, 76];
    const minimums = [66, 150, 96, 90, 80, 70, 70, 78, 92, 120, 150, 150, 76];
    let widths = [...defaults];
    try {
      const saved = JSON.parse(localStorage.getItem(COLUMN_KEY));
      if (Array.isArray(saved) && saved.length === defaults.length) widths = saved.map((value, index) => Number.isFinite(value) ? Math.min(900, Math.max(minimums[index], value)) : defaults[index]);
    } catch (_) { /* storage unavailable */ }
    const group = document.createElement('colgroup');
    group.innerHTML = defaults.map(() => '<col>').join('');
    table.prepend(group);
    const columns = [...group.children];
    const apply = () => { columns.forEach((column, index) => { column.style.width = `${widths[index]}px`; }); table.style.width = `${sum(widths)}px`; };
    const save = () => { try { localStorage.setItem(COLUMN_KEY, JSON.stringify(widths)); } catch (_) { /* ignore */ } };
    table.querySelectorAll('th').forEach((header, index) => {
      const handle = document.createElement('span');
      handle.className = 'column-resizer'; handle.tabIndex = 0;
      handle.setAttribute('role', 'separator'); handle.setAttribute('aria-orientation', 'vertical');
      handle.setAttribute('aria-label', `调整${header.querySelector('.sort-label')?.textContent || header.textContent}列宽`);
      handle.title = '拖动调整列宽；双击恢复此列；方向键微调';
      const update = (value) => { widths[index] = Math.max(minimums[index], Math.min(900, value)); apply(); handle.setAttribute('aria-valuenow', String(Math.round(widths[index]))); };
      handle.setAttribute('aria-valuemin', minimums[index]); handle.setAttribute('aria-valuemax', '900'); handle.setAttribute('aria-valuenow', widths[index]);
      handle.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        event.preventDefault(); event.stopPropagation();
        const startX = event.clientX, startWidth = widths[index];
        handle.setPointerCapture(event.pointerId);
        document.body.classList.add('resizing-columns');
        const move = (e) => update(startWidth + e.clientX - startX);
        const finish = () => {
          handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', finish);
          handle.removeEventListener('pointercancel', finish); handle.removeEventListener('lostpointercapture', finish);
          document.body.classList.remove('resizing-columns'); save();
        };
        handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', finish);
        handle.addEventListener('pointercancel', finish); handle.addEventListener('lostpointercapture', finish);
      });
      handle.addEventListener('dblclick', () => { update(defaults[index]); save(); });
      handle.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault(); update(widths[index] + (event.key === 'ArrowLeft' ? -10 : 10)); save();
      });
      header.append(handle);
    });
    $('reset-columns').addEventListener('click', () => {
      widths = [...defaults]; apply();
      table.querySelectorAll('.column-resizer').forEach((handle, index) => handle.setAttribute('aria-valuenow', String(widths[index])));
      save();
    });
    apply();
  }

  /* ---------------- reviews ---------------- */
  function reviewSource() {
    if (!state.reviewProduct) return state.reviews;
    const row = state.data.rows.find((item) => item.id === state.reviewProduct);
    if (!row) return [];
    if (state.reviewScopeMode === 'all') return A.collectReviews([row]);
    return A.collectScoped([row], state.scope);
  }
  function filteredReviewList() {
    const query = tokens($('reviews-query').value);
    const city = tokens($('reviews-city').value);
    const tag = state.filterTags[0] || '';
    const sort = $('reviews-sort').value;
    return reviewSource().filter((review) => {
      if (tag && !A.commentTags(review).includes(tag)) return false;
      if (city.length && !matchTokens(String(review.city || ''), city)) return false;
      if (query.length && !matchTokens([review.body, review.title, review.author, review.row?.title, review.row?.id].filter(Boolean).join(' '), query)) return false;
      return true;
    }).sort((a, b) => {
      if (sort === 'low' || sort === 'high') return (Number(a.stars) - Number(b.stars)) * (sort === 'low' ? 1 : -1) || String(b.date).localeCompare(String(a.date));
      return String(a.date).localeCompare(String(b.date)) * (sort === 'oldest' ? 1 : -1);
    });
  }

  function renderReviews() {
    const product = state.data.rows.find((row) => row.id === state.reviewProduct);
    $('reviews-product-filter').innerHTML = product ? `<span>仅查看商品：${escapeHtml(product.id)} · ${escapeHtml(product.title)}<br>${state.reviewScopeMode === 'all' ? '该商品全部已采集评论，不受筛选限制' : '该商品筛选内评论，跟随日期、星级、城市与标签'}；${escapeHtml(coverageText(product))}</span><button type="button" class="active-filter" data-clear-key="review-product">取消商品筛选 ×</button>` : '';
    const rows = filteredReviewList();
    state.filteredReviewRows = rows;
    const size = Number($('reviews-size').value);
    const pages = Math.max(1, Math.ceil(rows.length / size));
    state.reviewPage = Math.min(state.reviewPage, pages);
    const start = (state.reviewPage - 1) * size;
    const bodies = rows.filter(A.hasText).length;
    $('reviews-summary').textContent = `当前 ${rows.length.toLocaleString()} 条 / ${product ? '指定商品' : '产品筛选'}内 ${reviewSource().length.toLocaleString()} 条去重评论 · ${bodies.toLocaleString()} 条含正文 · 第 ${rows.length ? start + 1 : 0}–${Math.min(start + size, rows.length)} 条`;
    const counts = new Map();
    reviewSource().forEach((review) => A.commentTags(review).forEach((tag) => counts.set(tag, (counts.get(tag) || 0) + 1)));
    const chipBtn = (tag, count) => `<button type="button" class="review-tag kind-${A.tagKind(tag)}${state.filterTags.includes(tag) ? ' selected' : ''}" data-review-tag="${escapeHtml(tag)}" aria-pressed="${state.filterTags.includes(tag)}" title="${escapeHtml(tag)}"><b>${A.tagKind(tag) === 'neg' ? '✕ ' : A.tagKind(tag) === 'pos' ? '✓ ' : ''}${escapeHtml(A.displayTag(tag))}</b><em>${fmtNum(count)}</em></button>`;
    const concreteRank = (tag) => (A.displayTag(tag) === A.aspectTopic(tag) ? 1 : 0);
    const groupOf = (kind) => [...counts].filter(([tag]) => A.tagKind(tag) === kind).sort((a, b) => b[1] - a[1] || concreteRank(a[0]) - concreteRank(b[0]) || a[0].localeCompare(b[0], 'zh'));
    $('reviews-tags').innerHTML = [
      { kind: 'neg', title: '中差评标签', note: '✕ 具体到部件与故障' },
      { kind: 'pos', title: '好评标签', note: '✓ 具体到优点' },
      { kind: 'score', title: '只评分无评论', note: '未提供文字' },
      { kind: 'unknown', title: '未归类主题', note: '只说笼统好/一般' }
    ].map((group) => {
      const items = groupOf(group.kind);
      return items.length ? `<div class="review-tag-group"><h5 class="kind-${group.kind}">${group.title}<span>${items.length} 个 · ${group.note}</span></h5><div class="review-tag-row">${items.map(([tag, count]) => chipBtn(tag, count)).join('')}</div></div>` : '';
    }).join('') || '<p class="muted">当前范围暂无标签。</p>';
    $('reviews-list').innerHTML = rows.slice(start, start + size).map((review) => `<article class="comment-card"><div class="comment-top"><span class="comment-stars">${'★'.repeat(Math.max(0, Math.min(5, Number(review.stars) || 0)))} <small>${escapeHtml(review.stars || '—')} / 5</small></span><time>${escapeHtml(review.date || '日期未知')}</time></div><a class="comment-product" href="${escapeHtml(review.row?.href || '#')}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(review.row?.title || '')}">${escapeHtml(review.row?.id || '商品')} ↗</a><div class="review-meta">${escapeHtml(review.row?.brand || '')} · ${escapeHtml(review.row?.category || '')} · ${escapeHtml(review.city || '城市未提供')} · ${escapeHtml(review.author || '匿名')}</div>${review.title ? `<h3>${escapeHtml(review.title)}</h3>` : ''}${review.body ? `<p class="comment-body">${escapeHtml(review.body)}</p>` : `<p class="muted">${review.title ? '该记录仅提供评论标题，没有单独正文。' : '仅评分，未提供文字评论。'}</p>`}<div class="comment-tags">${A.commentTags(review).map((tag) => `<button type="button" class="tiny-tag kind-${A.tagKind(tag)}" data-review-tag="${escapeHtml(tag)}" title="${escapeHtml(tag)}">${A.tagKind(tag) === 'neg' ? '✕ ' : A.tagKind(tag) === 'pos' ? '✓ ' : ''}${escapeHtml(A.displayTag(tag))}</button>`).join('')}</div></article>`).join('') || '<p class="empty-state">没有符合条件的评论，请调整筛选。</p>';
    $('reviews-page').textContent = `${state.reviewPage} / ${pages}`;
    $('reviews-prev').disabled = state.reviewPage <= 1; $('reviews-next').disabled = state.reviewPage >= pages;
    renderStarBars();
    renderCityRanking();
    renderQuickFilters();
  }

  function renderQuickFilters() {
    const f = state.filters;
    const items = [
      ['全部星级', !f.stars && !f.body, () => { $('review-stars').value = ''; $('body-status').value = ''; }],
      ['1–2 星', f.stars === 'low', () => { $('review-stars').value = 'low'; }],
      ['3 星', f.stars === 'mid', () => { $('review-stars').value = 'mid'; }],
      ['4–5 星', f.stars === 'high', () => { $('review-stars').value = 'high'; }],
      ['有文字', f.body === 'text', () => { $('body-status').value = 'text'; }],
      ['仅评分', f.body === 'rating', () => { $('body-status').value = 'rating'; }]
    ];
    const host = $('review-quick-filters');
    host.innerHTML = items.map((item, index) => `<button type="button" data-quick="${index}" aria-pressed="${item[1]}">${escapeHtml(item[0])}</button>`).join('');
    host.querySelectorAll('[data-quick]').forEach((button) => {
      button.addEventListener('click', () => { items[Number(button.dataset.quick)][2](); scheduleRender(true); });
    });
  }

  function renderStarBars() {
    const scope = { ...state.scope, cities: [], stars: '' };
    const reviews = A.collectScoped(state.rows, scope);
    const counts = A.starCounts(reviews);
    const total = reviews.length;
    const max = Math.max(1, ...[1, 2, 3, 4, 5].map((star) => counts[star]));
    $('star-bars').innerHTML = [5, 4, 3, 2, 1].map((star) => `<div class="bar-row"><span class="bar-label">${star} 星</span><span class="bar-track"><span class="bar-fill" style="width:${counts[star] / max * 100}%"></span></span><span class="bar-value">${fmtNum(counts[star])} · ${pct(counts[star], total)}</span></div>`).join('') + `<p class="muted tiny">去重评论 ${fmtNum(total)} 条，另有 ${fmtNum(counts.unknown)} 条星级缺失。</p>`;
  }

  function renderCityRanking() {
    const scope = { ...state.scope, cities: [] };
    const reviews = A.collectScoped(state.rows, scope);
    const stats = A.cityStats(reviews);
    state.cityRows = stats;
    const shown = stats.slice(0, state.cityLimit);
    $('review-city-count').textContent = `${stats.length.toLocaleString()} 个城市 / 地区 · 当前显示 ${shown.length}`;
    $('review-city-ranking').innerHTML = shown.map((item, index) => `<tr class="city-row" data-city="${escapeHtml(item.city)}"><td class="num">${index + 1}</td><td><button type="button" class="category-link" data-city-filter="${escapeHtml(item.city)}">${escapeHtml(item.city)}</button></td><td class="num">${fmtNum(item.count)}</td><td class="num">${fmtNum(item.bodies)}</td><td class="num">${fmtNum(item.low)}</td><td class="num">${item.avg ? item.avg.toFixed(2) : '—'}</td><td class="num">${fmtNum(item.sales)}</td></tr>`).join('') || '<tr><td colspan="7" class="table-empty">当前筛选没有城市数据。</td></tr>';
    $('more-cities').hidden = shown.length >= stats.length;
    $('clear-review-city').hidden = !state.chosen.city.length;
  }

  /* ---------------- render pipeline ---------------- */
  function updateCategoryLimitUI() { state.categoryLimit = Number($('category-limit').value); }

  function render() {
    if (!state.data) return;
    state.filters = readFilters();
    state.scope = readScope();
    state.metrics = new Map();
    state.rows = filterRows();
    state.reviews = state.reviewsReady ? A.collectScoped(state.rows, state.scope) : [];
    renderSwitcher();
    renderActiveFilters();
    renderKpis(state.rows);
    renderModuleChart(state.rows);
    renderPriceChart(state.rows);
    renderCategoryTable(state.rows);
    renderModuleTable(state.rows);
    renderBrandTable(state.rows);
    renderMatrix(state.rows);
    renderModulePriceTable(state.rows);
    renderTags(state.rows);
    renderTrend();
    renderProducts(state.rows);
    if (document.querySelector('[data-panel="reviews"]').classList.contains('active')) renderReviews();
    else { renderQuickFilters(); }
    updateMultiCounts();
  }

  let renderTimer = null;
  function scheduleRender(resetPage = true) {
    if (resetPage) { state.page = 1; }
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, 90);
  }

  /* ---------------- export ---------------- */
  function downloadCsv(headers, rows, name) {
    const csv = [headers, ...rows].map((row) => row.map((value) => `"${String(value ?? '').replace(/^[=+@-]/, "'$&").replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function exportProducts() {
    const headers = ['记录ID', '大板块', '品牌', '细分类', '类型', '标价EUR', '价格口径', '评论数', '评分', '评论正文条数', '预估销量', '销售额EUR', '卖点标签', '评论标签', '标题', '尺寸', '规格', '中文买点', '优势', '用途', '评论采集状态', '已采集评论', '公开评论数', '链接'];
    const body = state.rows.map((row) => {
      const values = metricsFor(row);
      const reviews = A.collectScoped([row], state.scope);
      return [row.id, row.module, row.brand, row.category, row.type, row.price, row.starting ? 'ab起价' : '页面标价', values.count, values.rating, values.bodies ?? (A.scopeActive(state.scope) ? reviews.filter(A.hasText).length : ''), values.sales, values.revenue,
        A.sellingTags(row).join('；'), A.countCommentTags(reviews).map(([tag, count]) => `${tag}（${count}）`).join('；'), row.title, row.analysis?.size, row.analysis?.spec, row.analysis?.selling, row.analysis?.advantage, row.analysis?.use,
        row.reviewCoverage?.status || '', reviews.length, row.reviewCoverage?.publicCount ?? row.reviewCount, row.href];
    });
    downloadCsv(headers, body, `致欧科技_OTTO专题明细_${new Date().toISOString().slice(0, 10)}.csv`);
  }

  function exportReviews() {
    const rows = state.filteredReviewRows || filteredReviewList();
    downloadCsv(['日期', '星级', '标题', '评论正文', '评论标签', '城市', '作者', '品牌', '品类', '产品ID', '产品链接'],
      rows.map((review) => [review.date, review.stars, review.title, review.body, A.commentTags(review).join('；'), review.city, review.author, review.row?.brand, review.row?.category, review.row?.id, review.row?.href]),
      '致欧科技_筛选评论.csv');
  }

  function exportTrend() {
    if (!state.trendRows || !state.trendSeries) return;
    const labels = state.trendLabels || [];
    const rows = [];
    state.trendRows.forEach((period) => {
      labels.forEach((item) => {
        const point = (state.trendSeries.get(item.key) || []).find((entry) => entry.period === period);
        rows.push([period, item.label, point ? point.reviews : 0, point ? point.sales : 0, point ? point.revenue.toFixed(2) : '0.00']);
      });
    });
    downloadCsv(['周期起始日期', '对象', '评论数_样本', '预估销量_评论乘20', '预估销售额EUR_目录标价'], rows, `致欧科技_趋势_${new Date().toISOString().slice(0, 10)}.csv`);
  }

  /* ---------------- plans ---------------- */
  const PLAN_FIELDS = ['query', 'codes', 'min-price', 'max-price', 'min-reviews', 'max-reviews', 'min-rating', 'max-rating', 'review-from', 'review-to', 'price-band', 'review-stars', 'body-status', 'price-status', 'coverage-status', 'tag-mode', 'sort'];
  function readPlans() {
    try { const raw = JSON.parse(localStorage.getItem(PLAN_KEY)); return raw && typeof raw === 'object' ? raw : {}; } catch (_) { return {}; }
  }
  function writePlans(plans) { try { localStorage.setItem(PLAN_KEY, JSON.stringify(plans)); } catch (_) { /* ignore */ } }
  function planOptions() {
    const plans = readPlans();
    const names = Object.keys(plans).sort(zhSort);
    $('plan-select').innerHTML = `<option value="">选择已存方案（${names.length}）</option>` + names.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
  }
  function savePlan() {
    const name = $('plan-name').value.trim();
    if (!name) { $('plan-status').textContent = '请先填写方案名称。'; return; }
    const plans = readPlans();
    const fields = {};
    PLAN_FIELDS.forEach((id) => { fields[id] = $(id).value; });
    plans[name] = { fields, chosen: JSON.parse(JSON.stringify(state.chosen)), savedAt: new Date().toISOString() };
    writePlans(plans); planOptions();
    $('plan-name').value = '';
    $('plan-status').textContent = `已保存方案「${name}」，保存在本机浏览器。`;
  }
  function loadPlan() {
    const name = $('plan-select').value;
    if (!name) { $('plan-status').textContent = '请选择要加载的方案。'; return; }
    const plan = readPlans()[name];
    if (!plan) return;
    PLAN_FIELDS.forEach((id) => { if (plan.fields && plan.fields[id] != null) $(id).value = plan.fields[id]; });
    const chosen = plan.chosen || {};
    Object.keys(state.chosen).forEach((key) => { state.chosen[key] = Array.isArray(chosen[key]) ? chosen[key] : []; });
    state.page = 1; state.reviewPage = 1;
    syncMultiChecks();
    scheduleRender(true);
    $('plan-status').textContent = `已加载方案「${name}」。`;
  }
  function deletePlan() {
    const name = $('plan-select').value;
    if (!name) { $('plan-status').textContent = '请选择要删除的方案。'; return; }
    const plans = readPlans();
    delete plans[name]; writePlans(plans); planOptions();
    $('plan-status').textContent = `已删除方案「${name}」。`;
  }

  /* ---------------- events ---------------- */
  function bind() {
    $('sort').innerHTML = '<option value="count-desc">默认顺序</option>' + productSortFields.flatMap(([key, label]) => ['asc', 'desc'].map((direction) => `<option value="${key}-${direction}">${escapeHtml(label)}${direction === 'asc' ? '升序 ↑' : '降序 ↓'}</option>`)).join('');
    ['query', 'codes', 'review-from', 'review-to'].forEach((id) => {
      let timer = null;
      $(id).addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (id === 'review-from' || id === 'review-to') { const from = $('review-from').value, to = $('review-to').value; if (from && to && from > to) { $('plan-status').textContent = ''; } }
          scheduleRender(true);
        }, id === 'query' || id === 'codes' ? 200 : 60);
      });
      $(id).addEventListener('change', () => scheduleRender(true));
    });
    ['min-price', 'max-price', 'min-reviews', 'max-reviews', 'min-rating', 'max-rating', 'review-stars', 'body-status', 'price-status', 'coverage-status', 'tag-mode'].forEach((id) => {
      $(id).addEventListener('change', () => {
        if (id === 'min-price' || id === 'max-price') $('price-band').value = '';
        scheduleRender(true);
      });
    });
    $('price-band').addEventListener('change', () => {
      const [min = '', max = ''] = $('price-band').value.split(',');
      $('min-price').value = min; $('max-price').value = max;
      scheduleRender(true);
    });
    $('category-limit').addEventListener('change', () => { updateCategoryLimitUI(); renderCategoryTable(state.rows); });
    $('matrix-metric').addEventListener('change', () => { state.matrixMetric = $('matrix-metric').value; renderMatrix(state.rows); });
    $('sort').addEventListener('change', () => scheduleRender(true));
    $('reset').addEventListener('click', resetFilters);
    $('export').addEventListener('click', exportProducts);
    $('reviews-export').addEventListener('click', exportReviews);
    $('trend-export').addEventListener('click', exportTrend);
    $('plan-save').addEventListener('click', savePlan);
    $('plan-load').addEventListener('click', loadPlan);
    $('plan-delete').addEventListener('click', deletePlan);
    const railHidden = () => document.querySelector('.layout').classList.contains('filters-hidden');
    const setRail = (hidden, persist = true) => {
      document.querySelector('.layout').classList.toggle('filters-hidden', hidden);
      const show = $('filters-show');
      show.hidden = !hidden;
      show.setAttribute('aria-expanded', String(!hidden));
      $('filters-toggle').setAttribute('aria-expanded', String(!hidden));
      if (!hidden) $('filters-panel').scrollTop = 0;
      if (persist) { try { localStorage.setItem(RAIL_KEY, hidden ? 'hidden' : 'shown'); } catch (_) { /* ignore */ } }
    };
    $('filters-toggle').addEventListener('click', () => {
      if (window.matchMedia && window.matchMedia('(max-width:780px)').matches) {
        const body = $('filter-body');
        const collapsed = body.classList.toggle('collapsed');
        $('filters-toggle').textContent = collapsed ? '展开' : '收起';
        $('filters-toggle').setAttribute('aria-expanded', String(!collapsed));
        return;
      }
      setRail(!railHidden());
    });
    $('filters-show').addEventListener('click', () => setRail(false));
    try { if (localStorage.getItem(RAIL_KEY) === 'hidden') setRail(true, false); } catch (_) { /* ignore */ }
    if (window.matchMedia && window.matchMedia('(max-width:780px)').matches) {
      $('filter-body').classList.add('collapsed');
      $('filters-toggle').textContent = '展开';
      $('filters-toggle').setAttribute('aria-expanded', 'false');
    }
    $('module-switcher').addEventListener('click', (event) => {
      const button = event.target.closest('[data-module-switch]');
      if (!button) return;
      const value = button.dataset.moduleSwitch;
      const already = state.chosen.module.length === 1 && state.chosen.module[0] === value;
      state.chosen.module = !value || already ? [] : [value];
      syncMultiChecks();
      scheduleRender(true);
    });
    $('module-chart').addEventListener('click', (event) => {
      const button = event.target.closest('[data-module-filter]');
      if (!button) return;
      const value = button.dataset.moduleFilter;
      state.chosen.module = state.chosen.module.includes(value) ? state.chosen.module.filter((item) => item !== value) : [value];
      syncMultiChecks(); scheduleRender(true);
    });
    $('category-table').addEventListener('click', (event) => {
      const button = event.target.closest('[data-category-filter]');
      if (!button) return;
      const value = button.dataset.categoryFilter;
      state.chosen.category = state.chosen.category.includes(value) ? state.chosen.category.filter((item) => item !== value) : [value];
      syncMultiChecks(); scheduleRender(true);
    });
    $('module-table').addEventListener('click', (event) => {
      const button = event.target.closest('[data-module-filter]');
      if (!button) return;
      const value = button.dataset.moduleFilter;
      state.chosen.module = state.chosen.module.includes(value) ? state.chosen.module.filter((item) => item !== value) : [value];
      syncMultiChecks(); scheduleRender(true);
    });
    $('brand-benchmark').addEventListener('click', (event) => {
      const button = event.target.closest('[data-brand-filter]');
      if (!button) return;
      const value = button.dataset.brandFilter;
      state.chosen.brand = state.chosen.brand.includes(value) ? state.chosen.brand.filter((item) => item !== value) : [value];
      syncMultiChecks(); scheduleRender(true);
    });
    document.querySelector('[data-panel="tags"]').addEventListener('click', (event) => {
      const button = event.target.closest('[data-tag-value]');
      if (!button) return;
      const key = button.dataset.tagScope;
      const value = button.dataset.tagValue;
      const set = new Set(state.chosen[key]);
      if (set.has(value)) set.delete(value); else set.add(value);
      state.chosen[key] = [...set];
      syncMultiChecks(); scheduleRender(true);
    });
    $('active-product-filters').addEventListener('click', (event) => {
      const button = event.target.closest('[data-clear-key]');
      if (!button) return;
      clearFilter(button.dataset.clearKey, button.dataset.clearValue);
    });
    $('reviews-product-filter').addEventListener('click', (event) => {
      if (event.target.closest('[data-clear-key="review-product"]')) { state.reviewProduct = ''; renderReviews(); }
    });
    document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((item) => item.classList.toggle('active', item === tab));
      document.querySelectorAll('.tab-panel').forEach((panel) => panel.classList.toggle('active', panel.dataset.panel === tab.dataset.tab));
      if (tab.dataset.tab === 'reviews') renderReviews();
      if (tab.dataset.tab === 'trend') renderTrend();
      renderActiveFilters();
    }));
    $('trend-level').addEventListener('change', () => {
      state.trend.level = $('trend-level').value;
      $('trend-target').value = '';
      state.trend.selected = [];
      defaultTrendSelection();
      renderTrend();
      closeTrendOptions();
    });
    ['trend-unit', 'trend-metric', 'trend-range'].forEach((id) => $(id).addEventListener('change', () => {
      state.trend.unit = $('trend-unit').value;
      state.trend.metric = $('trend-metric').value;
      state.trend.range = $('trend-range').value;
      renderTrend();
    }));
    $('trend-target').addEventListener('focus', showTrendOptions);
    $('trend-target').addEventListener('click', showTrendOptions);
    $('trend-target').addEventListener('input', showTrendOptions);
    $('trend-options').addEventListener('click', (event) => {
      const button = event.target.closest('[data-trend-option]');
      if (!button) return;
      const key = button.dataset.trendOption;
      const set = new Set(state.trend.selected);
      if (set.has(key)) set.delete(key); else set.add(key);
      state.trend.selected = [...set].slice(0, 8);
      $('trend-target').value = '';
      renderTrendChips(); showTrendOptions(); renderTrend();
    });
    $('trend-selected').addEventListener('click', (event) => {
      const button = event.target.closest('[data-remove-target]');
      if (!button) return;
      state.trend.selected = state.trend.selected.filter((key) => key !== button.dataset.removeTarget);
      renderTrend();
    });
    document.addEventListener('click', (event) => { if (!event.target.closest('.target-picker')) closeTrendOptions(); });
    $('trend-target').addEventListener('keydown', (event) => { if (event.key === 'Escape') { closeTrendOptions(); } });
    $('page-size').addEventListener('change', () => { state.page = 1; renderProducts(state.rows); });
    $('prev').addEventListener('click', () => { if (state.page > 1) { state.page -= 1; renderProducts(state.rows); } });
    $('next').addEventListener('click', () => { state.page += 1; renderProducts(state.rows); });
    document.querySelectorAll('[data-product-sort]').forEach((button) => button.addEventListener('click', () => {
      const key = button.dataset.productSort;
      const active = currentSort();
      const isActive = active.key === key && $('sort').value !== 'count-desc';
      const initial = productSortFields.find(([field]) => field === key)?.[2] ? 'desc' : 'asc';
      const direction = isActive ? (active.direction === 'asc' ? 'desc' : 'asc') : initial;
      $('sort').value = `${key}-${direction}`;
      scheduleRender(true);
    }));
    try {
      const saved = localStorage.getItem(TAG_MODE_KEY);
      if (['both', 'review', 'selling'].includes(saved)) $('product-tag-display').value = saved;
    } catch (_) { /* ignore */ }
    $('product-tag-display').addEventListener('change', () => {
      try { localStorage.setItem(TAG_MODE_KEY, $('product-tag-display').value); } catch (_) { /* ignore */ }
      renderProducts(state.rows);
    });
    $('product-table').addEventListener('toggle', (event) => {
      const detail = event.target.closest('[data-preview-product]');
      if (detail?.open) renderReviewPreview(detail);
    }, true);
    $('product-table').addEventListener('click', (event) => {
      const more = event.target.closest('[data-preview-more]');
      if (more) { renderReviewPreview(more.closest('details'), Number(more.dataset.previewMore)); return; }
      const tag = event.target.closest('[data-product-tag]');
      if (tag) {
        const key = tag.dataset.tagScope;
        const set = new Set(state.chosen[key]);
        if (set.has(tag.dataset.productTag)) set.delete(tag.dataset.productTag); else set.add(tag.dataset.productTag);
        state.chosen[key] = [...set];
        syncMultiChecks(); scheduleRender(true); return;
      }
      const button = event.target.closest('[data-product-reviews]');
      if (!button) return;
      state.reviewProduct = button.dataset.productReviews;
      state.reviewScopeMode = button.dataset.reviewScope || 'all';
      ['reviews-query', 'reviews-city'].forEach((id) => { $(id).value = ''; });
      state.filterTags = []; state.reviewPage = 1;
      document.querySelector('[data-tab="reviews"]').click();
      document.querySelector('.tabs').scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
    ['reviews-query', 'reviews-city'].forEach((id) => $(id).addEventListener('input', () => { state.reviewPage = 1; renderReviews(); }));
    $('reviews-sort').addEventListener('change', () => { state.reviewPage = 1; renderReviews(); });
    $('reviews-size').addEventListener('change', () => { state.reviewPage = 1; renderReviews(); });
    $('reviews-list').addEventListener('click', (event) => {
      const tag = event.target.closest('[data-review-tag]');
      if (!tag) return;
      state.filterTags = state.filterTags.includes(tag.dataset.reviewTag) ? [] : [tag.dataset.reviewTag];
      renderReviews();
    });
    $('reviews-tags').addEventListener('click', (event) => {
      const tag = event.target.closest('[data-review-tag]');
      if (!tag) return;
      const value = tag.dataset.reviewTag;
      state.filterTags = state.filterTags.includes(value) ? state.filterTags.filter((item) => item !== value) : [...state.filterTags, value];
      renderReviews();
    });
    $('reviews-prev').addEventListener('click', () => { state.reviewPage -= 1; renderReviews(); });
    $('reviews-next').addEventListener('click', () => { state.reviewPage += 1; renderReviews(); });
    $('reviews-reset').addEventListener('click', () => {
      state.reviewProduct = ''; state.filterTags = []; state.reviewScopeMode = 'filtered';
      ['reviews-query', 'reviews-city'].forEach((id) => { $(id).value = ''; });
      $('reviews-sort').value = 'newest';
      state.chosen.city = []; state.chosen.reviewTag = [];
      $('review-stars').value = ''; $('body-status').value = '';
      $('review-from').value = ''; $('review-to').value = '';
      state.reviewPage = 1; state.cityLimit = 20;
      syncMultiChecks(); scheduleRender(true);
    });
    $('more-cities').addEventListener('click', () => { state.cityLimit += 20; renderCityRanking(); });
    $('review-city-ranking').addEventListener('click', (event) => {
      const button = event.target.closest('[data-city-filter]');
      if (!button) return;
      const value = button.dataset.cityFilter;
      state.chosen.city = state.chosen.city.includes(value) ? state.chosen.city.filter((item) => item !== value) : [value];
      syncMultiChecks(); scheduleRender(true);
    });
    $('clear-review-city').addEventListener('click', () => { state.chosen.city = []; syncMultiChecks(); scheduleRender(true); });
    window.addEventListener('scroll', () => { $('trend-tooltip').hidden = true; }, { passive: true });
    window.addEventListener('resize', () => { $('trend-tooltip').hidden = true; });
    bindProductColumnWidths();
  }

  function renderReviewPreview(detail, limit = 10) {
    const row = state.data.rows.find((item) => item.id === detail.dataset.previewProduct);
    if (!row) return;
    const reviews = A.collectScoped([row], state.scope);
    detail.querySelector('.review-preview').innerHTML = reviews.slice(0, limit).map((review) => `<article class="review-item"><div class="review-meta">${escapeHtml(review.date || '日期未知')} · ${escapeHtml(review.stars || '—')}★ · ${escapeHtml(A.commentTags(review).join('、'))}</div>${review.title ? `<strong>${escapeHtml(review.title)}</strong>` : ''}${review.body ? `<p>${escapeHtml(review.body)}</p>` : '<p class="muted">未提供单独正文</p>'}</article>`).join('') + (reviews.length > limit ? `<button type="button" class="view-product-reviews" data-preview-more="${limit + 20}">再显示 20 条（已显示 ${limit} / ${reviews.length}）</button>` : '');
  }

  /* ---------------- data loading ---------------- */
  async function loadReviewParts(manifest) {
    let loaded = 0;
    const parts = await Promise.all(manifest.parts.map(async (file) => {
      const response = await fetch(`./data/zhio-technology/${file}?v=${encodeURIComponent(manifest.updatedAt)}`);
      if (!response.ok) throw new Error('评论分片读取失败');
      const part = await response.json();
      loaded += 1;
      $('loading').textContent = `基础数据已显示，正在后台加载评论 ${loaded} / ${manifest.parts.length}…`;
      return part;
    }));
    const records = Object.assign({}, ...parts);
    state.data.rows.forEach((row) => { row.reviewSamples = records[row.id] || []; });
    A.normalizeReviewTags(state.data.rows.flatMap((row) => row.reviewSamples));
    state.reviewsReady = true;
    collectMultiValues();
    buildMultiPanels();
    syncMultiChecks();
    const collection = state.data.reviewMeta?.collection || {};
    $('loading').textContent = `已加载 ${state.data.totals.links.toLocaleString()} 条唯一链接，评分/评论数覆盖 ${state.data.totals.reviewCountAvailable.toLocaleString()} 条，${fmtNum(collection.uniqueReviews)} 条去重评论（${fmtNum(collection.records)} 条商品关联记录），${collection.coverage?.complete || 0} 个商品已完整采集、${collection.coverage?.partial || 0} 个待补齐、${collection.coverage?.unavailable || 0} 个暂未获取，源工作簿日期 ${state.data.sourceDate}。`;
    render();
  }

  async function init() {
    try {
      const response = await fetch(`./data/zhio-technology/catalog.json?v=${DATA_VERSION}`);
      if (!response.ok) throw new Error('数据文件读取失败');
      state.data = await response.json();
      state.data.rows.forEach((row) => { row.reviewSamples = []; });
      state.categoryLimit = Number($('category-limit').value);
      collectMultiValues();
      buildMultiPanels();
      planOptions();
      bind();
      $('reviews-updated').textContent = state.data.reviewMeta?.collection?.updatedAt ? `评论更新 ${new Date(state.data.reviewMeta.collection.updatedAt).toLocaleString('zh-CN', { hour12: false })}` : '';
      $('source-date').textContent = state.data.sourceDate;
      $('snapshot-date').textContent = `数据快照 ${state.data.dataSnapshot}`;
      $('refresh-date').textContent = `分析与首图 ${state.data.revisedAt}`;
      $('coverage-note').textContent = `已加载 ${state.data.totals.links.toLocaleString()} 条唯一链接 · ${state.data.totals.modules} 个大板块 · ${state.data.totals.categories} 个分析品类 · 评论数覆盖 ${state.data.totals.reviewCountAvailable.toLocaleString()} 条 · 评分覆盖 ${state.data.totals.ratingAvailable.toLocaleString()} 条 · 评论正在后台加载`;
      render();
      $('loading').textContent = '基础数据已显示，评论正在后台加载…';
      if (state.data.reviewManifest) {
        const manifestResponse = await fetch(`${state.data.reviewManifest}?v=${DATA_VERSION}`);
        if (!manifestResponse.ok) throw new Error('评论目录读取失败');
        const manifest = await manifestResponse.json();
        loadReviewParts(manifest).catch((error) => {
          $('loading').classList.add('error');
          $('loading').textContent = `基础数据已加载，评论加载失败：${error.message}`;
        });
      }
    } catch (error) {
      $('loading').classList.add('error');
      $('loading').textContent = `加载失败：${error.message}`;
    }
  }
  init();
})();
