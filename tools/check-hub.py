"""Browser journeys through the company site and the shared symbolic runtime."""
import sys
from playwright.sync_api import sync_playwright, expect

expect.set_options(timeout=15000)

base = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8000').rstrip('/') + '/'
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/brave-browser", args=["--no-sandbox","--headless=new"])
    page = browser.new_page()
    page.set_default_timeout(12000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('response', lambda r: errors.append(r.url) if r.status >= 400 else None)
    page.goto(base)
    for name in ['cedron-lab','script','lite']:
        page.locator('.lab-products summary').click()
        expect(page.locator('.lab-products img')).to_have_count(4)
        assert len(set(page.locator('.lab-products img').evaluate_all('els => els.map(el => el.src)'))) == 4
        page.locator(f'.lab-products a[href="{name}.html"]').click()
        expect(page.locator('.mast h1 img')).to_be_visible()
        assert page.locator('.mast .intro').inner_text()
    page.goto(base+'script.html')
    page.fill('#goal','30')
    page.click('#inverse button')
    expect(page.locator('#inverse output')).to_have_text('x = 8')
    page.goto(base+'index.html#workbench')
    if not page.locator('#workbench').evaluate('el => el.open'):
        page.click('#workbench > summary')
    page.click('[data-primary="script"]')
    expect(page.locator('[data-result="script"]')).to_have_text('((x 7) (y 3))', timeout=15000)
    page.click('[data-id="orbit-library"]')
    page.click('[data-primary="script"]')
    expect(page.locator('[data-result="script"]')).to_have_text('25')
    print('Product routes, inverse example and workbench passed')
    page.goto(base+'cedron.html#play')
    for name,value in [('restock','4'),('recovery','10'),('decision','start'),('orbit','(* (+ x 2) 3)'),('orbit-solve','5'),
                       ('orbit-library','25'),('orbit-gradient','((x (* 2 x)) (y 1))'),
                       ('orbit-rules','item'),('workflow','workflow=valid total=42')]:
        page.select_option('#example',name)
        page.click('#run')
        expect(page.locator('#result')).to_have_text(value)
    page.select_option('#example','app')
    page.click('#run')
    expect(page.locator('#result')).to_contain_text('Release checks')
    print('All ten playground presets passed')
    page.goto(base+'agent.html')
    page.wait_for_selector('#preview .vp-root')
    page.click('#toggle-full')
    page.click('[data-template="orbit"]')
    expect(page.locator('#active-file')).to_have_text('orbit.cedr')
    page.click('#run-file')
    expect(page.locator('#run-output')).to_contain_text('((x 7) (y 3))')
    page.click('[data-template="orbit"]')
    expect(page.locator('#active-file')).to_have_text('orbit-2.cedr')
    page.goto(base+'proofs.html')
    page.click('[data-proof=orbit] .run-proof')
    expect(page.locator('[data-proof=orbit] .proof-output')).to_have_text('Actual: 25')
    print('Cedron Lab Lite and Orbit receipt passed')
    page.goto(base+'wiki-orbit.html')
    snippets = page.locator('.sample:has(.edit-live)')
    outputs = ['5', '11', '5', '5', '+', '5', '(((m 2) (b 3)) 12 5 item 25)']
    assert snippets.count() == len(outputs)
    for idx,target in enumerate(outputs):
        sample = snippets.nth(idx)
        sample.locator('.edit-live').click()
        sample.locator('.run').click()
        expect(sample.locator('output')).to_have_text(target)
    print('All seven editable Orbit guide examples passed')
    for width in (390,1280):
        page.set_viewport_size({'width':width,'height':850})
        page.goto(base)
        if width<900:
            page.click('.lab-toggle')
        page.click('#lab-nav a[href="wiki.html"]')
        page.wait_for_url('**/wiki.html', wait_until='load')
        page.keyboard.press('/')
        page.fill('#wiki-search','orbit-gradient')
        page.locator('.results a[href^="wiki-orbit.html"]').first.click()
        expect(page.locator('article h1')).to_contain_text('Orbit')
        page.click('.finder')
        page.fill('.lab-finder input','language specification')
        page.locator('.lab-hits a[href="wiki-script-spec.html"]').first.click()
        expect(page.locator('article h1')).to_contain_text('specification')
        if width<900:
            page.click('.lab-toggle')
            page.click('.lab-products summary')
            page.click('.lab-products a[href="script.html"]')
            expect(page.locator('h1')).to_have_text('Cedron')
    print('Mobile and desktop navigation, global and wiki search passed')
    assert not errors, errors
    browser.close()
