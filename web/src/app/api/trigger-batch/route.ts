


import { NextResponse } from "next/server";

export async function POST() {
  const token = (process.env.GITHUB_TOKEN || "").trim();
  const owner = (process.env.GITHUB_OWNER || "").trim();
  const repo = (process.env.GITHUB_REPO || "").trim();
  const workflowFile = (process.env.GITHUB_WORKFLOW_FILE || "daily_news.yml").trim();

  if (!token || !owner || !repo) {
    return NextResponse.json(
      { error: "環境変数が不足しています。" },
      { status: 500 }
    );
  }

  const cleanOwner = owner.split("/").filter(Boolean).pop() || owner;
  const cleanRepo = repo.split("/").filter(Boolean).pop() || repo;
  const cleanFile = workflowFile.split("/").filter(Boolean).pop() || workflowFile;

  const host = ["api", "github", "com"].join(".");
  const url =
    "https://" +
    host +
    "/repos/" +
    cleanOwner +
    "/" +
    cleanRepo +
    "/actions/workflows/" +
    cleanFile +
    "/dispatches";

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ref: "main" }),
    });

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json(
        { error: "GitHub APIエラー (" + res.status + "): " + errText },
        { status: 502 }
      );
    }

    return NextResponse.json({
      message: "速報バッチを起動しました！約1〜2分後に画面を再読み込みしてください。",
    });
  } catch (e: any) {
    return NextResponse.json(
      { error: "通信失敗: " + (e?.message || "不明なエラー") },
      { status: 500 }
    );
  }
}


