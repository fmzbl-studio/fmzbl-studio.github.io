"""Run the homepage workbench, local chat gate and generated wiki examples."""
import sys
import os
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

base = sys.argv[1].rstrip('/') if len(sys.argv) > 1 else 'http://127.0.0.1:8000'

with sync_playwright() as pw, TemporaryDirectory() as tmp:
    browser = pw.chromium.launch()
    page = browser.new_page()
    page.set_default_timeout(15000)
    errors = []
    external = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('request', lambda request: external.append(request.url) if not request.url.startswith(base) and not request.url.startswith('blob:') and not request.url.startswith('data:') else None)
    page.goto(base + '/')
    page.wait_for_selector('.fresco-bench')

    # Search opens internal pages in the same tab.
    page.locator('.finder').click()
    page.locator('.lab-finder input').fill('release review panel')
    hit = page.locator('.lab-hits a[href="wiki-release-desk.html"]').first
    with page.expect_navigation():
        hit.click()
    page.wait_for_selector('article h1')
    assert page.url.endswith('/wiki-release-desk.html')
    page.go_back()
    page.wait_for_selector('#recent a')
    page.locator('#clear-desk').click()
    assert not page.is_visible('#desk')

    # Script mode: run real Fresco Script and persist drafts.
    page.click('[data-primary="script"]')
    page.wait_for_function("document.querySelector('[data-status=\"script\"]').textContent === 'Complete'", timeout=15000)
    result = page.inner_text('[data-result="script"]')
    print('script invoice-batch:', result)
    assert result.strip() == '1625'
    page.locator('[data-list="script"] [data-id="commit-title"]').click()
    page.fill('[data-args="script"]', '"Fix login"')
    page.click('[data-primary="script"]')
    page.wait_for_function("document.querySelector('[data-result=\"script\"]').textContent.includes('Start with APP-')", timeout=15000)
    print('script commit-title:', page.inner_text('[data-result="script"]'))
    page.locator('[data-list="script"] [data-id="invoice-batch"]').click()
    page.fill('[data-source="script"]', '(+ 5 6)')
    page.reload()
    page.wait_for_selector('.fresco-bench')
    assert page.input_value('[data-source="script"]') == '(+ 5 6)'
    page.click('[data-reset="script"]')
    assert 'cents?' in page.input_value('[data-source="script"]')
    print('script drafts: ok')

    # AI workflow mode: inspect the typed tree and run the local gate.
    page.click('.fb-mode[data-mode="workflow"]')
    page.click('[data-inspect="workflow"]')
    page.wait_for_function("document.querySelector('[data-status=\"workflow\"]').textContent === 'Workflow inspected'", timeout=15000)
    tree = page.inner_text('[data-result="workflow"]')
    print('workflow inspect:', tree.splitlines()[0:3])
    assert 'Compare the two reviews' in tree
    page.click('[data-primary="workflow"]')
    page.wait_for_function("document.querySelector('[data-status=\"workflow\"]').textContent === 'Complete'", timeout=15000)
    result = page.inner_text('[data-result="workflow"]')
    print('workflow run:', result)
    assert result.strip() == 'workflow=valid total=42'

    # Visual sandbox: render the live app, interact and switch templates.
    page.click('.fb-mode[data-mode="visual"]')
    page.wait_for_selector('.fb-preview .vp-root', timeout=15000)
    assert page.inner_text('[data-status="visual"]') == 'Rendered'
    assert 'Release readiness panel' in page.inner_text('.fb-preview')
    page.locator('.fb-preview button', has_text='Approve release').click()
    page.wait_for_function("document.querySelector('[data-status=\"visual\"]').textContent === 'Rendered' && document.querySelector('.fb-preview').textContent.toLowerCase().includes('approved')", timeout=15000)
    print('visual release:', page.locator('.fb-preview').inner_text()[:120].replace('\n', ' / '))
    page.locator('[data-list="visual"] [data-id="invoice-review"]').click()
    page.wait_for_selector('.fb-preview .vp-root', timeout=15000)
    field = page.locator('.fb-preview [data-vp-field]').first
    field.fill('1250 bad 75')
    page.locator('.fb-preview button', has_text='Validate').first.click()
    page.wait_for_function("document.querySelector('[data-status=\"visual\"]').textContent === 'Rendered' && /reject|invalid|error/i.test(document.querySelector('.fb-preview').textContent)", timeout=15000)
    print('visual invoice:', page.locator('.fb-preview').inner_text()[:140].replace('\n', ' / '))
    page.locator('[data-list="visual"] [data-id="commit-guard"]').click()
    page.wait_for_selector('.fb-preview .vp-root', timeout=15000)
    assert 'Commit title guard' in page.inner_text('.fb-preview')
    print('visual commit-guard: ok')

    # Local chat mounts behind an opt-in gate with no external requests yet.
    page.click('.fb-mode[data-mode="chat"]')
    page.wait_for_selector('#fb-chat-host .lc-root', timeout=15000)
    assert page.locator('#fb-chat-host').is_visible()
    assert not external, ('external requests before opt-in', external)
    print('chat gate: ok (no external requests)')

    # Generated wiki examples with live editing.
    for path, results in [
        ('wiki-first-fix', ['1550', 'Enter one or more nonnegative amounts in cents']),
        ('wiki-recipes', ['1625', 'rows=2 sum=12 mean=6 median=6', 'workflow=valid total=42', 'OK', 'missing "B03" "C21"', '0.9469']),
        ('wiki-learn', ['24', '1', '4', '(4 5 5)', '5', '0 1', '25', 'idle-slots 5']),
    ]:
        page.goto(f'{base}/{path}.html')
        editors = page.locator('.sample:has(.edit-live)')
        assert editors.count() == len(results), (path, editors.count(), len(results))
        for i, want in enumerate(results):
            editor = editors.nth(i)
            editor.locator('.edit-live').click()
            editor.locator('.run').click()
            output = editor.locator('output')
            page.wait_for_function("e=>!['Running…','Loading Fresco Script…','Run to see the result.'].includes(e.textContent)", arg=output.element_handle())
            got = output.inner_text()
            print(path, i, got[:75].replace('\n', ' / '))
            assert want in got, (want, got)

    # Route builder exports a valid plugin.
    page.goto(base + '/wiki-review-route.html#make-it-yours')
    form = page.locator('#route-builder')
    form.locator('input').first.fill('docs/')
    form.locator('input').last.fill('Verify links')
    form.locator('.run').click()
    form.locator('output').filter(has_text='Verify links').wait_for()
    assert 'Assign a reviewer' in form.inner_text()
    with page.expect_download() as saved:
        form.locator('.save').click()
    saved.value.save_as(Path(tmp, 'my-review.fres'))
    for subcommand in (['check', 'my-review.fres'], ['try', 'my-review.fres', 'run', 'docs/release-notes.md']):
        out = subprocess.check_output([os.getenv('FRESCO', 'fresco'), 'plugin', *subcommand], text=True, cwd=tmp)
        print(out.strip())
    assert 'Verify links' in out
    assert not errors, errors
    browser.close()
