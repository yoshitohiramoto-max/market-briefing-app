

"use client";

import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import RebalanceTab from "@/components/RebalanceTab";
import JpStocksTab from "@/components/JpStocksTab";



const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

const TABS = [
  { id: "ALL", label: "すべて" },
  { id: "impact_fx", label: "🇲🇽💱 メキシコペソ・為替" },
  { id: "impact_us_stocks", label: "🇺🇸 米国株" },
  { id: "impact_bonds_rates", label: "📈 米国債・金利" },
  { id: "impact_gold", label: "🥇 ゴールド" },
  { id: "impact_jp_stocks", label: "🇯🇵 日本株" },
  { id: "impact_commodities", label: "🛢️ コモディティ" },
  { id: "impact_jp_realestate", label: "🏢 日本不動産" },
];

// 古いデータでも記事内容から優先カテゴリ順位(1〜5)を自動判定する関数
function getEffectiveCategoryOrder(art: any): number {
  if (art.category_order && art.category_order >= 1 && art.category_order <= 4) {
    return art.category_order;
  }
  const text = `${art.title_ja || ""} ${art.source_name || ""}`;
  if (/メキシコ|ペソ|Banxico|為替|ドル円|円安|円高/.test(text)) return 1;
  if (/米国株|S&P|NASDAQ|ナスダック|ダウ|米ハイテク|エヌビディア|アップル/.test(text)) return 2;
  if (/米国債|FRB|利下げ|利上げ|FOMC|米金利|CPI|インフレ|雇用統計/.test(text)) return 3;
  if (/金価格|ゴールド|金相場|金先物|Gold/i.test(text)) return 4;
  return art.category_order || 5;
}

// タブ選択時に「直接的な材料がある記事だけ」に厳格に絞り込む関数
function isRelevantForTab(art: any, tabId: string): boolean {
  if (tabId === "ALL") return true;
  const val = (art[tabId] || "").trim();
  if (!val) return false;
  // 限定的・間接的・無関係を示す表現が含まれる場合は除外
  if (/限定的|間接的|影響は小さい|影響はない|直接の材料|特段の影響|中立/.test(val)) {
    return false;
  }
  return true;
}

export default function Dashboard() {
  const [date, setDate] = useState(() => {
    const jstNow = new Date(Date.now() + 9 * 60 * 60 * 1000);
    return jstNow.toISOString().split("T").at(0) || "";
  });
  const [briefing, setBriefing] = useState<any>(null);
  const [articles, setArticles] = useState<any[]>([]);
  const [filter, setFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [asking, setAsking] = useState(false);
  const [triggering, setTriggering] = useState(false);
  const [batchMsg, setBatchMsg] = useState("");
  const [showOriginalMap, setShowOriginalMap] = useState<Record<string, boolean>>({});
  const [mainTab, setMainTab] = useState<"NEWS" | "REBALANCE" | "JP_STOCKS">("NEWS");
  const [allocation, setAllocation] = useState<any>(null);
  const [jpPicks, setJpPicks] = useState<any[]>([]);
  const [jpPortfolio, setJpPortfolio] = useState<any[]>([]);

  async function loadData(targetDate: string) {
    setLoading(true);
    setAnswer("");
    const [bRes, aRes, allocRes, picksRes, portRes] = await Promise.all([
      supabase.from("daily_briefings").select("*").eq("target_date", targetDate).maybeSingle(),
      supabase.from("analyzed_articles").select("*").eq("target_date", targetDate),
      supabase.from("asset_allocation").select("*").limit(1).maybeSingle(),
      supabase.from("jp_stock_picks").select("*").eq("target_date", targetDate).order("is_priority_sector", { ascending: false }),
      supabase.from("jp_portfolio").select("*").order("created_at", { ascending: false }),
    ]);

    const sorted = (aRes.data || []).sort((a, b) => {
      const orderA = getEffectiveCategoryOrder(a);
      const orderB = getEffectiveCategoryOrder(b);
      if (orderA !== orderB) return orderA - orderB;
      return (b.importance || 0) - (a.importance || 0);
    });

    setBriefing(bRes.data);
    setArticles(sorted);
    setAllocation(allocRes.data);
    setJpPicks(picksRes.data || []);
    setJpPortfolio(portRes.data || []);
    setLoading(false);
  }



  async function loadData(targetDate: string) {
    setLoading(true);
    setAnswer("");
    const { data: bData } = await supabase
      .from("daily_briefings")
      .select("*")
      .eq("target_date", targetDate)
      .maybeSingle();
    const { data: aData } = await supabase
      .from("analyzed_articles")
      .select("*")
      .eq("target_date", targetDate);

    // 優先カテゴリ順(1→5) → 重要度が高い順(5→1) で確実にソート
    const sorted = (aData || []).sort((a, b) => {
      const orderA = getEffectiveCategoryOrder(a);
      const orderB = getEffectiveCategoryOrder(b);
      if (orderA !== orderB) return orderA - orderB;
      return (b.importance || 0) - (a.importance || 0);
    });

    setBriefing(bData);
    setArticles(sorted);
    setLoading(false);
  }

  useEffect(() => {
    loadData(date);
  }, [date]);



  const toggleOriginal = (id: string) => {
    setShowOriginalMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const triggerBatch = async () => {
    if (triggering) return;
    setTriggering(true);
    setBatchMsg("⏳ 速報バッチを起動中...");
    try {
      const res = await fetch("/api/trigger-batch", { method: "POST" });
      const data = await res.json();
      if (data.error) {
        setBatchMsg("⚠️ " + data.error);
        setTriggering(false);
        return;
      }

      const startTime = (data.startedAt || Date.now()) - 10000;
      setBatchMsg("⏳ AIが最新ニュースを収集・分析中...（完了後に自動で画面を更新します）");

      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 5000));
        const statusRes = await fetch("/api/trigger-batch");
        const statusData = await statusRes.json();

        if (statusData.createdAt >= startTime && statusData.status === "completed") {
          await loadData(date);
          if (statusData.conclusion === "success") {
            setBatchMsg("✅ 最新ニュースの取得が完了し、画面を自動更新しました！");
          } else {
            setBatchMsg("⚠️ バッチは終了しましたが一部エラーが発生しました（結果: " + statusData.conclusion + "）");
          }
          setTriggering(false);
          return;
        }
      }

      setBatchMsg("⚠️ タイムアウトしました。時間をおいてページを開き直してください。");
    } catch {
      setBatchMsg("⚠️ 通信エラーが発生しました。");
    } finally {
      setTriggering(false);
    }
  };

  const askGemini = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!question.trim() || asking) return;
    setAsking(true);
    setAnswer("");
    try {

      const context = [
        `全体総括: ${briefing?.market_summary || "なし"}`,
        `全体資産状況(万円): UBS=${allocation?.ubs_core_jpy ?? 40000}, 流動性=${allocation?.liquid_cash_jpy ?? 5000}, 定期=${allocation?.time_deposit_jpy ?? 5000}, 日本株目標=${allocation?.jp_stocks_target_jpy ?? 8000}, 不動産=${allocation?.real_estate_jpy ?? 0}, ロンバード借入=${allocation?.lombard_loan_jpy ?? 0} / AIリバランス方針: ${allocation?.rebalance_advice || "なし"}`,
        `本日の日本株買い候補(${jpPicks.length}件): ${jpPicks.map((p) => `[${p.bucket}枠]${p.company_name}(${p.ticker}):${p.reason}`).join(" / ")}`,
        `現在の保有日本株(${jpPortfolio.length}件): ${jpPortfolio.map((p) => `[${p.bucket}枠]${p.company_name}(損益${p.pnl_pct ?? 0}%, 判定:${p.alert_message})`).join(" / ")}`,
        ...articles.slice(0, 40).map(
          (a, i) =>
            `記事${i + 1}[${a.category_label || "全般"}]: ${a.title_ja} (${a.summary_ja}) / FX: ${a.impact_fx} / 米国株: ${a.impact_us_stocks} / 米国債・金利: ${a.impact_bonds_rates} / 金: ${a.impact_gold || "記載なし"} / 日本不動産: ${a.impact_jp_realestate}`
        ),
      ].join("\n");

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, context }),
      });
      const data = await res.json();
      setAnswer(data.error ? `エラー: ${data.error}` : data.answer);
    } catch {
      setAnswer("エラー: 通信に失敗しました。");
    } finally {
      setAsking(false);
    }
  };

  const filteredArticles = articles.filter((a) => isRelevantForTab(a, filter));


  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="no-print fixed inset-x-0 top-0 z-50 border-b border-slate-300 bg-white/95 px-3 py-2.5 shadow-sm backdrop-blur">
        <div className="mx-auto max-w-5xl">
          <form onSubmit={askGemini} className="flex items-stretch gap-2">
            <textarea
              rows={2}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  askGemini();
                }
              }}
              placeholder="✨ Geminiに質問・検索（例：今日のメキシコペソや金相場の動きは？）"
              className="min-h-[54px] flex-1 resize-none rounded-lg border-2 border-indigo-400 bg-white px-3 py-2 text-[15px] leading-snug text-slate-900 outline-none focus:border-indigo-600"
            />
            <button
              type="submit"
              disabled={!question.trim() || asking || !briefing}
              className="whitespace-nowrap rounded-lg bg-indigo-600 px-4 text-sm font-bold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {asking ? "分析中..." : "質問する"}
            </button>
          </form>

          {answer && (
            <div className="mt-2 overflow-hidden rounded-lg border border-indigo-200 bg-indigo-50 shadow-md">
              <div className="max-h-[42vh] overflow-y-auto overscroll-contain px-3.5 py-3 text-[15px] leading-relaxed text-slate-800 whitespace-pre-line">
                {answer}
              </div>
              <div className="flex items-center border-t border-indigo-200 bg-indigo-100/80 px-2.5 py-1.5">
                <button
                  type="button"
                  onClick={() => setAnswer("")}
                  className="rounded-md border border-indigo-300 bg-white px-3 py-1 text-xs font-bold text-indigo-800 hover:bg-indigo-50"
                >
                  ✕ 閉じる
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <main className="mx-auto max-w-5xl px-4 pt-[86px] pb-16">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
          <div>
            <h1 className="text-xs font-bold leading-tight text-slate-700">
              AI Market & Real Estate Briefing
            </h1>
            <p className="mt-0.5 text-[11px] text-slate-500">
              表示日：{date}（全{articles.length}件中 {filteredArticles.length}件表示）
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-1.5">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
            />
            <button
              type="button"
              onClick={triggerBatch}
              disabled={triggering}
              className="cursor-pointer rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {triggering ? "取得中..." : "🔄 最新取得"}
            </button>
          </div>
        </div>

        {/* メインタブ切り替え（マーケット朝刊 / 5億円リバランス / 日本株・売却サイン） */}
        <div className="no-print mb-4 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-200/80 p-1">
          <button
            type="button"
            onClick={() => setMainTab("NEWS")}
            className={`rounded-lg py-2 text-xs font-bold transition ${
              mainTab === "NEWS"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            📰 マーケット朝刊
          </button>
          <button
            type="button"
            onClick={() => setMainTab("REBALANCE")}
            className={`rounded-lg py-2 text-xs font-bold transition ${
              mainTab === "REBALANCE"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            ⚖️ 全体リバランス
          </button>
          <button
            type="button"
            onClick={() => setMainTab("JP_STOCKS")}
            className={`rounded-lg py-2 text-xs font-bold transition relative ${
              mainTab === "JP_STOCKS"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            🇯🇵 日本株・売却
            {jpPortfolio.some((p) => p.alert_status && p.alert_status !== "HOLD") && (
              <span className="ml-1 inline-block h-2 w-2 rounded-full bg-rose-600" />
            )}
          </button>
        </div>



        {batchMsg && (
          <div className="no-print mb-4 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900">
            <span>{batchMsg}</span>
            <button
              type="button"
              onClick={() => setBatchMsg("")}
              className="ml-2 font-bold text-emerald-700 hover:text-emerald-900"
            >
              ✕
            </button>
          </div>
        )}

        {mainTab === "REBALANCE" ? (
          <RebalanceTab
            allocation={allocation}
            supabase={supabase}
            onUpdated={() => loadData(date)}
          />
        ) : mainTab === "JP_STOCKS" ? (
          <JpStocksTab
            picks={jpPicks}
            portfolio={jpPortfolio}
            supabase={supabase}
            onUpdated={() => loadData(date)}
          />
        ) : (


        loading ? (
          <p className="py-12 text-center text-base text-slate-500">
            データを読み込み中...
          </p>
        ) : !briefing ? (
          <p className="py-12 text-center text-base text-slate-500">
            この日付のレポートはまだありません。
          </p>
        ) : (
          <>
            <section className="mb-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-2.5 text-sm font-bold text-indigo-600">
                本日のマーケット全体総括
              </h2>
              <p className="whitespace-pre-line text-base leading-relaxed text-slate-800">
                {briefing.market_summary}
              </p>
            </section>

            <div className="no-print mb-4 flex flex-wrap gap-2">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setFilter(t.id)}
                  className={`cursor-pointer rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${
                    filter === t.id
                      ? "bg-slate-900 text-white"
                      : "border border-slate-300 bg-white text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-4">
              {filteredArticles.map((art) => {
                const isOriginal = !!showOriginalMap[art.id];
                const hasRssSummary = !!(art.rss_summary_ja || art.rss_summary_original);

                return (
                  <article
                    key={art.id}
                    className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                  >
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                          重要度 {"★".repeat(art.importance)}
                        </span>
                        {art.category_label && (
                          <span className="rounded bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                            {art.category_label}
                          </span>
                        )}
                        {art.fetch_tag === "追加" && (
                          <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">
                            🆕 追加
                          </span>
                        )}
                        {art.fetch_tag === "既存" && (
                          <span className="rounded bg-slate-200 px-2 py-0.5 text-xs font-bold text-slate-700">
                            📌 既存
                          </span>
                        )}
                      </div>

                      <div className="text-right text-[11px] leading-snug text-slate-500">
                        <div className="font-medium text-slate-600">{art.source_name}</div>
                        <div className="text-slate-400">
                          {art.published_at && <span>公開: {art.published_at}</span>}
                          {art.fetched_at && (
                            <span className={art.published_at ? "ml-2" : ""}>
                              取得: {art.fetched_at}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <h3 className="mb-2.5 text-lg font-bold leading-snug">
                      <a
                        href={art.article_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-slate-900 underline decoration-slate-300 hover:text-indigo-600"
                      >
                        {art.title_ja}
                      </a>
                    </h3>

                    <p className="mb-3 text-[15px] leading-relaxed text-slate-700">
                      {art.summary_ja}
                    </p>

                    {hasRssSummary && (
                      <div className="mb-3.5 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2.5">
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-600">
                            📄 RSS取得本文（{isOriginal ? "原文" : "日本語訳"}）
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleOriginal(art.id)}
                            className="no-print cursor-pointer rounded border border-indigo-200 bg-white px-2 py-0.5 text-[11px] font-bold text-indigo-600 hover:bg-indigo-50"
                          >
                            {isOriginal ? "日本語訳に切替" : "原文を表示"}
                          </button>
                        </div>
                        <p className="whitespace-pre-line text-[13px] leading-relaxed text-slate-700">
                          {isOriginal
                            ? art.rss_summary_original || art.rss_summary_ja
                            : art.rss_summary_ja || art.rss_summary_original}
                        </p>
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-2.5 rounded-lg bg-slate-50 p-3.5 text-sm leading-relaxed sm:grid-cols-2 lg:grid-cols-3">
                      <div className="text-emerald-800">
                        <strong>💱 FX為替（メキシコペソ等）：</strong>
                        {art.impact_fx}
                      </div>
                      <div>
                        <strong>🇺🇸 米国株：</strong>
                        {art.impact_us_stocks}
                      </div>
                      <div>
                        <strong>📈 債券金利：</strong>
                        {art.impact_bonds_rates}
                      </div>
                      <div className="text-amber-700">
                        <strong>🥇 ゴールド：</strong>
                        {art.impact_gold || "直接的影響は限定的"}
                      </div>
                      <div>
                        <strong>🇯🇵 日本株：</strong>
                        {art.impact_jp_stocks}
                      </div>
                      <div>
                        <strong>🛢️ 商品(他)：</strong>
                        {art.impact_commodities}
                      </div>
                      <div className="text-indigo-700">
                        <strong>🏢 日本不動産：</strong>
                        {art.impact_jp_realestate}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        ))}
      </main>
    </div>
  );
}






