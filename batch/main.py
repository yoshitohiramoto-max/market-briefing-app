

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


class RebalanceSuggestion(BaseModel):
    macro_regime: str = Field(description="現在のマクロ環境判定（例：金利低下・円高進行フェーズ / インフレ再燃・金利上昇フェーズなど）")
    rebalance_advice: str = Field(description="UBS(4億)・現預金(1億)・不動産ローン(上限2億)・日本株(8000万)の全体ポートフォリオに対する具体的なリバランス・資金配分サジェスト（300字程度）")
    priority_sectors: list[str] = Field(description="本日のマクロ環境を踏まえ、日本株8,000万円枠で優先して狙うべき業種・テーマ（例：['銀行・保険', '内需ディフェンシブ', '総合商社']）")
    priority_sectors_reason: str = Field(description="上記の優先セクターが本日のマクロ環境（金利・為替・世界市場の動向）においてなぜ有利・優先すべきかの具体的な解説（150〜200字程度）")


class DailyBriefingOutput(BaseModel):
    market_summary: str = Field(description="本日の世界市場（メキシコペソ円・米国株・米国債・金を軸とした全体の流れと日本市場への波及）の総括（450字程度）")
    rebalance: RebalanceSuggestion = Field(description="5億円全体の資産配分に対する本日のリバランス方針")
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


def main():
    articles = fetch_recent_articles()
    if not articles:
        print("No articles fetched.")
        return

    sb = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_KEY"])

    alloc_row = None
    alloc_summary = "UBS運用枠=40000万円, 流動性資金=5000万円, 短期定期=5000万円, 日本株目標=8000万円, 不動産=0万円, ロンバード借入=0万円"
    try:
        alloc_res = sb.table("asset_allocation").select("*").limit(1).execute()
        if alloc_res.data:
            alloc_row = alloc_res.data[0]
            alloc_summary = (
                f"UBS運用枠={alloc_row.get('ubs_core_jpy', 40000)}万円, "
                f"流動性資金={alloc_row.get('liquid_cash_jpy', 5000)}万円, "
                f"短期定期={alloc_row.get('time_deposit_jpy', 5000)}万円, "
                f"日本株目標={alloc_row.get('jp_stocks_target_jpy', 8000)}万円, "
                f"不動産={alloc_row.get('real_estate_jpy', 0)}万円, "
                f"ロンバード借入={alloc_row.get('lombard_loan_jpy', 0)}万円"
            )
    except Exception as e:
        print(f"資産配分テーブルの読み込みスキップ: {e}")

    client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])
    prompt = f"""
あなたは世界の機関投資家向けリサーチアナリストです。
以下の最新ニュース一覧から、重要なニュース上位40件を厳選し、各アセットへの波及影響を解説してください。

【選定と並び順の最優先ルール】
1. 以下の優先カテゴリ順（1〜5）でニュースを厳選し、40件の中にバランスよく含めてください。
   - 1位（category_order=1, category_label="メキシコペソ・為替"）：メキシコペソ円、メキシコ中銀（Banxico）、ドル円、米国経済や原油からの為替波及
   - 2位（category_order=2, category_label="米国株式"）：S&P500、NASDAQ、米ハイテク株、米企業決算など
   - 3位（category_order=3, category_label="米国債券・金利"）：米国債利回り、FRBの金融政策、インフレ指標など
   - 4位（category_order=4, category_label="金・ゴールド"）：金価格、中央銀行の金購入、実質金利や地政学リスクとの連動
   - 5位（category_order=5, category_label="その他"）：日本株、金以外のコモディティ、日本国内の不動産・J-REITなど
2. 出力配列 `articles` は、必ず `category_order` の昇順（1→2→3→4→5）に並べ、さらに同じカテゴリ内では「似たテーマ・関連する話題同士が近くに連続して並び、かつ重要度が高い順」になるように並べてください。
3. 各アセット影響欄（`impact_〜`）は、その記事が該当アセットに直接関係する場合のみ具体的な影響を記載し、直接の材料がない場合は推測や無理なこじつけをせず、必ず『直接的影響は限定的』とだけ記載してください。
4. 各記事の入力データにある `summary`（RSS本文・抜粋）は、省略せずそのまま `rss_summary_original` に格納し、その忠実な日本語訳を `rss_summary_ja` に出力してください。
5. 入力データにある `published_at`（公開日時）もそのまま `published_at` に格納してください。
6. また、UBS運用枠4億円・流動性資金5,000万円・短期定期5,000万円・日本株目標8,000万円・ロンバードローン上限2億円（不動産頭金用）の全体ポートフォリオに対する、本日のマクロ環境を踏まえたリバランス方針（`rebalance`）も出力してください。

ニュース一覧:
{articles}
"""

    retry_plan = [
        ("gemini-3.5-flash-lite", 15),
        ("gemini-3.5-flash-lite", 30),
        ("gemini-3.8-flash", 60),
        ("gemini-3.8-flash", 120),
        ("gemini-4-hydrogen", 180),
        ("gemini-3.5-flash-lite", 0),
    ]

    response = None

    for i, (model_name, wait_sec) in enumerate(retry_plan):
        try:
            print(f"AI分析を実行中 ({i+1}/{len(retry_plan)})... 使用モデル: {model_name}")
            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=DailyBriefingOutput,
                    temperature=0.2,
                    max_output_tokens=65536,
                ),
            )
            print(f"{model_name} で生成に成功しました！")
            break
        except Exception as e:
            print(f"{model_name} でエラー発生: {e}")
            if wait_sec > 0:
                print(f"サーバー混雑のため {wait_sec} 秒待機してからリトライします...")
                time.sleep(wait_sec)

    if response is None:
        raise RuntimeError("すべてのGeminiモデルで生成に失敗しました。")

    result = DailyBriefingOutput.model_validate_json(response.text)
    sorted_articles = sorted(
        result.articles,
        key=lambda x: (x.category_order, -x.importance)
    )

    jst = datetime.timezone(datetime.timedelta(hours=9))
    now_jst = datetime.datetime.now(jst)
    today_str = now_jst.strftime("%Y-%m-%d")
    tomorrow_str = (now_jst + datetime.timedelta(days=1)).strftime("%Y-%m-%d")
    fetched_time_str = now_jst.strftime("%Y/%m/%d %H:%M JST")

    is_manual = os.environ.get("GITHUB_EVENT_NAME") == "workflow_dispatch"
    print(f"実行モード: {'手動速報(workflow_dispatch)' if is_manual else '定期朝バッチ(schedule)'}")

    try:
        rebalance_payload = {
            "macro_regime": result.rebalance.macro_regime,
            "rebalance_advice": result.rebalance.rebalance_advice,
            "priority_sectors": result.rebalance.priority_sectors,
            "updated_at": now_jst.isoformat(),
        }
        if alloc_row and alloc_row.get("id"):
            sb.table("asset_allocation").update(rebalance_payload).eq("id", alloc_row["id"]).execute()
        else:
            sb.table("asset_allocation").insert(rebalance_payload).execute()
        print("リバランス方針をSupabaseに保存しました。")
    except Exception as e:
        print(f"リバランス方針の保存スキップ: {e}")

    briefing_res = sb.table("daily_briefings").upsert({
        "target_date": today_str,
        "market_summary": result.market_summary
    }, on_conflict="target_date").execute()
    today_briefing_id = briefing_res.data[0]["id"]
    alloc_res = sb.table("asset_allocation").select("id").limit(1).execute()
    
    if alloc_res.data:
        sb.table("asset_allocation").update({
            "updated_at": now_jst.isoformat(),
            "macro_regime": result.rebalance.macro_regime,
            "rebalance_advice": result.rebalance.rebalance_advice,
            "jp_priority_sectors": result.rebalance.priority_sectors,
            "jp_priority_sectors_reason": result.rebalance.priority_sectors_reason,
        }).eq("id", alloc_res.data[0]["id"]).execute()

    existing_today_res = sb.table("analyzed_articles").select("article_url").eq("target_date", today_str).execute()
    existing_today_urls = {row["article_url"] for row in (existing_today_res.data or [])}

    tomorrow_briefing_id = None

    if is_manual:
        tmr_check = sb.table("daily_briefings").select("id").eq("target_date", tomorrow_str).execute()
        if tmr_check.data and len(tmr_check.data) > 0:
            tomorrow_briefing_id = tmr_check.data[0]["id"]
        else:
            tmr_res = sb.table("daily_briefings").insert({
                "target_date": tomorrow_str,
                "market_summary": "（※前日の速報記事を先行表示中。翌朝6:30に全体総括が更新されます）"
            }).execute()
            tomorrow_briefing_id = tmr_res.data[0]["id"]

    saved_count = 0
    for item in sorted_articles:
        base_record = {
            "source_name": item.source_name,
            "original_title": item.original_title,
            "title_ja": item.title_ja,
            "article_url": item.article_url,
            "published_at": item.published_at,
            "fetched_at": fetched_time_str,
            "category_order": item.category_order,
            "category_label": item.category_label,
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
        }

        if is_manual:
            if item.article_url in existing_today_urls:
                continue
            sb.table("analyzed_articles").upsert({
                **base_record,
                "briefing_id": today_briefing_id,
                "target_date": today_str,
                "fetch_tag": "追加",
            }, on_conflict="target_date,article_url").execute()

            sb.table("analyzed_articles").upsert({
                **base_record,
                "briefing_id": tomorrow_briefing_id,
                "target_date": tomorrow_str,
                "fetch_tag": "既存",
            }, on_conflict="target_date,article_url").execute()
            saved_count += 1
        else:
            sb.table("analyzed_articles").upsert({
                **base_record,
                "briefing_id": today_briefing_id,
                "target_date": today_str,
                "fetch_tag": None,
            }, on_conflict="target_date,article_url").execute()
            saved_count += 1

    print(f"Successfully saved {saved_count} articles for {today_str}.")


if __name__ == "__main__":
    main()



