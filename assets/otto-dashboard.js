(() => {
  const state = document.getElementById('otto-connection');
  const sync = document.getElementById('otto-sync-state');
  const source = document.getElementById('otto-source');
  const access = new URLSearchParams(location.hash.slice(1)).get('access') || '';
  const apiBase = 'https://api.icemen.bond';
  const request = async path => {
    const headers = access ? { Authorization: 'Bearer ' + access } : {};
    const response = await fetch(apiBase + path, { headers, cache: 'no-store', credentials: 'omit' });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || 'OTTO 服务暂不可用。');
    return result;
  };
  async function load() {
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
    } catch (error) {
      state.textContent = error.message;
      sync.textContent = '连接检查失败';
    }
  }
  document.getElementById('otto-test')?.addEventListener('click', async event => {
    const button = event.currentTarget;
    if (!access) { state.textContent = '请从 ICEMEN 工作台打开此页面'; return; }
    button.disabled = true; button.textContent = '测试中…';
    try {
      const result = await request('/api/otto/test');
      state.textContent = result.configured ? 'OTTO Live 连接成功' : 'OTTO 凭据未配置';
      sync.textContent = result.lastSuccessAt ? '最近连接测试成功' : '等待服务端配置';
      source.textContent = '页面来源：OTTO Market API · 已完成授权连接测试';
      document.querySelector('.status-dot')?.style.setProperty('background', '#5ab188');
    } catch (error) {
      state.textContent = error.message; sync.textContent = '连接测试失败';
    } finally { button.disabled = false; button.textContent = '测试 OTTO 连接'; }
  });
  load();
})();
