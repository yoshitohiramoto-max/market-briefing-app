

import json
import time
from pydantic import BaseModel, Field
from google import genai
from google.genai import types
from config import RETRY_PLAN
from schemas import ArticleAnalysis, DailyBriefingOutput


class AdditionalArticlesOutput(BaseModel):
    articles: list[ArticleAnalysis] = Field(description="公開日時が新しい順（新着順）に厳選した重要ニュースの続き（上位20件）")


def _call_gemini_with_retry(client: genai.Client, prompt: str, schema):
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
                    max_output_tokens=32768,
                ),
            )
            print(f"{model_name} で生成に成功しました！")
            return schema.model_validate_json(response.text)
        except Exception as e:
            print(f"{model_name} でエラー発生: {e}")
            if wait_sec > 0:
                print(f"サーバー混雑のため {wait_sec} 秒待機してからリトライします...")
                time.sleep(wait_sec)
    raise RuntimeError("すべてのGeminiモデルで生成に失敗しました。")


def analyze_market_news(api_key: str, articles: list[dict], alloc_summary: str, recent_summaries: str) -> DailyBriefingOutput:
    client = genai.Client(api_key=api_key)

    articles_for_prompt = [
        {k: v for k, v in a.items() if k != "published_ts"}
        for a in articles
    ]

    # 記事数が25件を超える場合は前半・後半に2分割して負荷を半減させる
    if len(articles_for_prompt) > 25:
        mid = len(articles_for_prompt) // 2
        first_half = articles_for_prompt[:mid]
        second_half = articles_for_prompt[mid:]
    else:
        first_half = articles_for_prompt
        second_half = []

    target_count_1 = min(20, len(first_half))

    # --- 第1バッチ：総括 ＋ リバランス ＋ 前半から上位20件 ---
    prompt_1 = f"""
あなたは世界の機関投資家向けリサーチアナリストです。
以下の最新ニュース一覧（すでに新着順に並んでいます）から、投資判断に重要なニュース上位{target_count_1}件を厳選し、各アセットへの波及影響を解説してください。

【選定と並び順の最優先ルール】
1. 特定のカテゴリで偏らせず、メキシコペソ・為替、米国株式、米国債券・金利、金・ゴールド、日本株、コモディティ、不動産など幅広い重要ニュースから上位{target_count_1}件を選んでください。
2. 出力配列 `articles` は、**必ず公開日時（`published_at`）が新しい順（新着順・降順）**に並べて出力してください。優先カテゴリ順は廃止しました。
3. 各アセット影響欄（`impact_〜`）は、その記事が該当アセットに直接関係する場合のみ具体的な影響を記載し、直接の材料がない場合は推測や無理なこじつけをせず、必ず『直接的影響は限定的』とだけ記載してください。
4. 各記事の入力データにある `summary`（RSS本文・抜粋）の忠実な日本語訳を `rss_summary_ja` に出力してください（元が日本語ならそのまま記載）。
5. 入力データにある `published_at`（公開日時）もそのまま `published_at` に格納してください。

【ポートフォリオ全体のリバランス分析ルール（重要）】
現在の資産配分状況: {alloc_summary}
（前提条件：不動産頭金用のロンバードローン上限は2億円）

直近数日間のマーケット総括履歴（大局トレンド把握用）:
{recent_summaries}

上記を踏まえ、`rebalance` には以下の2つの時間軸で分析を出力してください：
- **大局・中期トレンド分析（`macro_trend_long` / `rebalance_advice_long`）**：日次の細かい値動き（ノイズ）ではなく、直近数日〜数ヶ月スパンの大きな構造トレンド（金融政策の方向性、インフレ・金利サイクル、為替の大きな潮流）を捉え、それに基づいて現在のポートフォリオ構成比率をどう最適化すべきかリバランスを推奨してください。
- **本日の短期判定（`macro_regime` / `rebalance_advice` / `priority_sectors`）**：本日のニュースを受けた短期的な環境判定と日本株の優先セクターを提案してください。

ニュース一覧（グループ1・新着順）:
{json.dumps(first_half, ensure_ascii=False)}
"""
    print(f"--- 第1バッチ（総括＋上位{target_count_1}件）の分析を開始 ---")
    part1_result: DailyBriefingOutput = _call_gemini_with_retry(client, prompt_1, DailyBriefingOutput)

    combined_articles = list(part1_result.articles)

    # --- 第2バッチ：後半から上位20件（記事が多い場合のみ実行） ---
    if second_half:
        target_count_2 = min(20, len(second_half))
        prompt_2 = f"""
あなたは世界の機関投資家向けリサーチアナリストです。
以下の最新ニュース一覧（グループ2・新着順）から、投資判断に重要なニュース上位{target_count_2}件を厳選し、各アセットへの波及影響を解説してください。

【選定と並び順の最優先ルール】
1. 特定のカテゴリで偏らせず、メキシコペソ・為替、米国株式、米国債券・金利、金・ゴールド、日本株、コモディティ、不動産など幅広い重要ニュースから上位{target_count_2}件を選んでください。
2. 出力配列 `articles` は、**必ず公開日時（`published_at`）が新しい順（新着順・降順）**に並べて出力してください。優先カテゴリ順は廃止しました。
3. 各アセット影響欄（`impact_〜`）は、その記事が該当アセットに直接関係する場合のみ具体的な影響を記載し、直接の材料がない場合は推測や無理なこじつけをせず、必ず『直接的影響は限定的』とだけ記載してください。
4. 各記事の入力データにある `summary`（RSS本文・抜粋）の忠実な日本語訳を `rss_summary_ja` に出力してください（元が日本語ならそのまま記載）。
5. 入力データにある `published_at`（公開日時）もそのまま `published_at` に格納してください。

ニュース一覧（グループ2・新着順）:
{json.dumps(second_half, ensure_ascii=False)}
"""
        print(f"--- 第2バッチ（上位{target_count_2}件）の分析を開始 ---")
        part2_result: AdditionalArticlesOutput = _call_gemini_with_retry(client, prompt_2, AdditionalArticlesOutput)
        combined_articles.extend(part2_result.articles)

    part1_result.articles = combined_articles
    return part1_result

