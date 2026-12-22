(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const state = { data: null, rows: [], page: 1 };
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

  function filters() {
    const minValue = $('min-price').value.trim(); const maxValue = $('max-price').value.trim();
    const minReviewsValue = $('min-reviews').value.trim(); const minRatingValue = $('min-rating').value.trim();
    return { module: $('module').value, brand: $('brand').value, category: $('category').value, query: $('query').value.trim().toLocaleLowerCase(), min: minValue ? Number(minValue) : NaN, max: maxValue ? Number(maxValue) : NaN, minReviews: minReviewsValue ? Number(minReviewsValue) : NaN, minRating: minRatingValue ? Number(minRatingValue) : NaN, reviewFrom: $('review-from').value, reviewTo: $('review-to').value };
  }

  function filteredRows() {
    const f = filters();
    return state.data.rows.filter((row) => {
      const price = Number(row.price);
      const samples = row.reviewSamples || [];
      const reviewDateMatch = (!f.reviewFrom && !f.reviewTo) || samples.some((review) => review.date && (!f.reviewFrom || review.date >= f.reviewFrom) && (!f.reviewTo || review.date <= f.reviewTo));
      return (!f.module || row.module === f.module) && (!f.brand || row.brand === f.brand) && (!f.category || row.category === f.category) && (!f.query || rowText(row).includes(f.query)) && (!Number.isFinite(f.min) || price >= f.min) && (!Number.isFinite(f.max) || price <= f.max) && (!Number.isFinite(f.minReviews) || (Number.isFinite(row.reviewCount) && row.reviewCount >= f.minReviews)) && (!Number.isFinite(f.minRating) || (Number.isFinite(row.rating) && row.rating >= f.minRating)) && reviewDateMatch;
    }).sort((a, b) => {
      const sort = $('sort').value;
      if (sort === 'price-desc') return (Number(b.price) || 0) - (Number(a.price) || 0);
      if (sort === 'price-asc') return (Number(a.price) || 0) - (Number(b.price) || 0);
      if (sort === 'brand-asc') return String(a.brand).localeCompare(String(b.brand), 'zh');
      if (sort === 'category-asc') return String(a.category).localeCompare(String(b.category), 'zh');
      return String(a.id).localeCompare(String(b.id), 'en', { numeric: true });
    });
  }

  function updateCategoryOptions() {
    const f = filters(); const current = $('category').value;
    const values = [...new Set(state.data.rows.filter((row) => (!f.module || row.module === f.module) && (!f.brand || row.brand === f.brand)).map((row) => row.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh'));
    setOptions($('category'), values, '全部细分类', current);
  }

  function renderKpis(rows) {
    const prices = rows.map((row) => Number(row.price));
    const reviewCounts = rows.map((row) => row.reviewCount).filter(Number.isFinite);
    const ratings = rows.map((row) => row.rating).filter(Number.isFinite);
    const cats = new Set(rows.map((row) => row.category).filter(Boolean));
    const modules = new Set(rows.map((row) => row.module).filter(Boolean));
    const revenue = rows.map((row) => Number(row.salesAmount)).filter(Number.isFinite).reduce((sum, value) => sum + value, 0);
    const cards = [
      ['产品链接', rows.length.toLocaleString(), `${percent(rows.length, state.data.totals.links)} / 总链接`],
      ['评论总数', reviewCounts.reduce((sum, value) => sum + value, 0).toLocaleString(), `${reviewCounts.length.toLocaleString()} 条有公开评论数`],
      ['预估销量', (reviewCounts.reduce((sum, value) => sum + value, 0) * 20).toLocaleString(), '评论数 × 20'],
      ['销售额', money(revenue), '预估销量 × 标价'],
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
    $('module-chart').innerHTML = byModule.map((item) => `<button class="bar-row" data-module-filter="${escapeHtml(item.name)}" title="筛选 ${escapeHtml(item.name)}"><span class="bar-label">${escapeHtml(item.name)}</span><span class="bar-track"><span class="bar-fill" style="width:${item.count / maxModule * 100}%"></span></span><span class="bar-value">${item.count}</span></button>`).join('') || '<p class="muted">当前筛选没有板块数据。</p>';
    $('module-chart').querySelectorAll('[data-module-filter]').forEach((button) => button.addEventListener('click', () => { $('module').value = button.dataset.moduleFilter; state.page = 1; render(); }));
    const bands = [['€0–20', 0, 20], ['€20–50', 20, 50], ['€50–100', 50, 100], ['€100–200', 100, 200], ['€200+', 200, Infinity]].map(([label, min, max]) => ({ label, count: rows.filter((row) => Number.isFinite(Number(row.price)) && Number(row.price) >= min && Number(row.price) < max).length }));
    const maxBand = Math.max(1, ...bands.map((item) => item.count));
    $('price-chart').innerHTML = bands.map((item) => `<div class="bar-row"><span class="bar-label">${item.label}</span><span class="bar-track"><span class="bar-fill" style="width:${item.count / maxBand * 100}%"></span></span><span class="bar-value">${item.count}</span></div>`).join('');
  }

  function renderCategoryTable(rows) {
    const groups = new Map();
    rows.forEach((row) => { const item = groups.get(row.category) || { name: row.category, rows: [] }; item.rows.push(row); groups.set(row.category, item); });
    const sorted = [...groups.values()].sort((a, b) => b.rows.length - a.rows.length).slice(0, 20);
    $('category-table').innerHTML = sorted.map((item) => { const reviews = item.rows.map((row) => row.reviewCount).filter(Number.isFinite); const ratings = item.rows.map((row) => row.rating).filter(Number.isFinite); return `<tr><td><button class="category-link" data-category-filter="${escapeHtml(item.name)}">${escapeHtml(item.name)}</button></td><td class="num">${item.rows.length}</td><td class="num">${money(median(item.rows.map((row) => Number(row.price))))}</td><td class="num">${reviews.reduce((sum, value) => sum + value, 0).toLocaleString()}</td><td class="num">${ratings.length ? (ratings.reduce((sum, value) => sum + value, 0) / ratings.length).toFixed(2) : '—'}</td></tr>`; }).join('') || '<tr><td colspan="5" class="muted">暂无数据</td></tr>';
    $('category-table').querySelectorAll('[data-category-filter]').forEach((button) => button.addEventListener('click', () => { $('category').value = button.dataset.categoryFilter; state.page = 1; render(); }));
  }

  function renderBrandTable(rows) {
    const groups = new Map();
    rows.forEach((row) => { const item = groups.get(row.brand) || { name: row.brand, rows: [] }; item.rows.push(row); groups.set(row.brand, item); });
    const sorted = [...groups.values()].sort((a, b) => b.rows.length - a.rows.length);
    $('brand-table').innerHTML = sorted.map((item) => `<tr><td>${escapeHtml(item.name)}</td><td class="num">${item.rows.length}</td><td>${new Set(item.rows.map((row) => row.category)).size}</td><td>${item.rows.filter((row) => row.store).length}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">暂无数据</td></tr>';
  }

  function renderReviewTagSummary(rows) {
    const counts = new Map(); rows.forEach((row) => (row.reviewTags || []).forEach((tag) => counts.set(tag, (counts.get(tag) || 0) + 1)));
    const list = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    $('review-tag-summary').innerHTML = list.map(([tag, count]) => `<span class="review-tag"><b>${escapeHtml(tag)}</b><em>${count}</em></span>`).join('') || '<span class="muted">当前筛选暂无评论标签</span>';
  }

  function renderModuleTable(rows) {
    const groups = new Map();
    rows.forEach((row) => { const item = groups.get(row.module) || { name: row.module, rows: [] }; item.rows.push(row); groups.set(row.module, item); });
    const sorted = [...groups.values()].sort((a, b) => b.rows.length - a.rows.length);
    $('module-table').innerHTML = sorted.map((item) => { const prices = item.rows.map((row) => Number(row.price)); const brands = [...new Set(item.rows.map((row) => row.brand).filter(Boolean))].join(' · '); return `<tr><td><button class="module-link" data-module-filter="${escapeHtml(item.name)}">${escapeHtml(item.name)}</button></td><td class="num">${item.rows.length}</td><td>${new Set(item.rows.map((row) => row.category)).size}</td><td class="num">${money(Math.min(...prices.filter(Number.isFinite)))}</td><td class="num">${money(median(prices))}</td><td class="num">${money(Math.max(...prices.filter(Number.isFinite)))}</td><td>${escapeHtml(brands)}</td></tr>`; }).join('') || '<tr><td colspan="7" class="muted">暂无数据</td></tr>';
    $('module-table').querySelectorAll('[data-module-filter]').forEach((button) => button.addEventListener('click', () => { $('module').value = button.dataset.moduleFilter; state.page = 1; render(); }));
  }

  function renderBrandBenchmark(rows) {
    const groups = new Map();
    rows.forEach((row) => { const item = groups.get(row.brand) || { name: row.brand, rows: [] }; item.rows.push(row); groups.set(row.brand, item); });
    const sorted = [...groups.values()].sort((a, b) => b.rows.length - a.rows.length);
    $('brand-benchmark').innerHTML = sorted.map((item) => { const prices = item.rows.map((row) => Number(row.price)); return `<tr><td>${escapeHtml(item.name)}</td><td class="num">${item.rows.length}</td><td>${new Set(item.rows.map((row) => row.module)).size}</td><td>${new Set(item.rows.map((row) => row.category)).size}</td><td class="num">${money(Math.min(...prices.filter(Number.isFinite)))}</td><td class="num">${money(median(prices))}</td><td class="num">${money(Math.max(...prices.filter(Number.isFinite)))}</td></tr>`; }).join('') || '<tr><td colspan="7" class="muted">暂无数据</td></tr>';
  }

  function renderTrend(rows) {
    const byDate = new Map();
    rows.forEach((row) => (row.reviewSamples || []).forEach((review) => {
      if (!review.date) return;
      const item = byDate.get(review.date) || { date: review.date, reviews: 0, sales: 0, revenue: 0 };
      item.reviews += 1; item.sales += 20; item.revenue += (Number(row.price) || 0) * 20; byDate.set(review.date, item);
    }));
    const list = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-30);
    const max = Math.max(1, ...list.map((item) => Math.max(item.reviews, item.sales / 20, item.revenue / 100)));
    $('trend-chart').innerHTML = list.map((item) => `<div class="trend-row" title="${escapeHtml(item.date)}：评论 ${item.reviews}，预估销量 ${item.sales}，销售额 €${item.revenue.toFixed(2)}"><span class="trend-date">${escapeHtml(item.date)}</span><span class="trend-bars"><i class="trend-bar review-bar" style="width:${item.reviews / max * 100}%"></i><i class="trend-bar sales-bar" style="width:${item.sales / 20 / max * 100}%"></i><i class="trend-bar revenue-bar" style="width:${item.revenue / 100 / max * 100}%"></i></span><span class="trend-values">${item.reviews} · ${item.sales.toLocaleString()} · €${item.revenue.toFixed(0)}</span></div>`).join('') || '<p class="muted">当前筛选暂无评论样本。</p>';
  }

  function renderProducts(rows) {
    const pageSize = Number($('page-size').value); const pages = Math.max(1, Math.ceil(rows.length / pageSize)); state.page = Math.min(state.page, pages); const start = (state.page - 1) * pageSize; const list = rows.slice(start, start + pageSize);
    $('result-count').textContent = `当前筛选 ${rows.length.toLocaleString()} 条，按页显示产品明细`;
    $('product-table').innerHTML = list.map((row) => { const analysis = row.analysis || {}; const detail = [analysis.selling, analysis.advantage, analysis.use].filter(Boolean).join('；'); const tags = [...(row.linkTags || []), ...(row.reviewTags || [])].map((tag) => `<span class="tiny-tag">${escapeHtml(tag)}</span>`).join(''); const reviews = (row.reviewSamples || []).filter((review) => review.body || review.title || review.stars); const reviewHtml = reviews.length ? `<details class="review-details"><summary>最新评论样本 ${reviews.length} 条</summary>${reviews.map((review) => `<article class="review-item"><div class="review-meta">${escapeHtml(review.date || '日期未知')} · ${review.stars ? `${escapeHtml(review.stars)}★` : ''} · ${escapeHtml((review.reviewTags || []).join('、'))}</div>${review.title ? `<strong>${escapeHtml(review.title)}</strong>` : ''}${review.body ? `<p>${escapeHtml(review.body)}</p>` : '<p class="muted">仅评分无正文</p>'}</article>`).join('')}</details>` : '<span class="muted">暂无评论正文样本</span>'; return `<tr><td><img class="product-img" src="${escapeHtml(row.image || '')}" alt="${escapeHtml(row.brand || '')}" loading="lazy" onerror="this.removeAttribute('src');this.alt='暂无主图';"></td><td><div class="product-title" title="${escapeHtml(row.title)}">${escapeHtml(row.title || '未命名产品')}</div><div class="product-sub">${escapeHtml(row.id)} · ${escapeHtml(row.type || '')}</div></td><td>${escapeHtml(row.brand || '未标注')}<div class="product-sub">${escapeHtml(row.category || '未分类')}</div></td><td>${escapeHtml(row.module)}</td><td class="num">${money(row.price)}<div class="product-sub">${escapeHtml(row.starting ? 'ab 起价' : '页面标价')}</div></td><td class="num">${Number.isFinite(row.reviewCount) ? row.reviewCount.toLocaleString() : '待补'}</td><td class="num">${Number.isFinite(row.rating) ? `${row.rating.toFixed(1)} / 5` : '待补'}</td><td class="num">${Number.isFinite(row.estimatedSales) ? row.estimatedSales.toLocaleString() : '待补'}</td><td class="num">${Number.isFinite(row.salesAmount) ? money(row.salesAmount) : '待补'}</td><td>${tags}</td><td>${reviewHtml}</td><td class="selling">${detail ? `<strong>${escapeHtml(analysis.selling || '')}</strong><br>${escapeHtml([analysis.advantage, analysis.use].filter(Boolean).join('；'))}` : '—'}</td><td><a class="source-link" href="${escapeHtml(row.href)}" target="_blank" rel="noopener noreferrer">打开 OTTO ↗</a></td></tr>`; }).join('') || '<tr><td colspan="13" class="muted">当前筛选暂无产品。</td></tr>';
    $('page-info').textContent = `${state.page} / ${pages}`; $('prev').disabled = state.page <= 1; $('next').disabled = state.page >= pages;
  }

  function render() {
    const rows = filteredRows(); state.rows = rows; renderKpis(rows); renderCharts(rows); renderTrend(rows); renderCategoryTable(rows); renderReviewTagSummary(rows); renderModuleTable(rows); renderBrandBenchmark(rows); renderProducts(rows);
    const reviews = rows.map((row) => row.reviewCount).filter(Number.isFinite); const revenue = rows.map((row) => Number(row.salesAmount)).filter(Number.isFinite).reduce((sum, value) => sum + value, 0); $('filter-summary').textContent = `已筛选 ${rows.length.toLocaleString()} 条产品链接 · ${new Set(rows.map((row) => row.module)).size} 个大板块 · ${new Set(rows.map((row) => row.category)).size} 个细分类 · 评论数 ${reviews.reduce((sum, value) => sum + value, 0).toLocaleString()} · 预估销量 ${(reviews.reduce((sum, value) => sum + value, 0) * 20).toLocaleString()} · 销售额 ${money(revenue)}`;
  }

  function exportCsv() {
    const rows = state.rows; const headers = ['记录ID', '大板块', '品牌', '细分类', '类型', '标价EUR', '价格口径', '评论数', '评分', '预估销量', '销售额EUR', '链接标签', '评论标签', '评论正文样本', '标题', '中文买点', '优势与用途', '链接'];
    const body = rows.map((row) => [row.id, row.module, row.brand, row.category, row.type, row.price, row.starting ? 'ab起价' : '页面标价', row.reviewCount, row.rating, row.estimatedSales, row.salesAmount, (row.linkTags || []).join('；'), (row.reviewTags || []).join('；'), (row.reviewSamples || []).map((review) => [review.date, review.title, review.body].filter(Boolean).join('：')).join(' | '), row.title, row.analysis?.selling, row.analysis?.advantage, row.href]);
    const csv = [headers, ...body].map((line) => line.map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n'); const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `致欧科技_OTTO专题分析_${new Date().toISOString().slice(0, 10)}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function bind() {
    ['module', 'brand', 'category', 'query', 'min-price', 'max-price', 'min-reviews', 'min-rating', 'review-from', 'review-to', 'sort'].forEach((id) => { $(id).addEventListener('input', () => { if (id !== 'category') updateCategoryOptions(); state.page = 1; render(); }); $(id).addEventListener('change', () => { if (id !== 'category') updateCategoryOptions(); state.page = 1; render(); }); });
    $('page-size').addEventListener('change', () => { state.page = 1; renderProducts(state.rows); }); $('prev').addEventListener('click', () => { if (state.page > 1) { state.page -= 1; renderProducts(state.rows); } }); $('next').addEventListener('click', () => { state.page += 1; renderProducts(state.rows); }); $('reset').addEventListener('click', () => { $('module').value = ''; $('brand').value = ''; $('category').value = ''; $('query').value = ''; $('min-price').value = ''; $('max-price').value = ''; $('min-reviews').value = ''; $('min-rating').value = ''; $('review-from').value = ''; $('review-to').value = ''; $('sort').value = 'count-desc'; state.page = 1; updateCategoryOptions(); render(); }); $('export').addEventListener('click', exportCsv);
    document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => { document.querySelectorAll('.tab').forEach((item) => item.classList.toggle('active', item === tab)); document.querySelectorAll('.tab-panel').forEach((panel) => panel.classList.toggle('active', panel.dataset.panel === tab.dataset.tab)); }));
  }

  async function init() {
    try {
      const response = await fetch('./data/zhio-technology/catalog.json?v=20261222-zhio1', { cache: 'default' }); if (!response.ok) throw new Error('数据文件读取失败'); state.data = await response.json();
      setOptions($('module'), state.data.modules.map((item) => item.name), '全部大板块'); setOptions($('brand'), state.data.brands, '全部品牌'); updateCategoryOptions();
      $('source-date').textContent = state.data.sourceDate; $('snapshot-date').textContent = `数据快照 ${state.data.dataSnapshot}`; $('refresh-date').textContent = `分析与首图 ${state.data.revisedAt}`; $('coverage-note').textContent = `已加载 ${state.data.totals.links.toLocaleString()} 条唯一链接 · ${state.data.totals.modules} 个大板块 · ${state.data.totals.categories} 个分析品类 · 评分/评论数覆盖 ${state.data.totals.reviewCountAvailable.toLocaleString()} 条，${state.data.totals.ratingMissing.toLocaleString()} 条待补 · 评论正文样本覆盖 ${state.data.reviewMeta?.sampleCoverage || 0} 个链接`; $('loading').textContent = `已加载 ${state.data.totals.links.toLocaleString()} 条唯一链接，评分/评论数覆盖 ${state.data.totals.reviewCountAvailable.toLocaleString()} 条，已抓取 ${state.data.reviewMeta?.sampleCoverage || 0} 个链接的最新评论样本，数据来源日期 ${state.data.sourceDate}。`;
      bind(); render();
    } catch (error) { $('loading').classList.add('error'); $('loading').textContent = `加载失败：${error.message}`; }
  }
  init();
})();
