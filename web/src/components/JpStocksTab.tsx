


"use client";

import { useState } from "react";
import { SupabaseClient } from "@supabase/supabase-js";

function extractStockCode(ticker: string): string {
  return (ticker || "").replace(/\.T$/i, "").trim();
}

function getKabutanUrl(ticker: string): string {
  const code = extractStockCode(ticker);
  const host = ["https://", "s.", "kabutan.", "jp"].join("");
  return host + "/stocks/" + code + "/";
}

function getYahooUrl(ticker: string): string {
  const host = ["https://", "finance.", "yahoo.", "co.", "jp"].join("");
  return host + "/quote/" + ticker;
}

function getTradingViewUrl(ticker: string): string {
  const code = extractStockCode(ticker);
  const host = ["https://", "www.", "tradingview.", "com"].join("");
  return host + "/symbols/TSE-" + code + "/";
}

const getTodayJst = () =>
  new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().split("T")[0];

export default function JpStocksTab({
  picks,
  portfolio,
  supabase,
  onUpdated,
}: {
  picks: any[];
  portfolio: any[];
  supabase: SupabaseClient;
  onUpdated: () => void;
}) {
  const [subTab, setSubTab] = useState<"PICKS" | "PORTFOLIO">("PICKS");
  const [bucketFilter, setBucketFilter] = useState<"ALL" | "A" | "B" | "C">("ALL");
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({
    bucket: "A",
    ticker: "",
    company_name: "",
    sector: "",
    shares: "100",
    avg_buy_price: "",
    buy_date: getTodayJst(),
  });

  const handleQuickRegister = (pick: any) => {
    setForm({
      bucket: pick.bucket,
      ticker: pick.ticker,
      company_name: pick.company_name,
      sector: pick.sector || "",
      shares: "100",
      avg_buy_price: String(pick.close_price || ""),
      buy_date: getTodayJst(),
    });
    setSubTab("PORTFOLIO");
    setAdding(true);
  };

  const handleAddPosition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.ticker || !form.avg_buy_price) return;
    const formattedTicker = form.ticker.trim().endsWith(".T")
      ? form.ticker.trim()
      : `${form.ticker.trim()}.T`;

    await supabase.from("jp_portfolio").insert({
      bucket: form.bucket,
      ticker: formattedTicker,
      company_name: form.company_name || formattedTicker,
      sector: form.sector || "その他",
      shares: Number(form.shares),
      avg_buy_price: Number(form.avg_buy_price),
      highest_price: Number(form.avg_buy_price),
      current_price: Number(form.avg_buy_price),
      buy_date: form.buy_date,
      alert_status: "HOLD",
      alert_message: "新規登録済み（次回16:15バッチで自動判定）",
    });

    setForm({
      bucket: "A",
      ticker: "",
      company_name: "",
      sector: "",
      shares: "100",
      avg_buy_price: "",
      buy_date: getTodayJst(),
    });
    setAdding(false);
    onUpdated();
  };

  const handleDeletePosition = async (id: string) => {
    if (!confirm("この保有銘柄をリストから削除（売却完了）しますか？")) return;
    await supabase.from("jp_portfolio").delete().eq("id", id);
    onUpdated();
  };


  const alertPositions = portfolio.filter(
    (p) => p.alert_status && p.alert_status !== "HOLD"
  );
  const filteredPicks = picks.filter(
    (p) => bucketFilter === "ALL" || p.bucket === bucketFilter
  );

  const bucketBadge = (b: string) => {
    if (b === "A") return "bg-emerald-100 text-emerald-800 border-emerald-300";
    if (b === "B") return "bg-indigo-100 text-indigo-800 border-indigo-300";
    return "bg-amber-100 text-amber-800 border-amber-300";
  };

  const bucketLabel = (b: string) => {
    if (b === "A") return "A枠：長期高配当(4000万)";
    if (b === "B") return "B枠：中期イベント(2400万)";
    return "C枠：短期リバウンド(1600万)";
  };

  return (
    <div className="space-y-4">
      {/* 売却サイン発生中の最優先アラートバナー */}
      {alertPositions.length > 0 && (
        <div className="rounded-xl border-2 border-rose-400 bg-rose-50 p-4 shadow-sm">
          <div className="mb-2 flex items-center gap-2 text-sm font-bold text-rose-800">
            <span>🚨 売却サインが {alertPositions.length} 件発生しています</span>
          </div>
          <div className="space-y-2">
            {alertPositions.map((pos) => (
              <div
                key={pos.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-2.5 border border-rose-200 text-xs"
              >
                <div>
                  <a
                    href={getKabutanUrl(pos.ticker)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-indigo-700 underline decoration-indigo-300 hover:text-indigo-900"
                  >
                    {pos.company_name} ({pos.ticker}) ↗
                  </a>
                  <span className="ml-2 text-rose-700 font-semibold">
                    {pos.alert_message}
                  </span>
                </div>
                <button
                  onClick={() => handleDeletePosition(pos.id)}
                  className="rounded bg-rose-600 px-2.5 py-1 text-white font-bold hover:bg-rose-700"
                >
                  売却済みにする
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* サブタブ切り替え */}
      <div className="flex gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setSubTab("PICKS")}
          className={`rounded-lg px-3.5 py-1.5 text-sm font-bold transition ${
            subTab === "PICKS"
              ? "bg-indigo-600 text-white"
              : "bg-white text-slate-600 border border-slate-300"
          }`}
        >
          🎯 本日の買い候補 ({picks.length}件)
        </button>
        <button
          onClick={() => setSubTab("PORTFOLIO")}
          className={`rounded-lg px-3.5 py-1.5 text-sm font-bold transition ${
            subTab === "PORTFOLIO"
              ? "bg-indigo-600 text-white"
              : "bg-white text-slate-600 border border-slate-300"
          }`}
        >
          💼 保有管理＆売却サイン ({portfolio.length}件)
        </button>
      </div>

      {subTab === "PICKS" ? (
        <div className="space-y-3">
          {/* 枠フィルターボタン */}
          <div className="flex flex-wrap gap-1.5">
            {(["ALL", "A", "B", "C"] as const).map((b) => (
              <button
                key={b}
                onClick={() => setBucketFilter(b)}
                className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                  bucketFilter === b
                    ? "bg-slate-800 text-white"
                    : "bg-white text-slate-600 border border-slate-300 hover:bg-slate-50"
                }`}
              >
                {b === "ALL" ? "すべて" : `${b}枠のみ`}
              </button>
            ))}
          </div>

          {filteredPicks.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
              条件に合致する銘柄はありません（毎日16:15に自動更新されます）。
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {filteredPicks.map((pick) => {
                const isOwned = portfolio.some((p) => p.ticker === pick.ticker);
                const kabutanUrl = getKabutanUrl(pick.ticker);
                const yahooUrl = getYahooUrl(pick.ticker);
                const tradingViewUrl = getTradingViewUrl(pick.ticker);
                return (
                  <div
                    key={pick.id}
                    className={`rounded-xl border p-4 shadow-sm flex flex-col justify-between ${
                      isOwned
                        ? "border-indigo-300 bg-indigo-50/30"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    <div>
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded border px-2 py-0.5 text-[11px] font-bold ${bucketBadge(
                              pick.bucket
                            )}`}
                          >
                            {bucketLabel(pick.bucket)}
                          </span>
                          {isOwned && (
                            <span className="rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-bold text-white">
                              💼 保有中
                            </span>
                          )}
                        </div>
                        {pick.is_priority_sector && (
                          <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                            ★ 優先セクター合致
                          </span>
                        )}
                      </div>



                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="text-base font-bold text-slate-900">
                          <a
                            href={kabutanUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-indigo-700 underline decoration-indigo-300 underline-offset-2 hover:text-indigo-900"
                            title="株探でチャート・業績指標を見る"
                          >
                            {pick.company_name}
                            <span className="ml-1 text-xs font-normal text-slate-500">
                              ({pick.ticker})
                            </span>
                            <span className="ml-1 text-xs">↗</span>
                          </a>
                        </h3>
                        <span className="shrink-0 text-base font-bold text-slate-900">
                          {Number(pick.close_price).toLocaleString()}円
                        </span>
                      </div>

                      <div className="mt-1 mb-2.5 flex flex-wrap items-center justify-between gap-1.5 text-xs text-slate-500">
                        <span>{pick.sector}</span>
                        <div className="flex items-center gap-1.5 text-[11px]">
                          <a
                            href={kabutanUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-bold text-indigo-700 hover:bg-indigo-100"
                          >
                            株探 ↗
                          </a>
                          <a
                            href={yahooUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-bold text-slate-700 hover:bg-slate-200"
                          >
                            Yahoo! ↗
                          </a>
                          <a
                            href={tradingViewUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-bold text-slate-700 hover:bg-slate-200"
                          >
                            TradingView ↗
                          </a>
                        </div>
                      </div>


                      <div className="mb-2.5 flex flex-wrap gap-2 text-xs text-slate-700 bg-slate-50 p-2 rounded">
                        <span>
                          配当: <b>{pick.dividend_yield}%</b>
                        </span>
                        <span>
                          RSI(14): <b>{pick.rsi_14}</b>
                        </span>
                        <span>
                          3日騰落: <b>{pick.change_3d_pct}%</b>
                        </span>
                      </div>

                      <p className="text-xs text-slate-700 leading-relaxed mb-3">
                        <span className="font-bold text-indigo-700">抽出根拠:</span>{" "}
                        {pick.reason}
                      </p>
                    </div>

                    <button
                      onClick={() => handleQuickRegister(pick)}
                      className="w-full rounded-lg border border-indigo-200 bg-indigo-50 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                    >
                      {isOwned
                        ? "+ 買い増し分を登録する"
                        : "+ この銘柄を保有リストに登録する"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              onClick={() => setAdding(!adding)}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
            >
              {adding ? "✕ 閉じる" : "＋ 新規保有銘柄を手動登録"}
            </button>
          </div>

          {adding && (
            <form
              onSubmit={handleAddPosition}
              className="rounded-xl border border-slate-300 bg-white p-4 shadow-sm space-y-3 text-xs"
            >
              <h3 className="font-bold text-sm text-slate-900">保有銘柄の登録</h3>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-slate-600 mb-1">投資枠</label>
                  <select
                    value={form.bucket}
                    onChange={(e) => setForm({ ...form, bucket: e.target.value })}
                    className="w-full rounded border border-slate-300 p-1.5 bg-white"
                  >
                    <option value="A">A枠：長期高配当</option>
                    <option value="B">B枠：中期イベント</option>
                    <option value="C">C枠：短期リバウンド</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">銘柄コード</label>
                  <input
                    required
                    value={form.ticker}
                    onChange={(e) => setForm({ ...form, ticker: e.target.value })}
                    placeholder="8306 または 8306.T"
                    className="w-full rounded border border-slate-300 p-1.5"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">企業名</label>
                  <input
                    value={form.company_name}
                    onChange={(e) =>
                      setForm({ ...form, company_name: e.target.value })
                    }
                    placeholder="三菱UFJ"
                    className="w-full rounded border border-slate-300 p-1.5"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">株数</label>
                  <input
                    type="number"
                    required
                    value={form.shares}
                    onChange={(e) => setForm({ ...form, shares: e.target.value })}
                    className="w-full rounded border border-slate-300 p-1.5"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">取得単価 (円)</label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={form.avg_buy_price}
                    onChange={(e) =>
                      setForm({ ...form, avg_buy_price: e.target.value })
                    }
                    className="w-full rounded border border-slate-300 p-1.5"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">購入日</label>
                  <input
                    type="date"
                    required
                    value={form.buy_date}
                    onChange={(e) =>
                      setForm({ ...form, buy_date: e.target.value })
                    }
                    className="w-full rounded border border-slate-300 p-1.5"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2 font-bold text-white hover:bg-indigo-700"
              >
                登録を保存する
              </button>
            </form>
          )}


          {portfolio.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
              登録されている保有銘柄はありません。
            </div>
          ) : (
            <div className="space-y-2.5">
              {portfolio.map((pos) => {
                const isAlert = pos.alert_status && pos.alert_status !== "HOLD";
                const kabutanUrl = getKabutanUrl(pos.ticker);
                const yahooUrl = getYahooUrl(pos.ticker);
                const tradingViewUrl = getTradingViewUrl(pos.ticker);
                return (
                  <div
                    key={pos.id}
                    className={`rounded-xl border p-4 bg-white shadow-sm ${
                      isAlert ? "border-rose-400 bg-rose-50/30" : "border-slate-200"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded border px-2 py-0.5 text-[11px] font-bold ${bucketBadge(
                            pos.bucket
                          )}`}
                        >
                          {pos.bucket}枠
                        </span>
                        <a
                          href={kabutanUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-bold text-sm text-indigo-700 underline decoration-indigo-300 hover:text-indigo-900"
                        >
                          {pos.company_name} ({pos.ticker}) ↗
                        </a>
                      </div>
                      <span
                        className={`text-sm font-bold ${
                          (pos.pnl_pct || 0) >= 0
                            ? "text-emerald-600"
                            : "text-rose-600"
                        }`}
                      >
                        {(pos.pnl_pct || 0) >= 0 ? "+" : ""}
                        {pos.pnl_pct ?? 0}%
                      </span>
                    </div>

                    <div className="text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex flex-wrap gap-3">
                        <span>
                          取得: {Number(pos.avg_buy_price).toLocaleString()}円 ×{" "}
                          {pos.shares}株
                        </span>
                        <span>
                          現在:{" "}
                          {Number(
                            pos.current_price || pos.avg_buy_price
                          ).toLocaleString()}
                          円
                        </span>
                        <span>経過: {pos.holding_days ?? 0}日</span>
                      </div>
                                            <div className="flex items-center gap-1.5 text-[11px]">
                        <a
                          href={kabutanUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-bold text-indigo-700 hover:bg-indigo-100"
                        >
                          株探 ↗
                        </a>
                        <a
                          href={yahooUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-bold text-slate-700 hover:bg-slate-200"
                        >
                          Yahoo! ↗
                        </a>
                        <a
                          href={tradingViewUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-bold text-slate-700 hover:bg-slate-200"
                        >
                          TradingView ↗
                        </a>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <span
                        className={`text-xs font-semibold ${
                          isAlert ? "text-rose-700" : "text-slate-600"
                        }`}
                      >
                        判定: {pos.alert_message || "保有継続"}
                      </span>
                      <button
                        onClick={() => handleDeletePosition(pos.id)}
                        className="text-xs text-slate-400 hover:text-rose-600 underline"
                      >
                        売却削除
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}





