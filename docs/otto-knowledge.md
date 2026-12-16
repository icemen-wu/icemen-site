# OTTO 文档与问题库

入口 `otto-knowledge.html`，属于工作台“工具与资料”。页面沿用工作台会话，支持目录、中文搜索、原文/中文阅读、断点翻译、单篇、多板块勾选和筛选结果的 HTML/TXT 下载。HTML 包含已归档图片，可在本地阅读。

正文和图片保存在独立 SQLite Durable Object `OttoKnowledgeState`，不放入公开静态目录或 Git。所有接口先校验现有工作台会话；独立存储的翻译请求不会阻塞工作台认证队列。

## 采集约束与现状

用户要求不使用 Chrome 登录、不使用开发者工具。采集通过现有已登录紫鸟页面的正常导航、展开目录和读取页面完成。没有导出浏览器 Cookie，没有使用 Console 脚本，不读取工单。

两个入口在未登录请求下返回 SSO 跳转；尚未核实可用于全量读取知识库的公开 API。现有 OTTO 订单/广告业务 API 的凭据不能据此推断具有知识库权限。

目录存在“Show all / Show more”，必须逐个展开，记录发现地址，再逐篇保存正文。仅保存首页链接、或仅抓取首屏，均不构成全量归档。不同标题/地址有可能指向同一篇内容，服务按正文 hash 与别名去重。

初始资料仍在采集中；页面根据导入清单显示实际覆盖率。`manifest.completed` 只有在所有入口、分类与分页均核对完成后才能设置为 true；即使设为 true，正文仍有缺项或失败时，服务也不会显示完整。图片缺失另行显示。

2026-12-16 已保存 109 篇正文和 109 篇中文译文，覆盖 FAQ 完整展开后的全部 108 个不重复文章地址，另含支付手续费帮助文档。已发现的 234 个地址中，217 个可通过正文地址或别名读取，17 个尚未归档；这不是 Helpdesk 的完整文章总数。Helpdesk 目前仅保存了 OTTO Payments 和 Onboarding 两个分类的根目录，子目录和其余分类仍待遍历。已从用户正常打印保存的 PDF 提取并核对 3 张商品状态原图，合计 4,437 字节；另有 14 张已知缺图、102 篇图片及附件待核对，页面保持未完成标记。线上中文搜索已验证“图片不显示”“订单无法编辑”“支付手续费”等查询。首批资料通过现有 Cloudflare 部署账号的临时受密钥保护维护服务导入，维护服务在验证后删除；网站公开接口继续沿用工作台认证。

## 归档包

资料管理导入 JSON：

```json
{
  "schema": "otto-knowledge-v1",
  "documents": [{
    "url": "https://account.otto.market/s/article/example",
    "title": "Article title",
    "body": "Complete original article text",
    "category": "Returns",
    "language": "en",
    "sources": ["https://account.otto.market/s/helpdesk"],
    "capturedAt": "2026-12-16T00:00:00Z",
    "missingAssets": 0,
    "images": [],
    "links": []
  }],
  "manifest": {
    "completed": false,
    "discoveredUrls": ["https://account.otto.market/s/article/example"],
    "failedUrls": []
  }
}
```

只接受 OTTO `/s/article/` 正文地址，拒绝带登录参数的地址。图片保存在受保护的独立图片表，通过按需鉴权接口读取，不从 OTTO 或第三方远程加载；外链不自动跟随。单篇正文上限 160,000 字符，图片总大小约 8 MB，前端每篇单独导入。原文更新会清除旧译文；同一原文重新导入会保留译文和更完整的图片。

## 图片加载与选择下载

搜索列表不带图片字节。阅读时使用 IntersectionObserver，在图片接近视口 200px 时开始加载，最多两个并行请求；切换文章和退出会话会中止请求并释放 Blob URL，切换语言复用已加载图片。图片加载失败可单独重试。

批量下载可多选已有板块，或下载当前搜索和筛选结果。板块选择读取所选板块的全部已归档文档，分页取数并按文档 ID 去重，不受当前搜索词限制。可选择中文/原文、HTML/TXT，以及 HTML 是否包含图片。TXT 不取图片字节。导出期间锁定选择、支持暂停；内存估算超过 60 MB 时提示分批下载。

## 翻译与搜索

Workers AI 绑定 `AI`，模型 `@cf/qwen/qwen3.8-27b`。每次请求翻译标题或一段正文，保留条件、否定、状态码和数值，拒绝截断输出及数值缺失，保存进度，完整后合并中文。初始 m2m100 译文存在遗漏，升级时仅执行一次旧缓存清理，再重新翻译。用户可暂停并继续。中文搜索同时检索已保存的中文、术语对应的英文/德文，并使用 AI 翻译查询；查询翻译缓存 7 天。AI 不可用时使用正文与术语匹配并显示提示。

## 接口与发布

- `GET /api/knowledge?q=&category=&scope=&offset=&limit=`：搜索及覆盖状态。
- `GET /api/knowledge?id=` 或 `?url=`：完整归档正文和图片元数据，不返回图片字节。
- `GET /api/knowledge/image?id=&position=`：鉴权后返回单张归档图片。
- `GET /api/knowledge?id=&includeImages=1`：离线 HTML 导出时显式读取内嵌图片。
- `POST /api/knowledge/import`：受保护导入，1–25 篇一批。
- `POST /api/knowledge/translate`：`{"id":"doc-..."}`，继续翻译一段。

先部署 `auth-service`，再发布静态文件。迁移 `v2-otto-knowledge` 增加独立对象，保留原有 `AuthState` 及对象名称。服务端测试使用真实 SQLite 验证导入/去重、覆盖状态、查询、翻译缓存和过期数据保护；页面测试需检查电脑和手机布局、实际生成的两种语言文件、批量下载、导入与会话过期。
