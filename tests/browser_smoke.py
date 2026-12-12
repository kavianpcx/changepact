"""Optional actual Chromium smoke using Playwright and a local executable."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROME_BIN"))
    for width in (1180, 375):
        page = browser.new_page(viewport={"width": width, "height": 980}, offline=True)
        urls, errors = [], []
        page.on("request", lambda r: urls.append(r.url))
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.goto((root / "index.html").as_uri())
        save = page.get_by_role("button", name="Download receipt")
        expect(save).to_be_disabled()
        page.get_by_role("button", name="Load example").click()
        expect(page.get_by_role("status")).to_contain_text("Contract not met")
        for key, n in {"unexpected": 1, "allowed": 2, "missing": 1}.items():
            expect(page.locator("#" + key)).to_have_text(str(n))
        expect(page.get_by_text("/service/debug", exact=True)).to_be_visible()
        with page.expect_download() as downloaded:
            save.click()
        report = json.loads(downloaded.value.path().read_bytes())
        assert not report["pass"] and "changes" not in report and "missing" not in report
        page.locator("#paths").check()
        with page.expect_download() as downloaded:
            save.click()
        report = json.loads(downloaded.value.path().read_bytes())
        assert any(c["path"] == "/service/debug" for c in report["changes"])
        assert "8080" not in json.dumps(report)
        if os.environ.get("SCREENSHOT") and width == 1180:
            page.locator("#paths").uncheck()
            page.screenshot(path=os.environ["SCREENSHOT"], full_page=True)
        page.locator("#after").fill('{"a":1,"a":2}')
        expect(save).to_be_disabled()
        page.get_by_role("button", name="Check changes").click()
        expect(page.get_by_role("status")).to_contain_text("Duplicate JSON object key")
        page.get_by_role("button", name="Clear").click()
        expect(page.locator("#before")).to_be_focused()
        for key, contents in {
            "before": b'{"value":"secret-before"}', "after": b'{"value":"secret-after"}',
            "contract": b'{"require":["/value"]}'
        }.items():
            page.locator("#" + key + "-file").set_input_files({
                "name": key + ".json", "mimeType": "application/json", "buffer": contents
            })
        expect(page.locator("#after")).to_have_value('{"value":"secret-after"}')
        page.get_by_role("button", name="Check changes").click()
        expect(page.get_by_role("status")).to_have_text("Contract passed.")
        with page.expect_download() as downloaded:
            save.click()
        assert b"secret-" not in downloaded.value.path().read_bytes()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors, errors
        assert urls and all(url.startswith(("file:", "blob:")) for url in urls), urls
        page.close()
    print("PASS: file:// offline on desktop and phone sizes; example, file inputs, errors, safe receipts, and no external network requests")
