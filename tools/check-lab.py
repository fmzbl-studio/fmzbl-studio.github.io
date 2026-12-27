"""Run the public workbench and the wiki, including an exported review plugin."""
import sys
import os
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

base = sys.argv[1].rstrip('/') if len(sys.argv)>1 else 'http://127.0.0.1:8000'

with sync_playwright() as pw, TemporaryDirectory() as tmp:
    browser = pw.chromium.launch()
    page = browser.new_page()
    page.set_default_timeout(12000)
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.goto(base+'/')
    page.locator('.finder').click()
    page.locator('.lab-finder input').fill('release review panel')
    hit = page.locator('.lab-hits a[href="wiki-release-desk.html"]').first
    with page.expect_popup() as opened:
        hit.click()
    other = opened.value
    other.wait_for_selector('article h1')
    assert other.evaluate('window.opener===null')
    other.close()
    page.keyboard.press('Escape')
    page.locator('#recent a').first.wait_for()
    page.locator('#clear-desk').click()
    assert not page.is_visible('#desk')
    for name,answer in [('clean','mia@example.org'),('split','6.44 × 3'),('seating','Spare seats: 1')]:
        page.locator(f'[data-id="{name}"]').click()
        page.locator('.fb-run').click()
        page.wait_for_function("document.querySelector('.fb-status').textContent === 'Complete'")
        result=page.inner_text('.fb-result')
        print(name,result)
        assert answer in result
    page.fill('.fb-args','25 6')
    page.fill('.fb-source','(+ 5 6)')
    page.reload()
    page.locator('[data-id="seating"]').click()
    assert page.input_value('.fb-source')=='(+ 5 6)'
    page.locator('.fb-reset').click()
    for path,results in [('wiki-first-fix',['4','5']),('wiki-recipes',['lee@example.org','5','4 packs','minutes-short','missing','1625']),('wiki-learn',['24','1','4','4 5 5','5','0 1','25','5'])]:
        page.goto(f'{base}/{path}.html')
        editors=page.locator('.sample:has(.edit-live)')
        assert editors.count()==len(results),(path,editors.count())
        for i,want in enumerate(results):
            editor=editors.nth(i)
            editor.locator('.edit-live').click()
            editor.locator('.run').click()
            output=editor.locator('output')
            page.wait_for_function("e=>!['Running…','Loading Fresco Script…','Run to see the result.'].includes(e.textContent)",arg=output.element_handle())
            got=output.inner_text()
            print(path,i,got[:75])
            assert want in got,(want,got)
    page.goto(base+'/wiki-review-route.html#make-it-yours')
    form=page.locator('#route-builder')
    form.locator('input').first.fill('docs/')
    form.locator('input').last.fill('Verify links')
    form.locator('.run').click()
    form.locator('output').filter(has_text='Verify links').wait_for()
    assert 'Assign a reviewer' in form.inner_text()
    with page.expect_download() as saved:
        form.locator('.save').click()
    saved.value.save_as(Path(tmp,'my-review.fres'))
    for subcommand in (['check','my-review.fres'],['try','my-review.fres','run','docs/seating.md']):
        out=subprocess.check_output([os.getenv('FRESCO','fresco'),'plugin',*subcommand],text=True,cwd=tmp)
        print(out.strip())
    assert 'Verify links' in out
    assert not errors,errors
    browser.close()
