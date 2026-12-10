"use client";

import { useState } from "react";

export default function GeminiChatBar({
  briefing,
  allocation,
  jpPicks,
  jpPortfolio,
  articles,
}: {
  briefing: any;
  allocation: any;
  jpPicks: any[];
  jpPortfolio: any[];
  articles: any[];
}) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [asking, setAsking] = useState(false);

  const askGemini = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!question.trim() || asking) return;
    setAsking(true);
    setAnswer("");

    try {
      const context = [
        `全体総括: ${briefing?.market_summary || "なし"}`,
        `大局マクロトレンド: ${allocation?.macro_trend_long || "なし"} / 大局リバランス推奨: ${allocation?.rebalance_advice_long || "なし"}`,
        `全体資産状況(万円): UBS=${allocation?.ubs_core_jpy ?? 40000}, 流動性=${allocation?.liquid_cash_jpy ?? 5000}, 定期=${allocation?.time_deposit_jpy ?? 5000}, 日本株目標=${allocation?.jp_stocks_target_jpy ?? 8000}, 不動産=${allocation?.real_estate_jpy ?? 0}, ロンバード借入=${allocation?.lombard_loan_jpy ?? 0} / 短期リバランス方針: ${allocation?.rebalance_advice || "なし"}`,
        `本日の日本株買い候補(${jpPicks.length}件): ${jpPicks.map((p) => `[${p.bucket}枠]${p.company_name}(${p.ticker}):${p.reason}`).join(" / ")}`,
        `現在の保有日本株(${jpPortfolio.length}件): ${jpPortfolio.map((p) => `[${p.bucket}枠]${p.company_name}(損益${p.pnl_pct ?? 0}%, 判定:${p.alert_message})`).join(" / ")}`,
        ...articles.slice(0, 40).map(
          (a, i) =>
            `記事${i + 1}[${a.published_at || "日時不明"} / ${a.category_label || "全般"}]: ${a.title_ja} (${a.summary_ja}) / FX: ${a.impact_fx} / 米国株: ${a.impact_us_stocks} / 米国債・金利: ${a.impact_bonds_rates} / 金: ${a.impact_gold || "記載なし"} / 日本不動産: ${a.impact_jp_realestate}`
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

  return (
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
  );
}
