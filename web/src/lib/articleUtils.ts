

export const ASSET_TABS = [
  { id: "ALL", label: "すべて" },
  { id: "impact_fx", label: "🇲🇽💱 メキシコペソ・為替" },
  { id: "impact_us_stocks", label: "🇺🇸 米国株" },
  { id: "impact_bonds_rates", label: "📈 米国債・金利" },
  { id: "impact_gold", label: "🥇 ゴールド" },
  { id: "impact_jp_stocks", label: "🇯🇵 日本株" },
  { id: "impact_commodities", label: "🛢️ コモディティ" },
  { id: "impact_jp_realestate", label: "🏢 日本不動産" },
];

export type FetchTagFilter = "ALL" | "追加" | "既存" | "NONE";

export const TAG_TABS: { id: FetchTagFilter; label: string }[] = [
  { id: "ALL", label: "全タグ" },
  { id: "追加", label: "🆕 追加" },
  { id: "既存", label: "📌 既存" },
  { id: "NONE", label: "🏷️ タグ無し" },
];

// 公開日時（published_at）を数値タイムスタンプに変換して新着順に並べる
export function parsePublishedTime(pubStr?: string | null): number {
  if (!pubStr) return 0;
  // "2026/12/05 21:30 JST" のような形式をパース
  const cleaned = pubStr.replace(" JST", "").replace(/\//g, "-");
  const ts = Date.parse(cleaned);
  return Number.isNaN(ts) ? 0 : ts;
}

export function sortArticlesByNewest(articles: any[]): any[] {
  return [...articles].sort((a, b) => {
    const timeA = parsePublishedTime(a.published_at);
    const timeB = parsePublishedTime(b.published_at);
    if (timeA !== timeB) return timeB - timeA;
    // 公開日時が同じ場合は作成日時（created_at）で降順
    const createdA = a.created_at ? Date.parse(a.created_at) : 0;
    const createdB = b.created_at ? Date.parse(b.created_at) : 0;
    return createdB - createdA;
  });
}

export function isRelevantForAssetTab(art: any, tabId: string): boolean {
  if (tabId === "ALL") return true;
  const val = (art[tabId] || "").trim();
  if (!val) return false;

  // 1. 「影響なし・無関係」を示す代表的な表現を広く除外
  const negativePattern =
    /限定的|間接的|中立|軽微|乏しい|薄い|少ない|小さい|見られない|見込まれない|考えにくい|該当せず|対象外|無関係|材料なし|材料難|特になし|特にない|特段の|直接的な影響はない|直接の影響はない|影響はほぼない|影響はない|影響は低い/;

  if (negativePattern.test(val)) {
    return false;
  }

  // 2. 「〜への影響はない」「〜には無関係」のような末尾否定パターンを除外
  if (/(影響|関連|材料|連動|反応|動き)(は|が|も)?(なし|ない|ありません|見られない)[。．]?$/.test(val)) {
    return false;
  }

  return true;
}

export function matchesFetchTag(art: any, tagFilter: FetchTagFilter): boolean {
  if (tagFilter === "ALL") return true;
  if (tagFilter === "NONE") {
    return !art.fetch_tag || art.fetch_tag.trim() === "";
  }
  return art.fetch_tag === tagFilter;
}
