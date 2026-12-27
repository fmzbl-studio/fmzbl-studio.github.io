"""Optional live check for multiverse.html.

Reuses a persistent browser profile so the 229 MB model is downloaded once.
Pass --fresh to clear the profile and exercise the download path again.
"""
import shutil
import sys
import tempfile
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

base = 'http://127.0.0.1:8000'
args = sys.argv[1:]
if args and not args[0].startswith('-'):
    base = args.pop(0)
base = base.rstrip('/')
profile = Path(args[args.index('--profile') + 1]) if '--profile' in args else Path(tempfile.gettempdir()) / 'fmzbl-multiverse-profile'
if '--fresh' in args:
    shutil.rmtree(profile, ignore_errors=True)

with sync_playwright() as pw:
    ctx = pw.chromium.launch_persistent_context(str(profile), headless=True, viewport={'width': 1280, 'height': 900})
    page = ctx.pages[0] if ctx.pages else ctx.new_page()
    page.set_default_timeout(0)
    errors, requests = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda message: errors.append('console: ' + message.text) if message.type == 'error' else None)
    page.on('request', lambda request: requests.append(request.url))

    page.goto(base + '/multiverse.html')
    page.wait_for_timeout(400)
    external = [url for url in requests if not url.startswith(base)]
    assert not external, ('network before opt-in', external)
    print('opt-in gate ok: no external requests before setup')

    page.click('#setup-skip')
    assert page.locator('#setup-declined').is_visible()
    page.click('#setup-reopen')
    assert page.locator('#setup-actions').is_visible()

    started = time.time()
    page.click('#setup-start')
    while time.time() - started < 420:
        if page.locator('#chat').is_visible():
            break
        if page.locator('#setup-error').is_visible():
            raise SystemExit('setup failed: ' + page.inner_text('#setup-error'))
        page.wait_for_timeout(500)
    assert page.locator('#chat').is_visible(), 'setup did not finish'
    print('model ready in', round(time.time() - started, 1), 's')

    page.fill('#prompt', 'Add a dark mode toggle to a notes web app.')
    page.click('#send')
    page.wait_for_function(
        "document.querySelector('#chat-status').textContent.startsWith('Team finished') || document.querySelector('#chat-status').textContent.includes('could not finish')",
        timeout=240000,
    )
    status = page.inner_text('#chat-status')
    print('turn:', status)
    assert status.startswith('Team finished'), status
    cards = page.locator('.mv-turn').first.locator('.mv-agent')
    assert cards.count() == 3
    for index in range(3):
        card = cards.nth(index)
        assert card.locator('.mv-state').inner_text() == 'Done'
        text = card.locator('.mv-agent-text').inner_text().strip()
        assert text, ('empty agent response', index)
        print(card.get_attribute('data-agent'), ':', text.replace('\n', ' / ')[:160])

    # Stopping a run leaves the composer usable.
    page.fill('#prompt', 'Add a search box that filters notes as the user types.')
    page.click('#send')
    page.wait_for_function("document.querySelector('#chat-status').textContent.includes('is writing')", timeout=20000)
    page.click('#stop')
    page.wait_for_function("document.querySelector('#chat-status').textContent.startsWith('Stopped')", timeout=30000)
    assert page.locator('#send').is_enabled()
    print('stop ok:', page.inner_text('#chat-status'))

    page.click('#unload-model')
    page.wait_for_timeout(400)
    assert page.locator('#consent').is_visible() and page.locator('#chat').is_hidden()
    assert not errors, errors
    print('unload ok; sample profile:', profile)
    ctx.close()
