"""Run against the locally served site or pass a deployment URL."""
import sys
from playwright.sync_api import sync_playwright

base = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "http://127.0.0.1:8000"
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page()
    page.goto(base + "/fresco-script.html#play")
    for width in [320, 390, 750, 1080]:
        page.set_viewport_size({"width": width, "height": 800})
        assert page.evaluate("document.documentElement.scrollWidth") <= width

    def run(expected, status="Result"):
        page.click("#run")
        page.wait_for_function("!document.getElementById('run').textContent.includes('Stop')",
                               timeout=65000)
        result = page.inner_text("#result")
        assert page.inner_text("#status") == status and expected in result, result
        print(status, result.splitlines()[0][:100])

    for name, expected in [("restock", "Edge gateway: order 4 packs for a total of 41 units."),
                           ("agenda", "first-overrun 4 minutes-short 10"),
                           ("clean", "mia@example.org\nlee@example.org\nsam@example.org"),
                           ("dispatch", 'missing "B03" "C21"'), ("double", "42"), ("total", "200"), ("workflow", "total=42"),
                           ("review", "mediator"), ("plan", "builder"), ("forecast", "0.892857")]:
        page.select_option("#example", name)
        run(expected, "Workflow tree" if name == "review" else "Result")

    for name, inputs, expected in [
        ("agenda", "45 5 10 15 10 5", "minutes-left 0"),
        ("restock", '"Edge gateway" 34 40 6', "order 1 pack"),
        ("clean", '" Lee@example.org " "lee@example.org" "  " "lee+team@example.org"',
         "lee@example.org\nlee+team@example.org"),
        ("dispatch", "A17 B03 C21 / C21 A17 B03", "((missing) (unexpected) (repeat-scans 0))"),
    ]:
        page.select_option("#example", name)
        page.fill("#arguments", inputs)
        run(expected)

    page.select_option("#example", "restock")
    page.get_by_role("button", name="Target met").click()
    run("no order needed")
    page.locator("#edit-label").click()
    assert page.locator("#source").is_visible()
    page.set_input_files("#local-file", {"name": "cube.fres", "mimeType": "text/plain",
                                        "buffer": b"(define (cube n) (* n n n))\n(cube 7)"})
    page.wait_for_function("document.querySelector('#example').value === 'local-1'")
    run("343")
    page.fill("#source", "(+ 2")
    run("EOF", "Error")
    page.fill("#source", "(let loop () (loop))")
    page.click("#run")
    page.wait_for_function("document.getElementById('status').textContent.includes('Running')")
    page.click("#run")
    assert page.inner_text("#status") == "Stopped"
    run("loop", "Stopped after 5 seconds")
    page.fill("#source", "(+ 1 2)")
    run("3")
    browser.close()
