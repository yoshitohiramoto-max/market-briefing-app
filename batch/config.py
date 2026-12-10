

RSS_FEEDS = {
    "Bloomberg Markets": "https://bloomberg.com",
    "CNBC Top News": "https://cnbc.com",
    "Reuters Markets (via Google)": "https://google.com",
    "Financial Times (via Google)": "https://google.com",
    "WSJ Markets (via Google)": "https://google.com",
    "Yahoo!ニュース 経済": "https://yahoo.co.jp",
    "NHK 経済ニュース": "https://nhk.or.jp",
}

RETRY_PLAN = [
    ("gemini-3.5-flash-lite", 15),
    ("gemini-3.5-flash-lite", 30),
    ("gemini-4-hydrogen", 30),
    ("gemini-3.5-flash-lite", 45),
    ("gemini-4-hydrogen", 60),
    ("gemini-3.5-flash-lite", 60),
]

