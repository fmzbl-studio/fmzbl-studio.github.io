import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path="/usr/bin/brave-browser", args=["--no-sandbox","--headless=new"])
    page=browser.new_page(viewport={'width':320,'height':850})
    page.goto(sys.argv[1].rstrip('/')+'/pantry.html?case=texas')
    page.click('#change-run')
    page.wait_for_selector('#change-check')
    print(page.inner_text('#change-result'))
    assert 'at least 51' in page.inner_text('#change-result')
    page.click('#check-sites summary')
    fields=page.locator('#check-sites input')
    status=page.locator('#check-sites [role=status]')
    assert fields.count()==3
    assert '24 lunches' in status.inner_text()
    fields.nth(2).check()
    assert '12 lunches' in status.inner_text()
    fields.nth(0).check()
    assert 'could tie' in status.inner_text()
    fields.nth(1).check()
    assert 'trail by at least 12' in status.inner_text()
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    with page.expect_download() as file:
        page.click('#change-check')
    if len(sys.argv)>2:
        file.value.save_as(sys.argv[2])
    page.fill('#boxes','0')
    assert not page.is_visible('#change-check')
    page.click('#change-run')
    page.wait_for_selector('#change-check')
    assert 'cannot pull ahead' in page.inner_text('#change-result')
    page.fill('#boxes','2363')
    page.select_option('#buffer','25')
    page.click('#change-run')
    page.wait_for_selector('#change-check')
    assert 'Proportional distribution trails' in page.inner_text('#change-question')
    print(page.inner_text('#change-result'))
    browser.close()
