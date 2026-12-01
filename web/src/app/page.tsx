

"use client";

import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import pptxgen from "pptxgenjs";
import { jsPDF } from "jspdf";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

let fontCache: string | null = null;

async function getFontBase64(): Promise<string> {
  if (fontCache) return fontCache;
  const res = await fetch("https://jsdelivr.net");
  const bytes = new Uint8Array(await res.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
  }
  fontCache = btoa(bin);
  return fontCache;
}

export default function Dashboard() {
  const [date, setDate] = useState(() => new Date().toISOString().split("T").at(0) || "");
  const [briefing, setBriefing] = useState<any>(null);
  const [articles, setArticles] = useState<any[]>([]);
  const [filter, setFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      setAnswer("");
      const { data: bData } = await supabase.from("daily_briefings").select("*").eq("target_date", date).maybeSingle();
      const { data: aData } = await supabase.from("analyzed_articles").select("*").eq("target_date", date).order("importance", { ascending: false });
      setBriefing(bData);
      setArticles(aData || []);
      setLoading(false);
    }
    loadData();
  }, [date]);

  const askGemini = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!question.trim() || asking) return;
    setAsking(true);
    setAnswer("");
    try {
      const context = [
        `全体総括: ${briefing?.market_summary || "なし"}`,
        ...articles.slice(0, 15).map((a, i) => `記事${i + 1}: ${a.title_ja} (${a.summary_ja}) / 日本不動産: ${a.impact_jp_realestate}`),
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

  const exportPPTX = () => {
    const pptx = new pptxgen();
    const s1 = pptx.addSlide();
    s1.addText(`Market & Real Estate Briefing (${date})`, { x: 0.5, y: 0.5, fontSize: 22, bold: true, color: "1E293B" });
    s1.addText(briefing?.market_summary || "", { x: 0.5, y: 1.3, w: 9, h: 3.5, fontSize: 13, color: "334155" });
    articles.forEach((art) => {
      const s = pptx.addSlide();
      s.addText(`★${art.importance} | ${art.title_ja}`, { x: 0.5, y: 0.4, w: 9, fontSize: 16, bold: true, color: "0F172A" });
      s.addText(`出典: ${art.source_name}`, { x: 0.5, y: 0.9, fontSize: 10, color: "64748B" });
      s.addText(`【要約】\n${art.summary_ja}`, { x: 0.5, y: 1.3, w: 9, h: 1.4, fontSize: 11 });
      const impacts = [
        `■ 米国株: ${art.impact_us_stocks}`,
        `■ 日本株: ${art.impact_jp_stocks}`,
        `■ FX為替: ${art.impact_fx}`,
        `■ 債券金利: ${art.impact_bonds_rates}`,
        `■ 商品: ${art.impact_commodities}`,
        `■ 国内不動産: ${art.impact_jp_realestate}`,
      ].join("\n");
      s.addText(impacts, { x: 0.5, y: 2.8, w: 9, h: 2.5, fontSize: 10, color: "1E293B" });
    });
    pptx.writeFile({ fileName: `Market_Briefing_${date}.pptx` });
  };


  const exportPDF = async () => {
    setExportingPdf(true);
    try {
      const font = await getFontBase64();
      const pdf = new jsPDF("p", "mm", "a4");
      pdf.addFileToVFS("NotoSansJP.otf", font);
      pdf.addFont("NotoSansJP.otf", "NotoSansJP", "normal");
      pdf.setFont("NotoSansJP", "normal");

      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const margin = 15;
      let y = 18;

      const write = (txt: string, size: number, lh: number, r = 30, g = 41, b = 59) => {
        pdf.setFontSize(size);
        pdf.setTextColor(r, g, b);
        for (const line of pdf.splitTextToSize(txt, pageW - margin * 2)) {
          if (y + lh > pageH - 15) {
            pdf.addPage();
            y = 18;
          }
          pdf.text(line, margin, y);
          y += lh;
        }
      };

      write(`AI Market & Real Estate Briefing (${date})`, 16, 8, 15, 23, 42);
      write("機関投資家向けメディア監視・クロスアセット解説", 9, 6, 100, 116, 139);
      y += 3;
      if (briefing?.market_summary) {
        write("【本日のマーケット全体総括】", 11, 7, 79, 70, 229);
        write(briefing.market_summary, 9.5, 5.5, 51, 65, 85);
        y += 5;
      }
      articles.forEach((art, idx) => {
        if (y + 35 > pageH - 15) { pdf.addPage(); y = 18; }
        pdf.setDrawColor(226, 232, 240);
        pdf.line(margin, y, pageW - margin, y);
        y += 5;
        write(`${idx + 1}. [重要度 ${"★".repeat(art.importance)}] ${art.title_ja}`, 11, 6.5, 15, 23, 42);
        write(`出典: ${art.source_name}`, 8.5, 5, 100, 116, 139);
        y += 1;
        write(art.summary_ja || "", 9.5, 5.5, 51, 65, 85);
        y += 2;
        [
          `・米国株: ${art.impact_us_stocks}`,
          `・日本株: ${art.impact_jp_stocks}`,
          `・FX為替: ${art.impact_fx}`,
          `・債券金利: ${art.impact_bonds_rates}`,
          `・商品: ${art.impact_commodities}`,
          `・日本不動産: ${art.impact_jp_realestate}`,
        ].forEach((imp) => write(imp, 8.5, 5, 30, 41, 59));
        y += 4;
      });
      pdf.save(`Market_Briefing_${date}.pdf`);
    } catch {
      alert("PDFの生成に失敗しました。通信環境を確認してください。");
    } finally {
      setExportingPdf(false);
    }
  };

  const tabs = [
    { id: "ALL", label: "すべて" },
    { id: "impact_us_stocks", label: "米国株" },
    { id: "impact_jp_stocks", label: "日本株" },
    { id: "impact_fx", label: "FX・為替" },
    { id: "impact_bonds_rates", label: "債券・金利" },
    { id: "impact_commodities", label: "コモディティ" },
    { id: "impact_jp_realestate", label: "日本不動産" },
  ];

  const filteredArticles = articles.filter((a) => filter === "ALL" || (a[filter] && !a[filter].includes("限定的")));

  


  return (
    <div className="min-h-screen">
      {/* 画面最上部に完全固定されるヘッダー */}
      <header className="fixed top-0 left-0 right-0 z-50 bg-white/95 backdrop-blur-md border-b shadow-sm">
        <div className="max-w-5xl mx-auto px-4 md:px-8 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl md:text-2xl font-bold text-slate-900">AI Market & Real Estate Briefing</h1>
              <p className="text-xs md:text-sm text-slate-500">機関投資家向けメディア監視・クロスアセット解説（{date}）</p>
            </div>
            <div className="flex items-center gap-2 no-print">
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="border rounded px-3 py-1.5 text-sm bg-white" />
              <button onClick={exportPPTX} disabled={!articles.length} className="bg-indigo-600 text-white px-4 py-1.5 rounded text-sm font-medium hover:bg-indigo-700 disabled:opacity-40">PPTX出力</button>
              <button onClick={exportPDF} disabled={!articles.length || exportingPdf} className="bg-slate-800 text-white px-4 py-1.5 rounded text-sm font-medium hover:bg-slate-900 disabled:opacity-40">{exportingPdf ? "生成中..." : "PDF保存"}</button>
            </div>
          </div>

          {!loading && briefing && (
            <div className="mt-3 bg-indigo-50/90 p-3 rounded-xl border border-indigo-100 no-print">
              <form onSubmit={askGemini} className="flex flex-col sm:flex-row gap-2.5 items-stretch">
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
                  placeholder="✨ Gemini アナリストにいつでも質問（例：今日の金利動向は日本の不動産市況にどう影響しますか？ / Shift+Enterで改行）"
                  className="flex-1 border border-indigo-200 rounded-lg px-4 py-2 text-base bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y min-h-[58px]"
                />
                <button
                  type="submit"
                  disabled={!question.trim() || asking}
                  className="bg-indigo-600 text-white px-6 py-2 rounded-lg text-base font-medium hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap sm:self-stretch flex items-center justify-center"
                >
                  {asking ? "分析中..." : "質問する"}
                </button>
              </form>

              {answer && (
                <div className="mt-2.5 bg-white p-4 rounded-lg border border-indigo-100 text-sm text-slate-700 leading-relaxed whitespace-pre-line relative max-h-56 overflow-y-auto shadow-inner">
                  <button
                    type="button"
                    onClick={() => setAnswer("")}
                    className="sticky top-0 float-right ml-2 text-xs text-slate-400 hover:text-slate-700 bg-slate-100 px-2 py-1 rounded"
                  >
                    ✕ 閉じる
                  </button>
                  {answer}
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {/* ヘッダーの高さ分だけ上部余白（pt-64 md:pt-52）を確保 */}
      <main className="max-w-5xl mx-auto px-4 md:px-8 pt-64 md:pt-52 pb-12">
        {loading ? (
          <p className="text-center py-12 text-slate-500">データを読み込み中...</p>
        ) : !briefing ? (
          <p className="text-center py-12 text-slate-500">この日付のレポートはまだありません。</p>
        ) : (
          <>
            <section className="bg-white p-6 rounded-xl shadow-sm border mb-6">
              <h2 className="text-sm font-bold text-indigo-600 uppercase tracking-wider mb-2">本日のマーケット全体総括</h2>
              <p className="text-slate-700 leading-relaxed whitespace-pre-line">{briefing.market_summary}</p>
            </section>

            <div className="flex flex-wrap gap-2 mb-6 no-print">
              {tabs.map((t) => (
                <button key={t.id} onClick={() => setFilter(t.id)} className={`px-3 py-1.5 rounded-full text-sm font-medium transition ${filter === t.id ? "bg-slate-900 text-white" : "bg-white border text-slate-600 hover:bg-slate-100"}`}>{t.label}</button>
              ))}
            </div>

            <div className="space-y-4">
              {filteredArticles.map((art) => (
                <article key={art.id} className="bg-white p-6 rounded-xl shadow-sm border">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded bg-amber-100 text-amber-800">重要度 {"★".repeat(art.importance)}</span>
                    <span className="text-xs text-slate-400">{art.source_name}</span>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 mb-2">
                    <a href={art.article_url} target="_blank" rel="noopener noreferrer" className="hover:text-indigo-600 underline decoration-slate-300">{art.title_ja}</a>
                  </h3>
                  <p className="text-sm text-slate-600 mb-4 leading-relaxed">{art.summary_ja}</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs bg-slate-50 p-4 rounded-lg">
                    <div><span className="font-bold text-slate-800">🇺🇸 米国株：</span>{art.impact_us_stocks}</div>
                    <div><span className="font-bold text-slate-800">🇯🇵 日本株：</span>{art.impact_jp_stocks}</div>
                    <div><span className="font-bold text-slate-800">💱 FX為替：</span>{art.impact_fx}</div>
                    <div><span className="font-bold text-slate-800">📈 債券金利：</span>{art.impact_bonds_rates}</div>
                    <div><span className="font-bold text-slate-800">🛢️ 商品：</span>{art.impact_commodities}</div>
                    <div><span className="font-bold text-indigo-700">🏢 日本不動産：</span>{art.impact_jp_realestate}</div>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  );
}

