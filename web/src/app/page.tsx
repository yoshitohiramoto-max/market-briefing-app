

"use client";

import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

const TABS = [
  { id: "ALL", label: "すべて" },
  { id: "impact_us_stocks", label: "🇺🇸 米国株" },
  { id: "impact_bonds_rates", label: "📈 米国債・金利" },
  { id: "impact_gold", label: "🥇 ゴールド" },
  { id: "impact_fx", label: "💱 FX・為替" },
  { id: "impact_jp_stocks", label: "🇯🇵 日本株" },
  { id: "impact_commodities", label: "🛢️ コモディティ" },
  { id: "impact_jp_realestate", label: "🏢 日本不動産" },
];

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
  const [showOriginalMap, setShowOriginalMap] = useState<Record<string, boolean>>({});

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      setAnswer("");
      const { data: bData } = await supabase
        .from("daily_briefings")
        .select("*")
        .eq("target_date", date)
        .maybeSingle();
      const { data: aData } = await supabase
        .from("analyzed_articles")
        .select("*")
        .eq("target_date", date)
        .order("importance", { ascending: false });
      setBriefing(bData);
      setArticles(aData || []);
      setLoading(false);
    }
    loadData();
  }, [date]);

  const toggleOriginal = (id: string) => {
    setShowOriginalMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const askGemini = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!question.trim() || asking) return;
    setAsking(true);
    setAnswer("");
    try {
      const context = [
        `全体総括: ${briefing?.market_summary || "なし"}`,
        ...articles.slice(0, 20).map(
          (a, i) =>
            `記事${i + 1}: ${a.title_ja} (${a.summary_ja}) / 米国株: ${a.impact_us_stocks} / 米国債・金利: ${a.impact_bonds_rates} / 金: ${a.impact_gold || "記載なし"} / FX: ${a.impact_fx} / 日本不動産: ${a.impact_jp_realestate}`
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

  const filteredArticles = articles.filter(
    (a) => filter === "ALL" || (a[filter] && !a[filter].includes("限定的"))
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* 画面最上部に完全固定：Gemini 検索・質問バー */}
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
              placeholder="✨ Geminiに質問・検索（例：今日の金相場やメキシコペソの動きは？）"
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
              機関投資家向けメディア監視・クロスアセット解説（{date}）
            </p>
          </div>

          <div className="no-print flex items-center gap-1.5">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
            />
          </div>
        </div>

        {loading ? (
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
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <span className="rounded bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                        重要度 {"★".repeat(art.importance)}
                      </span>
                      <span className="text-xs text-slate-500">{art.source_name}</span>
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
                            📰 RSS冒頭あらすじ（{isOriginal ? "原文" : "日本語訳"}）
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleOriginal(art.id)}
                            className="no-print cursor-pointer rounded border border-indigo-200 bg-white px-2 py-0.5 text-[11px] font-bold text-indigo-600 hover:bg-indigo-50"
                          >
                            {isOriginal ? "日本語訳に切替" : "原文を表示"}
                          </button>
                        </div>
                        <p className="text-[13px] leading-relaxed text-slate-700">
                          {isOriginal
                            ? art.rss_summary_original || art.rss_summary_ja
                            : art.rss_summary_ja || art.rss_summary_original}
                        </p>
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-2.5 rounded-lg bg-slate-50 p-3.5 text-sm leading-relaxed sm:grid-cols-2 lg:grid-cols-3">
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
                        <strong>💱 FX為替：</strong>
                        {art.impact_fx}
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
        )}
      </main>
    </div>
  );
}




