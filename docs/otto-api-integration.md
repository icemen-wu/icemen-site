# OTTO API 接入实施说明

## 当前页面状态

`otto-dashboard.html` 是独立的 OTTO 分析页面，包含五个面板：运营总览、SPA 广告分析、关键词与搜索词、SKU 销售分析、数据同步中心。原有经营驾驶舱和销售统计看板继续使用数据中台来源，不共用 OTTO 数据。

## 接入前需要在 OPC 完成的事项

1. 确认账号拥有 `API-Zugriff`。
2. 确认 Live 自建应用存在，并记录 `Client ID`。
3. 确认应用至少有 `advertising-services`、`orders`、`products` 权限；如需退货分析，再申请 `returns`。
4. `Client Secret` 只通过受保护的服务端配置录入，不能提交到 GitHub、网页源码或聊天。

## 服务端实施顺序

1. 在现有 `auth-service` 增加 OTTO 凭据的加密存储和登录后管理接口。
2. 由 Worker 使用 Client Credentials Flow 请求 `https://api.otto.market/v1/token`，令牌过期前自动重新申请。
3. 增加只读同步任务：SPA 活动/商品/关键词报表、订单、商品数据。
4. 将同步结果按店铺和日期保存到现有 Durable Object，记录来源、更新时间、覆盖日期和错误状态。
5. 增加 `/api/otto/*` 读取接口，并让 `otto-dashboard.html` 只读取服务端数据。
6. 完成沙箱或小范围 Live 校验后，再配置定时同步和域名发布。

## 发布本次 Worker 代码

Secret 已在 Cloudflare 中配置后，在本目录重新发布 Worker：

```powershell
cd "D:\报告\newchat\icemen-site-copy\auth-service"
npx wrangler deploy
```

发布完成后，从 ICEMEN 工作台打开“OTTO 店铺分析”，点击“测试 OTTO 连接”。页面只会显示连接状态，不会显示 Client Secret。

## 官方约束

- SPA Reporting 需要 `advertising-services` scope，当前最多提供最近 90 天且不含当天的数据。
- 关键词详细报表采用异步流程：创建报表、轮询 `reportId`，状态为 `READY` 后下载 CSV。
- 广告报表创建额度为三类报表共享 200 次/24 小时；程序应读取限流响应头。
- OTTO API 的 Client Secret 不应进入前端，网页只访问 `https://api.icemen.bond/api/otto/*`。

## 需要补充的上线信息

接入真正数据前，只需要通过安全配置提供：已创建的 Live 应用确认、Client ID、所需权限清单。不要把 Client Secret 写入项目文件。
