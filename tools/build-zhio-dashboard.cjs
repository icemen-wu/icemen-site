const fs = require('fs');
const path = require('path');

const sourceDir = 'D:/报告/outputs/致欧_OTTO品牌研究_20261106/板块专题_20261109';
const model = JSON.parse(fs.readFileSync(path.join(sourceDir, 'model.json'), 'utf8'));
const ratingsPath = path.join(sourceDir, '评分评论数', 'ratings-input.json');
const ratingsInput = JSON.parse(fs.readFileSync(ratingsPath, 'utf8'));
const inspectPath = path.join(sourceDir, 'category-stage.xlsx.inspect.ndjson');
const reviewArg = process.argv.find((arg) => arg.startsWith('--reviews='));
const reviewDataPath = reviewArg ? reviewArg.slice(10) : path.join('D:/报告/newchat/icemen-site-copy/data/zhio-technology/reviews.json');
let reviewData = {};
if (fs.existsSync(reviewDataPath)) {
  reviewData = JSON.parse(fs.readFileSync(reviewDataPath, 'utf8'));
  if (reviewData.schema === 'zhio-review-parts-v1') {
    const existingCatalog = JSON.parse(fs.readFileSync(path.join(path.dirname(reviewDataPath), 'catalog.json'), 'utf8'));
    const records = Object.assign({}, ...reviewData.parts.map((file) => JSON.parse(fs.readFileSync(path.join(path.dirname(reviewDataPath), file), 'utf8'))));
    reviewData = Object.fromEntries(existingCatalog.rows.map((row) => [row.id, { reviewSamples: records[row.id] || [], reviewTopicTags: row.reviewTopicTags, linkTags: row.linkTags, reviewCoverage: row.reviewCoverage, publicCount: row.reviewCount, rating: row.rating }]));
  }
}
const moduleNames = ['桌子与台几', '宠物用品', '椅子与坐凳', '厨房与餐厨', '卧室与梳妆收纳', '沙发与客厅', '收纳与玄关', '卫浴与洗衣清洁', '户外与园艺', '运动与出行', '家居装饰', '工具与搬运'];
const mapping = new Map();
const ratings = new Map();
for (const module of ratingsInput.modules || []) {
  for (const item of module.data || []) ratings.set(item.id, { rating: item.rating !== null && item.rating !== undefined && Number.isFinite(Number(item.rating)) ? Number(item.rating) : null, reviewCount: item.reviewCount !== null && item.reviewCount !== undefined && Number.isFinite(Number(item.reviewCount)) ? Number(item.reviewCount) : null });
}

for (const line of fs.readFileSync(inspectPath, 'utf8').split(/\r?\n/)) {
  if (!line) continue;
  let record;
  try { record = JSON.parse(line); } catch (_) { continue; }
  if (record.kind !== 'table' || !record.sheet || !record.sheet.endsWith('专题') || !Array.isArray(record.values)) continue;
  const module = record.sheet.replace(/专题$/, '');
  if (!moduleNames.includes(module)) continue;
  const headerIndex = record.values.findIndex((row) => Array.isArray(row) && row[1] === '记录ID');
  for (const row of record.values.slice(headerIndex >= 0 ? headerIndex + 1 : 17)) {
    const id = row && row[1];
    if (typeof id === 'string' && /^ZO\d+$/.test(id)) mapping.set(id, module);
  }
}

const reviewTags = (rating, reviewCount) => {
  const tags = [];
  if (Number.isFinite(reviewCount)) tags.push(reviewCount >= 100 ? '高评论量' : reviewCount >= 20 ? '评论积累' : '少量评论');
  if (Number.isFinite(rating)) tags.push(rating >= 4.5 ? '高评分' : rating >= 4 ? '评分良好' : '评分风险');
  if (!tags.length) tags.push('评分/评论待补');
  return tags;
};
const rows = model.rows.map((row) => {
  const review = ratings.get(row.id) || { rating: null, reviewCount: null };
  const hrefKey = String(row.href || '').match(/-([A-Za-z0-9]+)(?:\/\?|$)/)?.[1]?.toUpperCase();
  const collected = reviewData[row.id] || reviewData[hrefKey] || {};
  if (Number.isFinite(collected.publicCount)) review.reviewCount = collected.publicCount;
  if (Number.isFinite(collected.rating)) review.rating = collected.rating;
  const baseTags = reviewTags(review.rating, review.reviewCount);
  const reviewSamples = Array.isArray(collected.reviewSamples) ? collected.reviewSamples : [];
  const reviewTopicTags = Array.isArray(collected.reviewTopicTags) ? collected.reviewTopicTags : [];
  const linkTags = Array.isArray(collected.linkTags) && collected.linkTags.length ? collected.linkTags : [Number.isFinite(review.reviewCount) && review.reviewCount > 0 ? '评论正文待补' : '暂无公开评论'];
  const estimatedSales = Number.isFinite(review.reviewCount) ? review.reviewCount * 20 : null;
  return { ...row, module: mapping.get(row.id) || '未归属链接', rating: review.rating, reviewCount: review.reviewCount, estimatedSales, salesAmount: Number.isFinite(estimatedSales) && Number.isFinite(Number(row.price)) ? estimatedSales * Number(row.price) : null, reviewSamples, reviewCoverage: collected.reviewCoverage || { status: 'unavailable', collected: 0, publicCount: review.reviewCount }, reviewTopicTags, linkTags, reviewTags: [...new Set([...baseTags, ...reviewTopicTags])] };
});
const validRows = rows.filter((row) => row.module !== '未归属链接');
if (process.argv.includes('--debug')) {
  console.log('unmapped', rows.filter((row) => row.module === '未归属链接').map((row) => row.id));
  console.log('mapping counts', Object.fromEntries(moduleNames.map((name) => [name, [...mapping.values()].filter((v) => v === name).length])));
}
const modules = moduleNames.map((name) => {
  const items = validRows.filter((row) => row.module === name);
  const prices = items.map((row) => Number(row.price)).filter(Number.isFinite).sort((a, b) => a - b);
  const brands = {};
  const categories = {};
  for (const row of items) {
    brands[row.brand || '未标注'] = (brands[row.brand || '未标注'] || 0) + 1;
    categories[row.category || '未分类'] = (categories[row.category || '未分类'] || 0) + 1;
  }
  return {
    name,
    count: items.length,
    categoryCount: Object.keys(categories).length,
    minPrice: prices[0] ?? null,
    medianPrice: prices.length ? prices[Math.floor((prices.length - 1) / 2)] : null,
    maxPrice: prices[prices.length - 1] ?? null,
    brands,
    categories,
  };
});

const brandSummary = [...new Set(validRows.map((row) => row.brand).filter(Boolean))].map((brand) => {
  const items = validRows.filter((row) => row.brand === brand);
  const prices = items.map((row) => Number(row.price)).filter(Number.isFinite).sort((a, b) => a - b);
  return {
    brand,
    count: items.length,
    moduleCount: new Set(items.map((row) => row.module)).size,
    categoryCount: new Set(items.map((row) => row.category)).size,
    minPrice: prices[0] ?? null,
    medianPrice: prices.length ? prices[Math.floor((prices.length - 1) / 2)] : null,
    maxPrice: prices[prices.length - 1] ?? null,
    storeCount: items.filter((row) => row.store).length,
  };
}).sort((a, b) => b.count - a.count);

const priceBands = [
  ['€0–20', 0, 20], ['€20–50', 20, 50], ['€50–100', 50, 100], ['€100–200', 100, 200], ['€200+', 200, Infinity],
].map(([label, min, max]) => ({ label, count: validRows.filter((row) => Number.isFinite(Number(row.price)) && Number(row.price) >= min && Number(row.price) < max).length }));

const output = {
  title: '致欧科技 · OTTO 大板块专题分析',
  sourceFile: '致欧_OTTO大板块专题分析_2026-11-09.xlsx',
  sourceDate: '2026-11-09',
  dataSnapshot: model.asOf || '2026-11-06',
  revisedAt: model.revisedAt || '2026-11-09',
  note: '数据面板由专题分析工作簿静态生成，保留源表的商品链接、品牌、细分类、价格、首图和中文分析字段。',
  brands: model.brands,
  categories: model.categories,
  totals: {
    links: validRows.length,
    allRows: rows.length,
    modules: modules.length,
    brands: brandSummary.length,
    categories: new Set(validRows.map((row) => row.category).filter(Boolean)).size,
    storeLinks: validRows.filter((row) => row.store).length,
    coreLinks: validRows.filter((row) => row.core).length,
    ratingAvailable: validRows.filter((row) => Number.isFinite(row.rating)).length,
    reviewCountAvailable: validRows.filter((row) => Number.isFinite(row.reviewCount)).length,
    ratingMissing: validRows.filter((row) => !Number.isFinite(row.rating)).length,
  },
  modules,
  brandSummary,
  priceBands,
  reviewMeta: { source: '评分评论数/ratings-input.json + OTTO公开评论页', sourceDate: ratingsInput.asOf || model.asOf, estimatedSalesRule: '公开评论数 × 20', revenueRule: '预估销量 × 页面标价 EUR', coverage: ratings.size, sampleCoverage: Object.values(reviewData).filter((item) => Array.isArray(item.reviewSamples) && item.reviewSamples.length).length },
  rows: validRows,
};

const outDir = path.join('D:/报告/newchat/icemen-site-copy/data', 'zhio-technology');
fs.mkdirSync(outDir, { recursive: true });
const parts = [], uniqueReviewIds = new Set();
let part = {}, partBytes = 0;
function flushPart() {
  if (!Object.keys(part).length) return;
  const file = `review-records-${parts.length + 1}.json`;
  fs.writeFileSync(path.join(outDir, file), JSON.stringify(part)); parts.push(file); part = {}; partBytes = 0;
}
for (const row of validRows) {
  row.reviewSamples.forEach((review) => uniqueReviewIds.add(review.id || JSON.stringify([review.date, review.stars, review.author, review.city, review.title, review.body, review.seller])));
  const bytes = Buffer.byteLength(JSON.stringify(row.reviewSamples));
  if (partBytes + bytes > 5 * 1024 * 1024) flushPart();
  part[row.id] = row.reviewSamples; partBytes += bytes;
  row.collectedReviewCount = row.reviewSamples.length;
  delete row.reviewSamples;
}
flushPart();
const coverageCounts = { complete: 0, partial: 0, unavailable: 0 };
for (const row of validRows) coverageCounts[row.reviewCoverage.status]++;
const manifest = { schema: 'zhio-review-parts-v1', updatedAt: new Date().toISOString(), parts, coverage: coverageCounts, records: validRows.reduce((sum, row) => sum + row.collectedReviewCount, 0), uniqueReviews: uniqueReviewIds.size };
fs.writeFileSync(path.join(outDir, 'reviews.json'), JSON.stringify(manifest));
output.reviewManifest = './data/zhio-technology/reviews.json';
output.reviewMeta.collection = manifest;
output.reviewMeta.sampleCoverage = validRows.filter((row) => row.collectedReviewCount > 0).length;
fs.writeFileSync(path.join(outDir, 'catalog.json'), JSON.stringify(output));
console.log(JSON.stringify({ rows: validRows.length, modules: modules.length, output: path.join(outDir, 'catalog.json') }, null, 2));
