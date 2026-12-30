"""Run with python3 tools/check-pantry-review.py http://localhost:8754"""
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path="/usr/bin/brave-browser", args=["--no-sandbox","--headless=new"])
    page = browser.new_page(viewport={"width": 320, "height": 840})
    page.goto(sys.argv[1].rstrip("/") + "/pantry.html")
    with page.expect_download() as download:
        page.click("#save")
    original = download.value.path().read_bytes()
    assert b"North" not in original
    plan = page.inner_text("#plan")
    assert "1 · North" in plan
    page.click("#review summary")
    page.context.set_offline(True)
    requests = []
    page.on("request", lambda request: requests.append(request.url))

    def check(content, expected):
        page.set_input_files("#review-file", {
            "name": "delivery.cedr", "mimeType": "text/plain", "buffer": content
        })
        page.wait_for_function("s=>document.querySelector('#report').innerText.includes(s)", arg=expected)
        assert page.inner_text("#plan") == plan
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")

    check(original, "Counts and priorities match")
    check(original.replace(b"24 40 8 7", b"24 40 8 6").replace(b"36 32 5 4", b"36 32 5 5"),
          "Row 1 has priority over the last box assigned to Row 2")
    check(original + b"(display 42)", "Do not run this file")
    check(b"unrelated", "Choose an unedited")
    check(b"x" * 16385, "too large")
    check(original.replace(b"\n", b"\r\n"), "Counts and priorities match")
    assert not requests, requests
    browser.close()
    print("Local receipt checks passed")
