

"use client";

import { useState } from "react";
import { SupabaseClient } from "@supabase/supabase-js";

export default function RebalanceTab({
  allocation,
  supabase,
  onUpdated,
}: {
  allocation: any;
  supabase: SupabaseClient;
  onUpdated: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    ubs_core_jpy: allocation?.ubs_core_jpy ?? 40000,
    liquid_cash_jpy: allocation?.liquid_cash_jpy ?? 5000,
    time_deposit_jpy: allocation?.time_deposit_jpy ?? 5000,
    jp_stocks_target_jpy: allocation?.jp_stocks_target_jpy ?? 8000,
    lombard_loan_jpy: allocation?.lombard_loan_jpy ?? 0,
    real_estate_jpy: allocation?.real_estate_jpy ?? 0,
  });

  const handleSave = async () => {
    if (!allocation?.id) return;
    setSaving(true);
    await supabase
      .from("asset_allocation")
      .update({
        ubs_core_jpy: Number(form.ubs_core_jpy),
        liquid_cash_jpy: Number(form.liquid_cash_jpy),
        time_deposit_jpy: Number(form.time_deposit_jpy),
        jp_stocks_target_jpy: Number(form.jp_stocks_target_jpy),
        lombard_loan_jpy: Number(form.lombard_loan_jpy),
        real_estate_jpy: Number(form.real_estate_jpy),
      })
      .eq("id", allocation.id);
    setSaving(false);
    setEditing(false);
    onUpdated();
  };

  if (!allocation) {
    return <div className="p-4 text-sm text-gray-500">資産データを読み込み中...</div>;
  }

  const totalNet =
    Number(allocation.ubs_core_jpy || 0) +
    Number(allocation.liquid_cash_jpy || 0) +
    Number(allocation.time_deposit_jpy || 0) +
    Number(allocation.jp_stocks_target_jpy || 0) +
    Number(allocation.real_estate_jpy || 0) -
    Number(allocation.lombard_loan_jpy || 0);

  return (
    <div className="space-y-4">
      {/* 1. 最上部：市場の大きなトレンドを捉える大局マクロ分析＆リバランス推奨 */}
      <div className="rounded-xl border-2 border-indigo-400 bg-gradient-to-br from-indigo-950 via-slate-900 to-indigo-900 p-5 text-white shadow-md">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-indigo-500 px-2.5 py-1 text-xs font-bold text-white">
            🌐 大局・中期マクロトレンド分析（構造トレンド視点）
          </span>
          <span className="text-[11px] text-indigo-200">
            日次の短期ノイズを除いたポートフォリオ戦略
          </span>
        </div>

        <div className="space-y-3.5">
          <div className="rounded-lg bg-white/10 p-3.5 border border-white/15">
            <h3 className="mb-1 text-xs font-bold text-indigo-200">
              📊 現在の市場大局トレンド（金融政策・金利・為替の構造）
            </h3>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-100">
              {allocation.macro_trend_long ||
                "次回バッチ実行後、直近の市場動向を踏まえた大局トレンド分析がここに表示されます。"}
            </p>
          </div>

          <div className="rounded-lg bg-amber-500/15 p-3.5 border border-amber-400/40">
            <h3 className="mb-1 text-xs font-bold text-amber-300">
              🧭 大局トレンドに基づく推奨リバランス戦略
            </h3>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-amber-50">
              {allocation.rebalance_advice_long ||
                "次回バッチ実行後、大局トレンドに基づく資産配分リバランス案がここに表示されます。"}
            </p>
          </div>
        </div>
      </div>

      {/* 2. 日次ニュースに基づく短期マクロ判定＆優先セクターカード */}
      <div className="bg-gradient-to-br from-slate-900 to-slate-800 text-white rounded-xl p-4 shadow">
        <div className="mb-2.5 space-y-1.5">
          <div>
            <span className="inline-block text-xs font-bold bg-amber-500 text-slate-950 px-2.5 py-0.5 rounded">
              📰 本日の日次マクロ判定＆アクション
            </span>
          </div>
          <p className="text-sm font-semibold leading-relaxed text-amber-200">
            判定: {allocation.macro_regime || "朝刊バッチ実行後に自動更新"}
          </p>
        </div>

        <p className="text-sm leading-relaxed text-slate-100 whitespace-pre-wrap">
          {allocation.rebalance_advice ||
            "毎朝6:30のニュース分析後に、本日のニュースを踏まえた短期的なリバランス提案がここに表示されます。"}
        </p>

        {Array.isArray(allocation.jp_priority_sectors) && allocation.jp_priority_sectors.length > 0 && (
          <div className="mt-3 pt-3 border-t border-slate-700 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-slate-200 mr-1">🇯🇵 本日の優先セクター:</span>
              {allocation.jp_priority_sectors.map((sec: string) => (
                <span key={sec} className="text-sm font-semibold bg-emerald-600/90 text-white px-2.5 py-0.5 rounded-full">
                  {sec}
                </span>
              ))}
            </div>
            {allocation.jp_priority_sectors_reason && (
              <p className="text-sm leading-relaxed text-slate-100 bg-slate-800/80 rounded-lg p-3 border border-slate-700">
                {allocation.jp_priority_sectors_reason}
              </p>
            )}
          </div>
        )}
      </div>

      {/* 3. 資産配分サマリー（万円単位） */}
      <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-200">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-base font-bold text-gray-900">全体ポートフォリオ構成（単位：万円）</h2>
            <p className="text-xs text-gray-500">純資産合計: 約 {totalNet.toLocaleString()} 万円</p>
          </div>
          <button
            onClick={() => setEditing(!editing)}
            className="text-xs px-3 py-1.5 rounded-lg border border-gray-300 font-medium text-gray-700 hover:bg-gray-50"
          >
            {editing ? "キャンセル" : "金額を編集"}
          </button>
        </div>

        {editing ? (
          <div className="space-y-3 text-sm">
            {[
              { key: "ubs_core_jpy", label: "UBS運用枠（担保コア）" },
              { key: "liquid_cash_jpy", label: "流動性資金（普通預金等）" },
              { key: "time_deposit_jpy", label: "短期定期預金（待機資金）" },
              { key: "jp_stocks_target_jpy", label: "日本株運用枠（目標8,000万）" },
              { key: "real_estate_jpy", label: "一棟不動産評価額" },
              { key: "lombard_loan_jpy", label: "ロンバードローン借入額（上限2億）" },
            ].map((item) => (
              <div key={item.key} className="flex items-center justify-between gap-2">
                <label className="text-gray-700 text-xs">{item.label}</label>
                <input
                  type="number"
                  value={(form as any)[item.key]}
                  onChange={(e) => setForm({ ...form, [item.key]: e.target.value })}
                  className="w-32 border border-gray-300 rounded px-2 py-1 text-right text-sm"
                />
              </div>
            ))}
            <button
              onClick={handleSave}
              disabled={saving}
              className="w-full bg-blue-600 text-white py-2 rounded-lg font-bold text-sm hover:bg-blue-700"
            >
              {saving ? "保存中..." : "資産残高を保存する"}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 text-sm">
            <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
              <div className="text-xs text-gray-500">🏦 UBS運用枠</div>
              <div className="font-bold text-gray-900">{Number(allocation.ubs_core_jpy).toLocaleString()} 万円</div>
            </div>
            <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
              <div className="text-xs text-gray-500">🇯🇵 日本株運用枠</div>
              <div className="font-bold text-gray-900">{Number(allocation.jp_stocks_target_jpy).toLocaleString()} 万円</div>
            </div>
            <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
              <div className="text-xs text-gray-500">💴 流動性資金</div>
              <div className="font-bold text-gray-900">{Number(allocation.liquid_cash_jpy).toLocaleString()} 万円</div>
            </div>
            <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200">
              <div className="text-xs text-gray-500">⏳ 短期定期（待機）</div>
              <div className="font-bold text-gray-900">{Number(allocation.time_deposit_jpy).toLocaleString()} 万円</div>
            </div>
            <div className="p-2.5 bg-amber-50/70 rounded-lg border border-amber-200">
              <div className="text-xs text-amber-800">🏢 不動産評価額</div>
              <div className="font-bold text-gray-900">{Number(allocation.real_estate_jpy).toLocaleString()} 万円</div>
            </div>
            <div className="p-2.5 bg-rose-50/70 rounded-lg border border-rose-200">
              <div className="text-xs text-rose-800">💳 ロンバード借入</div>
              <div className="font-bold text-rose-700">-{Number(allocation.lombard_loan_jpy).toLocaleString()} 万円</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
