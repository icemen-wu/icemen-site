const fs = require('fs');
const path = require('path');
const dir = process.argv[2] || 'D:/报告/zhio-review-collection-latest-20261222/targets';
const out = process.argv[3] || 'D:/报告/newchat/icemen-site-copy/data/zhio-technology/reviews.json';
const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => name.endsWith('.json')) : [];
const topicRules = [
  ['质量/做工', /qualität|stabil|robust|verarbeitung|material|hochwert|stabilität/i],
  ['组装/安装', /montage|aufbau|aufstellen|zusammenbau|install/i],
  ['外观/设计', /design|optik|sieht|schön|modern|farbe|look/i],
  ['物流/包装', /liefer|verpack|versand|pünktlich|paket/i],
  ['尺寸/空间', /größe|gross|klein|platz|passt|maß|masse|dimension/i],
  ['性价比/价格', /preis|preis-leistung|günstig|teuer|wert/i],
  ['功能/使用', /funktion|praktisch|benutz|leicht|automatisch|reinig|komfort/i],
  ['瑕疵/问题', /leider|problem|defekt|fehler|schwer|minus|nicht|schade|mangel/i],
];
function tagsFor(item) {
  const text = `${item.title || ''} ${item.body || ''}`;
  const tags = topicRules.filter(([, re]) => re.test(text)).map(([label]) => label);
  if (!item.body && !item.title && item.stars) tags.push('仅评分无正文');
  return [...new Set(tags)];
}
const fallbackDirs = process.argv.slice(4).filter((arg) => arg.startsWith('--fallback=')).map((arg) => arg.slice(11));
const candidates = new Map();
for (const sourceDir of [...fallbackDirs, dir]) {
  if (!fs.existsSync(sourceDir)) continue;
  for (const file of fs.readdirSync(sourceDir).filter((name) => name.endsWith('.json'))) {
    let data; try { data = JSON.parse(fs.readFileSync(path.join(sourceDir, file), 'utf8')); } catch (_) { continue; }
    if (!data.identityEvidence?.verified) { if (data.items?.length) continue; data = { ...data, items: [], publicCount: null, rating: null, coverage: 'unavailable' }; }
    const id = String(data.productId || path.basename(file, '.json')).toUpperCase();
    const previous = candidates.get(id);
    const rank = (item) => (item.coverage === 'complete' ? 10000000 : 0) + (item.items || []).length;
    if (!previous || rank(data) >= rank(previous)) candidates.set(id, data);
  }
}
const map = {}, priority = {};
for (const [id, data] of candidates) {
  const unique = [...new Map((data.items || []).map((item) => [item.id || JSON.stringify([item.date, item.author, item.title, item.body]), item])).values()].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const samples = unique.map((item) => ({ id: item.id || '', date: item.date || '', dateText: item.dateText || '', stars: Number.isFinite(Number(item.stars)) ? Number(item.stars) : null, title: item.title || '', body: item.body || '', city: item.city || '', author: item.author || '', seller: item.seller || '', bodyStatus: item.bodyStatus || '', reviewTags: tagsFor(item) }));
  const complete = data.identityEvidence?.verified && data.coverage === 'complete' && samples.length === data.publicCount && data.paginationComplete === true;
  const coverage = { status: complete ? 'complete' : samples.length ? 'partial' : 'unavailable', collected: samples.length, publicCount: data.publicCount ?? null, pages: data.pages?.length || 0, expectedPages: data.fullPageCount || data.pageCount || null, updatedAt: data.completedAt || data.attemptedAt || '', reason: (data.errors || []).some((message) => /HTTP 404/.test(message)) ? '源站评论页返回 404' : '' };
  const linkTags = [!samples.length ? (complete && data.publicCount === 0 ? '暂无公开评论' : '评论暂未获取') : samples.some((item) => item.body || item.title) ? '有评论正文' : '仅评分无正文', complete ? '评论已完整采集' : '评论待补齐'];
  const value = { reviewSamples: samples, reviewTopicTags: [...new Set(samples.flatMap((item) => item.reviewTags))], linkTags, reviewCoverage: coverage, publicCount: data.publicCount ?? null, rating: data.rating ?? null };
  for (const alias of [id, data.collectionProductId, data.offerId].filter(Boolean).map((key) => String(key).toUpperCase())) {
    const score = (alias === id ? 100000000 : 0) + (complete ? 10000000 : 0) + samples.length;
    if (priority[alias] === undefined || score >= priority[alias]) { map[alias] = value; priority[alias] = score; }
  }
}
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(map));
console.log(JSON.stringify({ targets: candidates.size, products: Object.keys(map).length, complete: [...candidates.values()].filter((item) => item.coverage === 'complete').length, out }, null, 2));
