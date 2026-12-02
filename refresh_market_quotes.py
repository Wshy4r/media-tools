"""Publish original-source quotes, retaining previous checks from the same provider."""
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import sync_playwright
from exchange_quotes import SOURCES, exchange_quote
from server import fetch_market_quote


def refresh(path):
    quotes = json.loads(path.read_text()) if path.exists() else {}
    failed = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome", headless=False,
                                             executable_path=os.environ.get("CHROME_PATH"))
        try:
            for country in [*SOURCES, "bahrain", "jordan"]:
                cached = quotes.get(country, {})
                if ((country in SOURCES and cached.get("sourceUrl") != SOURCES[country])
                        or (country == "kuwait" and cached.get("indexName") != "Premier Market")):
                    quotes.pop(country, None)
                for attempt in range(2):
                    try:
                        result = exchange_quote(country, browser) if country in SOURCES else fetch_market_quote(country)
                        result["checkedAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
                        quotes[country] = result
                        break
                    except Exception as error:
                        print(f"{country}: {error}", file=sys.stderr)
                        if attempt == 1:
                            failed.append(country)
        finally:
            browser.close()
    path.write_text(json.dumps(quotes, indent=2, ensure_ascii=False) + "\n")
    return failed


if __name__ == "__main__":
    sys.exit(bool(refresh(Path(sys.argv[1]))))
