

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
  const fontUrl =
    "https://" +
    "cdn.jsdelivr.net/gh/googlefonts/noto-cjk@main/Sans/OTF/Japanese/NotoSansCJKjp-Regular.otf";
  const res = await fetch(fontUrl);
  const bytes = new Uint8Array(await res.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
  }
  fontCache = btoa(bin);
  return fontCache;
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
  const [exportingPdf, setExportingPdf] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [asking, setAsking] = useState(false);
  const [showOriginalMap, setShowOriginalMap] = useState<Record<string, boolean>>({});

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





  const exportPPTX = () => {
    const pptx = new pptxgen();
    const s1 = pptx.addSlide();
    s1.addText(`Market & Real Estate Briefing (${date})`, { x: 0.5, y: 0.5, fontSize: 22, bold: true, color: "1E293B" });
    s1.addText(briefing?.market_summary || "", { x: 0.5, y: 1.3, w: 9, h: 3.5, fontSize: 13, color: "334155" });
    articles.forEach((art) => {
      const s = pptx.addSlide();
      s.addText(`★${art.importance} | ${art.title_ja}`, { x: 0.5, y: 0.4, w: 9, fontSize: 16, bold: true, color: "0F172A" });
      s.addText(`出典: ${art.source_name}`, { x: 0.5, y: 0.9, fontSize: 10, color: "64748B" });
      s.addText(`【要約】\n${art.summary_ja}`, { x: 0.5, y: 1.3, w: 9, h: 1.3, fontSize: 11 });
      const impacts = [
        `■ 米国株: ${art.impact_us_stocks}`,
        `■ 債券金利: ${art.impact_bonds_rates}`,
        `■ ゴールド(金): ${art.impact_gold || "直接的影響は限定的"}`,
        `■ FX為替: ${art.impact_fx}`,
        `■ 日本株: ${art.impact_jp_stocks}`,
        `■ 商品(他): ${art.impact_commodities}`,
        `■ 国内不動産: ${art.impact_jp_realestate}`,
      ].join("\n");
      s.addText(impacts, { x: 0.5, y: 2.7, w: 9, h: 2.7, fontSize: 10, color: "1E293B" });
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
          `・債券金利: ${art.impact_bonds_rates}`,
          `・ゴールド(金): ${art.impact_gold || "直接的影響は限定的"}`,
          `・FX為替: ${art.impact_fx}`,
          `・日本株: ${art.impact_jp_stocks}`,
          `・商品(他): ${art.impact_commodities}`,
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
    { id: "impact_us_stocks", label: "🇺🇸 米国株" },
    { id: "impact_bonds_rates", label: "📈 米国債・金利" },
    { id: "impact_gold", label: "🥇 ゴールド" },
    { id: "impact_fx", label: "💱 FX・為替" },
    { id: "impact_jp_stocks", label: "🇯🇵 日本株" },
    { id: "impact_commodities", label: "🛢️ コモディティ" },
    { id: "impact_jp_realestate", label: "🏢 日本不動産" },
  ];

  const filteredArticles = articles.filter((a) => filter === "ALL" || (a[filter] && !a[filter].includes("限定的")));







  return (
    <div style={{ minHeight: "100vh", backgroundColor: "#f8fafc", color: "#0f172a" }}>
      {/* 【画面最上部に完全固定】Gemini 検索・質問バー */}
      <div
        className="no-print"
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 9999,
          backgroundColor: "rgba(255, 255, 255, 0.98)",
          borderBottom: "1px solid #cbd5e1",
          boxShadow: "0 2px 10px rgba(0, 0, 0, 0.08)",
          padding: "10px 12px",
        }}
      >
        <div style={{ maxWidth: "1024px", margin: "0 auto" }}>
          <form
            onSubmit={askGemini}
            style={{
              display: "flex",
              gap: "8px",
              alignItems: "stretch",
            }}
          >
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
              style={{
                flex: 1,
                minHeight: "54px",
                padding: "8px 12px",
                fontSize: "15px",
                lineHeight: "1.4",
                border: "2px solid #818cf8",
                borderRadius: "8px",
                backgroundColor: "#ffffff",
                color: "#0f172a",
                resize: "none",
                outline: "none",
              }}
            />
            <button
              type="submit"
              disabled={!question.trim() || asking || !briefing}
              style={{
                backgroundColor: !question.trim() || asking || !briefing ? "#94a3b8" : "#4f46e5",
                color: "#ffffff",
                border: "none",
                borderRadius: "8px",
                padding: "0 16px",
                fontSize: "14px",
                fontWeight: "bold",
                cursor: !question.trim() || asking || !briefing ? "not-allowed" : "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {asking ? "分析中..." : "質問する"}
            </button>
          </form>

          {answer && (
            <div
              style={{
                marginTop: "8px",
                backgroundColor: "#eef2ff",
                borderRadius: "8px",
                border: "1px solid #c7d2fe",
                overflow: "hidden",
                boxShadow: "0 4px 12px rgba(0, 0, 0, 0.08)",
              }}
            >
              <div
                style={{
                  padding: "12px 14px",
                  fontSize: "15px",
                  color: "#1e293b",
                  lineHeight: "1.65",
                  whiteSpace: "pre-line",
                  maxHeight: "42vh",
                  overflowY: "auto",
                  overscrollBehavior: "contain",
                  WebkitOverflowScrolling: "touch",
                }}
              >
                {answer}
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-start",
                  alignItems: "center",
                  padding: "6px 10px",
                  backgroundColor: "#e0e7ff",
                  borderTop: "1px solid #c7d2fe",
                }}
              >
                <button
                  type="button"
                  onClick={() => setAnswer("")}
                  style={{
                    fontSize: "13px",
                    fontWeight: "bold",
                    color: "#3730a3",
                    backgroundColor: "#ffffff",
                    border: "1px solid #a5b4fc",
                    padding: "4px 12px",
                    borderRadius: "6px",
                    cursor: "pointer",
                  }}
                >
                  ✕ 閉じる
                </button>
              </div>
            </div>
          )}
        </div>
      </div>






      <main style={{ maxWidth: "1024px", margin: "0 auto", padding: "86px 16px 60px" }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "8px",
            marginBottom: "16px",
            paddingBottom: "10px",
            borderBottom: "1px solid #e2e8f0",
          }}
        >
          <div>
            <h1
              style={{
                fontSize: "13px",
                fontWeight: "bold",
                color: "#334155",
                margin: 0,
                lineHeight: "1.3",
              }}
            >
              AI Market & Real Estate Briefing
            </h1>
            <p style={{ fontSize: "11px", color: "#64748b", margin: "2px 0 0 0" }}>
              機関投資家向けメディア監視・クロスアセット解説（{date}）
            </p>
          </div>

          <div className="no-print" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              style={{
                border: "1px solid #cbd5e1",
                borderRadius: "6px",
                padding: "4px 8px",
                fontSize: "12px",
                backgroundColor: "#ffffff",
              }}
            />
            <button
              onClick={exportPPTX}
              disabled={!articles.length}
              style={{
                backgroundColor: !articles.length ? "#94a3b8" : "#4f46e5",
                color: "#ffffff",
                border: "none",
                borderRadius: "6px",
                padding: "5px 10px",
                fontSize: "12px",
                fontWeight: "600",
              }}
            >
              PPTX
            </button>
            <button
              onClick={exportPDF}
              disabled={!articles.length || exportingPdf}
              style={{
                backgroundColor: !articles.length || exportingPdf ? "#94a3b8" : "#1e293b",
                color: "#ffffff",
                border: "none",
                borderRadius: "6px",
                padding: "5px 10px",
                fontSize: "12px",
                fontWeight: "600",
              }}
            >
              {exportingPdf ? "生成中..." : "PDF"}
            </button>
          </div>
        </div>

        {loading ? (
          <p style={{ textAlign: "center", padding: "48px 0", fontSize: "16px", color: "#64748b" }}>データを読み込み中...</p>
        ) : !briefing ? (
          <p style={{ textAlign: "center", padding: "48px 0", fontSize: "16px", color: "#64748b" }}>この日付のレポートはまだありません。</p>
        ) : (
          <>
            <section
              style={{
                backgroundColor: "#ffffff",
                padding: "20px",
                borderRadius: "12px",
                border: "1px solid #e2e8f0",
                marginBottom: "20px",
                boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
              }}
            >
              <h2
                style={{
                  fontSize: "14px",
                  fontWeight: "bold",
                  color: "#4f46e5",
                  margin: "0 0 10px 0",
                }}
              >
                本日のマーケット全体総括
              </h2>
              <p
                style={{
                  fontSize: "16px",
                  color: "#1e293b",
                  lineHeight: "1.75",
                  whiteSpace: "pre-line",
                  margin: 0,
                }}
              >
                {briefing.market_summary}
              </p>
            </section>

            <div
              className="no-print"
              style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "18px" }}
            >
              {tabs.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setFilter(t.id)}
                  style={{
                    padding: "7px 14px",
                    borderRadius: "9999px",
                    fontSize: "14px",
                    fontWeight: "600",
                    border: filter === t.id ? "none" : "1px solid #cbd5e1",
                    backgroundColor: filter === t.id ? "#0f172a" : "#ffffff",
                    color: filter === t.id ? "#ffffff" : "#475569",
                    cursor: "pointer",
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>







            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              {filteredArticles.map((art) => {
                const isOriginal = !!showOriginalMap[art.id];
                const hasRssSummary = !!(art.rss_summary_ja || art.rss_summary_original);

                return (
                  <article
                    key={art.id}
                    style={{
                      backgroundColor: "#ffffff",
                      padding: "20px",
                      borderRadius: "12px",
                      border: "1px solid #e2e8f0",
                      boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "8px",
                        marginBottom: "10px",
                      }}
                    >
                      <span
                        style={{
                          fontSize: "13px",
                          fontWeight: "bold",
                          padding: "3px 10px",
                          borderRadius: "4px",
                          backgroundColor: "#fef3c7",
                          color: "#92400e",
                        }}
                      >
                        重要度 {"★".repeat(art.importance)}
                      </span>
                      <span style={{ fontSize: "13px", color: "#64748b" }}>{art.source_name}</span>
                    </div>

                    <h3 style={{ fontSize: "18px", fontWeight: "bold", margin: "0 0 10px 0", lineHeight: "1.45" }}>
                      <a
                        href={art.article_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: "#0f172a", textDecoration: "underline", textDecorationColor: "#cbd5e1" }}
                      >
                        {art.title_ja}
                      </a>
                    </h3>

                    <p style={{ fontSize: "15px", color: "#334155", margin: "0 0 12px 0", lineHeight: "1.65" }}>
                      {art.summary_ja}
                    </p>

                    {hasRssSummary && (
                      <div
                        style={{
                          marginBottom: "14px",
                          padding: "10px 12px",
                          backgroundColor: "#f1f5f9",
                          borderRadius: "8px",
                          border: "1px solid #e2e8f0",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            marginBottom: "6px",
                          }}
                        >
                          <span style={{ fontSize: "12px", fontWeight: "bold", color: "#475569" }}>
                            📰 RSS冒頭あらすじ（{isOriginal ? "原文" : "日本語訳"}）
                          </span>
                          <button
                            type="button"
                            className="no-print"
                            onClick={() => toggleOriginal(art.id)}
                            style={{
                              fontSize: "11px",
                              fontWeight: "bold",
                              color: "#4f46e5",
                              backgroundColor: "#ffffff",
                              border: "1px solid #c7d2fe",
                              borderRadius: "4px",
                              padding: "2px 8px",
                              cursor: "pointer",
                            }}
                          >
                            {isOriginal ? "日本語訳に切替" : "原文を表示"}
                          </button>
                        </div>
                        <p style={{ fontSize: "13px", color: "#334155", margin: 0, lineHeight: "1.55" }}>
                          {isOriginal
                            ? art.rss_summary_original || art.rss_summary_ja
                            : art.rss_summary_ja || art.rss_summary_original}
                        </p>
                      </div>
                    )}

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                        gap: "10px",
                        fontSize: "14px",
                        backgroundColor: "#f8fafc",
                        padding: "14px",
                        borderRadius: "8px",
                        lineHeight: "1.6",
                      }}
                    >
                      <div><strong>🇺🇸 米国株：</strong>{art.impact_us_stocks}</div>
                      <div><strong>📈 債券金利：</strong>{art.impact_bonds_rates}</div>
                      <div style={{ color: "#b45309" }}><strong>🥇 ゴールド：</strong>{art.impact_gold || "直接的影響は限定的"}</div>
                      <div><strong>💱 FX為替：</strong>{art.impact_fx}</div>
                      <div><strong>🇯🇵 日本株：</strong>{art.impact_jp_stocks}</div>
                      <div><strong>🛢️ 商品(他)：</strong>{art.impact_commodities}</div>
                      <div style={{ color: "#4338ca" }}><strong>🏢 日本不動産：</strong>{art.impact_jp_realestate}</div>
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









