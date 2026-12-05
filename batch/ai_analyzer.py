import time
from google import genai
from google.genai import types
from config import RETRY_PLAN
from schemas import DailyBriefingOutput


def analyze_market_news(api_key: str, articles: list[dict], alloc_summary: str, recent_summaries: str) -> DailyBriefingOutput:
    client = genai.Client(api_key=api_key)

    # AIに渡す際は内部用の published_ts を除いたクリーンなリストにする
    articles_for_prompt = [
        {k: v for k, v in a.items() if k != "published_ts"}
        for a in articles
    ]

    prompt = f"""
あなたは世界の機関投資家向けリサーチアナリストです。
以下の最新ニュース一覧（すでに新着順に並んでいます）から、投資判断に重要なニュース上位40件を厳選し、各アセットへの波及影響を解説してください。

【選定と並び順の最優先ルール】
1. 特定のカテゴリで偏らせず、メキシコペソ・為替、米国株式、米国債券・金利、金・ゴールド、日本株、コモディティ、不動産など幅広い重要ニュースから上位40件を選んでください。
2. 出力配列 `articles` は、**必ず公開日時（`published_at`）が新しい順（新着順・降順）**に並べて出力してください。優先カテゴリ順は廃止しました。
3. 各アセット影響欄（`impact_〜`）は、その記事が該当アセットに直接関係する場合のみ具体的な影響を記載し、直接の材料がない場合は推測や無理なこじつけをせず、必ず『直接的影響は限定的』とだけ記載してください。
4. 各記事の入力データにある `summary`（RSS本文・抜粋）は、省略せずそのまま `rss_summary_original` に格納し、その忠実な日本語訳を `rss_summary_ja` に出力してください。
5. 入力データにある `published_at`（公開日時）もそのまま `published_at` に格納してください。

【ポートフォリオ全体のリバランス分析ルール（重要）】
現在の資産配分状況: {alloc_summary}
（前提条件：不動産頭金用のロンバードローン上限は2億円）

直近数日間のマーケット総括履歴（大局トレンド把握用）:
{recent_summaries}

上記を踏まえ、`rebalance` には以下の2つの時間軸で分析を出力してください：
- **大局・中期トレンド分析（`macro_trend_long` / `rebalance_advice_long`）**：日次の細かい値動き（ノイズ）ではなく、直近数日〜数ヶ月スパンの大きな構造トレンド（金融政策の方向性、インフレ・金利サイクル、為替の大きな潮流）を捉え、それに基づいて現在のポートフォリオ構成比率をどう最適化すべきかリバランスを推奨してください。
- **本日の短期判定（`macro_regime` / `rebalance_advice` / `priority_sectors`）**：本日のニュースを受けた短期的な環境判定と日本株の優先セクターを提案してください。

ニュース一覧（新着順）:
{articles_for_prompt}
"""

    response = None
    for i, (model_name, wait_sec) in enumerate(RETRY_PLAN):
        try:
            print(f"AI分析を実行中 ({i+1}/{len(RETRY_PLAN)})... 使用モデル: {model_name}")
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

    return DailyBriefingOutput.model_validate_json(response.text)
