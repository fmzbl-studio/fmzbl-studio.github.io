"""Run with python3 tools/check-coverage-ui.py http://localhost:8754"""
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path="/usr/bin/brave-browser", args=["--no-sandbox","--headless=new"])
    page=browser.new_page(viewport={'width':320,'height':850})
    page.goto(sys.argv[1].rstrip('/')+'/pantry.html')
    page.click('#alternatives summary')
    assert page.input_value('#floor')=='2'
    assert 'At most 2 of 3' in page.inner_text('#tradeoff')
    assert 'Harbor · 7 to 5' in page.inner_text('#tradeoff')
    original=page.inner_text('#plan')
    with page.expect_download() as download:
        page.click('#proof')
    assert download.value.suggested_filename=='coverage.cedr'
    if len(sys.argv)>2:
        download.value.save_as(sys.argv[2])
    page.locator('#floor').press('End')
    assert 'short by 3' in page.inner_text('#tradeoff')
    assert not page.is_visible('#proof')
    page.locator('#floor').press('Home')
    assert page.inner_text('#plan')==original
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    page.fill('#boxes','21')
    page.wait_for_selector('#save:enabled')
    assert not page.is_visible('#alternatives')
    page.fill('#boxes','0')
    page.wait_for_selector('#save:enabled')
    assert 'At most 0' in page.inner_text('#tradeoff')
    browser.close()
    print('Coverage comparison passed')
