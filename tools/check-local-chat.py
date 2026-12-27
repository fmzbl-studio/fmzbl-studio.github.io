#!/usr/bin/env python3
"""Live Playwright check for the workbench "Local chat" module.

Serves the repository with a local http.server (or reuses an existing one on
http://127.0.0.1:8000 so the model cache in the persistent Chrome profile is
reused), dynamically imports assets/play/local-chat.js, mounts it into 700px
and 320px containers, and verifies:

  * strict opt-in: zero external requests before "Set up local model"
  * Not now / reopen, Cancel setup, empty prompt handling
  * setup failure alert with a working Retry setup button
  * cached setup via wllama 4.1.0 + LFM2.5-350M Q4_K_M (allow 420 s if uncached)
  * one full Planner -> Reviewer -> Tester turn (allow 180 s on CPU)
  * Stop on a second prompt leaves every card Stopped/Done and re-enables composer
  * Unload returns to the consent card; model stays cached
  * destroy() removes the panel; fullPageHref option is honoured
  * no page/console errors and no horizontal overflow at 700px and 320px

Usage:
  python3 tools/check-local-chat.py [--profile DIR] [--fresh] [--shots DIR]
                                    [--base URL] [--headed]
"""
import functools
import http.server
import re
import shutil
import sys
import threading
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_PROFILE = Path('/tmp/opencode/mv-prof')

TEST_PAGE = """<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Local chat check</title><link rel="icon" href="data:,">
<link rel="stylesheet" href="/assets/play/local-chat.css">
<style>
html,body{margin:0;background:#f8f9f8}
body{padding:16px;box-sizing:border-box;font-family:InterTight,Arial,sans-serif}
#host{width:700px;max-width:100%;margin:0 auto}
</style>
</head><body><div id="host"></div></body></html>
"""

SUGGESTION_1 = 'Draft an acceptance checklist for a CSV import.'
SUGGESTION_2 = 'Review a plan to cache API responses for 60 seconds.'


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.split('?', 1)[0] == '/__local-chat-test.html':
            body = TEST_PAGE.encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def log_message(self, *args):
        pass


def start_server(port):
    try:
        server = http.server.ThreadingHTTPServer(
            ('127.0.0.1', port), functools.partial(Handler, directory=str(ROOT))
        )
    except OSError:
        return None
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def serves_repo(base):
    try:
        with urllib.request.urlopen(base + '/assets/play/runtime.js', timeout=3) as response:
            return response.status == 200 and len(response.read(32)) > 0
    except Exception:
        return False


def parse_args(argv):
    opts = {
        'profile': DEFAULT_PROFILE,
        'fresh': False,
        'shots': None,
        'base': None,
        'headed': False,
    }
    index = 0
    while index < len(argv):
        arg = argv[index]
        if arg == '--profile':
            opts['profile'] = Path(argv[index + 1])
            index += 2
        elif arg == '--fresh':
            opts['fresh'] = True
            index += 1
        elif arg == '--shots':
            opts['shots'] = Path(argv[index + 1])
            index += 2
        elif arg == '--base':
            opts['base'] = argv[index + 1].rstrip('/')
            index += 2
        elif arg == '--headed':
            opts['headed'] = True
            index += 1
        elif arg in ('-h', '--help'):
            print(__doc__)
            raise SystemExit(0)
        else:
            raise SystemExit(f'unknown argument: {arg}')
    return opts


ROOT_STATE_JS = """() => {
  const root = document.querySelector('#host .lc-root');
  if (!root) return null;
  const q = sel => root.querySelector(sel);
  const shown = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none';
  return {
    consent: shown(q('.lc-consent')),
    chat: shown(q('.lc-chat')),
    actions: shown(q('.lc-setup-actions')),
    declined: shown(q('.lc-declined')),
    progress: shown(q('.lc-setup-progress')),
    error: shown(q('.lc-setup-error')),
    errorText: q('.lc-setup-error') ? q('.lc-setup-error').textContent.trim() : '',
    note: q('.lc-setup-note') ? q('.lc-setup-note').textContent.trim() : '',
    noteShown: shown(q('.lc-setup-note')),
    pill: q('.lc-pill') ? q('.lc-pill').textContent.trim() : '',
    startDisabled: q('.lc-setup-start') ? q('.lc-setup-start').disabled : null,
    turns: root.querySelectorAll('.lc-turn').length,
    status: q('.lc-chat-status') ? q('.lc-chat-status').textContent.trim() : '',
    promptDisabled: q('.lc-prompt') ? q('.lc-prompt').disabled : null,
    promptValue: q('.lc-prompt') ? q('.lc-prompt').value : null,
    sendDisabled: q('.lc-send') ? q('.lc-send').disabled : null,
    stopShown: shown(q('.lc-stop')),
    progressLabel: q('.lc-progress-label') ? q('.lc-progress-label').textContent.trim() : '',
    progressDetail: q('.lc-progress-detail') ? q('.lc-progress-detail').textContent.trim() : '',
    progressValue: q('.lc-progress-value') ? q('.lc-progress-value').textContent.trim() : '',
    progressNum: q('.lc-progress') ? Number(q('.lc-progress').value) : -1,
  };
}"""

OVERFLOW_JS = """() => {
  const host = document.getElementById('host');
  const root = host.querySelector('.lc-root');
  const rr = root.getBoundingClientRect();
  const hr = host.getBoundingClientRect();
  const offenders = [];
  for (const el of root.querySelectorAll('*')) {
    if (el.classList.contains('lc-sr')) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    if (r.left < rr.left - 1 || r.right > rr.right + 1) {
      const cls = String(el.className || '').trim().split(/\\s+/).filter(Boolean).join('.');
      offenders.push(el.tagName.toLowerCase() + (cls ? '.' + cls : '') +
        ' [' + Math.round(r.left) + '..' + Math.round(r.right) + '] vs [' +
        Math.round(rr.left) + '..' + Math.round(rr.right) + ']');
    }
  }
  return {
    viewport: window.innerWidth,
    docScroll: document.documentElement.scrollWidth,
    bodyScroll: document.body.scrollWidth,
    rootClient: root.clientWidth,
    rootScroll: root.scrollWidth,
    rootWidth: Math.round(rr.width),
    hostWidth: Math.round(hr.width),
    hostLeft: Math.round(hr.left),
    hostRight: Math.round(hr.right),
    offenders: offenders.slice(0, 10),
  };
}"""


PREP_JS = """async () => {
    const cssHref = new URL('/assets/play/local-chat.css', location.href).href;
    let link = [...document.querySelectorAll('link[rel="stylesheet"]')].find(l => l.href === cssHref);
    if (!link) {
        link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = '/assets/play/local-chat.css';
        document.head.append(link);
    }
    if (!link.sheet) {
        await new Promise((resolve, reject) => {
            link.addEventListener('load', resolve, { once: true });
            link.addEventListener('error', () => reject(new Error('local-chat.css failed to load')), { once: true });
        });
    }
    document.documentElement.style.cssText = 'margin:0;padding:0;background:#f8f9f8;overflow-x:visible';
    const s = document.body.style;
    s.cssText = 'margin:0;padding:16px;box-sizing:border-box;background:#f8f9f8;display:block;width:auto;max-width:none;min-height:0;overflow-x:visible';
    const host = document.createElement('div');
    host.id = 'host';
    host.style.cssText = 'width:700px;max-width:100%;margin:0 auto';
    document.body.replaceChildren(host);
    return true;
}"""


def main():
    opts = parse_args(sys.argv[1:])
    profile = opts['profile']
    if opts['fresh']:
        shutil.rmtree(profile, ignore_errors=True)
    shots = opts['shots']
    if shots:
        shots.mkdir(parents=True, exist_ok=True)

    server = None
    virtual_page = False
    if opts['base']:
        base = opts['base']
    else:
        server = start_server(8000)
        if server is not None:
            base = 'http://127.0.0.1:8000'
            virtual_page = True
        elif serves_repo('http://127.0.0.1:8000'):
            # Another local server (for example the one used by check-multiverse.py)
            # already serves this repository on the cached origin.
            base = 'http://127.0.0.1:8000'
        else:
            server = start_server(0)
            base = f'http://127.0.0.1:{server.server_address[1]}'
            virtual_page = True
    page_path = '/__local-chat-test.html' if virtual_page else '/multiverse.html'
    print(f'serving {ROOT} at {base} (page {page_path}, profile {profile})')

    started_all = time.time()
    external_hosts = set()

    def shot(page, name):
        if shots:
            page.locator('#host').screenshot(path=str(shots / f'{name}.png'))

    def external_requests(requests):
        return [
            url for url in requests
            if not url.startswith(base) and not url.startswith(('data:', 'blob:', 'about:'))
        ]

    def assert_no_overflow(page, width, label):
        metrics = page.evaluate(OVERFLOW_JS)
        assert metrics['docScroll'] <= metrics['viewport'] + 1, (label, metrics)
        assert metrics['bodyScroll'] <= metrics['viewport'] + 1, (label, metrics)
        assert abs(metrics['hostWidth'] - width) <= 1, (label, metrics)
        assert metrics['hostLeft'] >= -1 and metrics['hostRight'] <= metrics['viewport'] + 1, (label, metrics)
        assert metrics['rootScroll'] <= metrics['rootClient'] + 1, (label, metrics)
        assert not metrics['offenders'], (label, metrics['offenders'])
        print(f"  overflow ok: {label} (container {metrics['rootWidth']}px, viewport {metrics['viewport']}px)")

    def set_container(page, width, narrow):
        page.evaluate(
            """({ width, narrow }) => {
                document.body.style.padding = narrow ? '0' : '16px';
                document.getElementById('host').style.width = width + 'px';
            }""",
            {'width': width, 'narrow': narrow},
        )
        page.set_viewport_size({'width': 320, 'height': 800} if narrow else {'width': 1280, 'height': 900})
        page.wait_for_timeout(180)

    with sync_playwright() as pw:
        ctx = pw.chromium.launch_persistent_context(
            str(profile), headless=not opts['headed'], viewport={'width': 1280, 'height': 900}
        )
        try:
            page = ctx.pages[0] if ctx.pages else ctx.new_page()
            page.set_default_timeout(30000)
            errors, requests = [], []
            page.on('pageerror', lambda error: errors.append('pageerror: ' + str(error)))
            page.on('console', lambda message: errors.append('console: ' + message.text) if message.type == 'error' else None)
            page.on('request', lambda request: requests.append(request.url))

            page.goto(base + page_path, wait_until='load')
            page.wait_for_timeout(250)

            # Prepare a clean host container on the same origin and load the CSS via <link>.
            page.evaluate(PREP_JS)
            page.wait_for_timeout(150)
            assert not external_requests(requests), ('external request during page setup', external_requests(requests))

            # ---- Mount (strict opt-in gate) ----
            exports = page.evaluate(
                """async () => {
                    const mod = await import('/assets/play/local-chat.js');
                    window.__lc = mod.mountLocalChat(document.getElementById('host'));
                    return Object.keys(mod);
                }"""
            )
            assert 'mountLocalChat' in exports, exports
            page.wait_for_timeout(400)
            assert not external_requests(requests), ('external request on mount', external_requests(requests))
            assert page.evaluate("getComputedStyle(document.querySelector('#host .lc-root')).borderTopLeftRadius") != '0px'
            state = page.evaluate(ROOT_STATE_JS)
            assert state['consent'] and not state['chat'], state
            assert state['actions'] and not state['declined'] and not state['progress'] and not state['error'], state
            assert state['note'] == 'Model not loaded.', state
            assert state['turns'] == 0, state
            print('opt-in gate ok: no external requests before setup; consent card visible')

            # Full-page link stays internal and same-tab.
            link = page.locator('#host .lc-full-link')
            assert link.count() == 1
            assert link.get_attribute('href') == 'multiverse.html', link.get_attribute('href')
            assert link.get_attribute('target') is None
            assert link.inner_text().strip() == 'Open full page ↗'
            assert page.locator('#host .lc-consent a[target="_blank"]').count() == 2  # external references only
            print('full page link ok:', link.get_attribute('href'), '| same tab')

            # Accessible button/textbox names.
            setup_btn = page.get_by_role('button', name='Set up local model')
            skip_btn = page.get_by_role('button', name='Not now')
            assert setup_btn.is_visible() and skip_btn.is_visible()
            assert page.locator('#host [role="alert"]').count() == 1
            assert page.locator('#host [role="status"][aria-live="polite"]').count() >= 1

            # 700px consent layout.
            assert_no_overflow(page, 700, 'consent @ 700')
            shot(page, '01-consent-700')

            # 320px consent layout.
            set_container(page, 320, True)
            assert_no_overflow(page, 320, 'consent @ 320')
            shot(page, '02-consent-320')
            set_container(page, 700, False)
            assert not external_requests(requests), ('external request after resize', external_requests(requests))

            # ---- Not now / reopen ----
            skip_btn.click()
            page.wait_for_timeout(80)
            state = page.evaluate(ROOT_STATE_JS)
            assert state['declined'] and state['consent'] and not state['actions'] and not state['progress'], state
            assert 'Local model is off.' in page.locator('#host .lc-declined').inner_text()
            assert not external_requests(requests), ('external request after Not now', external_requests(requests))
            reopen = page.get_by_role('button', name='Setup options')
            assert reopen.is_visible()
            reopen.click()
            page.wait_for_timeout(80)
            state = page.evaluate(ROOT_STATE_JS)
            assert state['actions'] and not state['declined'] and state['note'] == 'Model not loaded.', state
            assert not external_requests(requests), ('external request after reopen', external_requests(requests))
            print('Not now / reopen ok')

            # ---- Cancel setup (start and cancel in the same task, before import resolves) ----
            page.evaluate(
                """() => {
                    const root = document.querySelector('#host .lc-root');
                    root.querySelector('.lc-setup-start').click();
                    root.querySelector('.lc-setup-cancel').click();
                }"""
            )
            state = page.evaluate(ROOT_STATE_JS)
            assert state['actions'] and not state['progress'] and not state['error'] and not state['chat'], state
            assert 'Setup cancelled' in state['note'], state
            assert state['startDisabled'] is False, state
            page.wait_for_timeout(1200)  # let the already-started dynamic import settle
            state = page.evaluate(ROOT_STATE_JS)
            assert state['actions'] and not state['declined'] and not state['progress'] and not state['error'] and not state['chat'], state
            assert state['note'] == 'Setup cancelled.', state
            assert state['pill'] == 'Model off', state
            assert not errors, errors
            print('cancel setup ok: UI reset, no errors')

            # ---- Cached setup ----
            setup_btn = page.get_by_role('button', name='Set up local model')
            setup_btn.click()
            setup_started = time.time()
            saw_progress = False
            while time.time() - setup_started < 420:
                state = page.evaluate(ROOT_STATE_JS)
                if state['chat']:
                    break
                if state['error']:
                    raise SystemExit('setup failed: ' + state['errorText'])
                if state['progress']:
                    saw_progress = True
                page.wait_for_timeout(100)
            else:
                raise SystemExit('setup did not finish within 420 s')
            ready_seconds = time.time() - setup_started
            print(f'model ready in {ready_seconds:.1f} s (progress UI seen during setup: {saw_progress})')

            state = page.evaluate(ROOT_STATE_JS)
            assert state['chat'] and not state['consent'], state
            assert not errors, errors
            assert page.locator('#host .lc-model-status').inner_text().strip() == 'LFM2.5-350M · running locally'
            assert page.get_by_role('button', name='Unload model').is_visible()
            textbox = page.get_by_role('textbox', name='Message the agent team')
            assert textbox.is_enabled()
            assert not state['stopShown'] and not state['sendDisabled'], state
            chips = page.locator('#host .lc-chip')
            assert chips.count() == 3, chips.count()
            chip_texts = [chips.nth(i).inner_text().strip() for i in range(3)]
            assert chip_texts == [
                SUGGESTION_1,
                SUGGESTION_2,
                'Suggest a rollback check for a database migration.',
            ], chip_texts
            assert page.locator('#host .lc-empty').is_visible()
            assert page.locator('#host .lc-thread[role="region"]').count() == 1

            ext = external_requests(requests)
            hosts = {re.sub(r'^https?://([^/]+).*$', r'\1', url) for url in ext}
            external_hosts |= hosts
            allowed_hosts = ('cdn.jsdelivr.net', 'huggingface.co', 'hf.co')
            assert all(any(h == a or h.endswith('.' + a) for a in allowed_hosts) for h in hosts), hosts
            print('external hosts after opt-in:', ', '.join(sorted(hosts)) or '(none; served from browser cache)')

            assert_no_overflow(page, 700, 'chat ready @ 700')
            shot(page, '03-chat-ready-700')

            # ---- One full team turn via suggestion chip ----
            assert chips.nth(0).is_enabled()
            chips.nth(0).click()
            assert textbox.input_value() == SUGGESTION_1, textbox.input_value()
            assert page.locator('#host .lc-hint').inner_text().startswith(f'{len(SUGGESTION_1)} / 500')
            assert_no_overflow(page, 700, 'chat composing @ 700')

            turn_started = time.time()
            page.get_by_role('button', name='Send to team').click()
            page.wait_for_function(
                """() => {
                    const status = document.querySelector('#host .lc-chat-status').textContent;
                    return status.startsWith('Team finished') || status.includes('could not finish');
                }""",
                timeout=180000,
            )
            turn_seconds = time.time() - turn_started
            state = page.evaluate(ROOT_STATE_JS)
            assert state['status'].startswith('Team finished'), state['status']
            assert not errors, errors

            turns = page.locator('#host .lc-turn')
            assert turns.count() == 1, turns.count()
            turn = turns.nth(0)
            assert turn.locator('.lc-user-text').inner_text() == SUGGESTION_1
            cards = turn.locator('.lc-agent')
            assert cards.count() == 3, cards.count()
            for index, agent in enumerate(('planner', 'reviewer', 'tester')):
                card = cards.nth(index)
                assert card.get_attribute('data-agent') == agent, card.get_attribute('data-agent')
                agent_state = card.locator('.lc-state').inner_text().strip()
                assert agent_state == 'Done', (agent, agent_state)
                text = card.locator('.lc-agent-text').inner_text().strip()
                assert text, ('empty agent response', agent)
                meta = card.locator('.lc-agent-meta').inner_text().strip()
                assert re.search(r'\d+(?:\.\d+)?\s*s', meta), (agent, meta)
                print(f"  {agent:8s} [{meta}]: {text.replace(chr(10), ' / ')[:170]}")
            print(f"turn ok in {turn_seconds:.1f} s: {state['status']}")

            textbox = page.get_by_role('textbox', name='Message the agent team')
            assert textbox.is_enabled() and textbox.input_value() == ''
            assert page.locator('#host .lc-send').is_enabled()
            assert not state['stopShown'], state
            for i in range(3):
                assert chips.nth(i).is_enabled()

            # 320px with a finished transcript.
            shot(page, '04-chat-turn-700')
            set_container(page, 320, True)
            assert_no_overflow(page, 320, 'chat with transcript @ 320')
            tops = page.evaluate(
                """() => [...document.querySelectorAll('#host .lc-turn .lc-agent')]
                    .slice(0, 3).map(el => Math.round(el.getBoundingClientRect().top))"""
            )
            assert len(set(tops)) == 3 and tops == sorted(tops), ('agent cards should stack at 320px', tops)
            shot(page, '05-chat-turn-320')
            set_container(page, 700, False)
            assert_no_overflow(page, 700, 'chat with transcript @ 700')

            # ---- Empty prompt ----
            textbox.fill('   ')
            page.get_by_role('button', name='Send to team').click()
            page.wait_for_function(
                "() => document.querySelector('#host .lc-chat-status').textContent === 'Enter a request first.'",
                timeout=5000,
            )
            assert turns.count() == 1, 'empty prompt must not add a turn'
            assert textbox.is_enabled() and page.locator('#host .lc-send').is_enabled()
            print('empty prompt ok')

            # ---- Stop on a second prompt ----
            textbox.fill(SUGGESTION_2)
            stop_started = time.time()
            page.get_by_role('button', name='Send to team').click()
            page.wait_for_function(
                """() => {
                    const root = document.querySelector('#host .lc-root');
                    return !root.querySelector('.lc-stop').hidden &&
                        root.querySelector('.lc-chat-status').textContent.includes('is writing');
                }""",
                timeout=30000,
            )
            state = page.evaluate(ROOT_STATE_JS)
            assert state['promptDisabled'] and state['sendDisabled'] and state['stopShown'], state
            page.get_by_role('button', name='Stop').click()
            page.wait_for_function(
                """() => {
                    const status = document.querySelector('#host .lc-chat-status').textContent;
                    return status.startsWith('Stopped') || status.startsWith('Team finished') || status.includes('could not finish');
                }""",
                timeout=45000,
            )
            stop_seconds = time.time() - stop_started
            state = page.evaluate(ROOT_STATE_JS)
            assert state['status'].startswith('Stopped'), state['status']
            assert not errors, errors
            assert turns.count() == 2, turns.count()
            turn2 = turns.nth(1)
            assert turn2.locator('.lc-user-text').inner_text() == SUGGESTION_2
            cards2 = turn2.locator('.lc-agent')
            states2, texts2 = [], []
            for index in range(3):
                card = cards2.nth(index)
                agent_state = card.locator('.lc-state').inner_text().strip()
                text = card.locator('.lc-agent-text').inner_text().strip()
                states2.append(agent_state)
                texts2.append(text)
                assert agent_state in ('Stopped', 'Done'), ('unexpected state after Stop', index, agent_state)
                assert text, ('empty text after Stop', index)
            assert 'Stopped' in states2, states2
            page.wait_for_timeout(400)
            states_after = [cards2.nth(i).locator('.lc-state').inner_text().strip() for i in range(3)]
            assert states_after == states2, ('state changed after stop settled', states2, states_after)
            textbox = page.get_by_role('textbox', name='Message the agent team')
            state = page.evaluate(ROOT_STATE_JS)
            assert textbox.is_enabled() and state['promptDisabled'] is False, state
            assert state['sendDisabled'] is False and not state['stopShown'], state
            assert textbox.input_value() == '', 'stopped prompt should leave composer cleared'
            for i in range(3):
                assert chips.nth(i).is_enabled(), 'chips should be re-enabled after Stop'
            print(f"stop ok in {stop_seconds:.1f} s: states={states2}; {state['status']}")
            for index, agent in enumerate(('planner', 'reviewer', 'tester')):
                print(f"  {agent:8s} [{states2[index]}]: {texts2[index].replace(chr(10), ' / ')[:120]}")

            # ---- Unload returns to opt-in ----
            page.get_by_role('button', name='Unload model').click()
            page.wait_for_function(
                """() => {
                    const root = document.querySelector('#host .lc-root');
                    return root.querySelector('.lc-chat').hidden && !root.querySelector('.lc-consent').hidden;
                }""",
                timeout=30000,
            )
            page.wait_for_timeout(200)
            state = page.evaluate(ROOT_STATE_JS)
            assert state['consent'] and not state['chat'], state
            assert state['actions'] and not state['declined'] and not state['progress'] and not state['error'], state
            assert 'cached' in state['note'], state['note']
            assert state['pill'] == 'Model off', state
            assert state['turns'] == 0 and state['promptValue'] == '', state
            assert not errors, errors
            assert_no_overflow(page, 700, 'consent after unload @ 700')
            print('unload ok:', state['note'])

            # ---- destroy() and custom fullPageHref ----
            page.evaluate("() => window.__lc.destroy()")
            assert page.locator('#host .lc-root').count() == 0
            before = len(external_requests(requests))
            exports = page.evaluate(
                """async () => {
                    const mod = await import('/assets/play/local-chat.js');
                    window.__lc = mod.mountLocalChat(document.getElementById('host'), { fullPageHref: 'multiverse.html#how' });
                    return Object.keys(mod);
                }"""
            )
            page.wait_for_timeout(350)
            link2 = page.locator('#host .lc-full-link')
            assert link2.get_attribute('href') == 'multiverse.html#how', link2.get_attribute('href')
            assert link2.get_attribute('target') is None
            assert link2.inner_text().strip() == 'Open full page ↗'
            assert len(external_requests(requests)) == before, 'remount must not make external requests'
            assert_no_overflow(page, 700, 'remounted consent @ 700')
            page.evaluate("() => window.__lc.destroy()")
            assert page.locator('#host .lc-root').count() == 0
            page.wait_for_timeout(150)
            print('destroy + fullPageHref option ok')

            # ---- Setup failure alert + retry (fresh page so the first CDN import can fail) ----
            errpage = ctx.new_page()
            errpage.set_default_timeout(30000)
            errpage_errors = []
            errpage.on('pageerror', lambda error: errpage_errors.append('pageerror: ' + str(error)))
            errpage.on('console', lambda message: errpage_errors.append('console: ' + message.text) if message.type == 'error' else None)
            block = {'on': True}

            def fail_cdn(route):
                if block['on'] and 'cdn.jsdelivr.net' in route.request.url:
                    route.abort()
                else:
                    route.continue_()

            errpage.route('**/*', fail_cdn)
            errpage.goto(base + page_path, wait_until='load')
            errpage.evaluate(PREP_JS)
            errpage.evaluate(
                """async () => {
                    const mod = await import('/assets/play/local-chat.js');
                    window.__lc = mod.mountLocalChat(document.getElementById('host'));
                }"""
            )
            errpage.wait_for_timeout(250)
            errpage.get_by_role('button', name='Set up local model').click()
            errpage.wait_for_selector('#host .lc-setup-error:not([hidden])', timeout=15000)
            err = errpage.evaluate(
                """() => {
                    const root = document.querySelector('#host .lc-root');
                    return {
                        text: root.querySelector('.lc-error-text').textContent.trim(),
                        role: root.querySelector('.lc-setup-error').getAttribute('role'),
                        actions: !root.querySelector('.lc-setup-actions').hidden,
                        note: root.querySelector('.lc-setup-note').textContent.trim(),
                        startDisabled: root.querySelector('.lc-setup-start').disabled,
                        retry: root.querySelector('.lc-error-retry').textContent.trim(),
                    };
                }"""
            )
            assert err['role'] == 'alert' and err['text'].startswith('Setup failed:'), err
            assert err['actions'] and not err['startDisabled'] and err['retry'] == 'Retry setup', err
            # The browser logs the intentionally aborted request; nothing else may be reported.
            unexpected = [e for e in errpage_errors if 'jsdelivr' not in e and 'ERR_FAILED' not in e and 'module script' not in e.lower()]
            assert not unexpected, unexpected
            errpage_errors.clear()
            block['on'] = False
            errpage.get_by_role('button', name='Retry setup').click()
            for _ in range(240):
                retry_state = errpage.evaluate(ROOT_STATE_JS)
                if retry_state['chat']:
                    break
                if retry_state['error']:
                    raise SystemExit('retry setup failed: ' + retry_state['errorText'])
                errpage.wait_for_timeout(500)
            else:
                raise SystemExit('retry setup did not finish within 120 s')
            assert not errpage_errors, errpage_errors
            print('setup error alert + retry ok')
            errpage.close()

            assert not errors, errors
            elapsed = time.time() - started_all
            print(f'ALL LOCAL CHAT CHECKS PASSED in {elapsed:.1f} s (setup {ready_seconds:.1f} s, turn {turn_seconds:.1f} s, stop {stop_seconds:.1f} s)')
        finally:
            ctx.close()
            if server is not None:
                server.shutdown()
                server.server_close()


if __name__ == '__main__':
    main()
