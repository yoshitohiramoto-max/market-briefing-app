import os
import ssl
import datetime
import feedparser
from pydantic import BaseModel, Field
from google import genai
from google.genai import types
from supabase import create_client

ssl._create_default_https_context = ssl._create_unverified_context

"""
RSS_FEEDS = {
    "Bloomberg Markets": "https://bloomberg.com",
    "CNBC Top News": "https://cnbc.com",
    "Reuters Markets (via Google)": "https://google.com",
    "Financial Times (via Google)": "https://google.com",
    "WSJ Markets (via Google)": "https://google.com",
    "日銀・金融政策 (via Google)": "https://google.com",
    "不動産流通研究所 R.E.port": "https://re-port.net",
    "J-REIT・国内不動産市況 (via Google)": "https://google.com",
    "Yahoo!ニュース 経済": "https://yahoo.co.jp",
    "Yahoo!ニュース 国際": "https://yahoo.co.jp",
    "NHK 経済ニュース": "https://nhk.or.jp",
    "CNBC Top News": "https://cnbc.com",
}


RSS_FEEDS = {
    "Bloomberg Markets": "https://bloomberg.com",
    "CNBC Top News": "https://cnbc.com",
    "Reuters Markets (via Google)": "https://google.com",
    "Financial Times (via Google)": "https://google.com",
    "WSJ Markets (via Google)": "https://google.com",
    "日銀・金融政策 (via Google)": "https://google.com",
    "不動産流通研究所 R.E.port": "https://re-port.net",
    "J-REIT・国内不動産市況 (via Google)": "https://google.com",
    "Yahoo!ニュース 経済": "https://yahoo.co.jp",
    "Yahoo!ニュース 国際": "https://yahoo.co.jp",
    "NHK 経済ニュース": "https://nhk.or.jp",
}



RSS_FEEDS = {
    "Bloomberg Markets": "https://bloomberg.com",
    "CNBC Top News": "https://cnbc.com",
    "Reuters Markets (via Google)": "https://google.com",
    "Financial Times (via Google)": "https://google.com",
    "WSJ Markets (via Google)": "https://google.com",
    "日銀・金融政策 (via Google)": "https://google.com",
    "不動産流通研究所 R.E.port": "https://re-port.net",
    "J-REIT・国内不動産市況 (via Google)": "https://google.com",
    "Yahoo!ニュース 経済": "https://yahoo.co.jp",
    "Yahoo!ニュース 国際": "https://yahoo.co.jp",
    "NHK 経済ニュース": "https://nhk.or.jp",
}

"""


RSS_FEEDS = {
    "Bloomberg Markets": "https://feeds" + "." + "bloomberg" + "." + "com/markets/news" + "." + "rss",
    "CNBC Top News": "https://search" + "." + "cnbc" + "." + "com/rs/search/combinedcms/view" + "." + "xml?partnerId=wrss01&id=100003114",
    "Reuters Markets (via Google)": "https://news" + "." + "google" + "." + "com/rss/search?q=site:reuters" + "." + "com+markets+when:1d&hl=en-US&gl=US&ceid=US:en",
    "Financial Times (via Google)": "https://news" + "." + "google" + "." + "com/rss/search?q=site:ft" + "." + "com+when:1d&hl=en-US&gl=US&ceid=US:en",
    "WSJ Markets (via Google)": "https://news" + "." + "google" + "." + "com/rss/search?q=site:wsj" + "." + "com+markets+when:1d&hl=en-US&gl=US&ceid=US:en",
    "日銀・金融政策 (via Google)": "https://news" + "." + "google" + "." + "com/rss/search?q=%E6%97%A5%E9%8A%80+OR+%E9%87%91%E8%9E%8D%E6%94%BF%E7%AD%96+when:1d&hl=ja&gl=JP&ceid=JP:ja",
    "不動産流通研究所 R.E.port": "https://www" + "." + "re-port" + "." + "net/rss/news" + "." + "xml",
    "J-REIT・国内不動産市況 (via Google)": "https://news" + "." + "google" + "." + "com/rss/search?q=J-REIT+OR+%E4%B8%8D%E5%8B%95%E7%94%A3%E5%B8%82%E6%B3%81+when:1d&hl=ja&gl=JP&ceid=JP:ja",
    "Yahoo!ニュース 経済": "https://news" + "." + "yahoo" + "." + "co" + "." + "jp/rss/categories/business" + "." + "xml",
    "Yahoo!ニュース 国際": "https://news" + "." + "yahoo" + "." + "co" + "." + "jp/rss/categories/world" + "." + "xml",
    "NHK 経済ニュース": "https://www3" + "." + "nhk" + "." + "or" + "." + "jp/rss/news/cat5" + "." + "xml",
}



class ArticleAnalysis(BaseModel):
    original_title: str
    title_ja: str = Field(description="日本語の分かりやすい見出し")
    source_name: str
    article_url: str
    importance: int = Field(description="市場全体への重要度（1〜5の整数）")
    summary_ja: str = Field(description="記事の要点を3行程度でまとめた日本語要約")
    impact_us_stocks: str = Field(description="米国株への影響（関連なければ『直接的影響は限定的』）")
    impact_jp_stocks: str = Field(description="日本株への影響")
    impact_fx: str = Field(description="FX・為替（特にドル円）への影響")
    impact_bonds_rates: str = Field(description="債券・日米金利への影響")
    impact_commodities: str = Field(description="コモディティ（原油・金など）への影響")
    impact_jp_realestate: str = Field(description="日本国内の不動産・J-REIT・ローン金利への波及影響")

class DailyBriefingOutput(BaseModel):
    market_summary: str = Field(description="本日の世界市場と日本不動産を含めた全体の流れ・相関の総括（400字程度）")
    articles: list[ArticleAnalysis] = Field(description="全アセットに影響が大きい重要ニュース上位12件")


"""
def fetch_recent_articles():
    collected = []
    seen_urls = set()
    for source, url in RSS_FEEDS.items():
        feed = feedparser.parse(url, request_headers={"User-Agent": "Mozilla/5.0"})
        print(f"{source}: {len(feed.entries)}件取得")
        for entry in feed.entries[:8]:
            link = entry.get("link", "")
            if link and link not in seen_urls:
                seen_urls.add(link)
                collected.append({
                    "source": source,
                    "title": entry.get("title", ""),
                    "summary": entry.get("summary", "")[:300],
                    "url": link
                })
    return collected
"""

def fetch_recent_articles():
    collected = []
    seen_urls = set()
    for source, url in RSS_FEEDS.items():
        feed = feedparser.parse(url, request_headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})
        status = getattr(feed, "status", "不明")
        error = getattr(feed, "bozo_exception", "なし")
        print(f"{source}: {len(feed.entries)}件取得 (ステータス: {status}, エラー: {error})")
        
        for entry in feed.entries[:8]:
            link = entry.get("link", "")
            if link and link not in seen_urls:
                seen_urls.add(link)
                collected.append({
                    "source": source,
                    "title": entry.get("title", ""),
                    "summary": entry.get("summary", "")[:300],
                    "url": link
                })
    return collected




def main():
    articles = fetch_recent_articles()
    if not articles:
        print("No articles fetched.")
        return

    client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])
    prompt = f"""
あなたは世界の機関投資家向けリサーチアナリストです。
以下の最新ニュース一覧から、投資家にとって重要なニュース上位12件を厳選し、
「米国株・日本株・FX・債券金利・コモディティ・日本国内不動産（J-REIT含む）」の6アセットへの波及影響を解説してください。
特に金利や為替の動きが日本の不動産市況やJ-REITにどう波及するかも論理的に分析してください。

ニュース一覧:
{articles}
"""
    response = client.models.generate_content(
        model="gemini-2.5-flash",
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=DailyBriefingOutput,
            temperature=0.2,
        ),
    )

    result = DailyBriefingOutput.model_validate_json(response.text)
    jst = datetime.timezone(datetime.timedelta(hours=9))
    today_str = datetime.datetime.now(jst).strftime("%Y-%m-%d")

    sb = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_KEY"])

    briefing_res = sb.table("daily_briefings").upsert({
        "target_date": today_str,
        "market_summary": result.market_summary
    }, on_conflict="target_date").execute()

    briefing_id = briefing_res.data[0]["id"]

    for item in result.articles:
        sb.table("analyzed_articles").upsert({
            "briefing_id": briefing_id,
            "target_date": today_str,
            "source_name": item.source_name,
            "original_title": item.original_title,
            "title_ja": item.title_ja,
            "article_url": item.article_url,
            "importance": item.importance,
            "summary_ja": item.summary_ja,
            "impact_us_stocks": item.impact_us_stocks,
            "impact_jp_stocks": item.impact_jp_stocks,
            "impact_fx": item.impact_fx,
            "impact_bonds_rates": item.impact_bonds_rates,
            "impact_commodities": item.impact_commodities,
            "impact_jp_realestate": item.impact_jp_realestate,
        }, on_conflict="article_url").execute()

    print(f"Successfully saved {len(result.articles)} articles for {today_str}.")

if __name__ == "__main__":
    main()
