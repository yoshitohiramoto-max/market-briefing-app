

import os
import datetime
from supabase import create_client
from rss_fetcher import fetch_recent_articles
from ai_analyzer import analyze_market_news


def parse_jst_str(pub_str: str) -> str:
    # "YYYY/MM/DD HH:MM JST" 形式ならそのまま比較可能、それ以外は先頭に寄せるため補完
    if pub_str and len(pub_str) >= 16 and pub_str[4] == "/":
        return pub_str
    return "0000/00/00 00:00 JST"


def main():
    articles = fetch_recent_articles()
    if not articles:
        print("No articles fetched.")
        return

    sb = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_KEY"])

    jst = datetime.timezone(datetime.timedelta(hours=9))
    now_jst = datetime.datetime.now(jst)
    today_str = now_jst.strftime("%Y-%m-%d")
    tomorrow_str = (now_jst + datetime.timedelta(days=1)).strftime("%Y-%m-%d")
    fetched_time_str = now_jst.strftime("%Y/%m/%d %H:%M JST")

    is_manual = os.environ.get("GITHUB_EVENT_NAME") == "workflow_dispatch"
    print(f"実行モード: {'手動速報(workflow_dispatch)' if is_manual else '定期朝バッチ(schedule)'}")

    # AIに原文コピーさせず後から復元するため、URL -> 原文summary のマップを保持
    original_summary_map = {a["url"]: a.get("summary", "") for a in articles if a.get("url")}

    # 先に今日すでに保存済みのURLを取得する
    existing_today_res = sb.table("analyzed_articles").select("article_url").eq("target_date", today_str).execute()
    existing_today_urls = {row["article_url"] for row in (existing_today_res.data or [])}

    # 手動実行時は、未分析の新規記事だけをAIに送る（重複分析の無駄を排除）
    if is_manual:
        articles = [a for a in articles if a.get("url") not in existing_today_urls]
        if not articles:
            print("新規の記事がないためAI分析をスキップします。")
            return
        print(f"未分析の新規記事 {len(articles)} 件をAI分析に送信します。")

    # 1. 現在の資産配分を取得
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

    # 2. 直近5日間の総括を取得（大局マクロトレンド分析の文脈用）
    recent_summaries = "（履歴なし）"
    try:
        hist_res = (
            sb.table("daily_briefings")
            .select("target_date, market_summary")
            .order("target_date", desc=True)
            .limit(5)
            .execute()
        )
        if hist_res.data:
            recent_summaries = "\n".join(
                f"[{row['target_date']}] {row['market_summary']}"
                for row in hist_res.data
                if row.get("market_summary")
            )
    except Exception as e:
        print(f"過去総括の読み込みスキップ: {e}")

    # 3. GeminiによるAI分析実行
    result = analyze_market_news(
        api_key=os.environ["GEMINI_API_KEY"],
        articles=articles,
        alloc_summary=alloc_summary,
        recent_summaries=recent_summaries,
    )

    # 公開日時（published_at）の降順（新着順）で確実にソート
    sorted_articles = sorted(
        result.articles,
        key=lambda x: parse_jst_str(x.published_at),
        reverse=True,
    )

    # 4. asset_allocation テーブルへ大局トレンド＆日次リバランス方針を保存
    rebalance_payload = {
        "updated_at": now_jst.isoformat(),
        "macro_trend_long": result.rebalance.macro_trend_long,
        "rebalance_advice_long": result.rebalance.rebalance_advice_long,
        "macro_regime": result.rebalance.macro_regime,
        "rebalance_advice": result.rebalance.rebalance_advice,
        "jp_priority_sectors": result.rebalance.priority_sectors,
        "jp_priority_sectors_reason": result.rebalance.priority_sectors_reason,
    }
    if alloc_row and alloc_row.get("id"):
        sb.table("asset_allocation").update(rebalance_payload).eq("id", alloc_row["id"]).execute()
    else:
        sb.table("asset_allocation").insert(rebalance_payload).execute()
    print("大局マクロ分析＆リバランス方針をSupabaseに保存しました。")

    # 5. daily_briefings と analyzed_articles へ保存
    briefing_res = sb.table("daily_briefings").upsert({
        "target_date": today_str,
        "market_summary": result.market_summary,
    }, on_conflict="target_date").execute()
    today_briefing_id = briefing_res.data[0]["id"]

    tomorrow_briefing_id = None
    if is_manual:
        tmr_check = sb.table("daily_briefings").select("id").eq("target_date", tomorrow_str).execute()
        if tmr_check.data:
            tomorrow_briefing_id = tmr_check.data[0]["id"]
        else:
            tmr_res = sb.table("daily_briefings").insert({
                "target_date": tomorrow_str,
                "market_summary": "（※前日の速報記事を先行表示中。翌朝6:30に全体総括が更新されます）",
            }).execute()
            tomorrow_briefing_id = tmr_res.data[0]["id"]

    saved_count = 0
    for item in sorted_articles:
        # AIから外した原文summaryを元データから復元
        orig_summary = original_summary_map.get(item.article_url, "")

        base_record = {
            "source_name": item.source_name,
            "original_title": item.original_title,
            "title_ja": item.title_ja,
            "article_url": item.article_url,
            "published_at": item.published_at,
            "fetched_at": fetched_time_str,
            "category_order": 0,  # 優先カテゴリ順廃止のため0固定
            "category_label": item.category_label,
            "importance": item.importance,
            "rss_summary_original": orig_summary,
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

    print(f"Successfully saved {saved_count} articles (sorted by newest) for {today_str}.")


if __name__ == "__main__":
    main()


