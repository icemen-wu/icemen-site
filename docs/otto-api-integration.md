# OTTO 运营分析工作台

原有数据中台页面、连接器和缓存保持独立。新页面为 `otto-dashboard.html`，从工作台使用现有专属分析访问权限打开。凭据只存在 Cloudflare Worker Secrets，业务缓存位于受保护的 Durable Object。

## 页面组织

五个核心标签：运营总览、SPA 广告分析、关键词与搜索词、SKU 销售分析、数据同步中心。

十二个业务标签：订单、财务、产品、退货、发货概况、库存情况、降价/部分退款、发货、收据、退货仓库读取、退货仓库写入权限、配送模板。

SKU 销售可切换订单商品明细和 SKU 广告报表；财务和收据共用收据来源；退货处理与退件物流、售后减价与当前促销价格、发货包裹与 SKU 配送信息分别分析。

## 十六个独立数据源

| 来源 | API / scope | 口径 |
|---|---|---|
| 广告活动日报 | SPA Reporting / advertising-services | 日期 × 活动 |
| 关键词日报 | SPA Reporting / advertising-services | 日期 × 活动 × 类型 × 关键词 × 搜索词 × 匹配方式 |
| SKU 广告日报 | SPA Reporting / advertising-services | 日期 × 活动 × SKU |
| 订单 | Orders V4 / orders | 德国下单日期、每个 position item 一件 |
| 产品 | Products V5 / products | 当前 SKU、EAN、MOIN、品牌、品类、价格 |
| 上架状态 | Products V5 marketplace-status / products | 当前上架状态及错误 |
| 库存 | Availability / availability | 当前 OTTO 可售数量 |
| 配送信息 | Availability / availability | SKU、配送模板、处理时间 |
| 发货 | Shipments / shipments | 包裹创建时间、承运商、最新状态 |
| 退货 | Returns V3 / returns | 最新处理状态与事件日期 |
| 退件物流 | ReturnShipments / shipments | 退件创建时间与最新物流状态 |
| 财务收据 | Receipts V3 / receipts | 德国单据生成日、金额与税额 |
| 售后减价 | Price Reductions / price-reduction | 每笔减价事件，金额不重复计入商品累计值 |
| 退货仓库 | ReturnsWarehouse V2 / returns-warehouse-read | 当前仓库及关联承运商 |
| 仓库写入权限 | OAuth / returns-warehouse-write | 只检查权限，没有写入操作 |
| 配送模板 | ShippingProfiles / shipping-profiles | 当前工作日、截单时间、配送/处理时长 |

## 分析能力

### 基础信息与 Excel（2026-12-15）

每个业务来源增加独立的“基础信息”模块。基础明细保留逐条业务记录，不随分析表的 SKU 等维度合并；可整块展开/收起、逐列显示/隐藏、排序和分页。显隐、排序及查看范围按来源保存在当前浏览器，明细数据不存入这些偏好设置。

订单筛选明确区分 OTTO `orderNumber`（例如用户截图中的订单编号）和 `salesOrderId`（内部订单 ID），去重仍按后者计算。基础字段覆盖下单时间、订单变更时间、订单编号、内部 ID、发票客户名称、支付方式、SKU、EAN、OTTO 商品号、原始含税价格、折扣、产品名称、规格、预计送达、取消原因、可处理时间和状态。字段按官方 Orders V4 schema 提取；未返回的值留空，商品规格为颜色/尺寸等变体维度，并非推断包装尺寸。

“导出全部字段 Excel”生成真正的 `.xlsx`，使用本地随站点发布的 SheetJS CE 0.20.3（Apache-2.0）。导出范围可选“当前筛选基础明细”或“所选日期全部基础明细”，都包含隐藏字段和全部页，不导出分组合计行。订单号、内部 ID、EAN 保持文本，金额保持数值，缺失值留空；附导出说明工作表，标注来源、日期口径、筛选、更新时间和记录数。当前快照来源的日期不代表历史状态。

订单缓存字段版本为 3，广告三类报表金额版本为 3，其他来源保持版本 2；页面自动补齐旧订单快照。广告旧快照在服务端读取时迁移金额单位，不重新提交报表。补齐期间禁用订单基础明细导出，避免导出缺少新字段的旧记录。

- 德国自然日日期范围：近 7/30/90 天、本月至昨日；广告接口不含当天。
- 每个来源独立的多选筛选、全文搜索、筛选项显隐；同项 OR、不同项 AND。
- 最多五层组合；常用组合快捷按钮；日、周、月、季、年及星期维度。
- 分组后的数值上下限，CTR/ACOS 使用百分数输入；缺失数值不当作零。
- KPI、趋势、排行、排序、明细分页、字段显隐、完整 CSV 下载及日期交叉表。
- 最多 50 个本机方案，保存维度、筛选、数值范围、排序和字段显隐；日期恢复默认关闭。
- 当前产品属性通过精确 SKU 关联；退货/减价仅使用已缓存订单的商品件 ID 补充 SKU，未匹配不推断。
- 预估可售天数 = 当前可售量 / 所选完整区间日均非取消下单件数。无下单或缺失数据不显示为零天。
- 订单处理时长以 processableDate 至 sentDate 计算并分层；不是 SLA 合规判断。

## 口径约束

### 完整筛选分析与业务卡片（2026-12-14）

- 排行包含全部当前结果，滚动窗口仅渲染可见条目以保持响应，不截取前 12。明细及日期交叉表支持分页和“所有”行，CSV 导出全量结果。
- 明细表头下固定展示全部筛选结果汇总，不受当前页影响。先应用明细条件，再按分组指标范围保留组合，最后追溯这些组合对应的原始明细；KPI、业务卡片、趋势、交叉表和导出都采用相同结果集。订单数重新全局去重，比率按原始分子分母重算。
- 每个数据表头（操作列除外）显示升降序箭头；明细表、日期矩阵、同步中心均可排序。
- 日期选择器限制为德国昨日之前的最近 90 个自然日，并约束开始/结束关系。输入草稿不改变正在分析的区间；提交有效区间后切换数据。过期方案日期不会发起无效同步。
- 筛选菜单不再显示默认“全部”。支持搜索、多选、选中搜索结果、单项清除、当前条件下的可选值计数；其他已选条件参与候选值计算。已下载的业务标识、时间、状态、配置字段可参与筛选/组合，未分组明细和 CSV 展示全部规范化业务字段。
- 广告展示无归因销售花费、匹配方式/活动类型；订单展示履约/取消原因/处理时长；财务展示收据类型/支付/退款；库存展示库存和覆盖天数分层；产品展示品牌/品类/促销配置；退货展示状态/原因/成色；物流展示承运商/状态/更新时间；仓库和模板展示配置覆盖。点击业务卡片的条目可联动筛选。
- 尚无完整快照时显示等待状态，不计算零值指标；完整快照筛选为空时显示真实零记录。混合币种不合计金额，缺失业务字段不推断。

广告报表 `TOTAL_COSTS`、`TOTAL_SALES`、`TOTAL_SALES_SELLER` 原始单位均为 **EUR cents（欧分）**，服务端统一除以 100 后作为 EUR 输出，曝光、点击和归因 SKU 指标不换算。CPC = 欧元花费 / 点击，CTR、ROAS、ACOS 使用聚合后的分子分母重算。广告归因与真实订单不相加。TOTAL_ORDERED_SKUS 是接口指标，跨日期累计不等于区间去重 SKU 或订单数。

官方依据：[SponsoredProductAdsReporting V1 OpenAPI](https://api.otto.market/docs/specs/public/sponsoredproductadsreporting-v1.json)，三个 `*ReportAvailableColumns` / `*ReportConfiguration` schema 均明确货币列为 euro cents。产品级归因与品牌归因口径见 [SPA Reporting](https://api.otto.market/docs/functional-interfaces/sponsored-product-ads-reporting/)。

### 金额修复、同步与布局（2026-12-15）

- 广告三类完整缓存从旧版本一次性迁移到版本 3，更换数据版本 ID，保留原始数据更新时间；重复读取不会再次换算。已有待生成报表保留 reportId，完成后按新口径规范化。缺失金额仍为 null，不生成零值。EUR 与原始 EUR_CENT 元数据随快照返回，Excel 附单位说明。
- 订单每页读取量使用官方上限 256；单次推进最多 8 页并限制批次时间，页任务缩短轮询间隔。遇限流、暂时断连、令牌失效时保留进度并退避重试。仍等待 OTTO 自身异步广告报表生成，未绕过平台限流。
- 完整订单快照在 30 分钟内可复用包含所选日期的完整区间，按德国日期截取，不再次抓取；派生快照同样遵守最多 45 份缓存保留。分块读写使用有界并发并核验长度。快照版本未变化时只传元数据；浏览器内短时间复用已加载数据，减少切页重复下载，不把业务数据写入 localStorage。
- 筛选按钮约 28px 高，移除装饰箭头；搜索、多选和清除保留，浮层不撑高筛选行。
- 页面右上“编辑布局 / 完成编辑”控制拖动、缩放。布局按标签与数据来源分别保存在当前浏览器，支持显示/隐藏模块、恢复当前默认布局和方向键调整。语义上不适用的图表不会被布局设置强行显示。移动端保持单列内容和双列指标。
- 工具页、OTTO 页与原销售看板分别使用蓝色工具标识、红色 OTTO 标识和绿色销售图表 favicon。

订单使用 itemValueReducedGrossPrice，缺失时使用 itemValueGrossPrice；不分摊整单运费。取消和退货状态独立筛选。订单数通过 salesOrderId 去重，跨 SKU 分组的订单数不可直接相加。

收据净额按采购金额绝对值减退款和部分退款金额绝对值计算，不是平台结算或利润。混合币种按币种拆组、不合并金额。

库存为可售库存快照；商品属性、活动状态和配送模板均为当前配置，不还原历史状态。仓库页面与所有业务页面均为分析模式，没有发送发货、退款、改价、删除或仓库修改请求。

## 同步与访问

受保护接口：`GET/POST /api/otto/analysis`。仅接受固定数据源及有效日期，客户端不能指定任意 OTTO URL、scope 或写入业务操作。

广告报表依次创建、检查状态、下载 CSV。保存 reportId 并复用运行任务；提交结果不明确时停止盲目重试，减少配额消耗。三类广告报表共享官方 200 次/24 小时创建额度。

业务列表逐页读取，链接严格限制到同一官方接口。验证完整分页、记录标识和大小限制后，将完整缓存切换为当前版本。失败保留旧缓存，页面显示错误与数据日期，不以空值掩盖失败。缓存分块保存，最多保留 45 个来源/区间版本；30 分钟内优先复用。按用户要求保留发票客户显示名称，街道、门牌、邮箱和电话不进入分析缓存。基础信息导出通过现有受保护页面在浏览器内生成。

同步由页面打开时轮询推进；页面关闭后任务可在再次打开时继续，不声称已经配置全天候定时任务。当前快照来源不按历史日期重新抓取。退货/减价缓存保留完整历史，页面按选定事件日期筛选。同步中心可独立更新单个来源，也可更新所有来源。

部署使用 `auth-service/wrangler.jsonc`，保持 Worker 名称和 Durable Object 绑定不变。不要将 Cloudflare 控制台的敏感值复制进 vars 或 Git。

## 官方参考

- [卖家授权与权限](https://api.otto.market/docs/sellers-integration/)
- [SPA 报表](https://api.otto.market/docs/functional-interfaces/sponsored-product-ads-reporting/)
- [订单](https://api.otto.market/docs/functional-interfaces/orders/)
- [收据](https://api.otto.market/docs/functional-interfaces/receipts/)
- [可售库存](https://api.otto.market/docs/functional-interfaces/availability/)
- [退货仓库](https://api.otto.market/docs/functional-interfaces/returns-warehouse/)
