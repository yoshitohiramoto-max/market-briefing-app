

import { NextResponse } from "next/server";

export async function POST() {
  try {
    const token = process.env.GITHUB_TOKEN;
    const owner = process.env.GITHUB_OWNER;
    const repo = process.env.GITHUB_REPO;
    const workflowFile = process.env.GITHUB_WORKFLOW_FILE || "daily.yml";

    if (!token || !owner || !repo) {
      return NextResponse.json(
        { error: "Vercel に GITHUB_TOKEN / GITHUB_OWNER / GITHUB_REPO が設定されていません。" },
        { status: 500 }
      );
    }

    const url = `https://github.com{owner}/${repo}/actions/workflows/${workflowFile}/dispatches`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ref: "main" }),
    });

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json(
        { error: `GitHub Actions 起動失敗 (${res.status}): ${errText}` },
        { status: 502 }
      );
    }

    return NextResponse.json({
      message: "速報バッチを起動しました！約1〜2分後に画面を再読み込みしてください。",
    });
  } catch (e: any) {
    return NextResponse.json(
      { error: "通信エラー: " + (e?.message || "不明なエラー") },
      { status: 500 }
    );
  }
}
