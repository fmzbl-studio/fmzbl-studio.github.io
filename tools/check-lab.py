"""Run the homepage workbench, local chat gate and generated wiki examples."""
import sys
import os
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

base = sys.argv[1].rstrip('/') if len(sys.argv) > 1 else 'http://127.0.0.1:8000'

with sync_playwright() as pw, TemporaryDirectory() as tmp:
    browser = pw.chromium.launch(executable_path="/usr/bin/brave-browser", args=["--no-sandbox","--headless=new"])
    page = browser.new_page()
    page.set_default_timeout(15000)
    errors = []
    external = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('request', lambda request: external.append(request.url) if not request.url.startswith(base) and not request.url.startswith('blob:') and not request.url.startswith('data:') else None)
    page.goto(base + '/')
    page.evaluate("document.querySelector('#workbench')?.setAttribute('open','')")
    page.wait_for_selector('.cedron-lab-bench', state='visible')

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

    # Static short references: no live editors in wiki pages.
    page.goto(f'{base}/wiki-recipes.html')
    assert page.locator('.sample').count() == 4
    assert page.locator('.edit-live').count() == 0
    text = page.inner_text('main')
    for phrase in ['Typed AI workflow', 'Visual app document', 'Commit title hook', 'Panel hook', 'cedron-lab plugin check commit-hook.cedr']:
        assert phrase in text, phrase
    page.goto(f'{base}/wiki-first-fix.html')
    assert page.locator('.edit-live').count() == 0
    print('static wiki references: ok')

    # Cedron Lab Lite workspace: real page, preview and opt-in gate.
    external.clear()
    page.goto(f'{base}/agent.html')
    page.wait_for_selector('#preview .vp-root', timeout=15000)
    assert page.locator('#file-list li').count() == 3
    assert page.locator('#agent-consent').is_visible() and page.locator('#agent-chat').is_hidden()
    assert page.locator('#preview').inner_text().find('Release readiness') >= 0
    assert page.locator('.fl-model-option').count() == 3
    assert '229 MB' in page.inner_text('#agent-setup')
    page.locator('.fl-model-option input[value="full"]').check()
    assert '986 MB' in page.inner_text('#agent-setup')
    page.locator('.fl-model-option input[value="lite"]').check()
    page.click('#toggle-full')
    assert page.get_attribute('#toggle-full', 'aria-pressed') == 'true'
    assert page.locator('#delete-file').is_visible() and page.locator('#export-project').is_visible()
    assert not external, ('external requests on agent page before opt-in', external)
    page.locator('#file-list button', has_text='workflow.cedr').click()
    page.wait_for_timeout(500)
    page.click('#inspect-file')
    page.wait_for_function("document.querySelector('#run-status').textContent === 'Workflow inspected'", timeout=15000)
    page.wait_for_timeout(150)
    assert 'Compare the two reviews' in page.inner_text('#run-output') or 'Summarize the change' in page.inner_text('#run-output')
    assert page.locator('.fl-tree').count() == 1
    page.click('#run-file')
    page.wait_for_function("document.querySelector('#run-status').textContent.startsWith('Complete')", timeout=15000)
    assert 'workflow=valid score=42' in page.inner_text('#run-output')
    print('cedron-lab lite workspace: ok')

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
    saved.value.save_as(Path(tmp, 'my-review.cedr'))
    for subcommand in (['check', 'my-review.cedr'], ['try', 'my-review.cedr', 'run', 'docs/release-notes.md']):
        out = subprocess.check_output([os.getenv('CEDRON', 'cedron-lab'), 'plugin', *subcommand], text=True, cwd=tmp)
        print(out.strip())
    assert 'Verify links' in out
    assert not errors, errors
    browser.close()
