"use client";

import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import RebalanceTab from "../components/RebalanceTab";
import JpStocksTab from "../components/JpStocksTab";
import GeminiChatBar from "../components/GeminiChatBar";
import ArticleCard from "../components/ArticleCard";
import {
  ASSET_TABS,
  TAG_TABS,
  FetchTagFilter,
  sortArticlesByNewest,
  isRelevantForAssetTab,
  matchesFetchTag,
} from "../lib/articleUtils";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

export default function Dashboard() {
  const [date, setDate] = useState(() => {
    const jstNow = new Date(Date.now() + 9 * 60 * 60 * 1000);
    return jstNow.toISOString().split("T").at(0) || "";
  });
  const [briefing, setBriefing] = useState<any>(null);
  const [articles, setArticles] = useState<any[]>([]);
  const [assetFilter, setAssetFilter] = useState("ALL");
  const [tagFilter, setTagFilter] = useState<FetchTagFilter>("ALL");
  const [loading, setLoading] = useState(true);
  const [triggering, setTriggering] = useState(false);
  const [batchMsg, setBatchMsg] = useState("");
  const [mainTab, setMainTab] = useState<"NEWS" | "REBALANCE" | "JP_STOCKS">("NEWS");
  const [allocation, setAllocation] = useState<any>(null);
  const [jpPicks, setJpPicks] = useState<any[]>([]);
  const [jpPortfolio, setJpPortfolio] = useState<any[]>([]);

  async function loadData(targetDate: string) {
    setLoading(true);

    const [bRes, aRes, allocRes, picksRes, portRes] = await Promise.all([
      supabase.from("daily_briefings").select("*").eq("target_date", targetDate).maybeSingle(),
      supabase.from("analyzed_articles").select("*").eq("target_date", targetDate),
      supabase.from("asset_allocation").select("*").limit(1).maybeSingle(),
      supabase.from("jp_stock_picks").select("*").eq("target_date", targetDate).order("is_priority_sector", { ascending: false }),
      supabase.from("jp_portfolio").select("*").order("updated_at", { ascending: false }),
    ]);

    setBriefing(bRes.data);
    setArticles(sortArticlesByNewest(aRes.data || []));
    setAllocation(allocRes.data);
    setJpPicks(picksRes.data || []);
    setJpPortfolio(portRes.data || []);
    setLoading(false);
  }

  useEffect(() => {
    loadData(date);
  }, [date]);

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

  const filteredArticles = articles.filter(
    (a) => isRelevantForAssetTab(a, assetFilter) && matchesFetchTag(a, tagFilter)
  );


  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <GeminiChatBar
        briefing={briefing}
        allocation={allocation}
        jpPicks={jpPicks}
        jpPortfolio={jpPortfolio}
        articles={articles}
      />

      <main className="mx-auto max-w-5xl px-4 pt-[86px] pb-16">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
          <div>
            <h1 className="text-xs font-bold leading-tight text-slate-700">
              AI Market & Real Estate Briefing
            </h1>
            <p className="mt-0.5 text-[11px] text-slate-500">
              表示日：{date}（新着順・全{articles.length}件中 {filteredArticles.length}件表示）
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

        {/* メインタブ切り替え */}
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
        ) : loading ? (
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

            {/* フィルターエリア（アセット別 ＆ タグ別） */}
            <div className="no-print mb-4 space-y-2.5">
              <div className="flex flex-wrap gap-1.5">
                {ASSET_TABS.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setAssetFilter(t.id)}
                    className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      assetFilter === t.id
                        ? "bg-slate-900 text-white"
                        : "border border-slate-300 bg-white text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] font-bold text-slate-500 mr-1">取得区分:</span>
                {TAG_TABS.map((tag) => (
                  <button
                    key={tag.id}
                    onClick={() => setTagFilter(tag.id)}
                    className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-bold transition ${
                      tagFilter === tag.id
                        ? "bg-indigo-600 text-white shadow-sm"
                        : "border border-slate-300 bg-white text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {tag.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-4">
              {filteredArticles.length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-white py-10 text-center text-sm text-slate-500">
                  選択中のフィルター条件に一致する記事はありません。
                </p>
              ) : (
                filteredArticles.map((art) => (
                  <ArticleCard key={art.id} art={art} />
                ))
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}

