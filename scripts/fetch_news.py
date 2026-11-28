#!/usr/bin/env python3
"""抓取 RSS 并按日期归档到 data/YYYY-MM-DD.json（只用标准库，无需安装依赖）。"""
import hashlib, html, json, re, sys, urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CFG = json.loads((ROOT / "scripts" / "feeds.json").read_text("utf-8"))
TZ = timezone(timedelta(hours=8))  # 北京时间
UA = "Mozilla/5.0 (compatible; DailyAINewsBot/1.0)"
IMG_EXT = re.compile(r"\.(jpe?g|png|webp|gif|avif)(\?|$)", re.I)


def local(tag):
    return tag.rsplit("}", 1)[-1] if isinstance(tag, str) else ""


def text_of(el, *names):
    for n in names:
        for c in el:
            if local(c.tag) == n and (c.text or "").strip():
                return c.text.strip()
    return ""


def link_of(el):
    for c in el:
        if local(c.tag) == "link":
            if c.attrib.get("href") and c.attrib.get("rel", "alternate") == "alternate":
                return c.attrib["href"].strip()
            if (c.text or "").strip():
                return c.text.strip()
    return ""


def clean(s, n=110):
    s = html.unescape(re.sub(r"<[^>]+>", " ", s or ""))
    s = re.sub(r"\s+", " ", s).strip()
    return s if len(s) <= n else s[: n - 1].rstrip() + "…"


def image_of(el, raw):
    for c in el:
        name, a = local(c.tag), c.attrib
        url = a.get("url") or ""
        if name in ("enclosure", "content", "thumbnail") and url:
            kind = a.get("type", "") + a.get("medium", "")
            if "image" in kind or IMG_EXT.search(url) or name == "thumbnail":
                return url
    m = re.search(r"<img[^>]+src=[\"']([^\"']+)[\"']", html.unescape(raw), re.I)
    return m.group(1) if m else ""


def parse_date(s):
    if not s:
        return None
    try:
        d = parsedate_to_datetime(s)
    except Exception:
        try:
            d = datetime.fromisoformat(s.strip().replace("Z", "+00:00"))
        except Exception:
            return None
    return d.astimezone(TZ) if d.tzinfo else d.replace(tzinfo=TZ)


def hit(text, words):
    for w in words:
        if w.isascii():
            if re.search(r"(?<![A-Za-z])" + re.escape(w) + r"(?![A-Za-z])", text, re.I):
                return True
        elif w in text:
            return True
    return False


def classify(text):
    for cat, words in CFG["categories"].items():
        if hit(text, words):
            return cat
    return CFG["default_category"]


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=25) as r:
        return r.read()


def parse_feed(feed, now):
    root = ET.fromstring(fetch(feed["url"]))
    out = []
    for e in (x for x in root.iter() if local(x.tag) in ("item", "entry")):
        title, url = clean(text_of(e, "title"), 120), link_of(e)
        raw = " ".join(text_of(e, n) for n in ("encoded", "description", "summary", "content"))
        when = parse_date(text_of(e, "pubDate", "published", "updated", "date")) or now
        if not title or not url.startswith("http"):
            continue
        if now - when > timedelta(days=CFG["max_age_days"]):
            continue
        body = title + " " + clean(raw, 400)
        # 排除词对全部来源生效：命中则直接丢弃（如车展、车型类内容）
        if CFG.get("exclude_keywords") and hit(body, CFG["exclude_keywords"]):
            continue
        if feed.get("filter") and not hit(body, CFG["tech_keywords"]):
            continue
        summary = clean(text_of(e, "description", "summary", "encoded", "content") or title)
        out.append({
            "id": hashlib.sha1(url.encode()).hexdigest()[:12],
            "title": title,
            "summary": summary,
            # 更长的整理正文，供站内阅读弹窗展示（旧数据没有该字段时前端会回退到 summary）
            "body": clean(raw or title, 600),
            "url": url,
            "source": feed["name"],
            "category": classify(body),
            "image": image_of(e, raw),
            "time": when.isoformat(timespec="minutes"),
        })
    return out


def write_if_changed(path, obj):
    s = json.dumps(obj, ensure_ascii=False, indent=1) + "\n"
    if not path.exists() or path.read_text("utf-8") != s:
        path.write_text(s, "utf-8")


def digest(arts):
    cnt = {}
    for a in arts:
        cnt[a["category"]] = cnt.get(a["category"], 0) + 1
    top = "、".join(f"{c} {n} 条" for c, n in sorted(cnt.items(), key=lambda x: -x[1])[:3])
    return f"当天共收录 {len(arts)} 条新闻，主要集中在：{top}。"


def main():
    DATA.mkdir(exist_ok=True)
    now, ok, fresh = datetime.now(TZ), 0, []
    for f in CFG["feeds"]:
        try:
            items = parse_feed(f, now)
            ok += 1
            fresh += items
            print(f"[ok]   {f['name']}: {len(items)} 条")
        except Exception as ex:
            print(f"[fail] {f['name']}: {ex}", file=sys.stderr)
    if ok == 0:
        sys.exit("所有来源都抓取失败，请检查网络或 feeds.json")
    by_day = {}
    for a in fresh:
        by_day.setdefault(a["time"][:10], []).append(a)
    for day, arts in by_day.items():
        p = DATA / f"{day}.json"
        old = json.loads(p.read_text("utf-8"))["articles"] if p.exists() else []
        merged = {a["id"]: a for a in old + arts}  # 同一链接以新抓取的为准
        for o in old:  # 保留之前生成的 AI 摘要
            if o.get("ai_summary") and o["id"] in merged:
                merged[o["id"]]["ai_summary"] = o["ai_summary"]
        allarts = sorted(merged.values(), key=lambda a: a["time"], reverse=True)
        write_if_changed(p, {"date": day, "digest": digest(allarts), "articles": allarts})
    days = []
    for p in sorted(DATA.glob("????-??-??.json"), reverse=True):
        days.append({"date": p.stem, "count": len(json.loads(p.read_text("utf-8"))["articles"])})
    write_if_changed(DATA / "index.json", {"days": days})
    print(f"完成：共 {len(days)} 天的归档")


if __name__ == "__main__":
    main()
