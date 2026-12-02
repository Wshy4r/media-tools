"""Read the public quotes shown by the selected exchanges and Investing.com."""
import json
import math
import subprocess

SOURCES = {
    "kuwait": "https://www.boursakuwait.com.kw/en/",
    "oman": "https://www.msx.om/",
    "egypt": "https://www.investing.com/indices/egx30",
    "bahrain": "https://bahrainbourse.com/",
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
        if country == "bahrain":
            # Load just the homepage and the scripts used by its All Share Index card.
            def load_index_resources(route):
                url = route.request.url
                if (route.request.resource_type in ("document", "xhr", "fetch")
                        or "jquery-" in url or "BahrainAllShareIndexHomePageUserControl.js" in url):
                    route.continue_()
                else:
                    route.abort()

            page.route("**/*", load_index_resources)
            page.goto(SOURCES[country] + "en", wait_until="domcontentloaded")
            with page.expect_response(lambda r: r.url.split("?")[0] ==
                    "https://webapi.bahrainbourse.com/api/nearrealtime/GetHomePageBahrainAllShareIndex") as pending:
                page.evaluate("CreateAllShareIndexTableFromJSON()")
            response = pending.value
            if not response.ok:
                raise ValueError(f"Bahrain Bourse returned HTTP {response.status}")
            row = response.json()[0]
            change, percent = row["Change"].replace("%", "").split()
            return quote(country, row["Index"], change, percent)
        if country == "egypt":
            response = page.goto(SOURCES[country], wait_until="commit")
            if response and response.status >= 400:
                raise ValueError(f"Investing.com returned HTTP {response.status} ({page.title()})")
            page.locator("h1").filter(has_text="EGX 30").first.wait_for()
            fields = ["instrument-price-last", "instrument-price-change", "instrument-price-change-percent"]
            return quote(country, *(page.locator(f'[data-test="{field}"]').first.inner_text() for field in fields))
        page.goto(SOURCES[country] + "securities/prices-and-screens/market-watch/", wait_until="commit")
        # Market Watch opens on Premier Market. Match its detail panel, including the index name.
        pattern = r"Premier Market\s+([1-9][\d,.]*)\s+Change\s+([+−\-\d,.]+)\s+([+−\-\d,.]+)%"
        fields = page.wait_for_function(
            "pattern => document.body?.innerText.match(new RegExp(pattern))?.slice(1)", arg=pattern
        ).json_value()
        return dict(quote(country, *fields), indexName="Premier Market")
    except Exception as error:
        summary = " ".join(page.locator("body").inner_text(timeout=3000).split())[:550]
        raise RuntimeError(f"{error} | {page.title()} | {summary}") from error
    finally:
        page.close()
