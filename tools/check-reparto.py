"""Run with python3 tools/check-reparto.py http://localhost:8754"""
import sys
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path="/usr/bin/brave-browser", args=["--no-sandbox","--headless=new"])
    page=browser.new_page(viewport={'width':320,'height':850})
    page.goto(sys.argv[1].rstrip('/')+'/reparto.html')
    page.click('#compare')
    page.wait_for_selector('#csv')
    assert 'Quedan 2 cajas' in page.inner_text('#preview')
    for width in [320,390,1280]:
        page.set_viewport_size({'width':width,'height':850})
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    with page.expect_download() as download:
        page.click('#proof')
    if len(sys.argv)>2:
        download.value.save_as(sys.argv[2])
    with page.expect_download() as csv:
        page.click('#csv')
    assert b'B,32,3,39,6,4,4' in csv.value.path().read_bytes()
    page.fill('#boxes','1')
    assert not page.is_visible('#exports')
    page.click('#compare')
    page.wait_for_selector('#csv')
    assert 'Todas las cajas' in page.inner_text('#preview')
    page.fill('#sheet','centro,consumo,dias,stock,tope\nA,10,2,0,0')
    page.click('#compare')
    page.wait_for_selector('#csv')
    assert 'Queda una caja' in page.inner_text('#preview')
    browser.close()
    print('Reparto passed')
