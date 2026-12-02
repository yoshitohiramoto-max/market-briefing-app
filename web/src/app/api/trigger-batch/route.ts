


import { NextResponse } from "next/server";

export async function POST() {
  const token = (process.env.GITHUB_TOKEN || "").trim();
  const owner = (process.env.GITHUB_OWNER || "").trim();
  const repo = (process.env.GITHUB_REPO || "").trim();
  const workflowFile = (process.env.GITHUB_WORKFLOW_FILE || "daily.yml").trim();

  if (!token || !owner || !repo) {
    return NextResponse.json(
      { error: "環境変数が不足しています。" },
      { status: 500 }
    );
  }

  // 万が一スラッシュやパスが含まれていても最後のファイル名・リポジトリ名だけを抽出
  const cleanOwner = owner.replace(/^https?:\/\/github\.com\//, "").replace(/\//g, "");
  const cleanRepo = repo.split("/").pop() || repo;
  const cleanFile = workflowFile.split("/").pop() || workflowFile;

  const url = `https://github.com{cleanOwner}/${cleanRepo}/actions/workflows/${cleanFile}/dispatches`;

  try {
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
        { error: `GitHub APIエラー (${res.status}) [${cleanOwner}/${cleanRepo}/${cleanFile}]: ${errText}` },
        { status: 502 }
      );
    }

    return NextResponse.json({
      message: "速報バッチを起動しました！約1〜2分後に画面を再読み込みしてください。",
    });
  } catch (e: any) {
    return NextResponse.json(
      { error: `通信失敗 (${e?.cause?.code || e?.message}) / 接続先: ${url}` },
      { status: 500 }
    );
  }
}



