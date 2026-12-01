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

    const prompt = `あなたは機関投資家向けの優秀な金融・不動産マーケットアナリストです。
以下の「本日のマーケット朝刊データ」を前提知識として踏まえ、ユーザーからの質問に対して日本語で分かりやすく、専門的かつ簡潔に回答してください。

【本日のマーケット朝刊データ】
${context}

【ユーザーの質問】
${question}`;

    const models = ["gemini-3.1-flash-lite", "gemini-2.5-flash"];
    let answer = "";

    for (const model of models) {
      const res = await fetch(
        `https://googleapis.com{model}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
          }),
        }
      );

      if (res.ok) {
        const data = await res.json();
        answer = data.candidates?.at(0)?.content?.parts?.at(0)?.text || "";
        if (answer) break;
      }
    }

    if (!answer) {
      return NextResponse.json(
        { error: "Gemini からの応答取得に失敗しました。少し時間をおいて再度お試しください。" },
        { status: 502 }
      );
    }

    return NextResponse.json({ answer });
  } catch {
    return NextResponse.json(
      { error: "通信エラーが発生しました。" },
      { status: 500 }
    );
  }
}
