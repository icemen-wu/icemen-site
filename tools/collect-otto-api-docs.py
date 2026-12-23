#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""采集 api.otto.market/docs 全站文档，生成 data/otto-api-kb.json。

用法：python tools/collect-otto-api-docs.py [--force]
输出：data/otto-api-kb.json （供 otto-knowledge.html 的「OTTO API 知识库」板块读取）
"""
import json
import os
import re
import sys
import time
import urllib.request
from html.parser import HTMLParser

BASE = "https://api.otto.market"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "data", "_api-raw")
OUT = os.path.join(ROOT, "data", "otto-api-kb.json")
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")

# 分类：路径前缀 -> (分类 id, 中文名, 排序)
CATEGORIES = [
    ("getting-started", "入门与总览", 10),
    ("sp-integration", "服务商接入", 20),
    ("sellers-integration", "卖家接入", 30),
    ("about-the-api", "规范与最佳实践", 40),
    ("functional-interfaces", "功能接口", 50),
    ("api-docs", "API 索引", 60),
    ("examples", "调用示例", 70),
    ("changelog", "更新日志", 80),
]

SKIP_URLS = {
    "https://api.otto.market/docs/blog",
    "https://api.otto.market/docs/markdown-page",
    "https://api.otto.market/docs/",
    "https://api.otto.market/docs/examples/create-order",
}

IMG_DIR = os.path.join(ROOT, "data", "otto-api-assets")

# 中文摘要与中文检索词（人工整理，便于用中文搜到英文文档）
ZH = {
    "getting-started": (
        "API 文档总入口：介绍两类调用方（服务商 Service Partner、卖家 Seller）、通用 API 规范、"
        "功能接口分区、OpenAPI 规范位置与更新日志。",
        "入门 首页 总览 概览 api 文档 导航 服务商 卖家 消费方"),
    "sp-integration": (
        "服务商接入指南：服务商代替卖家调用 OTTO 接口的授权流程（授权链接、client credentials）、"
        "接入步骤与注意事项。",
        "服务商 接入 授权 oauth client credentials 代运营 第三方 集成"),
    "sellers-integration": (
        "卖家自行接入指南：卖家自己申请 API 凭证、完成首次调用、常见接入步骤与调试方法。",
        "卖家 接入 自建 凭证 client id secret 首次调用 集成 步骤"),
    "api-guides": (
        "API 通用规范：认证鉴权、请求与响应约定、分页、速率限制、错误码、幂等与版本等基础规则。",
        "规范 指南 认证 鉴权 token 分页 限流 速率限制 错误码 幂等 版本"),
    "best-practices": (
        "最佳实践：如何稳定高效对接 OTTO Market API，包括重试、批量、日志、监控与上线建议。",
        "最佳实践 重试 批量 日志 监控 稳定性 性能"),
    "use-cases": (
        "典型使用场景：从创建第一个商品开始，串起商品、库存、价格、订单、发货、退货的完整链路。",
        "使用场景 用例 流程 第一个商品 上架 库存 价格 订单 发货 退货"),
    "sandbox": (
        "沙箱环境：测试环境的地址、账号申请方式与联调注意事项，避免测试数据进入生产。",
        "沙箱 测试 环境 sandbox 联调 测试账号"),
    "products": (
        "商品接口：创建/更新商品（POST /v5/products）、查询处理状态（PENDING/DONE、succeeded/failed/unchanged）、"
        "品牌、品类、图片、属性等基础数据接口。",
        "商品 产品 上架 创建 更新 处理状态 品牌 品类 类目 图片 属性 sku 变体"),
    "orders": (
        "订单接口：拉取新订单、订单状态、订单明细与收货信息，按时间窗口增量获取订单。",
        "订单 拉单 获取订单 状态 收货信息 增量 时间窗口"),
    "shipments": (
        "发货接口：回传发货信息（承运商、运单号、发货时间），支持批量与单条更新，发货后订单状态随之变更。",
        "发货 运单 物流 承运商 跟踪号 shipment tracking 回传"),
    "shipping-profiles": (
        "配送模板接口：查询与维护运费模板/配送方式，商品上架时需绑定正确的配送模板。",
        "配送模板 运费 物流模板 shipping profile 配送方式"),
    "returns": (
        "退货接口：获取买家退货申请与退货原因，确认或拒绝退货，处理退货流程状态。",
        "退货 退款 退货申请 退货原因 确认 拒绝 return"),
    "return-shipments": (
        "退货物流接口：回传退货包裹的物流信息，跟踪退货在途状态。",
        "退货物流 退货包裹 运单 在途 回传"),
    "returns-warehouse": (
        "退货入库接口：登记退货到仓、质检结果与入库数量，用于后续退款与库存处理。",
        "退货入库 到仓 质检 入库数量 仓储"),
    "receipts": (
        "回款/结算凭证接口：获取 OTTO 结算单据与明细，用于财务对账。",
        "回款 结算 账单 对账 凭证 receipt 财务"),
    "price-reductions": (
        "降价接口：提交促销降价申请与查询降价状态，用于活动让价。",
        "降价 促销 让价 活动 折扣 price reduction"),
    "sponsored-product-ads": (
        "SPA 广告接口：创建与管理 Sponsored Product Ads 广告活动、预算与关键词出价。",
        "广告 spa sponsored product ads 广告活动 预算 出价 关键词"),
    "sponsored-product-ads-reporting": (
        "SPA 广告报表接口：拉取广告曝光、点击、花费与转化数据，用于广告效果分析。",
        "广告报表 曝光 点击 花费 转化 acos 数据"),
    "cpc-recommendations": (
        "CPC 出价建议接口：获取 OTTO 给出的关键词出价建议，辅助广告调价。",
        "cpc 出价建议 关键词 建议出价 广告"),
    "availability": (
        "库存与可售接口：批量提交库存数量与可售状态，库存变化后 otto.de 展示随之更新。",
        "库存 可售 数量 缺货 availability 批量 更新"),
    "api-docs": (
        "API 索引：全部接口的 OpenAPI 规范入口，可按业务域查看端点、请求体与响应结构。",
        "索引 接口列表 openapi swagger 端点 规范"),
    "create-order": (
        "调用示例：以创建订单为例的完整请求示例，展示鉴权头、请求体与响应解析。",
        "示例 例子 请求 响应 创建订单 curl"),
    "changelog": (
        "更新日志：OTTO Market API 的版本变更、新增接口与弃用公告，用于跟进接口演进。",
        "更新日志 变更 版本 新增 弃用 changelog"),
}

TITLE_ZH = {
    "getting-started": "入门指南",
    "sp-integration": "服务商接入",
    "sellers-integration": "卖家接入",
    "api-guides": "API 规范",
    "best-practices": "最佳实践",
    "use-cases": "典型使用场景",
    "sandbox": "沙箱环境",
    "products": "商品接口",
    "orders": "订单接口",
    "shipments": "发货接口",
    "shipping-profiles": "配送模板接口",
    "returns": "退货接口",
    "return-shipments": "退货物流接口",
    "returns-warehouse": "退货入库接口",
    "receipts": "回款与结算接口",
    "price-reductions": "降价接口",
    "sponsored-product-ads": "SPA 广告接口",
    "sponsored-product-ads-reporting": "SPA 广告报表接口",
    "cpc-recommendations": "CPC 出价建议接口",
    "availability": "库存与可售接口",
    "api-docs": "API 索引",
    "create-order": "创建订单示例",
    "changelog": "API 更新日志",
}

DROP_CLASS_HINTS = (
    "hash-link", "breadcrumbs", "tocCollapsible", "pagination-nav",
    "theme-doc-footer", "theme-edit-this-page", "theme-last-updated",
    "copyButton", "codeBlockTitle", "navbar", "sidebar", "footer",
)

BLOCK_TAGS = {"p", "div", "section", "article", "header", "figure",
              "blockquote", "details", "summary", "ul", "ol", "table"}


class MarkdownParser(HTMLParser):
    """把 Docusaurus 的 <div class="theme-doc-markdown"> 转成轻量 Markdown。"""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.depth = 0          # 是否已进入正文容器
        self.skip = 0           # 跳过深度
        self.out = []           # 已完成的块
        self.buf = []           # 当前行缓冲
        self.list_depth = 0
        self.in_pre = False
        self.pre_lines = []
        self.pre_lang = ""
        self.table = None       # [[cell,...],...]
        self.row = None
        self.cell = None
        self.headings = []
        self.images = []
        self.link_start = None
        self.link_href = ""

    # --- 工具 ---
    def flush(self):
        text = "".join(self.buf)
        self.buf = []
        lines = [ln.rstrip() for ln in text.replace("\u200b", "").split("\n")]
        lines = [ln for ln in lines if ln.strip()]
        if not lines:
            return
        # 多行内容（如列表项内的换行）保留为软换行
        self.out.append("\n".join(lines))

    def add(self, text):
        if self.buf and self.buf[-1].endswith("\n"):
            self.buf.append(text)
        else:
            self.buf.append(text)

    # --- 解析 ---
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        cls = a.get("class", "") or ""
        if tag == "div":
            if self.depth == 0:
                if "theme-doc-markdown" in cls:
                    self.depth = 1
                    return
                return
            self.depth += 1
        if self.depth == 0:
            return
        if any(h in cls for h in DROP_CLASS_HINTS):
            self.skip += 1
            return
        if self.skip:
            return

        if tag == "pre":
            self.flush()
            self.in_pre = True
            self.pre_lines = []
            parent_lang = a.get("class", "")
            self.pre_lang = parent_lang
            return
        if self.in_pre:
            if tag == "br":
                self.pre_lines.append("\n")
            return
        if tag == "br":
            self.add("\n")
            return
        if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            self.flush()
            return
        if tag == "p":
            self.flush()
            return
        if tag in ("ul", "ol"):
            self.flush()
            self.list_depth += 1
            return
        if tag == "li":
            self.flush()
            self.add("\n" + "  " * max(0, self.list_depth - 1) + "- ")
            return
        if tag == "table":
            self.flush()
            self.table = []
            return
        if tag == "tr":
            self.row = []
            return
        if tag in ("td", "th"):
            self.cell = []
            return
        if tag in ("strong", "b"):
            self.add("**")
            return
        if tag in ("em", "i"):
            self.add("*")
            return
        if tag == "code" and not self.in_pre:
            self.add("`")
            return
        if tag == "a":
            href = (a.get("href") or "").strip()
            if href and not href.startswith("#") and "javascript:" not in href:
                self.link_start = len(self.buf)
                self.link_href = href
            return
        if tag == "img":
            src = (a.get("src") or "").strip()
            if src and not re.search(r"logo|icon", src, re.I):
                url = src if src.startswith("http") else BASE + src
                alt = (a.get("alt") or "").strip() or "原文示意图"
                self.images.append({"url": url, "alt": alt})
                self.add("[[image:%d]]" % (len(self.images) - 1))
            return
        if tag == "hr":
            self.flush()
            self.out.append("---")
            return

    def handle_endtag(self, tag):
        if tag == "div":
            if self.depth == 1:
                self.flush()
            self.depth = max(0, self.depth - 1)
        if self.depth == 0 or self.skip:
            if self.skip and tag == "div":
                pass
            if self.skip and tag in ("div", "span", "a", "button", "nav", "footer", "aside", "p"):
                self.skip = max(0, self.skip - 1)
            return
        if self.in_pre:
            if tag == "pre":
                self.in_pre = False
                code = "".join(self.pre_lines)
                code = re.sub(r"\n{3,}", "\n\n", code).strip("\n")
                lang = "text"
                m = re.search(r"language-([\w+#-]+)", self.pre_lang or "")
                if m:
                    lang = m.group(1)
                if code:
                    self.out.append("```" + ("" if lang == "text" else lang) + "\n" + code + "\n```")
                self.pre_lines = []
            return
        if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            text = re.sub(r"\s+", " ", "".join(self.buf).replace("\u200b", "")).strip().replace("**", "")
            self.buf = []
            if not text:
                return
            level = int(tag[1])
            if level == 1:
                self.headings.append({"level": 2, "text": text})
                self.out.append("## " + text)
            else:
                self.headings.append({"level": level, "text": text})
                self.out.append("#" * level + " " + text)
            return
        if tag in ("ul", "ol"):
            self.flush()
            self.list_depth = max(0, self.list_depth - 1)
            return
        if tag == "li":
            self.flush()
            return
        if tag in ("td", "th"):
            if self.cell is not None and self.row is not None:
                self.row.append(re.sub(r"\s+", " ", "".join(self.cell)).strip())
            self.cell = None
            return
        if tag == "tr":
            if self.table is not None and self.row:
                self.table.append(self.row)
            self.row = None
            return
        if tag == "table":
            self.flush()
            rows = [r for r in (self.table or []) if rows_ok(r)]
            if rows:
                width = max(len(r) for r in rows)
                rows = [r + [""] * (width - len(r)) for r in rows]
                head = rows[0]
                md = ["| " + " | ".join(head) + " |",
                      "| " + " | ".join("---" for _ in head) + " |"]
                for r in rows[1:]:
                    md.append("| " + " | ".join(c.replace("|", "\\|") for c in r) + " |")
                self.out.append("\n".join(md))
            self.table = None
            return
        if tag in ("strong", "b"):
            self.add("**")
            return
        if tag in ("em", "i"):
            self.add("*")
            return
        if tag == "a":
            if self.link_start is not None and self.link_start <= len(self.buf):
                text = "".join(self.buf[self.link_start:])
                href = self.link_href
                if text.strip() and "\n" not in text:
                    if href.startswith("/"):
                        href = BASE + href
                    self.buf[self.link_start:] = ["[" + text.strip() + "](" + href + ")"]
            self.link_start = None
            self.link_href = ""
            return
        if tag == "code" and not self.in_pre:
            self.add("`")
            return
        if tag in ("p", "blockquote", "details", "summary", "figure", "div"):
            self.flush()

    def handle_data(self, data):
        if self.depth == 0 or self.skip:
            return
        if self.in_pre:
            self.pre_lines.append(data)
            return
        if self.cell is not None:
            self.cell.append(data)
            return
        self.add(re.sub(r"[ \t\r\n]+", " ", data))


def rows_ok(row):
    return any((c or "").strip() for c in row)


def clean_body(text):
    text = text.replace("\u200b", "")
    text = re.sub(r"\n{3,}", "\n\n", text)
    lines = []
    for line in text.split("\n"):
        line = line.rstrip()
        if line in ("-", "- ", "**", "`"):
            continue
        lines.append(line)
    text = "\n".join(lines)
    text = re.sub(r"^\s*Copy\s*$", "", text, flags=re.M)
    # 表格里的行内代码在转换时会漏出一串反引号（`````` 之类），它不是代码围栏，
    # 留在正文里会把后面的表格和段落一起吞进代码块。
    text = re.sub(r"(?m)^\s*`{4,}\s*$", "", text)
    text = re.sub(r"(?m)^\s*`\s*$", "", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def fetch(url, force=False):
    os.makedirs(CACHE, exist_ok=True)
    name = re.sub(r"[^\w.-]+", "_", url.replace(BASE, "")) or "index"
    path = os.path.join(CACHE, name + ".html")
    if os.path.exists(path) and not force and os.path.getsize(path) > 2000:
        with open(path, encoding="utf-8") as f:
            return f.read()
    req = urllib.request.Request(url, headers={
        "User-Agent": UA,
        "Accept": "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
    })
    with urllib.request.urlopen(req, timeout=60) as resp:
        html = resp.read().decode("utf-8", "replace")
    with open(path, "w", encoding="utf-8") as f:
        f.write(html)
    time.sleep(0.4)
    return html


def sitemap_urls():
    html = fetch(BASE + "/docs/sitemap.xml")
    return re.findall(r"<loc>(.*?)</loc>", html)


def doc_key(url):
    path = url.replace(BASE + "/docs", "").strip("/")
    if not path:
        return "home"
    parts = [p for p in path.split("/") if p]
    if parts and parts[0] == "category":
        return None
    return parts[-1]


def category_of(url):
    path = url.replace(BASE + "/docs", "").strip("/")
    parts = [p for p in path.split("/") if p]
    if not parts:
        return "getting-started", "入门与总览", 10
    key = parts[0]
    for cid, label, order in CATEGORIES:
        if key == cid:
            return cid, label, order
    return "other", "其他", 99


def download_image(url, index):
    """把原文插图下载到 data/otto-api-assets/，返回站点相对路径。"""
    os.makedirs(IMG_DIR, exist_ok=True)
    ext = os.path.splitext(url.split("?")[0])[1].lower() or ".png"
    if ext not in (".png", ".jpg", ".jpeg", ".svg", ".webp", ".gif"):
        ext = ".png"
    name = re.sub(r"[^a-z0-9-]+", "-", url.rstrip("/").split("/")[-1].rsplit(".", 1)[0].lower())
    name = (name or "image")[:60] + "-" + str(index) + ext
    path = os.path.join(IMG_DIR, name)
    rel = "data/otto-api-assets/" + name
    if os.path.exists(path) and os.path.getsize(path) > 200:
        return rel
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            data = resp.read()
        with open(path, "wb") as f:
            f.write(data)
        time.sleep(0.2)
        return rel
    except Exception as exc:  # noqa: BLE001
        print("! image failed", url, exc)
        return ""


ENDPOINT_RE = re.compile(r"^(GET|POST|PUT|PATCH|DELETE|HEAD)\s+(/[A-Za-z0-9_\-{}/.$:]+)")


def collect_endpoints(docs):
    rows = {}
    for doc in docs:
        for line in doc["body"].split("\n"):
            m = ENDPOINT_RE.match(line.strip())
            if not m:
                continue
            method, path = m.group(1), m.group(2).rstrip(".,;")
            if len(path) < 3:
                continue
            bare = re.sub(r"\{[^}]*\}", "", path)          # 去掉 {sku} 这类参数占位
            if re.search(r"[A-Z]", bare):                   # 示例路径里的 SomeInvoice 等
                continue
            if any(seg.isdigit() for seg in bare.split("/") if seg):
                continue                                    # 示例里的具体 ID
            rows.setdefault((method, path), set()).add(doc["id"])
    ordered = sorted(rows.items(), key=lambda kv: (kv[0][1], kv[0][0]))
    return ordered


def endpoint_table(ordered, titles):
    lines = ["| 方法 | 端点 | 所属接口 |", "| --- | --- | --- |"]
    for (method, path), ids in ordered:
        refs = "、".join("[%s](#%s)" % (titles.get(i, i), i) for i in sorted(ids))
        lines.append("| %s | `%s` | %s |" % (method, path, refs))
    return "\n".join(lines)


def main():
    force = "--force" in sys.argv
    urls = [u for u in sitemap_urls() if u.startswith(BASE + "/docs")]
    urls = [u for u in dict.fromkeys(urls) if u.rstrip("/") not in {s.rstrip("/") for s in SKIP_URLS}]
    docs = []
    for url in urls:
        key = doc_key(url)
        if key is None:
            continue
        try:
            html = fetch(url, force)
        except Exception as exc:  # noqa: BLE001
            print("! fetch failed", url, exc)
            continue
        m = re.search(r'<div class="theme-doc-markdown markdown">(.*?)</div></article>', html, re.S)
        if not m:
            m = re.search(r'<div class="theme-doc-markdown markdown">(.*?)</main>', html, re.S)
        if not m:
            print("! no article", url)
            continue
        parser = MarkdownParser()
        parser.feed('<div class="theme-doc-markdown">' + m.group(1) + "</div></div>")
        parser.close()
        raw_body = "\n\n".join(parser.out)
        body = clean_body(raw_body)
        title_m = re.search(r"<h1[^>]*>(.*?)</h1>", m.group(1), re.S)
        title = re.sub(r"<[^>]+>", "", title_m.group(1)).strip() if title_m else key
        title = re.sub(r"\s+", " ", title)
        cid, clabel, order = category_of(url)
        summary, kw = ZH.get(key, ("", ""))
        excerpt = summary or re.sub(r"^#+.*$", "", body, flags=re.M).strip()[:160]
        doc_id = "apidoc-" + re.sub(r"[^a-z0-9]+", "-", key.lower()).strip("-")
        # 收录原文插图（先下载，再按标记重排编号）
        images = []
        for idx, image in enumerate(parser.images):
            rel = download_image(image["url"], len(docs) * 10 + idx)
            marker = "[[image:%d]]" % idx
            if rel:
                images.append({"src": rel, "alt": image["alt"]})
                raw_body = raw_body.replace(marker, "[[image:%d]]" % (len(images) - 1))
            else:
                raw_body = raw_body.replace(marker, "")
        body = clean_body(raw_body)
        docs.append({
            "id": doc_id,
            "key": key,
            "title": title,
            "titleZh": TITLE_ZH.get(key, ""),
            "summaryZh": summary,
            "keywordsZh": kw,
            "category": cid,
            "categoryLabel": clabel,
            "order": order,
            "url": url,
            "headings": parser.headings,
            "images": images,
            "body": body,
            "excerpt": re.sub(r"\s+", " ", excerpt)[:220],
        })
        print("ok", key, len(body), "img", len(images))

    # 官方 API Index 页由前端渲染，正文为空：补一张接口速查表
    titles = {d["id"]: (d["titleZh"] or d["title"]) for d in docs}
    ordered = collect_endpoints(docs)
    index_doc = next((d for d in docs if d["key"] == "api-docs"), None)
    if index_doc is not None:
        table = endpoint_table(ordered, titles) if ordered else ""
        index_doc["body"] = "\n\n".join(filter(None, [
            "## API Index",
            "官方 API Index 页把每个业务域接口的 OpenAPI 规范集中展示（该页由脚本在浏览器里渲染，正文无法直接抓取，"
            "所以这里保留入口链接，并按已归档文档汇总出下面的端点速查表）。",
            "- 官方接口规范入口：[API Index](%s)" % index_doc["url"],
            "- 完整业务说明见左侧「功能接口」各篇文档。",
            "## 端点速查（自动汇总）",
            table or "尚未从已归档文档中识别出端点。",
        ]))
        index_doc["headings"] = [
            {"level": 2, "text": "API Index"},
            {"level": 2, "text": "端点速查（自动汇总）"},
        ]
        print("api-docs 速查表端点：", len(ordered))

    # 正文为空的页面（多为前端渲染或已下线）直接剔除，避免出现空白文档
    docs = [d for d in docs if len(d["body"]) > 40]
    docs.sort(key=lambda d: (d["order"], d["title"]))
    data = {
        "schema": "otto-api-kb-v1",
        "source": BASE + "/docs/getting-started",
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%S+08:00", time.localtime()),
        "documents": docs,
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    print("wrote", OUT, len(docs), "docs", os.path.getsize(OUT), "bytes")


if __name__ == "__main__":
    main()
