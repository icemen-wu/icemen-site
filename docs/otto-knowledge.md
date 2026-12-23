# OTTO 文档与问题库

入口 `otto-knowledge.html`，属于工作台“工具与资料”。模块设为“公开访问（无口令）”时，持有链接的人可在其他浏览器直接只读访问；工作台会话仍用于资料管理和导入。页面支持目录、中文搜索、原文/中文阅读、断点翻译、单篇、多板块勾选和筛选结果的 DOCX/HTML/TXT 下载。Word 和 HTML 可包含已归档图片，在本地离线阅读。

正文和图片保存在独立 SQLite Durable Object `OttoKnowledgeState`，不放入公开静态目录或 Git。公开访问使用可撤销、8 小时有效的模块访问凭据，只允许阅读、搜索、下载和翻译；资料导入、链接维护等写入接口仍校验工作台会话。独立存储的翻译请求不会阻塞工作台认证队列。

## 采集约束与现状

用户要求不使用 Chrome 登录、不使用开发者工具。采集通过现有已登录紫鸟页面的正常导航、展开目录和读取页面完成。没有导出浏览器 Cookie，没有使用 Console 脚本，不读取工单。

两个入口在未登录请求下返回 SSO 跳转；尚未核实可用于全量读取知识库的公开 API。现有 OTTO 订单/广告业务 API 的凭据不能据此推断具有知识库权限。

目录存在“Show all / Show more”，必须逐个展开，记录发现地址，再逐篇保存正文。仅保存首页链接、或仅抓取首屏，均不构成全量归档。不同标题/地址有可能指向同一篇内容，服务按正文 hash 与别名去重。

初始资料仍在采集中；页面根据导入清单显示实际覆盖率。`manifest.completed` 只有在所有入口、分类与分页均核对完成后才能设置为 true；即使设为 true，正文仍有缺项或失败时，服务也不会显示完整。图片缺失另行显示。

2026-12-16 已保存 117 篇正文和 117 篇中文译文，覆盖 FAQ 完整展开后的全部 108 个不重复文章地址。Helpdesk 的 16 个主分类根目录均已展开保存，另核对了商品“创建与编辑”子分类的 32 篇地址，全部包含于商品根目录的 100 篇列表中；其余子分类仍待遍历。新补充的长文包括商品创建、商品图片要求、SPA 广告分析、投诉退款与换货、包裹附页、OTTO UP 和品牌授权。

已发现的 446 个地址中，225 个可通过正文地址或别名读取，221 个尚未归档；这不是 Helpdesk 的完整文章总数。已从用户正常打印保存的 PDF 提取并核对 3 张商品状态原图，合计 4,437 字节；另有 53 张已知缺图、110 篇图片及附件待核对，页面保持未完成标记。线上中文搜索已验证“图片不显示”“订单无法编辑”“支付手续费”和“品牌授权递补”等查询。资料通过现有 Cloudflare 部署账号的临时受密钥保护维护服务导入，维护服务在本次同步验证后删除；网站公开接口继续沿用工作台认证。

2026-12-17 增补用户管理、双重身份验证设置、双重身份验证问题、联系人管理四篇图文及中文译文。当前生产库为 121 篇正文、121 篇中文、15 张已归档图片；446 个已发现地址中 229 个可读取，217 个仍缺正文。新增 12 张配图均由自动化正常保存官方页面 PDF 后提取、逐张目视核对，并验证生产图片接口返回 200；用户无需逐张保存。页面正文和图片仍未全量，已有 53 项已知缺失和 110 篇图片/附件待核对，保留未完成提示。

## 归档包

2026-12-18 已增补至 208 篇正文和 208 篇中文译文、175 张已归档图片。目录与正文链接合计发现 474 个地址，覆盖正文及别名 316 个，仍缺 158 个；还有 29 项已知缺素材、113 篇素材待核对。Helpdesk 子分类遍历未完成，以上不是全量总数。

图片保存原文和中文各自的段落锚点（`placement.original` / `placement.zh`），网页、HTML、合并 Word 共用图文块排序。图片位置从官方页面及 PDF 核对，并对应到中文段落；内嵌 PDF 下载原件后逐页渲染，避免把预览框内的局部内容当作完整样例。无法匹配或含歧义的锚点明确显示待核对提示，不按文本长度猜测位置。原文未变的回填不清除已有中文。

本轮补齐顾客单据、退款单据、增值税更正及回转更正、DSM 的内嵌样例，均在原文位置展示整页；阶梯佣金含两张计算图和 29 个字段，CSV 对照含四张表共 39 行，API 接入含七张操作图。合同条款和支付框架协议正文已保存，其六个链接附件仍明确标为待归档。人工核对的完整表格或 PDF 正文写入私有 capture 的 `bodyText`，原始 accessibility 捕获保留不变。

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

搜索列表不带图片字节。图片穿插在正文对应段落中，使用 IntersectionObserver，在图片接近视口 200px 时开始加载，最多两个并行请求；切换文章、语言和退出会话时中止旧请求并释放 Blob URL。图片加载失败可单独重试。

批量下载可多选已有板块，或下载当前搜索和筛选结果。板块选择读取所选板块的全部已归档文档，分页取数并按文档 ID 去重，不受当前搜索词限制。可选择中文/原文、DOCX/HTML/TXT。Word 下载为一个可编辑 DOCX，批量将所有所选文章合并到同一文档，每篇以标题和分类区分并从新页开始，支持中文文件名；图片和外链关系在整个文档内保持唯一。

单篇和批量下载均独立提供“包含已归档图片”和“保留正文超链接和相关文章”开关。链接默认不勾选，保留正文文字及所选图片；勾选后，正文超链接保留在原文字位置，末尾仅展示原网页的推荐文章。链接文字随中文切换并缓存，AI 只允许选择已有中文正文的精确子串作为链接位置，不重写正文。HTML 与合并 Word 优先跳转到合集内的目标文章；目标不在合集时使用本站文章地址。TXT 在链接原位置添加 URL。均不自动下载链接目标文件。导出期间锁定选择、支持暂停；内存估算超过 60 MB 时提示分批下载。

Word 导出组件仅在下载 DOCX 时动态加载，在浏览器本地生成标准 OOXML，不增加首次加载依赖。JPEG/PNG 原字节嵌入，GIF/WebP 仅在导出时转换为 PNG。已用页面夹具验证两种语言、单篇及多板块、图片与链接开关、取消和手机布局；独立验证 DOCX 的 ZIP CRC、XML、可编辑正文与图片一致性，并渲染实际图文文档核对排版。

## 翻译与搜索

Workers AI 绑定 `AI`，模型 `@cf/qwen/qwen3.8-27b`。每次请求翻译标题或一段正文，保留条件、否定、状态码和数值，拒绝截断输出及数值缺失，保存进度，完整后合并中文。初始 m2m100 译文存在遗漏，升级时仅执行一次旧缓存清理，再重新翻译。用户可暂停并继续。中文搜索同时检索已保存的中文、术语对应的英文/德文，并使用 AI 翻译查询；查询翻译缓存 7 天。AI 不可用时使用正文与术语匹配并显示提示。

本次直接诊断确认 Cloudflare 返回 `4006`：当天 10,000 neurons 免费额度耗尽。已归档中文不受影响。服务识别此错误后返回明确的额度提示，并共享 15 分钟冷却时间，避免搜索和翻译反复请求已耗尽的服务；冷却后允许重试。没有开通付费计划。已补充额度耗尽、保留中文搜索、避免重复请求及冷却后恢复的测试。

## 接口与发布

- `GET /api/knowledge?q=&category=&scope=&offset=&limit=`：搜索及覆盖状态。
- `GET /api/knowledge?id=` 或 `?url=`：完整归档正文和图片元数据，不返回图片字节。
- `GET /api/knowledge/image?id=&position=`：鉴权后返回单张归档图片。
- `GET /api/knowledge?id=&includeImages=1`：Word/HTML 导出选择包含图片时显式读取内嵌图片。
- `POST /api/knowledge/import`：受保护导入，1–25 篇一批。
- `POST /api/knowledge/translate`：`{"id":"doc-..."}`，继续翻译一段。

知识库使用 `knowledge-service/wrangler.jsonc` 独立发布至 `icemen-otto-knowledge`。前端继续通过 `https://api.icemen.bond` 访问；`icemen-auth` 验证会话后，使用跨 Worker 的 Durable Object 绑定访问独立知识库。`auth-service/wrangler.jsonc` 的 `OTTO_KNOWLEDGE.script_name` 指向独立 Worker，后续发布必须保留此绑定。切换时仅更新部署绑定设置，未覆盖共享服务代码，其他绑定逐项核对保留。独立 workers.dev 入口也通过 service binding 核验原会话，但本机 DNS 返回异常地址，故不用于生产前端。旧库保留作迁移回退；208 篇正文、中文、175 张图片及 486 处正文链接均已逐篇核对后迁移。`POST /api/knowledge/links` 仅在原文 hash 一致时更新链接元数据，不触碰正文、翻译或图片。

翻译完成条件还包括已归档图片的中文段落位置。正文生成后，将原图前后文与已有中文对齐，只接受正文中的唯一短语，并拒绝倒序位置和过期来源；图片字节及正文均保持不变。翻译响应只返回图片元数据，页面合并已下载的图片字节及新位置。下载可用 `includeLinks`、`includeImages` 分别排除不需要的处理；只下载已有中文正文时无需等待可选内容的翻译。

24 项内容、导出与鉴权测试全部通过；本地页面夹具验证原文与中文原位链接、别名文章跳转、链接直达、手机布局、中文合并 Word 下载以及翻译后的图片原位插入，无页面脚本错误。中文链接范围必须互不重叠；重复标签不能共用同一处文字。

## OTTO API 知识库（2026-12-23 新增）

`otto-knowledge.html` 现在是一个页面两个库，顶部分类条切换，互不干扰：

| 板块 | 数据来源 | 鉴权 | 前端 |
| --- | --- | --- | --- |
| OTTO 规则知识库（原“OTTO 文档与问题库”） | Cloudflare Worker `icemen-otto-knowledge`，`GET /api/knowledge` | 工作台会话 / 模块口令 | `assets/otto-knowledge.js`、`otto-knowledge-core.js`、`otto-knowledge-docx.js` |
| OTTO API 知识库（新增） | 静态归档 `data/otto-api-kb.json`，正文抓取自 `https://api.otto.market/docs/` | 无（纯静态，靠模块口令门保护页面本身） | `assets/otto-api-knowledge.js`（懒加载）、`assets/knowledge-library-switch.js`（切换） |

切换控制器在 `head` 里同步把 `html[data-knowledge-library]` 落到根元素，CSS 用 `html[data-knowledge-library=api] #app,#login{display:none!important}` 隐藏规则库外壳，避免与规则库异步登录初始化抢渲染。选择记忆在 `sessionStorage` 的 `icemen.knowledge.library`；支持深链 `#lib=api` 与 `#api=<documentId>`，规则库原有 `#doc=` 深链不受影响。

### 数据与抓取

`tools/collect-otto-api-docs.py`（`python tools/collect-otto-api-docs.py [--force]`）从 `https://api.otto.market/docs/sitemap.xml` 取全部页面，正文容器为 `<div class="theme-doc-markdown markdown">`（Docusaurus 3.10.2 预渲染 HTML）。根路径 `/sitemap.xml`、`/llms.txt`、`/llms-full.txt` 均返回 401，只有带 `/docs` 前缀可匿名读取；`/docs/examples/create-order` 是 404 页，列在脚本 `SKIP` 中。站内链接改写为 `#api=<id>`，图片下载到 `data/otto-api-assets/` 并在正文中以 `[[image:n]]` 占位。

`data/otto-api-kb.json` 结构：`schema=otto-api-kb-v1`，`documents[]` 每篇含 `id`（`apidoc-<key>`）、`title`、`titleZh`、`summaryZh`、`keywordsZh`、`category`、`categoryLabel`、`order`、`url`、`headings`、`images`、`body`（轻量 Markdown）、`excerpt`。分类顺序按 `order`：入门与总览 10、服务商接入 20、卖家接入 30、规范与最佳实践 40、功能接口 50、API 索引 60、调用示例 70（该分类文档为 404，暂无条目）、更新日志 80。

`apidoc-api-docs` 正文由前端渲染、抓不到内容，脚本自动生成“端点速查表”补齐：读取全站正文里的 REST 路径，剔除 `{param}` 后仍含大写字母或含纯数字段的示例路径，当前汇总 57 个端点。

当前归档 22 篇、5 张原文插图（状态流转图、收货/退货状态图、响应类图、安装流程图）。中文摘要与中文检索词为人工整理，用于让中文查询命中英文原文；搜索打分：标题 ×8、分类与中文关键词 ×5、摘要 ×3、正文 ×1，CJK 自动切 bigram，每页 20 条。

### 维护须知

新增或更新 API 文档只需重跑脚本，检查 `data/otto-api-kb.json` 后提交该文件（连同 `data/otto-api-assets/` 新增图片）。API 库不经过 Worker，`auth-service` 与 `knowledge-service` 无需改动；页面本身仍受模块口令门控制。规则库的分类、搜索、翻译、DOCX 下载逻辑未改动。

### 中文译文与中英即时切换

API 库阅读器右上角有「翻译成中文」按钮（`#api-translate`）。点击后立即切换为中文全文，按钮位置换成「中文 / 原文」双态切换（`#api-lang`，`data-lang=zh|en`），零等待、不刷新、不跳滚动位置；语言选择记在 `sessionStorage` 的 `icemen.knowledge.apilang`，复制与下载都按当前语言走，中文下载文件名带 `-zh` 后缀。

译文不是请求时现场机翻，而是构建期预翻译成静态文件：`tools/translate-otto-api-docs.py` 读 `data/otto-api-kb.json`，输出 `data/otto-api-kb-zh.json`（`schema=otto-api-kb-zh-v1`，`documents[]` 含 `id`/`title`/`body`）。前端首屏渲染完后用 `requestIdleCallback` 闲时预取（回退 `setTimeout` 1800ms），所以第一次点按钮就已经在本地，切换只是换一份 DOM。

翻译范围：标题、小标题、段落、列表项、表格单元格；不翻代码块、行内代码、链接地址、图片占位与全大写枚举值（`ANNOUNCED`、`ORDER_LIFECYCLE_DATE` 这类保留原文），链接文字单独翻译、`href` 原样保留。已是中文的段落不再送翻（`already_chinese()`，CJK 占比 ≥ 50%），避免把我方导语翻坏。分块策略：多段用 `@@@@@` 连接成 ≤1100 字符一次请求（Google gtx 会把 `\nZXQSPLITQXZ\n` 这类伪分隔符翻成中文导致 split 失配，`@@@@@`、`§§§§`、`#####` 实测原样保留）；结果按「原文哈希」缓存在 `data/otto-api-zh-cache.json`，重跑命中缓存 0 次请求，约 2800 条分块。`GLOSSARY` 修正固定误译（行项目、履约、拉取请求、Bearer 令牌、速查表等），`space_cjk()` 在中英混排处补空格。

机器翻译仅供阅读，接口路径、字段名、状态枚举一律以英文原文为准，页面脚注已注明。需要人工级译文时，改 `data/otto-api-kb-zh.json` 对应条目即可，重跑脚本加 `--force` 会覆盖，注意先用 `--only <id>` 只重生成单篇。

### 反引号残留清理

源页表格里的行内代码在 HTML 转 Markdown 时曾漏出 4~36 个连续反引号独占一行，导致代码围栏不配对、把后面的表格与段落吞进 `<pre>`（影响 `sp-integration`、`api-guides`、`cpc-recommendations`、`sponsored-product-ads`、`sponsored-product-ads-reporting`）。`clean_body()` 现已用正则清理 `^`{4,}$` 与单反引号行，重抓或重译都会自动修正。
