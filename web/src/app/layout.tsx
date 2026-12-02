

import "./globals.css";

export const metadata = {
  title: "AI マーケット朝刊ダッシュボード",
  description: "毎日の経済・不動産ニュースをAIがアセット別に解説",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ja">
      <body className="bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
