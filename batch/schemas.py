from pydantic import BaseModel, Field


class ArticleAnalysis(BaseModel):
    original_title: str
    title_ja: str = Field(description="日本語の分かりやすい見出し")
    source_name: str
    article_url: str
    published_at: str = Field(description="入力された記事の公開日時（YYYY/MM/DD HH:MM JST形式）")
    category_label: str = Field(description="主要テーマラベル（メキシコペソ・為替 / 米国株式 / 米国債券・金利 / 金・ゴールド / 日本株 / コモディティ / 不動産 / その他）")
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
    macro_trend_long: str = Field(
        description="【大局・中期トレンド分析】日次の短期ノイズを除いた、現在〜数ヶ月スパンの世界市場の大きな構造トレンド（FRB・日銀・Banxicoの金融政策サイクル、インフレ構造、地政学、為替・金利の大局観を350〜450字で解説）"
    )
    rebalance_advice_long: str = Field(
        description="【大局トレンドに基づくリバランス推奨】上記の中長期マクロトレンドを踏まえ、現在のポートフォリオ全体（UBS運用枠・現預金・日本株・不動産・ロンバード借入）の資産比率を今後どう動かすべきかの戦略的リバランス推奨（350〜450字）"
    )
    macro_regime: str = Field(description="本日の短期マクロ環境判定（例：金利低下・円高進行フェーズ / インフレ再燃・金利上昇フェーズなど）")
    rebalance_advice: str = Field(description="本日のニュースを踏まえた短期的な資金配分・アクションサジェスト（250〜300字程度）")
    priority_sectors: list[str] = Field(description="本日のマクロ環境を踏まえ、日本株枠で優先して狙うべき業種・テーマ（例：['銀行・保険', '内需ディフェンシブ', '総合商社']）")
    priority_sectors_reason: str = Field(description="上記の優先セクターが本日のマクロ環境においてなぜ有利・優先すべきかの具体的な解説（150〜200字程度）")


class DailyBriefingOutput(BaseModel):
    market_summary: str = Field(description="本日の世界市場（メキシコペソ円・米国株・米国債・金を軸とした全体の流れと日本市場への波及）の総括（450字程度）")
    rebalance: RebalanceSuggestion = Field(description="資産配分に対する大局および日次のリバランス方針")
    articles: list[ArticleAnalysis] = Field(description="公開日時が新しい順（新着順）に厳選した重要ニュース上位40件")


