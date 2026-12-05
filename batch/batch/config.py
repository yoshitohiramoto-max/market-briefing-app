import os
import datetime

JST = datetime.timezone(datetime.timedelta(hours=9))

RSS_FEEDS = {
    "Bloomberg Markets": "https://feeds" + "." + "bloomberg" + "." + "com/markets/news" + "." + "rss",
    "CNBC Top News": "https://search" + "." + "cnbc" + "." + "com/rs/search/combinedcms/view" + "." + "xml?partnerId=wrss01&id=100003114",
    "Reuters Markets (via Google)": "https://news" + "." + "google" + "." + "com/rss/search?q=site:reuters" + "." + "com+markets+when:1d&hl=en-US&gl=US&ceid=US:en",
    "Financial Times (via Google)": "https://news" + "." + "google" + "." + "com/rss/search?q=site:ft" + "." + "com+when:1d&hl=en-US&gl=US&ceid=US:en",
    "WSJ Markets (via Google)": "https://news" + "." + "google" + "." + "com/rss/search?q=site:wsj" + "." + "com+markets+when:1d&hl=en-US&gl=US&ceid=US:en",
    "Yahoo!ニュース 経済": "https://news" + "." + "yahoo" + "." + "co" + "." + "jp/rss/categories/business" + "." + "xml",
    "NHK 経済ニュース": "https://www3" + "." + "nhk" + "." + "or" + "." + "jp/rss/news/cat5" + "." + "xml",
}

RETRY_PLAN = [
    ("gemini-3.5-flash-lite", 15),
    ("gemini-3.5-flash-lite", 30),
    ("gemini-3.8-flash", 60),
    ("gemini-3.8-flash", 120),
    ("gemini-4-hydrogen", 180),
    ("gemini-3.5-flash-lite", 0),
]

def get_env(key: str) -> str:
    return os.environ[key]
