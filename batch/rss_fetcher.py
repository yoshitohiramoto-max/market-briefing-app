import re
import calendar
import datetime
import feedparser
from config import RSS_FEEDS


def clean_html(raw_html: str) -> str:
    clean_text = re.sub(r"<.*?>", " ", raw_html)
    return re.sub(r"\s+", " ", clean_text).strip()


def extract_rss_body(entry) -> str:
    raw_text = ""
    if "content" in entry and entry.content:
        raw_text = " ".join(c.get("value", "") for c in entry.content if c.get("value"))
    if not raw_text:
        raw_text = entry.get("summary", "") or entry.get("description", "")
    return clean_html(raw_text)


def parse_published_timestamp(entry) -> tuple[float, str]:
    parsed = entry.get("published_parsed") or entry.get("updated_parsed")
    if parsed:
        ts = float(calendar.timegm(parsed))
        jst = datetime.timezone(datetime.timedelta(hours=9))
        dt = datetime.datetime.fromtimestamp(ts, tz=jst)
        return ts, dt.strftime("%Y/%m/%d %H:%M JST")
    fallback = entry.get("published", "") or entry.get("updated", "") or "日時不明"
    return 0.0, fallback


def fetch_recent_articles() -> list[dict]:
    collected = []
    seen_urls = set()

    for source, url in RSS_FEEDS.items():
        feed = feedparser.parse(url, request_headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})
        print(f"{source}: {len(feed.entries)}件取得")
        for entry in feed.entries[:15]:
            link = entry.get("link", "")
            if link and link not in seen_urls:
                seen_urls.add(link)
                cleaned_body = extract_rss_body(entry)
                ts, pub_jst = parse_published_timestamp(entry)
                collected.append({
                    "source": source,
                    "title": entry.get("title", ""),
                    "published_ts": ts,
                    "published_at": pub_jst,
                    "summary": cleaned_body,
                    "url": link,
                })

    # 取得時点で公開日時の新しい順（新着順）にソート
    collected.sort(key=lambda x: x["published_ts"], reverse=True)
    return collected
