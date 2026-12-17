# OTTO 类目监测

生产入口：https://icemen.bond/otto-market.html 。既有站点：`D:\报告\newchat\icemen-site-copy`；GitHub `icemen-wu/icemen-site` main，GitHub Pages；API `https://api.icemen.bond`。沿用工作台会话和 `/api/login`、`/api/session`，不修改既有鉴权服务或 ERP 数据。页面与公开 OTTO 市场数据为静态发布，登录界面不是静态 JSON 的访问控制。

2026-12-16 是唯一有效快照：1394 条自行车产品/子变体、116 个已识别品牌，另有未知品牌；1371 个主图、23 个缺图。排除配件后评论 653 个稳定 ID、440 条正文、28 个采集目标。正文只有首页样本，不能冒充全池评论或当日新增。详情探针错误不能认定下架。

`catalog.json` 使用 `otto-market-v1`，`snapshots[]` 每日各自包含全量当日产品；KPI 只使用所选快照，禁止简单追加产品到当前列表。key 为精确产品变体 URL（只忽略 fragment），不依赖临时行号。未来采集必须保留独立观测时刻、集合证据及缺失；新增日期需完整性校验后发布。构建器目前只构建已审单日基线，并不自动启动每日采集，也不会合成历史。

购买理由标签支持任一/全部匹配，统计按当前筛选链接去重；同一产品可有多个标签。标签来源于标题、参数和车型分类，是候选购买因素；实际顾客关注主题来自稳定 ID 去重评论，不能将主题提及等同购买动机或正面结论。电池 Wh/Ah/V、功率 W、续航 km、轮径、胎宽、扭矩可筛；不从 V×Ah 推算未声明 Wh，不把 km/h 当续航。范围文本保留原文，标题多配置显示可见候选，未证实当前子变体配置。

月/年累计数取期末快照，不相加每日存量。评论增量只比较精确链接、真实数字及同一 `reviewCollectionKey`；当前集合未取得足够证据，值为 null。×20 为用户自定义代理，不能据此认定实际销量、转化或市场份额。共享评论可能重复，汇总明确按链接口径。

构建：`node tools/build-otto-market.mjs --source <prepared.json绝对路径> --output data/otto-market`。源输入只读，输出不包含本机 imagePath。复制已审中文 Excel 到同目录供下载；新需求标签/参数可通过网页 CSV 导出，原 Excel 保留其 12-16 已审版本。测试：`node --test tests/otto-market.test.mjs`，还需现有测试和浏览器交互核验。不得将本地测试登录替身发布为正式鉴权。
