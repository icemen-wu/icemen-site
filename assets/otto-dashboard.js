(() => {
  const state = document.getElementById('otto-connection');
  const sync = document.getElementById('otto-sync-state');
  const source = document.getElementById('otto-source');
  const overview = document.getElementById('otto-overview-data');
  const ads = document.getElementById('otto-ads-data');
  let access = new URLSearchParams(location.hash.slice(1)).get('access') || '';
  const apiBase = 'https://api.icemen.bond';
  async function resolveAccess() {
    if (/^analytics_[a-f0-9]{64}$/.test(access)) return access;
    try {
      const cached = localStorage.getItem('icemen.analytics.page.access.v1') || '';
      if (/^analytics_[a-f0-9]{64}$/.test(cached)) { access = cached; return access; }
    } catch (_) { /* continue with the tab session */ }
    try {
      const saved = JSON.parse(sessionStorage.getItem('icemen.navigation.access') || 'null');
      if (!saved?.token || !Number.isFinite(saved.until) || saved.until <= Date.now()) return '';
      const response = await fetch(apiBase + '/api/analytics/access', {
        method: 'POST',
        headers: {'Authorization': 'Bearer ' + saved.token, 'Content-Type': 'application/json'},
        body: '{}', cache: 'no-store', credentials: 'omit'
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !/^analytics_[a-f0-9]{64}$/.test(result.token || '')) return '';
      access = result.token;
      history.replaceState(null, '', location.pathname + '#access=' + encodeURIComponent(access));
      return access;
    } catch (_) { return ''; }
  }
  const request = async path => {
    await resolveAccess();
    const headers = access ? { Authorization: 'Bearer ' + access } : {};
    const response = await fetch(apiBase + path, { headers, cache: 'no-store', credentials: 'omit' });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || 'OTTO 服务暂不可用。');
    return result;
  };
  const text = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[ch]));
  const recentRange = () => {
    const end = new Date(); end.setUTCHours(0,0,0,0); end.setUTCDate(end.getUTCDate() - 1);
    const start = new Date(end); start.setUTCDate(start.getUTCDate() - 6);
    return {from:start.toISOString().slice(0,10), to:end.toISOString().slice(0,10)};
  };
  async function loadCampaignData() {
    const result = await request('/api/otto/ads/campaigns?limit=50');
    const raw = result.data || {};
    const embedded = raw && typeof raw === 'object' ? (raw._embedded || raw.embedded || {}) : {};
    const campaigns = Array.isArray(raw) ? raw : (raw.campaigns || raw.resources || raw.items || raw.content || raw.data || embedded.campaigns || embedded.resources || []);
    if (!Array.isArray(campaigns) || campaigns.length === 0) {
      overview.innerHTML = '<strong>OTTO 未返回广告活动</strong><span>请确认 Live 应用已开通广告权限，或当前店铺还没有广告活动。</span>';
      ads.innerHTML = '<strong>暂无广告活动</strong><span>活动列表为空。</span>';
      return;
    }
    overview.innerHTML = `<strong>已读取 ${campaigns.length.toLocaleString()} 个广告活动</strong><span>页面来源：OTTO Market API · 活动列表已更新</span>`;
    const first = campaigns.find(c => c.status === 'ACTIVE') || campaigns[0] || {};
    const campaignId = first.campaignId || first.id || first.campaign?.id;
    let performance = null, performanceError = '';
    if (campaignId) {
      const range = recentRange();
      try { performance = (await request('/api/otto/ads/campaign-performance?campaignId=' + encodeURIComponent(campaignId) + '&from=' + range.from + '&to=' + range.to)).data; } catch (error) { performanceError = error.message; }
    }
    const metricValues = performance?.metrics || performance;
    const labels = {totalViews:'曝光',totalClicks:'广告点击',totalCosts:'广告花费（EUR）',clickThroughRate:'点击率',costPerClick:'CPC（EUR）',returnOnAdSpend:'ROAS',totalSales:'广告归因销售额（EUR）'};
    const metrics = metricValues && typeof metricValues === 'object' ? Object.entries(metricValues).filter(([key]) => Object.hasOwn(labels, key)) : [];
    ads.innerHTML = `<strong>${text(first.name || first.campaignName || '首个广告活动')}</strong><span>单个活动近 7 天表现 · 共 ${campaigns.length} 个活动</span>${metrics.length ? '<div class="otto-metrics">' + metrics.map(([key,value]) => `<span><b>${text(labels[key])}</b><em>${text(value)}</em></span>`).join('') + '</div>' : `<span>近 7 天表现：${text(performanceError || '未返回可用指标')}</span>`}`;
    const table = document.createElement('div'); table.className = 'otto-campaign-list';
    table.innerHTML = '<table><thead><tr><th>活动名称</th><th>状态</th><th>类型</th><th>预算</th></tr></thead><tbody>' + campaigns.map(c => `<tr><td>${text(c.name)}</td><td>${text(c.status)}</td><td>${text(c.campaignType)}</td><td>${text(c.budget?.amount ?? '—')} ${text(c.budget?.currency || '')}</td></tr>`).join('') + '</tbody></table>';
    overview.append(table);
  }
  async function load() {
    await resolveAccess();
    if (!access) {
      state.textContent = '请从 ICEMEN 工作台打开此页面';
      sync.textContent = '缺少专属访问链接';
      return;
    }
    try {
      const result = await request('/api/otto/status');
      state.textContent = result.configured ? 'OTTO Live 应用已配置' : '等待配置 OTTO Live 应用';
      sync.textContent = result.configured ? '服务端凭据已就绪' : '等待服务端配置';
      source.textContent = result.lastSuccessAt ? '页面来源：OTTO Market API · 最近检查：' + new Date(result.lastSuccessAt).toLocaleString('zh-CN') : '页面来源：OTTO Market API · 尚未完成连接测试';
      document.querySelector('.status-dot')?.style.setProperty('background', result.configured ? '#5ab188' : '#e3a35b');
      if (result.configured) await loadCampaignData();
    } catch (error) {
      state.textContent = error.message;
      sync.textContent = '连接检查失败';
    }
  }
  document.getElementById('otto-test')?.addEventListener('click', async event => {
    const button = event.currentTarget;
    await resolveAccess();
    if (!access) {
      state.textContent = '请先登录 ICEMEN 工作台';
      sync.textContent = '正在打开工作台…';
      setTimeout(() => { location.href = './#tools'; }, 350);
      return;
    }
    button.disabled = true; button.textContent = '测试中…';
    try {
      const result = await request('/api/otto/test');
      state.textContent = result.configured ? 'OTTO Live 连接成功' : 'OTTO 凭据未配置';
      sync.textContent = result.lastSuccessAt ? '最近连接测试成功' : '等待服务端配置';
      source.textContent = '页面来源：OTTO Market API · 已完成授权连接测试';
      document.querySelector('.status-dot')?.style.setProperty('background', '#5ab188');
      await loadCampaignData();
    } catch (error) {
      state.textContent = error.message || 'OTTO 授权失败'; sync.textContent = '连接测试失败，请查看授权提示';
    } finally { button.disabled = false; button.textContent = '测试 OTTO 连接'; }
  });
  load();
})();
