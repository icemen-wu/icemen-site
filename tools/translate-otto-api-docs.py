#!/usr/bin/env python3
"""把 data/otto-api-kb.json 的英文正文翻成中文，产出 data/otto-api-kb-zh.json。

翻译范围：标题、小标题、段落、列表项、表格单元格。
不翻译：代码块、行内代码、链接地址、图片占位、全大写枚举值（ANNOUNCED、
ORDER_LIFECYCLE_DATE 之类）——接口路径、JSON 示例、状态枚举保持原文，
中文版可以直接照着调试。链接文字单独翻译，地址原样保留，站内跳转照样可用。

用法：
    python tools/translate-otto-api-docs.py                 # 增量翻译，已缓存跳过
    python tools/translate-otto-api-docs.py --force         # 忽略缓存
    python tools/translate-otto-api-docs.py --only apidoc-orders,apidoc-products
"""
from __future__ import annotations

import argparse
import hashlib
import json
import random
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "data" / "otto-api-kb.json"
OUT = ROOT / "data" / "otto-api-kb-zh.json"
CACHE = ROOT / "data" / "otto-api-zh-cache.json"

SPLIT = "\n@@@@@\n"
MARK_RE = re.compile(r"ZXQ([KULM])(\d{3})QXZ")
LINK_RE = re.compile(r"\[([^\]]+)\]\(([^)\s]+)\)")
CODE_RE = re.compile(r"`[^`]*`")
URL_RE = re.compile(r"https?://[^\s)\]>]+")
ENUM_RE = re.compile(r"\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b|\b(?:GET|POST|PUT|PATCH|DELETE|HEAD)\b|\b[A-Z]{2,}\b")

MAX_CHUNK = 1100
SLEEP = 0.4
CJK = re.compile(r"[\u4e00-\u9fff]")

# 机器翻译在电商订单语境里常翻错的固定说法，翻完统一替换。
GLOSSARY = [
    ("端点速度查表", "端点速查表"),
    ("速度查表", "速查表"),
    ("职位项目", "行项目"),
    ("位置项目", "行项目"),
    ("位置物品", "行项目"),
    ("位置商品", "行项目"),
    ("位置项", "行项目"),
    ("仓位项目", "行项目"),
    ("持仓项目", "行项目"),
    ("头寸项目", "行项目"),
    ("返回位置", "退货行项目"),
    ("仓位", "行项目"),
    ("职位", "行项目"),
    ("履行", "履约"),
    ("萃取", "拉取"),
    ("提取请求", "拉取请求"),
    ("地位", "状态"),
    ("消除", "取消"),
    ("作者：", "参数："),
    ("不记名令牌", "Bearer 令牌"),
    ("发布商", "合作伙伴"),
]


class Tokens:
    def __init__(self) -> None:
        self.items: list[dict] = []

    def add(self, kind: str, raw: str, label: str = "", href: str = "") -> str:
        self.items.append({"kind": kind, "raw": raw, "label": label, "href": href})
        prefix = {"code": "K", "url": "U", "link": "L", "enum": "M"}[kind]
        return "ZXQ%s%03dQXZ" % (prefix, len(self.items) - 1)


def protect(text: str) -> tuple[str, Tokens]:
    tokens = Tokens()

    def stash_link(match: re.Match) -> str:
        return tokens.add("link", match.group(0), label=match.group(1), href=match.group(2))

    text = LINK_RE.sub(stash_link, text)
    text = CODE_RE.sub(lambda m: tokens.add("code", m.group(0)), text)
    text = URL_RE.sub(lambda m: tokens.add("url", m.group(0)), text)
    text = ENUM_RE.sub(lambda m: tokens.add("enum", m.group(0)), text)
    return text, tokens


def restore(text: str, tokens: Tokens, labels: dict[str, str]) -> str:
    def repl(match: re.Match) -> str:
        index = int(match.group(2))
        if index >= len(tokens.items):
            return match.group(0)
        item = tokens.items[index]
        if item["kind"] == "link":
            return "[%s](%s)" % (labels.get(item["label"], item["label"]), item["href"])
        return item["raw"]

    return MARK_RE.sub(repl, text)


def apply_glossary(text: str) -> str:
    for source, target in GLOSSARY:
        text = text.replace(source, target)
    return text


def already_chinese(text: str) -> bool:
    """已经是中文的段落不再送去翻译，免得被机器翻译改写坏。"""
    cjk = len(re.findall(r"[\u4e00-\u9fff]", text))
    latin = len(re.findall(r"[A-Za-z]", text))
    return cjk >= 2 and cjk / max(1, cjk + latin) >= 0.5


def space_cjk(text: str) -> str:
    text = re.sub(r"([\u4e00-\u9fff])([A-Za-z0-9])", r"\1 \2", text)
    text = re.sub(r"([A-Za-z0-9])([\u4e00-\u9fff])", r"\1 \2", text)
    return re.sub(r" {2,}", " ", text)


def http_translate(chunk: str, attempts: int = 4) -> str:
    query = urllib.parse.urlencode({"client": "gtx", "sl": "en", "tl": "zh-CN", "dt": "t", "q": chunk})
    last = None
    for attempt in range(attempts):
        host = "translate.google.com" if attempt % 2 == 0 else "translate.googleapis.com"
        request = urllib.request.Request(
            "https://%s/translate_a/single?%s" % (host, query), headers={"User-Agent": "Mozilla/5.0"}
        )
        try:
            with urllib.request.urlopen(request, timeout=25) as response:
                payload = json.loads(response.read().decode("utf-8", "replace"))
            if not isinstance(payload, list) or not isinstance(payload[0], list):
                raise ValueError("unexpected payload")
            return "".join((segment[0] or "") for segment in payload[0])
        except urllib.error.HTTPError as exc:
            last = exc
            if exc.code in (429, 500, 502, 503):
                time.sleep(1.5 * (attempt + 1) + random.random())
                continue
            raise
        except Exception as exc:  # noqa: BLE001
            last = exc
            time.sleep(1.2 * (attempt + 1))
    raise RuntimeError("translate failed: %s" % last)


def translate_many(texts: list[str], cache: dict, stats: dict) -> list[str]:
    out: list[str | None] = [None] * len(texts)
    pending: list[int] = []
    for index, text in enumerate(texts):
        key = hashlib.sha1(("en|" + text).encode("utf-8")).hexdigest()
        hit = cache.get(key)
        if hit is not None:
            out[index] = hit
            stats["cache"] += 1
        else:
            pending.append(index)

    batch: list[int] = []
    size = 0

    def flush() -> None:
        nonlocal batch, size
        if not batch:
            return
        payload = SPLIT.join(texts[i] for i in batch)
        started = time.time()
        try:
            pieces = [piece.strip("\n") for piece in re.split(r"\s*@@@@@\s*", http_translate(payload))]
            if len(pieces) != len(batch):
                raise ValueError("split mismatch %d/%d" % (len(pieces), len(batch)))
            print("  batch %d chars %d in %.1fs" % (len(batch), len(payload), time.time() - started), flush=True)
        except Exception as exc:  # noqa: BLE001
            print("  batch failed (%s), retry per item" % exc, flush=True)
            pieces = []
            for i in batch:
                pieces.append(http_translate(texts[i]).strip("\n"))
                time.sleep(SLEEP)
        for i, piece in zip(batch, pieces):
            piece = re.sub(r"[ \t]*\n[ \t]*", " ", piece).strip()
            out[i] = piece
            cache[hashlib.sha1(("en|" + texts[i]).encode("utf-8")).hexdigest()] = piece
            stats["api"] += 1
        batch = []
        size = 0
        time.sleep(SLEEP)

    for index in pending:
        length = len(texts[index]) + len(SPLIT)
        if batch and size + length > MAX_CHUNK:
            flush()
        batch.append(index)
        size += length
    flush()
    return [text if text is not None else "" for text in out]


def split_units(body: str) -> list[tuple[str, str, object]]:
    """把正文切成可翻译单元，raw 单元原样保留。"""
    units: list[tuple[str, str, object]] = []
    lines = body.split("\n")
    index = 0
    while index < len(lines):
        line = lines[index]
        stripped = line.strip()
        if not stripped:
            index += 1
            continue
        if stripped.startswith("```"):
            raw = [line]
            index += 1
            while index < len(lines) and not lines[index].strip().startswith("```"):
                raw.append(lines[index])
                index += 1
            if index < len(lines):
                raw.append(lines[index])
                index += 1
            units.append(("raw", "", raw))
            continue
        if stripped.startswith("[[image:") or re.match(r"^---+$", stripped):
            units.append(("raw", "", [line]))
            index += 1
            continue
        if stripped.startswith("|"):
            rows = []
            while index < len(lines) and lines[index].strip().startswith("|"):
                rows.append(lines[index].strip())
                index += 1
            units.append(("table", "", rows))
            continue
        heading = re.match(r"^(#{2,6}\s+)", stripped)
        if heading:
            units.append(("block", heading.group(1), stripped[len(heading.group(1)):]))
            index += 1
            continue
        if re.match(r"^-\s+", stripped):
            text = stripped[2:]
            index += 1
            while index < len(lines):
                probe = lines[index].strip()
                if not probe or re.match(r"^(#{2,6}\s|-\s|\||>|```|\[\[image:)", probe) or re.match(r"^---+$", probe):
                    break
                text = text + " " + probe
                index += 1
            units.append(("block", "- ", text))
            continue
        quote = re.match(r"^(>\s*)", stripped)
        if quote:
            units.append(("block", quote.group(1), stripped[len(quote.group(1)):]))
            index += 1
            continue
        paragraph = []
        while index < len(lines):
            probe = lines[index].strip()
            if not probe or probe.startswith("```") or probe.startswith("[[image:"):
                break
            if re.match(r"^(#{2,6}\s|-\s|\||>)", probe) or re.match(r"^---+$", probe):
                break
            paragraph.append(probe)
            index += 1
        if paragraph:
            units.append(("block", "", " ".join(paragraph)))
    return units


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--only", default="")
    args = parser.parse_args()

    data = json.loads(SRC.read_text(encoding="utf-8"))
    cache = {} if args.force else (json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.exists() else {})
    only = {item.strip() for item in args.only.split(",") if item.strip()}

    stats = {"cache": 0, "api": 0}
    results = []
    for doc in data["documents"]:
        if only and doc["id"] not in only:
            continue
        units = split_units(doc["body"])

        jobs: list[str] = []
        labels: list[str] = []
        plan: list[tuple] = []
        for kind, prefix, payload in units:
            if kind == "raw":
                plan.append(("raw", payload))
                continue
            if kind == "block":
                if already_chinese(payload):
                    plan.append(("keep", prefix, payload))
                    continue
                safe, tokens = protect(payload)
                jobs.append(safe)
                plan.append(("block", prefix, len(jobs) - 1, tokens))
                labels.extend(item["label"] for item in tokens.items if item["kind"] == "link")
                continue
            rows = []
            for row in payload:
                if re.match(r"^\|\s*-{2,}", row):
                    rows.append(("sep", len([c for c in row.strip("|").split("|")])))
                    continue
                cells = [cell.strip() for cell in row.strip("|").split("|")]
                slots = []
                for cell in cells:
                    if not cell:
                        slots.append(None)
                        continue
                    if already_chinese(cell):
                        slots.append(("keep", cell))
                        continue
                    safe, tokens = protect(cell)
                    jobs.append(safe)
                    slots.append((len(jobs) - 1, tokens))
                    labels.extend(item["label"] for item in tokens.items if item["kind"] == "link")
                rows.append(("row", slots))
            plan.append(("table", rows))

        label_offset = len(jobs)
        jobs.extend(labels)
        translated = translate_many(jobs, cache, stats) if jobs else []
        label_map = {}
        for i, label in enumerate(labels):
            pos = label_offset + i
            label_map[label] = translated[pos] if pos < len(translated) else label

        out_lines: list[str] = []
        for entry in plan:
            if entry[0] == "raw":
                out_lines.extend(entry[1])
                out_lines.append("")
                continue
            if entry[0] == "block":
                _, prefix, index, tokens = entry
                piece = translated[index] if index < len(translated) else ""
                piece = space_cjk(apply_glossary(restore(piece, tokens, label_map)))
                if not CJK.search(piece):
                    piece = restore(jobs[index], tokens, label_map)
                out_lines.append((prefix + piece).strip())
                out_lines.append("")
                continue
            if entry[0] == "keep":
                _, prefix, text = entry
                out_lines.append((prefix + text).strip())
                out_lines.append("")
                continue
            for kind, payload in entry[1]:
                if kind == "sep":
                    out_lines.append("| " + " | ".join(["---"] * payload) + " |")
                    continue
                cells = []
                for slot in payload:
                    if slot is None:
                        cells.append("")
                        continue
                    if slot[0] == "keep":
                        cells.append(slot[1])
                        continue
                    index, tokens = slot
                    piece = translated[index] if index < len(translated) else ""
                    piece = space_cjk(apply_glossary(restore(piece, tokens, label_map)))
                    cells.append(piece)
                out_lines.append("| " + " | ".join(cells) + " |")
            out_lines.append("")

        title_safe, title_tokens = protect(doc["title"])
        title_zh = space_cjk(apply_glossary(restore(translate_many([title_safe], cache, stats)[0], title_tokens, {})))
        results.append({
            "id": doc["id"],
            "title": title_zh.strip(),
            "body": re.sub(r"\n{3,}", "\n\n", "\n".join(out_lines)).strip(),
        })
        print("ok", doc["id"], "units", len(jobs), "lines", len(out_lines), flush=True)
        CACHE.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")

    payload = {
        "schema": "otto-api-kb-zh-v1",
        "source": "data/otto-api-kb.json",
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "model": "Google Translate (en→zh-CN) + 术语表",
        "documents": results,
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    print("written", OUT, OUT.stat().st_size, "bytes | api calls", stats["api"], "cache hits", stats["cache"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
