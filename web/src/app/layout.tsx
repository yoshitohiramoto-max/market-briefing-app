export const metadata = {
  title: "AI マーケット朝刊ダッシュボード",
  description: "毎日の経済・不動産ニュースをAIが6アセット別に解説",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ja">
      <head>
        <script src="https://tailwindcss.com"></script>
      </head>
      <body className="bg-slate-50 text-slate-800">{children}</body>
    </html>
  );
}