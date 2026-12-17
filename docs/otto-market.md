# OTTO 类目监测

生产入口：https://icemen.bond/otto-market.html 。既有站点：`D:\报告\newchat\icemen-site-copy`；GitHub `icemen-wu/icemen-site` main，GitHub Pages；API `https://api.icemen.bond`。沿用工作台会话和 `/api/login`、`/api/session`，不修改既有鉴权服务或 ERP 数据。页面与公开 OTTO 市场数据为静态发布，登录界面不是静态 JSON 的访问控制。

产品资料日期仍是 2026-12-16：1394 条自行车产品/子变体、116 个已识别品牌，另有未知品牌；1371 个主图、23 个缺图。2026-12-17 已独立补采全部 1379 个产品家族的评论：1371 个完整、0 个部分、8 个入口重试仍 404；5940 个唯一评价编号、4532 条正文，1495 份原始页及错误响应均完成 SHA/DOM 核验。S070Z0S0 为 814/814（695 正文），S01G5050 为 57/57（41 正文）。这次是完整分页补采基线，不把历史评论称作当天新增。详情探针错误不能认定下架。

`catalog.json` 使用 `otto-market-v1`，`snapshots[]` 每日各自包含全量当日产品；KPI 只使用所选快照，禁止简单追加产品到当前列表。key 为精确产品变体 URL（只忽略 fragment），不依赖临时行号。未来采集必须保留独立观测时刻、集合证据及缺失；新增日期需完整性校验后发布。构建器目前只构建已审单日基线，并不自动启动每日采集，也不会合成历史。

购买理由标签支持任一/全部匹配，统计按当前筛选链接去重；同一产品可有多个标签。页面显示所有标签，不再截成前五个。包含标题/车型候选、`评论关注·主题` 和 `评论认可·主题`，后两类有实际评论编号、原文及评价数。评论标签随评论发表日期和星级重建，主题提及不等于认可；自动句子规则仅作辅助，不能证实实际购买动机或缺陷。组件品牌按标题实际出现的 Shimano/SRAM/Enviolo/Rohloff 显示。电池 Wh/Ah/V、功率 W、续航 km、轮径、胎宽、扭矩、档位、允许总重量、车架高度支持数值筛选，材料/变速/刹车另有选项；不把自重当总承重、不从 V×Ah 推算未声明 Wh，不把 km/h 当续航。列表原始参数也完整展示，未取得字段留缺。

界面不再以观测日期筛选评论。起止日期、日/月/年趋势使用实际评论发表日期；评论列表默认从新到旧，可切旧到新。趋势和日期 KPI 以实际采到的稳定评论编号全局去重，每期评价数乘 20 命名“预估销量”。没有日期的评价不进入日期趋势；启用日期范围也排除它们。无记录日期的 0 仅表示没有采到该日评价，部分/失败目标使历史分布不完整。每链接表中的预估销量仍是该链接公开累计评价数乘 20，平台可能聚合其他商品/变体，非真实订单或份额。

评论采集：`tools/collect-otto-market-reviews.py --catalog <catalog> --work-dir <唯一目录> --workers 4`，全部家族直接访问公开评论路由，即使详情失败也独立尝试。分页端点来自网站自己的 review-list-wrapper JS，按 `sort=byDate&page=N` 到末页。只从 `#cr-review-list` 内实际卡片读取稳定编号、星级、发表日、标题/正文、卖家和变体，原始 HTML gzip 永久保留并登记原字节 SHA。无正文保留纯星级记录。`--only` 可分工指定不相交目标，配 `--no-summary` 只落单目标结果，由完整主进程汇总，最多合计 6 个 HTTP 工作线程；恢复只接受同一北京日期、已有完整目标文件。覆盖须对照公开数、分页和星级分布。

准入：`tools/verify-otto-market-reviews.py --data <本次reviews-current.json> --output <verification.json>` 独立复核 raw SHA、root 内有序编号及 DOM 字段；`tools/integrate-otto-market-reviews.mjs --catalog <catalog> --review-data <本次JSON> --verification <同次验证>` 要求所有家族真实尝试并披露完整/部分/失败。评论均分/公开数量有自己的来源与时刻，不能冒充刷新产品价格。`review-coverage.json` 提供每家族覆盖。首次全分页补采是基线，历史发表评价不能当本次新增。

分页片段可能没有 charset，采集器与独立核验器均严格按 UTF-8 解码原始字节。`tools/reparse-otto-market-reviews.py --data <原输入> --output <新文件>` 可从不可变原页修正历史解码，保留原始输入、SHA 和实际采集时刻，再重新独立核验；解码修正不构成评论编辑或新采集。当前数据已修正 3914 条记录的文本解码。

翻译：登录后 `POST /api/market/translate`，仅德文公开评价标题/正文；使用既有 Workers AI 绑定。完整分块翻译、保留数字，截断/数值缺失不缓存，按原文 SHA 缓存以使编辑后失效。不阻塞认证会话队列；失败/额度不足明示，保留原文。按钮可切原文/中文，已翻译文字参与评论 CSV 导出。评论编号是平台给评价的唯一标识，用于去重及编辑检测，移至折叠来源说明。

构建：`node tools/build-otto-market.mjs --source <prepared.json绝对路径> --output data/otto-market --review-data <本次reviews-current.json绝对路径> --verification <同次verification.json绝对路径>`。已存在经验证评论时不得省略评论输入，避免被旧列表样本覆盖。源输入只读，输出不包含本机 imagePath。复制已审中文 Excel 到同目录供下载；新需求标签/参数及完整评论可通过网页 CSV 导出，原 Excel 保留其 12-16 已审版本，不包含本次评论刷新。测试：`node --test tests/otto-market.test.mjs tests/market-review-upgrade.test.mjs`，还需现有测试和浏览器交互核验。不得将本地测试登录替身发布为正式鉴权。

## 完整市场分析报告

市场监测页提供“生成完整报告”入口（`/otto-market-report.html`）。入口会把当前观测日期、搜索、品类/品牌/动力/电机、价格、评论、评分、参数、评论正文、主图和购买理由等筛选条件带到报告页，报告与监测页使用同一 `catalog.json` 和同一筛选函数。

报告从八个角度生成：管理层摘要、品类结构、价格带、品牌竞争与集中度、购买理由需求信号、参数配置分布、机会产品启发式排序、历史观测与风险/下一步。报告可打印或导出 PDF。机会排序只用于安排人工核验，采用公开评论、相对价格和评分的透明启发式，不代表真实销量、利润或市场份额。
