"""Refresh public quotes while retaining the last successful check for each market."""
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

from server import MARKET_SYMBOLS, fetch_market_quote


def refresh(path):
    quotes = json.loads(path.read_text()) if path.exists() else {}
    failed = []
    for country in MARKET_SYMBOLS:
        for attempt in range(3):
            try:
                quote = fetch_market_quote(country)
                quote["checkedAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
                quotes[country] = quote
                break
            except Exception as error:
                print(f"{country}: {error}", file=sys.stderr)
                if attempt < 2:
                    time.sleep(2)
                else:
                    failed.append(country)
    path.write_text(json.dumps(quotes, indent=2, ensure_ascii=False) + "\n")
    return failed


if __name__ == "__main__":
    sys.exit(bool(refresh(Path(sys.argv[1]))))
