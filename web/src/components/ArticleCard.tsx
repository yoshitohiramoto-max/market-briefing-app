"use client";

import { useState } from "react";

export default function ArticleCard({ art }: { art: any }) {
  const [isOriginal, setIsOriginal] = useState(false);
  const hasRssSummary = !!(art.rss_summary_ja || art.rss_summary_original);

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
            重要度 {"★".repeat(art.importance || 1)}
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
              onClick={() => setIsOriginal(!isOriginal)}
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
}
