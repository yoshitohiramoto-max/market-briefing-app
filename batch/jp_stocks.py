

import os
import datetime
import pandas as pd
import yfinance as yf
from supabase import create_client

# 監視対象の東証プライム優良・大型・高配当銘柄ユニバース
WATCHLIST = [
    # 銀行・金融・リース
    "8306.T", "8316.T", "8411.T", "8766.T", "8725.T", "8630.T", "8591.T", "8593.T", "8473.T",
    # 総合商社
    "8058.T", "8031.T", "8001.T", "8002.T", "8053.T", "8015.T", "2768.T",
    # 通信・IT・インフラ
    "9432.T", "9433.T", "9434.T", "9501.T", "9502.T", "9503.T", "9531.T", "9532.T", "9020.T", "9022.T",
    # 自動車・機械・電機
    "7203.T", "7267.T", "7269.T", "6501.T", "6503.T", "6758.T", "6861.T", "6301.T", "6367.T", "7011.T", "7012.T",
    # 化学・素材・鉄鋼
    "4063.T", "4188.T", "4502.T", "4503.T", "4568.T", "5401.T", "5411.T", "5108.T", "2914.T",
    # 小売・食品・不動産・建設
    "3382.T", "9983.T", "8801.T", "8802.T", "1925.T", "1928.T", "1801.T", "1802.T", "2502.T", "2802.T",
]

def calc_rsi(series: pd.Series, period: int = 14) -> float:
    delta = series.diff()
    gain = delta.clip(lower=0).ewm(alpha=1/period, min_periods=period).mean()
    loss = (-delta.clip(upper=0)).ewm(alpha=1/period, min_periods=period).mean()
    rs = gain / loss
    rsi = 100 - (100 / (1 + rs))
    return float(rsi.iloc[-1])

def run_screening_and_portfolio_check():
    jst = datetime.timezone(datetime.timedelta(hours=9))
    now_jst = datetime.datetime.now(jst)
    today_str = now_jst.strftime("%Y-%m-%d")

    sb = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_KEY"])

    # 1. 朝刊マクロ分析の「優先セクター」を取得
    alloc_res = sb.table("asset_allocation").select("jp_priority_sectors").limit(1).execute()
    priority_sectors = alloc_res.data[0].get("jp_priority_sectors", []) if alloc_res.data else []
    if not priority_sectors:
        priority_sectors = []

    # 2. 現在の保有ポートフォリオを取得
    port_res = sb.table("jp_portfolio").select("*").execute()
    portfolio = port_res.data or []

    # A枠のセクター別評価額集計（1業種上限20%チェック用）
    bucket_a_total = sum(p["shares"] * (p.get("current_price") or p["avg_buy_price"]) for p in portfolio if p["bucket"] == "A")
    sector_a_values = {}
    for p in portfolio:
        if p["bucket"] == "A":
            sec = p.get("sector") or "Unknown"
            val = p["shares"] * (p.get("current_price") or p["avg_buy_price"])
            sector_a_values[sec] = sector_a_values.get(sec, 0) + val

    # 3. 監視銘柄の株価一括ダウンロード（過去6ヶ月分）
    print("日本株データを取得中...")
    hist_data = yf.download(WATCHLIST, period="6mo", group_by="ticker", progress=False)

    picks = []
    for ticker in WATCHLIST:
        try:
            df = hist_data[ticker].dropna()
            if len(df) < 75:
                continue

            close = df["Close"]
            volume = df["Volume"]
            curr_price = float(close.iloc[-1])
            prev_price = float(close.iloc[-2])
            price_3d_ago = float(close.iloc[-4])

            change_1d_pct = ((curr_price - prev_price) / prev_price) * 100
            change_3d_pct = ((curr_price - price_3d_ago) / price_3d_ago) * 100
            rsi_14 = calc_rsi(close, 14)

            ma25 = float(close.rolling(25).mean().iloc[-1])
            ma75 = float(close.rolling(75).mean().iloc[-1])
            vol_avg20 = float(volume.rolling(20).mean().iloc[-1])
            curr_vol = float(volume.iloc[-1])

            info = yf.Ticker(ticker).info
            name = info.get("longName") or info.get("shortName") or ticker
            sector = info.get("sector") or "その他"
            raw_div = info.get("dividendYield") or 0
            div_yield = raw_div * 100 if raw_div < 0.3 else raw_div
            rev_growth = (info.get("revenueGrowth") or 0) * 100
            earn_growth = (info.get("earningsGrowth") or 0) * 100

            is_priority = any(ps in sector for ps in priority_sectors)

            # --- 【A枠：長期高配当・優待コア枠】 ---
            sec_ratio = (sector_a_values.get(sector, 0) / bucket_a_total) if bucket_a_total > 0 else 0
            if div_yield >= 3.8:
                is_over_limit = sec_ratio >= 0.20
                reasons = [f"配当利回り {div_yield:.2f}%"]
                if is_over_limit:
                    reasons.insert(0, f"【⚠️業種比率 {sec_ratio*100:.0f}%：上限20%超え注意】")
                elif sec_ratio < 0.10:
                    reasons.append("ポートフォリオ内低比率セクター")
                if change_1d_pct <= -2.5:
                    reasons.append(f"本日急落({change_1d_pct:.1f}%)の押し目")

                picks.append({
                    "target_date": today_str,
                    "bucket": "A",
                    "ticker": ticker,
                    "company_name": f"⚠️ {name}" if is_over_limit else name,
                    "sector": sector,
                    "close_price": round(curr_price, 1),
                    "dividend_yield": round(div_yield, 2),
                    "rsi_14": round(rsi_14, 1),
                    "change_3d_pct": round(change_3d_pct, 2),
                    "reason": " / ".join(reasons),
                    "is_priority_sector": False if is_over_limit else is_priority,
                })


            # --- 【B枠：決算・イベント中期枠】 ---
            # パターン1: 過去6ヶ月レンジ相場からの出来高急増ブレイク
            high_6m = float(close.iloc[:-1].max())
            low_6m = float(close.iloc[:-1].min())
            range_pct = ((high_6m - low_6m) / low_6m) * 100
            if range_pct <= 18.0 and curr_price >= high_6m * 0.99 and curr_vol >= vol_avg20 * 1.8:
                picks.append({
                    "target_date": today_str,
                    "bucket": "B",
                    "ticker": ticker,
                    "company_name": name,
                    "sector": sector,
                    "close_price": round(curr_price, 1),
                    "dividend_yield": round(div_yield, 2),
                    "rsi_14": round(rsi_14, 1),
                    "change_3d_pct": round(change_3d_pct, 2),
                    "reason": f"長期レンジ(幅{range_pct:.1f}%)からの出来高急増ブレイク(平均比{curr_vol/vol_avg20:.1f}倍)",
                    "is_priority_sector": is_priority,
                })
            # パターン2: 増収増益基調なのに直近3日で-7%以上過剰売り＆25日/75日線付近
            elif (rev_growth > 5 or earn_growth > 10) and change_3d_pct <= -7.0 and (curr_price <= ma25 * 1.02 or curr_price <= ma75 * 1.02):
                picks.append({
                    "target_date": today_str,
                    "bucket": "B",
                    "ticker": ticker,
                    "company_name": name,
                    "sector": sector,
                    "close_price": round(curr_price, 1),
                    "dividend_yield": round(div_yield, 2),
                    "rsi_14": round(rsi_14, 1),
                    "change_3d_pct": round(change_3d_pct, 2),
                    "reason": f"好業績(利益成長{earn_growth:.0f}%)の過剰売り(3日{change_3d_pct:.1f}%)・移動平均線タッチ",
                    "is_priority_sector": is_priority,
                })

            # --- 【C枠：短期リバウンド枠】 ---
            # 条件: RSI(14) <= 25 かつ 3日続落(合計-8%以下)
            if rsi_14 <= 25.0 and change_3d_pct <= -8.0:
                picks.append({
                    "target_date": today_str,
                    "bucket": "C",
                    "ticker": ticker,
                    "company_name": name,
                    "sector": sector,
                    "close_price": round(curr_price, 1),
                    "dividend_yield": round(div_yield, 2),
                    "rsi_14": round(rsi_14, 1),
                    "change_3d_pct": round(change_3d_pct, 2),
                    "reason": f"売られすぎパニック検知: RSI {rsi_14:.1f} / 3日騰落 {change_3d_pct:.1f}%",
                    "is_priority_sector": is_priority,
                })

        except Exception as e:
            print(f"Skip {ticker}: {e}")

    # 既存の当日ピックアップを削除して再登録
    sb.table("jp_stock_picks").delete().eq("target_date", today_str).execute()
    if picks:
        sb.table("jp_stock_picks").insert(picks).execute()
    print(f"Saved {len(picks)} stock picks for {today_str}.")

    # 4. 保有銘柄（jp_portfolio）の売却サイン判定
    for pos in portfolio:
        try:
            t_df = yf.download(pos["ticker"], period="5d", progress=False)
            if t_df.empty:
                continue
            last_val = t_df["Close"].iloc[-1]
            latest_close = float(last_val.item() if hasattr(last_val, "item") else last_val)
            buy_price = float(pos["avg_buy_price"])
            highest = max(float(pos.get("highest_price") or buy_price), latest_close)
            pnl_pct = ((latest_close - buy_price) / buy_price) * 100
            drawdown_from_high = ((latest_close - highest) / highest) * 100

            buy_dt = datetime.date.fromisoformat(pos["buy_date"])
            holding_days = (now_jst.date() - buy_dt).days

            status = "HOLD"
            msg = "保有継続"

            if pos["bucket"] == "B":
                if pnl_pct >= 20.0:
                    status, msg = "TAKE_PROFIT", f"目標+20%到達（+{pnl_pct:.1f}%）：半分利確＆残りトレーリング推奨"
                elif pnl_pct >= 10.0 and drawdown_from_high <= -7.0:
                    status, msg = "TAKE_PROFIT", f"高値から-7%下落（現在+{pnl_pct:.1f}%）：トレーリング利確サイン"
                elif pnl_pct <= -8.0:
                    status, msg = "STOP_LOSS", f"損切りライン-8%到達（{pnl_pct:.1f}%）：機械的損切り推奨"
                elif holding_days >= 90 and pnl_pct < 5.0:
                    status, msg = "TIME_STOP", f"購入から{holding_days}日経過（{pnl_pct:.1f}%）：塩漬け防止タイムストップ売却推奨"

            elif pos["bucket"] == "C":
                if pnl_pct >= 5.0:
                    status, msg = "TAKE_PROFIT", f"短期目標+5%到達（+{pnl_pct:.1f}%）：即時利確推奨"
                elif pnl_pct <= -4.0:
                    status, msg = "STOP_LOSS", f"短期損切りライン-4%到達（{pnl_pct:.1f}%）：機械的損切り推奨"
                elif holding_days >= 14:
                    status, msg = "TIME_STOP", f"購入から{holding_days}日経過（{pnl_pct:.1f}%）：時間切れ決済推奨"

            sb.table("jp_portfolio").update({
                "highest_price": round(highest, 1),
                "current_price": round(latest_close, 1),
                "pnl_pct": round(pnl_pct, 2),
                "holding_days": holding_days,
                "alert_status": status,
                "alert_message": msg,
                "updated_at": now_jst.isoformat(),
            }).eq("id", pos["id"]).execute()

        except Exception as e:
            print(f"Portfolio check error {pos['ticker']}: {e}")

if __name__ == "__main__":
    run_screening_and_portfolio_check()





