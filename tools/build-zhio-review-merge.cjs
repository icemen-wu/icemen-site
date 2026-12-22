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
  if (!item.body && item.stars) tags.push('仅评分无正文');
  return [...new Set(tags)];
}
const map = {};
for (const file of files) {
  let data; try { data = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')); } catch (_) { continue; }
  const allItems = Array.isArray(data.items) ? data.items : [];
  const byProduct = new Map();
  for (const item of allItems) {
    for (const id of [item.collectionProductId, item.productId, ...(item.targetIds || []), data.productId, path.basename(file, '.json')]) {
      if (!id) continue;
      const key = String(id).toUpperCase();
      if (!byProduct.has(key)) byProduct.set(key, []);
      byProduct.get(key).push(item);
    }
  }
  for (const [key, items] of byProduct) {
    const unique = [...new Map(items.map((item) => [item.id || `${item.date}-${item.body}`, item])).values()].sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 30);
    if (!unique.length) continue;
    const samples = unique.map((item) => ({ date: item.date || '', dateText: item.dateText || '', stars: Number.isFinite(Number(item.stars)) ? Number(item.stars) : null, title: item.title || '', body: item.body || '', city: item.city || '', author: item.author || '', seller: item.seller || '', bodyStatus: item.bodyStatus || '', reviewTags: tagsFor(item) }));
    const hasBody = samples.some((item) => item.body);
    const topicTags = [...new Set(samples.flatMap((item) => item.reviewTags || []))];
    const linkTags = [hasBody ? '有评论正文' : '仅评分无正文', '评论样本已抓取'];
    map[key] = { reviewSamples: samples, reviewTopicTags: topicTags, linkTags };
  }
}
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(map));
console.log(JSON.stringify({ files: files.length, products: Object.keys(map).length, out }, null, 2));
