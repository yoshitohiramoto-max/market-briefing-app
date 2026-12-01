
"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import pptxgen from "pptxgenjs";
import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

export default function Dashboard() {
  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [briefing, setBriefing] = useState<any>(null);
  const [articles, setArticles] = useState<any[]>([]);
  const [filter, setFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [exportingPdf, setExportingPdf] = useState(false);
  const reportRef = useRef<HTMLElement>(null);

  useEffect(() => {
    async function loadData() {
      setLoading(true);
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

  const exportPPTX = () => {
    const pptx = new pptxgen();
    const slide1 = pptx.addSlide();
    slide1.addText(`Market & Real Estate Briefing (${date})`, { x: 0.5, y: 0.5, fontSize: 22, bold: true, color: "1E293B" });
    slide1.addText(briefing?.market_summary || "", { x: 0.5, y: 1.3, w: 9, h: 3.5, fontSize: 13, color: "334155" });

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
    if (!reportRef.current) return;
    setExportingPdf(true);
    try {
      const canvas = await html2canvas(reportRef.current, {
        scale: 2,
        useCORS: true,
        backgroundColor: "#f8fafc",
        ignoreElements: (el) => el.classList.contains("no-print"),
      });

      const imgData = canvas.toDataURL("image/png");
      const pdf = new jsPDF("p", "mm", "a4");
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const imgWidth = pageWidth;
      const imgHeight = (canvas.height * imgWidth) / canvas.width;

      let heightLeft = imgHeight;
      let position = 0;

      pdf.addImage(imgData, "PNG", 0, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;

      while (heightLeft > 0) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, "PNG", 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;
      }

      pdf.save(`Market_Briefing_${date}.pdf`);
    } catch (e) {
      console.error("PDF export error:", e);
      alert("PDFの生成に失敗しました。もう一度お試しください。");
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

  const filteredArticles = articles.filter((a) => {
    if (filter === "ALL") return true;
    const val = a[filter] || "";
    return val && !val.includes("限定的");
  });

  return (
    <main ref={reportRef} className="max-w-5xl mx-auto p-4 md:p-8">
      <header className="flex flex-wrap items-center justify-between gap-4 mb-6 pb-4 border-b">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">AI Market & Real Estate Briefing</h1>
          <p className="text-sm text-slate-500">機関投資家向けメディア監視・クロスアセット解説（{date}）</p>
        </div>
        <div className="flex items-center gap-2 no-print">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="border rounded px-3 py-1.5 text-sm bg-white"
          />
          <button
            onClick={exportPPTX}
            disabled={!articles.length}
            className="bg-indigo-600 text-white px-4 py-1.5 rounded text-sm font-medium hover:bg-indigo-700 disabled:opacity-40"
          >
            PPTX出力
          </button>
          <button
            onClick={exportPDF}
            disabled={!articles.length || exportingPdf}
            className="bg-slate-800 text-white px-4 py-1.5 rounded text-sm font-medium hover:bg-slate-900 disabled:opacity-40"
          >
            {exportingPdf ? "生成中..." : "PDF保存"}
          </button>
        </div>
      </header>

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
              <button
                key={t.id}
                onClick={() => setFilter(t.id)}
                className={`px-3 py-1.5 rounded-full text-sm font-medium transition ${
                  filter === t.id ? "bg-slate-900 text-white" : "bg-white border text-slate-600 hover:bg-slate-100"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="space-y-4">
            {filteredArticles.map((art) => (
              <article key={art.id} className="bg-white p-6 rounded-xl shadow-sm border">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-semibold px-2.5 py-0.5 rounded bg-amber-100 text-amber-800">
                    重要度 {"★".repeat(art.importance)}
                  </span>
                  <span className="text-xs text-slate-400">{art.source_name}</span>
                </div>
                <h3 className="text-lg font-bold text-slate-900 mb-2">
                  <a href={art.article_url} target="_blank" rel="noopener noreferrer" className="hover:text-indigo-600 underline decoration-slate-300">
                    {art.title_ja}
                  </a>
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
  );
}

