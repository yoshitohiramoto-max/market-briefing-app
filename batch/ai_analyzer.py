

import json
import time
from pydantic import BaseModel, Field
from google import genai
from google.genai import types
from config import RETRY_PLAN
from schemas import ArticleAnalysis, RebalanceSuggestion, DailyBriefingOutput


class MacroSummaryOutput(BaseModel):
    market_summary: str = Field(description="本日の世界市場（メキシコペソ円・米国株・米国債・金を軸とした全体の流れと日本市場への波及）の総括（450字程度）")
    rebalance: RebalanceSuggestion = Field(description="資産配分に対する大局および日次のリバランス方針")


class ArticlesBatchOutput(BaseModel):
    articles: list[ArticleAnalysis] = Field(description="公開日時が新しい順（新着順）に厳選した重要ニュース一覧")


def _call_gemini_with_retry(client: genai.Client, prompt: str, schema, max_tokens: int = 16384):
    for i, (model_name, wait_sec) in enumerate(RETRY_PLAN):
        try:
            print(f"AI分析を実行中 ({i+1}/{len(RETRY_PLAN)})... 使用モデル: {model_name}")
            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=schema,
                    temperature=0.2,
                    max_output_tokens=max_tokens,
                ),
            )
            print(f"{model_name} で生成に成功しました！")
            return schema.model_validate_json(response.text)
        except Exception as e:
            err_str = str(e)
            print(f"{model_name} でエラー発生: {err_str}")
            if "429" in err_str or "RESOURCE_EXHAUSTED" in err_str:
                print("利用上限に達しているため、待機せず別モデルへ切り替えます...")
                continue
            if wait_sec > 0:
                print(f"サーバー混雑のため {wait_sec} 秒待機してからリトライします...")
                time.sleep(wait_sec)
    raise RuntimeError("すべてのGeminiモデルで生成に失敗しました。")


def _split_into_chunks(data: list, num_chunks: int) -> list[list]:
    if not data:
        return []
    k, m = divmod(len(data), num_chunks)
    return [data[i * k + min(i, m):(i + 1) * k + min(i + 1, m)] for i in range(num_chunks) if data[i * k + min(i, m):(i + 1) * k + min(i + 1, m)]]


def analyze_market_news(api_key: str, articles: list[dict], alloc_summary: str, recent_summaries: str) -> DailyBriefingOutput:
    client = genai.Client(api_key=api_key)

    articles_for_prompt = [
        {k: v for k, v in a.items() if k != "published_ts"}
        for a in articles
    ]

    # --- ステップ1：全体総括 ＋ リバランス分析のみ（新着上位50件に絞って軽量化） ---
    macro_articles = articles_for_prompt[:50]

    prompt_macro = f"""
あなたは世界の機関投資家向けリサーチアナリストです。
以下の最新ニュース一覧（新着順・上位{len(macro_articles)}件）とポートフォリオ状況を踏まえ、本日の世界市場の総括とリバランス方針を分析してください。

【ポートフォリオ全体のリバランス分析ルール（重要）】
現在の資産配分状況: {alloc_summary}
（前提条件：不動産頭金用のロンバードローン上限は2億円）

直近数日間のマーケット総括履歴（大局トレンド把握用）:
{recent_summaries}

上記を踏まえ、`rebalance` には以下の2つの時間軸で分析を出力してください：
- **大局・中期トレンド分析（`macro_trend_long` / `rebalance_advice_long`）**：日次の細かい値動き（ノイズ）ではなく、直近数日〜数ヶ月スパンの大きな構造トレンドを捉え、ポートフォリオ構成比率の最適化を推奨してください。
- **本日の短期判定（`macro_regime` / `rebalance_advice` / `priority_sectors`）**：本日のニュースを受けた短期的な環境判定と日本株の優先セクターを提案してください。

ニュース一覧（新着順）:
{json.dumps(macro_articles, ensure_ascii=False)}
"""
    print(f"--- ステップ1（全体総括＆リバランス分析：新着{len(macro_articles)}件）を開始 ---")
    macro_result: MacroSummaryOutput = _call_gemini_with_retry(
        client, prompt_macro, MacroSummaryOutput, max_tokens=8192
    )

    # --- ステップ2以降：記事分析を最大4グループ（各10件ずつ・計40件）に細かく分割して負荷を極小化 ---
    num_groups = 4 if len(articles_for_prompt) >= 40 else (2 if len(articles_for_prompt) >= 20 else 1)
    batches = _split_into_chunks(articles_for_prompt, num_groups)
    per_batch_limit = 40 // num_groups

    combined_articles: list[ArticleAnalysis] = []

    for idx, batch_data in enumerate(batches, start=1):
        target_count = min(per_batch_limit, len(batch_data))
        prompt_articles = f"""
あなたは世界の機関投資家向けリサーチアナリストです。
以下の最新ニュース一覧（グループ{idx}/{len(batches)}・新着順）から、投資判断に重要なニュース上位{target_count}件を厳選し、各アセットへの波及影響を解説してください。

【選定と並び順の最優先ルール】
1. 特定のカテゴリで偏らせず、メキシコペソ・為替、米国株式、米国債券・金利、金・ゴールド、日本株、コモディティ、不動産など幅広い重要ニュースから上位{target_count}件を選んでください。
2. 出力配列 `articles` は、**必ず公開日時（`published_at`）が新しい順（新着順・降順）**に並べて出力してください。優先カテゴリ順は廃止しました。
3. 各アセット影響欄（`impact_〜`）は、その記事が該当アセットに直接関係する場合のみ具体的な影響を記載し、直接の材料がない場合は推測や無理なこじつけをせず、必ず『直接的影響は限定的』とだけ記載してください。
4. 各記事の入力データにある `summary`（RSS本文・抜粋）の忠実な日本語訳を `rss_summary_ja` に出力してください（元が日本語ならそのまま記載）。
5. 入力データにある `published_at`（公開日時）もそのまま `published_at` に格納してください。

ニュース一覧（グループ{idx}/{len(batches)}・新着順）:
{json.dumps(batch_data, ensure_ascii=False)}
"""
        print(f"--- ステップ{idx+1}（ニュースグループ{idx}/{len(batches)}：上位{target_count}件）の分析を開始 ---")
        try:
            batch_result: ArticlesBatchOutput = _call_gemini_with_retry(
                client, prompt_articles, ArticlesBatchOutput, max_tokens=16384
            )
            combined_articles.extend(batch_result.articles)
            # 連続リクエストによる一時的なレート制限・503を避けるため10秒休止
            time.sleep(10)
        except Exception as e:
            print(f"⚠️ グループ{idx}の分析に失敗しましたが、他の成功分を優先して続行します: {e}")

    if not combined_articles:
        raise RuntimeError("すべてのニュースグループの分析に失敗しました。")

    return DailyBriefingOutput(
        market_summary=macro_result.market_summary,
        rebalance=macro_result.rebalance,
        articles=combined_articles,
    )

