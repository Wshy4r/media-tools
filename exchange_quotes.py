"""Read the public quotes shown by the selected exchanges and Investing.com."""
import json
import math
import re
import subprocess

SOURCES = {
    "kuwait": "https://www.boursakuwait.com.kw/en/",
    "oman": "https://www.msx.om/",
    "egypt": "https://www.investing.com/indices/egx30",
    "qatar": "https://www.qe.com.qa/",
}


def quote(country, value, change, percentage):
    def numeric(raw):
        return float(str(raw).strip("()% ").replace(",", "").replace("−", "-"))
    value, change, percentage = map(numeric, (value, change, percentage))
    if value <= 0 or not all(map(math.isfinite, (value, change, percentage))):
        raise ValueError(f"Invalid {country} quote")
    return dict(value=value, change=change, changePercentage=percentage, sourceUrl=SOURCES[country])


def widget(url, content_type, body):
    response = subprocess.run(["curl", "--fail", "--silent", "--show-error", "--max-time", "20",
                               "-H", "Content-Type: " + content_type, "--data", body, url],
                              check=True, capture_output=True)
    return json.loads(response.stdout)


def exchange_quote(country, browser):
    if country == "oman":
        row = widget(SOURCES[country] + "api.aspx/MarketToday", "application/json", "{}")["d"][0]
        return quote(country, row["MSX30"], row["ChangeValue"], row["Change"])
    if country == "qatar":
        rows = widget(SOURCES[country] + "wp/mw_app/mw.php", "application/x-www-form-urlencoded", "f=Index")["rows"]
        row = next(row for row in rows if row["Topic"] == "QE20/ID")
        return quote(country, row["LastPrice"], row["Change"], row["PercentChange"])

    page = browser.new_page()
    page.set_default_timeout(25000)
    try:
        if country == "egypt":
            response = page.goto(SOURCES[country], wait_until="commit")
            if response and response.status >= 400:
                raise ValueError(f"Investing.com returned HTTP {response.status} ({page.title()})")
            page.locator("h1").filter(has_text="EGX 30").first.wait_for()
            fields = ["instrument-price-last", "instrument-price-change", "instrument-price-change-percent"]
            return quote(country, *(page.locator(f'[data-test="{field}"]').first.inner_text() for field in fields))
        page.goto(SOURCES[country] + "securities/prices-and-screens/market-watch/", wait_until="commit")
        page.locator("span.mkt-watch-index-price-inactive").filter(has_text="BK Main 50").first.click()
        pattern = r"BK Main 50\s+([1-9][\d,.]*)\s+Change\s+([+−\-\d,.]+)\s+([+−\-\d,.]+)%"
        page.wait_for_function("pattern => new RegExp(pattern).test(document.body.innerText)", arg=pattern)
        values = re.search(pattern, page.locator("body").inner_text())
        return quote(country, *values.groups())
    except Exception as error:
        summary = " ".join(page.locator("body").inner_text(timeout=3000).split())[:550]
        raise RuntimeError(f"{error} | {page.title()} | {summary}") from error
    finally:
        page.close()
