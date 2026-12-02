


import { NextResponse } from "next/server";

function getGitHubConfig() {
  const token = (process.env.GITHUB_TOKEN || "").trim();
  const owner = (process.env.GITHUB_OWNER || "").trim();
  const repo = (process.env.GITHUB_REPO || "").trim();
  const workflowFile = (process.env.GITHUB_WORKFLOW_FILE || "daily_news.yml").trim();

  const cleanOwner = owner.split("/").filter(Boolean).pop() || owner;
  const cleanRepo = repo.split("/").filter(Boolean).pop() || repo;
  const cleanFile = workflowFile.split("/").filter(Boolean).pop() || workflowFile;
  const host = ["api", "github", "com"].join(".");
  const baseUrl =
    "https://" + host + "/repos/" + cleanOwner + "/" + cleanRepo + "/actions/workflows/" + cleanFile;

  return { token, cleanOwner, cleanRepo, baseUrl };
}

export async function POST() {
  const { token, cleanOwner, cleanRepo, baseUrl } = getGitHubConfig();
  if (!token || !cleanOwner || !cleanRepo) {
    return NextResponse.json({ error: "環境変数が不足しています。" }, { status: 500 });
  }

  try {
    const res = await fetch(baseUrl + "/dispatches", {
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
      return NextResponse.json({ error: "起動失敗 (" + res.status + "): " + errText }, { status: 502 });
    }

    return NextResponse.json({ startedAt: Date.now() });
  } catch (e: any) {
    return NextResponse.json({ error: "通信失敗: " + (e?.message || "不明") }, { status: 500 });
  }
}

export async function GET() {
  const { token, baseUrl } = getGitHubConfig();
  if (!token) {
    return NextResponse.json({ error: "環境変数不足" }, { status: 500 });
  }

  try {
    const res = await fetch(baseUrl + "/runs?per_page=1", {
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      cache: "no-store",
    });

    if (!res.ok) {
      return NextResponse.json({ status: "unknown" });
    }

    const data = await res.json();
    const latestRun = data.workflow_runs?.[0];
    return NextResponse.json({
      status: latestRun?.status || "unknown",
      conclusion: latestRun?.conclusion || null,
      createdAt: latestRun?.created_at ? new Date(latestRun.created_at).getTime() : 0,
    });
  } catch {
    return NextResponse.json({ status: "unknown" });
  }
}

