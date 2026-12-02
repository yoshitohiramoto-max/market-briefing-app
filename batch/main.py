

import os
import re
import ssl
import time
import calendar
import datetime
import feedparser
from pydantic import BaseModel, Field
from google import genai
from google.genai import types
from supabase import create_client

ssl._create_default_https_context = ssl._create_unverified_context

RSS_FEEDS = {
    "Bloomberg Markets": "https://feeds" + "." + "bloomberg" + "." + "com/markets/news" + "." + "rss",
    "CNBC Top News": "https://search" + "." + "cnbc" + "." + "com/rs/search/combinedcms/view" + "." + "xml?partnerId=wrss01&id=100003114",
    "Reuters Markets (via Google)": "https://news" + "." + "google" + "." + "com/rss/search?q=site:reuters" + "." + "com+markets+when:1d&hl=en-US&gl=US&ceid=US:en",
    "Financial Times (via Google)": "https://news" + "." + "google" + "." + "com/rss/search?q=site:ft" + "." + "com+when:1d&hl=en-US&gl=US&ceid=US:en",
    "WSJ Markets (via Google)": "https://news" + "." + "google" + "." + "com/rss/search?q=site:wsj" + "." + "com+markets+when:1d&hl=en-US&gl=US&ceid=US:en",
    # ほか主要な経済・金融系RSSフィードの定義（省略・短縮）
    "Yahoo!ニュース 経済": "https://news" + "." + "yahoo" + "." + "co" + "." + "jp/rss/categories/business" + "." + "xml",
    "NHK 経済ニュース": "https://www3" + "." + "nhk" + "." + "or" + "." + "jp/rss/news/cat5" + "." + "xml",
}





class ArticleAnalysis(BaseModel):
    original_title: str
    title_ja: str = Field(description="日本語の分かりやすい見出し")
    source_name: str
    article_url: str
    published_at: str = Field(description="入力された記事の公開日時（JST表記）")
    category_order: int = Field(description="優先カテゴリ番号（1:メキシコペソ・為替, 2:米国株式, 3:米国債券・金利, 4:金・ゴールド, 5:その他）")
    category_label: str = Field(description="優先カテゴリ名（メキシコペソ・為替 / 米国株式 / 米国債券・金利 / 金・ゴールド / その他）")
    importance: int = Field(description="市場全体への重要度（1〜5の整数）")
    rss_summary_original: str = Field(description="入力されたRSSのsummary（本文・抜粋）原文を省略せずそのまま出力（HTMLタグは除去済み）")
    rss_summary_ja: str = Field(description="入力されたRSSのsummary（本文・抜粋）原文の忠実な日本語訳（元が日本語ならそのまま記載）")
    summary_ja: str = Field(description="記事の要点を3行程度でまとめた投資家向け日本語要約")
    impact_us_stocks: str = Field(description="米国株への具体的な影響。直接の材料がなければ必ず『直接的影響は限定的』とだけ記載")
    impact_bonds_rates: str = Field(description="米国債券・日米およびメキシコ金利への具体的な影響。直接の材料がなければ必ず『直接的影響は限定的』とだけ記載")
    impact_gold: str = Field(description="金（ゴールド）価格への具体的な影響。直接の材料がなければ必ず『直接的影響は限定的』とだけ記載")
    impact_fx: str = Field(description="FX・為替（特にメキシコペソ円とドル円）への具体的な影響。直接の材料がなければ必ず『直接的影響は限定的』とだけ記載")
    impact_jp_stocks: str = Field(description="日本株への具体的な影響。直接の材料がなければ必ず『直接的影響は限定的』とだけ記載")
    impact_commodities: str = Field(description="金以外のコモディティ（原油・銅など）への具体的な影響。直接の材料がなければ必ず『直接的影響は限定的』とだけ記載")
    impact_jp_realestate: str = Field(description="日本国内の不動産・J-REIT・ローン金利への具体的な影響。直接の材料がなければ必ず『直接的影響は限定的』とだけ記載")

class DailyBriefingOutput(BaseModel):
    market_summary: str = Field(description="本日の世界市場（メキシコペソ円・米国株・米国債・金を軸とした全体の流れと日本市場への波及）の総括（450字程度）")
    articles: list[ArticleAnalysis] = Field(description="優先カテゴリ順に厳選した重要ニュース上位40件")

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

def format_published_jst(entry) -> str:
    parsed = entry.get("published_parsed") or entry.get("updated_parsed")
    if parsed:
        ts = calendar.timegm(parsed)
        jst = datetime.timezone(datetime.timedelta(hours=9))
        dt = datetime.datetime.fromtimestamp(ts, tz=jst)
        return dt.strftime("%Y/%m/%d %H:%M JST")
    return entry.get("published", "") or entry.get("updated", "") or "日時不明"

def fetch_recent_articles():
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
                pub_jst = format_published_jst(entry)
                collected.append({
                    "source": source,
                    "title": entry.get("title", ""),
                    "published_at": pub_jst,
                    "summary": cleaned_body,
                    "url": link
                })
    return collected




