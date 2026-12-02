

import os
import re
import ssl
import time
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
    "米国債・FRB金利 (via Google)": "https://news" + "." + "google" + "." + "com/rss/search?q=US+Treasury+OR+Fed+rates+when:1d&hl=en-US&gl=US&ceid=US:en",
    "金価格・Gold市場 (via Google)": "https://news" + "." + "google" + "." + "com/rss/search?q=gold+price+OR+bullion+when:1d&hl=en-US&gl=US&ceid=US:en",
    "金相場・ゴールド (via Google)": "https://news" + "." + "google" + "." + "com/rss/search?q=%E9%87%91%E4%BE%A1%E6%A0%BC+OR+%E3%82%B4%E3%83%BC%E3%83%AB%E3%83%89%E7%9B%B8%E5%A0%B4+when:1d&hl=ja&gl=JP&ceid=JP:ja",
    "メキシコペソ・中銀 (via Google)": "https://news" + "." + "google" + "." + "com/rss/search?q=%E3%83%A1%E3%82%AD%E3%82%B7%E3%82%B3%E3%83%9A%E3%82%BD+OR+%E3%83%A1%E3%82%AD%E3%82%B7%E3%82%B3%E4%B8%AD%E9%8A%80+when:1d&hl=ja&gl=JP&ceid=JP:ja",
    "Mexico Economy & Peso (via Google)": "https://news" + "." + "google" + "." + "com/rss/search?q=Mexican+peso+OR+Banxico+when:1d&hl=en-US&gl=US&ceid=US:en",
    "日銀・金融政策 (via Google)": "https://news" + "." + "google" + "." + "com/rss/search?q=%E6%97%A5%E9%8A%80+OR+%E9%87%91%E8%9E%8D%E6%94%BF%E7%AD%96+when:1d&hl=ja&gl=JP&ceid=JP:ja",
    "不動産流通研究所 R.E.port": "https://news" + "." + "google" + "." + "com/rss/search?q=site:re-port" + "." + "net+when:1d&hl=ja&gl=JP&ceid=JP:ja",
    "J-REIT・国内不動産市況 (via Google)": "https://news" + "." + "google" + "." + "com/rss/search?q=J-REIT+OR+%E4%B8%8D%E5%8B%95%E7%94%A3%E5%B8%82%E6%B3%81+when:1d&hl=ja&gl=JP&ceid=JP:ja",
    "Yahoo!ニュース 経済": "https://news" + "." + "yahoo" + "." + "co" + "." + "jp/rss/categories/business" + "." + "xml",
    "NHK 経済ニュース": "https://www3" + "." + "nhk" + "." + "or" + "." + "jp/rss/news/cat5" + "." + "xml",
}




class ArticleAnalysis(BaseModel):
    original_title: str
    title_ja: str = Field(description="日本語の分かりやすい見出し")
    source_name: str
    article_url: str
    importance: int = Field(description="市場全体への重要度（1〜5の整数）")
    rss_summary_original: str = Field(description="入力されたRSSのsummary原文をそのまま出力（HTMLタグは除去済みのテキスト）")
    rss_summary_ja: str = Field(description="入力されたRSSのsummary原文の忠実な日本語訳（元が日本語ならそのまま記載）")
    summary_ja: str = Field(description="記事の要点を3行程度でまとめた投資家向け日本語要約")
    impact_us_stocks: str = Field(description="【最優先】米国株への影響（関連なければ『直接的影響は限定的』）")
    impact_bonds_rates: str = Field(description="【最優先】米国債券・日米およびメキシコ金利への影響")
    impact_gold: str = Field(description="【最優先】金（ゴールド）価格への影響")
    impact_fx: str = Field(description="【最優先】FX・為替（特にメキシコペソ円とドル円）への影響")
    impact_jp_stocks: str = Field(description="日本株への影響")
    impact_commodities: str = Field(description="金以外のコモディティ（原油・銅など）への影響")
    impact_jp_realestate: str = Field(description="日本国内の不動産・J-REIT・ローン金利への波及影響")

class DailyBriefingOutput(BaseModel):
    market_summary: str = Field(description="本日の世界市場（米国株・米国債・金・メキシコペソ円を軸とした全体の流れと日本市場への波及）の総括（450字程度）")
    articles: list[ArticleAnalysis] = Field(description="最優先4テーマを軸に厳選した重要ニュース上位20件")




def clean_html(raw_html: str) -> str:
    clean_text = re.sub(r"<.*?>", " ", raw_html)
    return re.sub(r"\s+", " ", clean_text).strip()

def fetch_recent_articles():
    collected = []
    seen_urls = set()
    for source, url in RSS_FEEDS.items():
        feed = feedparser.parse(url, request_headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})
        print(f"{source}: {len(feed.entries)}件取得")
        for entry in feed.entries[:10]:
            link = entry.get("link", "")
            if link and link not in seen_urls:
                seen_urls.add(link)
                raw_summary = entry.get("summary", "") or entry.get("description", "")
                cleaned_summary = clean_html(raw_summary)[:500]
                collected.append({
                    "source": source,
                    "title": entry.get("title", ""),
                    "summary": cleaned_summary,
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
以下の最新ニュース一覧から、重要なニュース上位20件を厳選し、各アセットへの波及影響を解説してください。

【選定と分析の最優先ルール】
1. 以下の4テーマに関連するニュースを【最優先】でピックアップし、20件の中にバランスよく含めてください。
   - 米国株式（S&P500、NASDAQ、米ハイテク株、米企業決算など）
   - 米国債券（米国債利回り、FRBの金融政策、インフレ指標など）
   - 金（ゴールド価格、中央銀行の金購入、実質金利や地政学リスクとの連動）
   - メキシコペソ（メキシコペソ円、メキシコ中銀Banxico、米国経済や原油からの波及）
2. 各記事の入力データにある `summary` は、そのまま `rss_summary_original` に格納し、その忠実な日本語訳を `rss_summary_ja` に出力してください。

ニュース一覧:
{articles}
"""





    models_to_try = ["gemini-3.8-flash", "gemini-3.8-pro", "gemini-3.1-flash-lite"]
    response = None

    for model_name in models_to_try:
        try:
            print(f"AI分析を実行中... 使用モデル: {model_name}")
            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=DailyBriefingOutput,
                    temperature=0.2,
                ),
            )
            print(f"{model_name} で生成に成功しました！")
            break
        except Exception as e:
            print(f"{model_name} でエラー発生: {e}")
            time.sleep(5)

    if response is None:
        raise RuntimeError("すべてのGeminiモデルで生成に失敗しました。")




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
            "rss_summary_original": item.rss_summary_original,
            "rss_summary_ja": item.rss_summary_ja,
            "summary_ja": item.summary_ja,
            "impact_us_stocks": item.impact_us_stocks,
            "impact_bonds_rates": item.impact_bonds_rates,
            "impact_gold": item.impact_gold,
            "impact_fx": item.impact_fx,
            "impact_jp_stocks": item.impact_jp_stocks,
            "impact_commodities": item.impact_commodities,
            "impact_jp_realestate": item.impact_jp_realestate,
        }, on_conflict="article_url").execute()

    print(f"Successfully saved {len(result.articles)} articles for {today_str}.")

if __name__ == "__main__":
    main()








