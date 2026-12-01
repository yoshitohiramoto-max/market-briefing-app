

import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const { question, context } = await req.json();
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: "Vercel に GEMINI_API_KEY が設定されていません。" },
        { status: 500 }
      );
    }

    const prompt =
      "あなたは機関投資家向けの優秀な金融・不動産マーケットアナリストです。\n" +
      "以下の「本日のマーケット朝刊データ」を踏まえ、質問に対して日本語で分かりやすく簡潔に回答してください。\n\n" +
      "【本日のマーケット朝刊データ】\n" +
      context +
      "\n\n【ユーザーの質問】\n" +
      question;

    // エラー文で推奨されたモデル名と最新モデルを指定
    const models = ["gemini-3.5-flash-lite", "gemini-4-hydrogen"];
    let answer = "";
    let lastError = "";

    const hostParts = ["generativelanguage", "googleapis", "com"];
    const baseHost = hostParts.join(".");
    const basePath = "/v1beta/models/";

    for (const model of models) {
      const url = `https://${baseHost}${basePath}${model}:generateContent?key=${apiKey}`;

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
        }),
      });

      if (res.ok) {
        const data = await res.json();
        answer = data.candidates?.at(0)?.content?.parts?.at(0)?.text || "";
        if (answer) break;
      } else {
        const errData = await res.json().catch(() => ({}));
        lastError = errData?.error?.message || "HTTP " + res.status;
      }
    }

    if (!answer) {
      return NextResponse.json(
        { error: "Gemini 応答失敗: " + lastError },
        { status: 502 }
      );
    }

    return NextResponse.json({ answer });
  } catch (e: any) {
    return NextResponse.json(
      { error: "内部エラー: " + (e?.message || "不明なエラー") },
      { status: 500 }
    );
  }
}

