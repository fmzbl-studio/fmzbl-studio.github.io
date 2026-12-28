"""Check the Cedron visual sandbox (templates, renderer, worker, layout).

Starts a local http.server on a free port for the repository, loads a
same-origin harness page, runs every template in assets/play/visual-templates.json
through assets/play/worker.js, renders the result with visual-preview.js and
exercises the documented interactions and responsive widths. When the local
cedr binary is available, every template is also executed with `cedr --safe`.
"""
from __future__ import annotations

import functools
import json
import subprocess
import sys
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
TEMPLATES_PATH = ROOT / "assets" / "play" / "visual-templates.json"
FRES = Path.home() / "code" / "cedron" / "target" / "debug" / "cedr"
WIDTHS = [320, 390, 760, 1280]
TONES = {"ok", "warn", "bad", "neutral"}
PANEL_TYPES = {"checklist", "bars", "table", "form", "timeline", "log"}

HARNESS_HTML = """<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Visual preview check harness</title>
<link rel="icon" href="data:,">
<style>html,body{margin:0;padding:0;background:#f8f9f8}#mount{width:100%;max-width:100%}</style>
</head><body><div id="mount"></div></body></html>"""


# ---- Cedron document validation --------------------------------------

def validate_doc(doc, where):
    assert isinstance(doc, dict), f"{where}: document must be an object"
    for key in ("title", "subtitle", "badge", "metrics", "panels", "actions"):
        assert key in doc, f"{where}: missing {key}"
    assert isinstance(doc["title"], str) and doc["title"].strip(), f"{where}: title"
    assert isinstance(doc["subtitle"], str), f"{where}: subtitle"

    badge = doc["badge"]
    assert isinstance(badge, dict), f"{where}: badge"
    assert isinstance(badge.get("text"), str) and badge["text"].strip(), f"{where}: badge.text"
    assert badge.get("tone") in TONES, f"{where}: badge.tone {badge.get('tone')!r}"

    assert isinstance(doc["metrics"], list), f"{where}: metrics"
    for metric in doc["metrics"]:
        assert isinstance(metric, dict), f"{where}: metric"
        assert isinstance(metric.get("label"), str), f"{where}: metric.label"
        assert isinstance(metric.get("value"), str), f"{where}: metric.value"
        if "delta" in metric:
            assert isinstance(metric["delta"], str), f"{where}: metric.delta"
        if "tone" in metric:
            assert metric["tone"] in TONES, f"{where}: metric.tone"

    assert isinstance(doc["panels"], list) and doc["panels"], f"{where}: panels"
    for panel in doc["panels"]:
        assert isinstance(panel, dict), f"{where}: panel"
        kind = panel.get("type")
        assert kind in PANEL_TYPES, f"{where}: panel type {kind!r}"
        assert isinstance(panel.get("title"), str), f"{where}: panel title"
        if kind == "checklist":
            for item in panel["items"]:
                assert isinstance(item["label"], str), f"{where}: checklist label"
                assert "detail" not in item or isinstance(item["detail"], str), f"{where}: checklist detail"
                assert item.get("status") in TONES, f"{where}: checklist status"
        elif kind == "bars":
            assert isinstance(panel["labels"], list) and isinstance(panel["values"], list), f"{where}: bars"
            assert len(panel["labels"]) == len(panel["values"]), f"{where}: bars lengths"
            assert all(isinstance(label, str) for label in panel["labels"]), f"{where}: bars labels"
            assert all(isinstance(value, int) and not isinstance(value, bool) for value in panel["values"]), f"{where}: bars values"
            assert "unit" not in panel or isinstance(panel["unit"], str), f"{where}: bars unit"
        elif kind == "table":
            columns = panel["columns"]
            assert isinstance(columns, list) and all(isinstance(c, str) for c in columns), f"{where}: table columns"
            for row in panel["rows"]:
                assert isinstance(row, list) and len(row) == len(columns), f"{where}: table row width"
                for cell in row:
                    assert isinstance(cell, (str, int)) and not isinstance(cell, bool), f"{where}: table cell"
        elif kind == "form":
            for field in panel["fields"]:
                assert isinstance(field.get("id"), str) and field["id"], f"{where}: field id"
                assert isinstance(field.get("label"), str), f"{where}: field label"
                assert field.get("type") in {"text", "select", "toggle"}, f"{where}: field type"
                if field["type"] == "toggle":
                    assert isinstance(field.get("value"), bool), f"{where}: toggle value"
                else:
                    assert isinstance(field.get("value"), str), f"{where}: field value"
                if field["type"] == "select":
                    assert isinstance(field.get("options"), list), f"{where}: select options"
                    assert all(isinstance(option, str) for option in field["options"]), f"{where}: select options"
                if "hint" in field:
                    assert isinstance(field["hint"], str), f"{where}: field hint"
            for action in panel.get("actions", []):
                assert isinstance(action.get("id"), str) and isinstance(action.get("label"), str), f"{where}: form action"
                assert "primary" not in action or action["primary"] is True, f"{where}: form action primary"
        elif kind == "timeline":
            for item in panel["items"]:
                assert isinstance(item.get("time"), str) and isinstance(item.get("title"), str), f"{where}: timeline item"
                assert "detail" not in item or isinstance(item["detail"], str), f"{where}: timeline detail"
                assert "tone" not in item or item["tone"] in TONES, f"{where}: timeline tone"
        elif kind == "log":
            assert all(isinstance(line, str) for line in panel["lines"]), f"{where}: log lines"

    for action in doc["actions"]:
        assert isinstance(action.get("id"), str) and isinstance(action.get("label"), str), f"{where}: action"
        assert "primary" not in action or action["primary"] is True, f"{where}: action primary"


def panel_of(doc, kind):
    return next((panel for panel in doc["panels"] if panel["type"] == kind), None)


# ---- Local server ------------------------------------------------------------

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):  # noqa: A003 - stdlib signature
        pass


def start_server():
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    server.daemon_threads = True
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, f"http://127.0.0.1:{server.server_address[1]}"


# ---- Cedron CLI checks ------------------------------------------------

def run_fres(path, request=None):
    cmd = [str(FRES), "--safe", str(path)]
    if request is not None:
        cmd.append(json.dumps(request))
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=20)
    assert proc.returncode == 0, f"cedr failed for {path.name} {request!r}: {proc.stderr.strip()}"
    assert not proc.stderr.strip(), f"cedr stderr for {path.name}: {proc.stderr.strip()}"
    try:
        doc = json.loads(proc.stdout)
    except json.JSONDecodeError as error:
        raise AssertionError(f"cedr output for {path.name} is not JSON: {proc.stdout[:200]!r}") from error
    validate_doc(doc, f"cedr {path.name} {request or 'view'}")
    return doc


def cedr_checks(templates):
    if not FRES.is_file():
        print(f"cedr: skipped (not found at {FRES})")
        return
    print(f"cedr: {FRES}")
    with tempfile.TemporaryDirectory() as tmp:
        paths = {}
        for tpl in templates:
            path = Path(tmp) / f"{tpl['id']}.cedr"
            path.write_text(tpl["source"], encoding="utf-8")
            compiled = subprocess.run([str(FRES), "--check", str(path)], capture_output=True, text=True, timeout=20)
            assert compiled.returncode == 0, f"cedr --check {tpl['id']}: {compiled.stderr.strip()}"
            paths[tpl["id"]] = path

        # release-desk
        path = paths["release-desk"]
        view = run_fres(path)
        assert view["badge"]["tone"] == "warn" and "ready" in view["badge"]["text"].lower(), view["badge"]
        rerun = run_fres(path, {"action": "rerun", "fields": {}})
        assert "Checks rerun" in [item["title"] for item in panel_of(rerun, "timeline")["items"]]
        approved = run_fres(path, {"action": "approve", "fields": {}})
        assert approved["badge"]["tone"] == "ok" and "approved" in approved["badge"]["text"].lower(), approved["badge"]
        assert "Approval recorded" in [item["label"] for item in panel_of(approved, "checklist")["items"]]
        assert "Release approved" in [item["title"] for item in panel_of(approved, "timeline")["items"]]
        print("cedr release-desk: view, rerun, approve ok")

        # invoice-review
        path = paths["invoice-review"]
        view = run_fres(path)
        assert view["badge"]["tone"] == "neutral"
        cleared = run_fres(path, {"action": "validate", "fields": {"amounts": "1250 300 75", "note": "PO 4471"}})
        assert cleared["badge"]["tone"] == "ok" and "cleared" in cleared["badge"]["text"].lower()
        assert panel_of(cleared, "table")["rows"] == [[1, 1250, "$12.50"], [2, 300, "$3.00"], [3, 75, "$0.75"]]
        assert any(metric["value"] == "$16.25" for metric in cleared["metrics"])
        form = panel_of(cleared, "form")
        assert {field["id"]: field["value"] for field in form["fields"]} == {"amounts": "1250 300 75", "note": "PO 4471"}
        rejected = run_fres(path, {"action": "validate", "fields": {"amounts": "1250 abc 75", "note": "Line 2 pending"}})
        assert rejected["badge"]["tone"] == "bad" and "rejected" in rejected["badge"]["text"].lower()
        assert panel_of(rejected, "table") is None
        assert all("$" not in metric["value"] for metric in rejected["metrics"])
        assert any("abc" in item["label"] for item in panel_of(rejected, "checklist")["items"])
        form = panel_of(rejected, "form")
        assert {field["id"]: field["value"] for field in form["fields"]} == {"amounts": "1250 abc 75", "note": "Line 2 pending"}
        reset = run_fres(path, {"action": "reset", "fields": {"amounts": "1 2"}})
        assert reset["badge"]["tone"] == "neutral" and panel_of(reset, "form")["fields"][0]["value"] == "1250 300 75"
        print("cedr invoice-review: view, validate valid/invalid, reset ok")

        # commit-guard
        path = paths["commit-guard"]
        view = run_fres(path)
        assert view["badge"]["tone"] == "neutral"
        assert panel_of(view, "form")["fields"][0]["value"] == "APP-42 Release check"
        passed = run_fres(path, {"action": "check", "fields": {"title": "APP-42 Release check"}})
        assert passed["badge"]["tone"] == "ok" and passed["badge"]["text"] == "Pass"
        assert any(metric["label"] == "Length" and metric["value"] == "20" for metric in passed["metrics"])
        bad_prefix = run_fres(path, {"action": "check", "fields": {"title": "fix login"}})
        assert bad_prefix["badge"]["tone"] == "bad" and bad_prefix["badge"]["text"] == "Fail"
        too_long = run_fres(path, {"action": "check", "fields": {"title": "APP-42 Fix release check"}})
        assert too_long["badge"]["tone"] == "bad" and too_long["badge"]["text"] == "Fail"
        boundary = run_fres(path, {"action": "check", "fields": {"title": "APP-1234567890123456"}})
        assert boundary["badge"]["tone"] == "ok"
        over = run_fres(path, {"action": "check", "fields": {"title": "APP-12345678901234567"}})
        assert over["badge"]["tone"] == "bad"
        print("cedr commit-guard: view, pass, prefix fail, length fail, boundary ok")


# ---- Browser harness ---------------------------------------------------------

HARNESS_JS = r"""
async () => {
  window.__vp = await import('/assets/play/visual-preview.js');
  window.__wasmModule = null;
  window.__actions = [];
  window.__pending = null;
  window.__actionError = null;

  // worker.js returns the program's string value with the runtime's string
  // quoting (the same format bench.js decodes); unwrap it to raw JSON text.
  window.__decodeWorkerValue = (value) => {
    if (typeof value !== 'string') return String(value ?? '');
    if (value.startsWith('"') && value.endsWith('"')) {
      try { return JSON.parse(value); } catch { /* keep raw */ }
    }
    return value;
  };

  window.__runWorker = (source, request) => new Promise((resolve, reject) => {
    const worker = new Worker('/assets/play/worker.js', { type: 'module' });
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate();
      fn(value);
    };
    const timer = setTimeout(() => finish(reject, new Error('worker timed out after 5 seconds')), 5000);
    worker.onmessage = ({ data }) => {
      if (data.ready) { window.__wasmModule = data.module; return; }
      if (Object.prototype.hasOwnProperty.call(data, 'error')) {
        finish(reject, new Error(data.error));
        return;
      }
      finish(resolve, window.__decodeWorkerValue(data.value));
    };
    worker.onerror = (event) => finish(reject, new Error(event.message || 'worker failed'));
    worker.postMessage({ module: window.__wasmModule, source, args: [JSON.stringify(request)] });
  });

  window.__show = (container, source, doc) => {
    window.__vp.renderVisual(container, doc, {
      onAction: (actionId, fields) => {
        window.__actions.push({ action: actionId, fields });
        window.__pending = window.__runWorker(source, { action: actionId, fields })
          .then((value) => { window.__show(container, source, JSON.parse(value)); })
          .catch((error) => { window.__actionError = String(error); throw error; });
        return window.__pending;
      }
    });
  };

  window.__mount = async (source, request) => {
    window.__actions = [];
    window.__pending = null;
    window.__actionError = null;
    const container = document.getElementById('mount');
    const value = await window.__runWorker(source, request);
    const doc = JSON.parse(value);
    window.__show(container, source, doc);
    return doc;
  };

  window.__layoutReport = (width) => {
    const mount = document.getElementById('mount');
    const rootEl = document.documentElement;
    const offenders = [];
    const label = (el) => el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).join('.') : '');
    if (rootEl.scrollWidth > rootEl.clientWidth) {
      offenders.push(`document scrollWidth ${rootEl.scrollWidth} > clientWidth ${rootEl.clientWidth}`);
    }
    if (mount.scrollWidth > mount.clientWidth + 1) {
      offenders.push(`mount scrollWidth ${mount.scrollWidth} > clientWidth ${mount.clientWidth}`);
    }
    for (const el of mount.querySelectorAll('*')) {
      const style = getComputedStyle(el);
      if (style.position === 'absolute' || style.position === 'fixed') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      if (rect.right > rootEl.clientWidth + 0.5 || rect.left < -0.5) {
        let parent = el.parentElement;
        let clipped = false;
        while (parent && parent !== mount) {
          const ps = getComputedStyle(parent);
          if (/(auto|scroll|hidden|clip)/.test(ps.overflowX)) { clipped = true; break; }
          parent = parent.parentElement;
        }
        if (!clipped) offenders.push(`${label(el)} left=${rect.left.toFixed(1)} right=${rect.right.toFixed(1)} client=${rootEl.clientWidth}`);
      }
      if (typeof el.scrollWidth === 'number' && el.scrollWidth > el.clientWidth + 1) {
        const clipsX = /(auto|scroll|hidden|clip)/.test(style.overflowX);
        if (!clipsX && el !== mount) {
          offenders.push(`${label(el)} content scrollWidth ${el.scrollWidth} > width ${el.clientWidth}`);
        }
      }
    }
    return { clientWidth: rootEl.clientWidth, scrollWidth: rootEl.scrollWidth, offenders: offenders.slice(0, 8) };
  };
}
"""


def last_action(page):
    return page.evaluate("() => window.__actions[window.__actions.length - 1] || null")


def text_of(page, selector):
    return page.locator(selector).first.inner_text()


def check_widths(page, state, widths=WIDTHS):
    for width in widths:
        page.set_viewport_size({"width": width, "height": 900})
        page.evaluate("() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
        report = page.evaluate("(width) => window.__layoutReport(width)", width)
        assert report["clientWidth"] <= width, f"{state} @{width}: clientWidth {report['clientWidth']}"
        assert not report["offenders"], f"{state} @{width}: horizontal overflow {report['offenders']}"
    page.set_viewport_size({"width": 1280, "height": 900})
    page.evaluate("() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))")


def mount(page, tpl, request):
    doc = page.evaluate(
        "([source, request]) => window.__mount(source, request)",
        [tpl["source"], request],
    )
    validate_doc(doc, f"worker {tpl['id']} {request}")
    return doc


def browser_checks(base, templates):
    by_id = {tpl["id"]: tpl for tpl in templates}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path="/usr/bin/brave-browser", args=["--no-sandbox","--headless=new"])
        page = browser.new_page(viewport={"width": 1280, "height": 900})
        page.set_default_timeout(15000)
        errors = []
        page.on("pageerror", lambda error: errors.append(f"pageerror: {error}"))
        page.on("console", lambda msg: errors.append(f"console: {msg.text}") if msg.type == "error" else None)
        page.on("response", lambda response: errors.append(f"http {response.status}: {response.url}") if response.status >= 400 else None)

        page.route("**/__visual_check__.html", lambda route: route.fulfill(
            status=200, content_type="text/html; charset=utf-8", body=HARNESS_HTML))
        page.goto(f"{base}/__visual_check__.html")
        page.evaluate(HARNESS_JS)

        # Templates load through the same-origin fetch used by the workbench.
        fetched = page.evaluate("() => fetch('/assets/play/visual-templates.json').then((r) => r.json())")
        assert [tpl["id"] for tpl in fetched] == [tpl["id"] for tpl in templates], "fetched templates differ from file"

        # ---- release-desk ---------------------------------------------------
        tpl = by_id["release-desk"]
        doc = mount(page, tpl, {"action": "view", "fields": {}})
        # The renderer injects visual-preview.css on first render when the host
        # page has not linked it yet; wait for the sheet and fonts before layout.
        page.wait_for_function(
            "() => { const link = document.querySelector('link[href*=\"visual-preview.css\"]'); return !!(link && link.sheet); }",
            timeout=10000)
        page.evaluate("() => document.fonts.ready")
        assert page.locator(".vp-root").count() == 1
        assert text_of(page, ".vp-title") == "Release readiness panel"
        assert page.locator(".vp-panel").count() == 4
        assert page.locator(".vp-metric").count() == 3
        assert "warning" in text_of(page, ".vp-badge").lower() or "ready" in text_of(page, ".vp-badge").lower()
        assert "vp-tone-warn" in page.locator(".vp-badge").get_attribute("class")
        assert page.locator(".vp-table th[scope='col']").count() == 4
        assert page.locator(".vp-bar-fill[role='img'][aria-label]").count() == 5
        assert page.locator(".vp-checklist .vp-check").count() == 6
        assert page.locator(".vp-timeline .vp-event").count() == 4
        check_widths(page, "release-desk view")

        page.get_by_role("button", name="Run checks").click()
        page.wait_for_function("() => document.querySelector('.vp-root').textContent.includes('Checks rerun')")
        action = last_action(page)
        assert action == {"action": "rerun", "fields": {}}, action
        assert "vp-tone-warn" in page.locator(".vp-badge").get_attribute("class")

        page.get_by_role("button", name="Approve release").click()
        page.wait_for_function("() => /approved/i.test(document.querySelector('.vp-badge').textContent)")
        action = last_action(page)
        assert action == {"action": "approve", "fields": {}}, action
        assert "vp-tone-ok" in page.locator(".vp-badge").get_attribute("class")
        badge_text = text_of(page, ".vp-badge")
        assert "approved" in badge_text.lower() or "ready" in badge_text.lower(), badge_text
        assert "Approval recorded" in text_of(page, ".vp-panels")
        assert "Release approved" in text_of(page, ".vp-panels")
        assert page.evaluate("() => window.__actionError") is None
        check_widths(page, "release-desk approved")
        print(f"browser release-desk: view ({doc['badge']['text']}), rerun, approve ({badge_text}) ok")

        # ---- invoice-review -------------------------------------------------
        tpl = by_id["invoice-review"]
        doc = mount(page, tpl, {"action": "view", "fields": {}})
        assert text_of(page, ".vp-title") == "Invoice review"
        assert page.input_value("[data-vp-field='amounts']") == "1250 300 75"
        assert page.input_value("[data-vp-field='note']") == ""
        assert "awaiting validation" in text_of(page, ".vp-badge").lower()
        assert page.locator(".vp-table").count() == 0
        check_widths(page, "invoice-review view")

        page.get_by_role("button", name="Validate batch").click()
        page.wait_for_function("() => /cleared/i.test(document.querySelector('.vp-badge').textContent)")
        action = last_action(page)
        assert action == {"action": "validate", "fields": {"amounts": "1250 300 75", "note": ""}}, action
        assert "vp-tone-ok" in page.locator(".vp-badge").get_attribute("class")
        assert page.locator(".vp-panel-table tbody tr").count() == 3
        assert "$16.25" in text_of(page, ".vp-metrics")
        assert page.locator(".vp-table th[scope='col']").count() == 3
        check_widths(page, "invoice-review cleared")

        page.fill("[data-vp-field='amounts']", "1250 abc 75")
        page.fill("[data-vp-field='note']", "Check line 2 with accounts payable")
        page.get_by_role("button", name="Validate batch").click()
        page.wait_for_function("() => /rejected/i.test(document.querySelector('.vp-badge').textContent)")
        action = last_action(page)
        assert action == {"action": "validate", "fields": {"amounts": "1250 abc 75", "note": "Check line 2 with accounts payable"}}, action
        assert "vp-tone-bad" in page.locator(".vp-badge").get_attribute("class")
        assert page.locator(".vp-panel-table").count() == 0, "rejected batch must not show totals"
        metrics_text = text_of(page, ".vp-metrics")
        assert "$" not in metrics_text and "16.25" not in metrics_text, metrics_text
        assert "validation errors" in text_of(page, ".vp-panels").lower()
        assert "abc" in text_of(page, ".vp-panels")
        assert page.input_value("[data-vp-field='amounts']") == "1250 abc 75"
        assert page.input_value("[data-vp-field='note']") == "Check line 2 with accounts payable"
        check_widths(page, "invoice-review rejected")

        page.get_by_role("button", name="Reset batch").click()
        page.wait_for_function("() => /awaiting/i.test(document.querySelector('.vp-badge').textContent)")
        action = last_action(page)
        assert action == {"action": "reset", "fields": {"amounts": "1250 abc 75", "note": "Check line 2 with accounts payable"}}, action
        assert page.input_value("[data-vp-field='amounts']") == "1250 300 75"
        assert page.input_value("[data-vp-field='note']") == ""
        assert page.evaluate("() => window.__actionError") is None
        print("browser invoice-review: view, valid cleared ($16.25 / 3 rows), invalid rejected, reset ok")

        # ---- commit-guard ---------------------------------------------------
        tpl = by_id["commit-guard"]
        doc = mount(page, tpl, {"action": "view", "fields": {}})
        assert text_of(page, ".vp-title") == "Commit title guard"
        assert page.input_value("[data-vp-field='title']") == "APP-42 Release check"
        assert "not checked" in text_of(page, ".vp-badge").lower()
        assert page.locator(".vp-panel-form").count() == 1
        assert page.locator(".vp-panel-checklist .vp-check").count() == 3
        assert page.locator(".vp-log .vp-log-line").count() == 3
        check_widths(page, "commit-guard view")

        page.get_by_role("button", name="Check title").click()
        page.wait_for_function("() => document.querySelector('.vp-badge').textContent.trim() === 'Pass'")
        action = last_action(page)
        assert action == {"action": "check", "fields": {"title": "APP-42 Release check"}}, action
        assert "vp-tone-ok" in page.locator(".vp-badge").get_attribute("class")
        assert "20" in text_of(page, ".vp-metrics")
        assert page.locator(".vp-panel-form").count() == 1
        check_widths(page, "commit-guard pass")

        page.fill("[data-vp-field='title']", "fix login")
        page.get_by_role("button", name="Check title").click()
        page.wait_for_function("() => document.querySelector('.vp-badge').textContent.trim() === 'Fail'")
        action = last_action(page)
        assert action == {"action": "check", "fields": {"title": "fix login"}}, action
        assert "vp-tone-bad" in page.locator(".vp-badge").get_attribute("class")
        assert page.input_value("[data-vp-field='title']") == "fix login"
        assert page.locator(".vp-panel-checklist .vp-check.vp-tone-bad").count() >= 1
        assert "does not start with APP-" in text_of(page, ".vp-panels")
        check_widths(page, "commit-guard prefix fail")

        page.fill("[data-vp-field='title']", "APP-42 Fix release check")
        page.get_by_role("button", name="Check title").click()
        page.wait_for_function(
            "() => document.querySelector('.vp-badge').textContent.trim() === 'Fail' && document.querySelector('.vp-metrics').textContent.includes('24')")
        assert "vp-tone-bad" in page.locator(".vp-badge").get_attribute("class")
        assert "over the limit" in text_of(page, ".vp-metrics")

        page.fill("[data-vp-field='title']", "APP-42 Release check")
        page.get_by_role("button", name="Check title").click()
        page.wait_for_function("() => document.querySelector('.vp-badge').textContent.trim() === 'Pass'")
        assert page.evaluate("() => window.__actionError") is None
        check_widths(page, "commit-guard length fail")
        print("browser commit-guard: view, default pass, prefix fail, length fail ok")

        # ---- Renderer contract (all panel types, safety, fallback) ----------
        contract = page.evaluate("""async () => {
          const container = document.getElementById('mount');
          const titlePayload = '<img src=x onerror="window.__xss=1">';
          const doc = {
            title: titlePayload,
            subtitle: 'All panels',
            badge: { text: 'Contract', tone: 'neutral' },
            metrics: [{ label: 'One', value: '1', delta: 'delta', tone: 'ok' }],
            panels: [
              { type: 'checklist', title: 'Checks', items: [{ label: 'A', detail: 'B', status: 'ok' }] },
              { type: 'bars', title: 'Bars', labels: ['A', 'B'], values: [3, 7], unit: 's' },
              { type: 'table', title: 'Table', columns: ['Name', 'Count'], rows: [['alpha', 2], ['beta', 5]] },
              { type: 'form', title: 'Form', fields: [
                { id: 'note', label: 'Note', type: 'text', value: 'hello', hint: 'Type here' },
                { id: 'env', label: 'Env', type: 'select', value: 'staging', options: ['staging', 'prod'] },
                { id: 'confirm', label: 'Confirm', type: 'toggle', value: true }
              ], actions: [
                { id: 'save', label: 'Save', primary: true },
                { id: 'cancel', label: 'Cancel' }
              ] },
              { type: 'timeline', title: 'Timeline', items: [{ time: '10:00', title: 'Start', detail: 'Go', tone: 'ok' }] },
              { type: 'log', title: 'Log', lines: ['line one'] }
            ],
            actions: [{ id: 'top', label: 'Top action' }]
          };
          window.__seen = [];
          const handlers = { onAction: (id, fields) => window.__seen.push({ id, fields }) };
          window.__vp.renderVisual(container, doc, handlers);
          const form = container.querySelector('form, .vp-form');
          const before = window.__vp.collectFields(container);
          container.querySelector('[data-vp-field="note"]').value = 'changed';
          container.querySelector('[data-vp-field="env"]').value = 'prod';
          container.querySelector('[data-vp-field="confirm"]').checked = false;
          container.querySelector('button[data-vp-action="save"]').click();
          container.querySelector('button[data-vp-action="top"]').click();
          const checks = {
            titleIsText: container.querySelector('.vp-title').textContent === titlePayload && !container.querySelector('.vp-title img'),
            noXss: !window.__xss,
            before,
            after: window.__vp.collectFields(container),
            seen: window.__seen,
            boldHasAria: !!container.querySelector('svg.vp-bar-fill[role="img"][aria-label="B: 7 s"]'),
            labelFor: [...container.querySelectorAll('input[id], select[id]')].every((input) => !!container.querySelector(`label[for="${input.id}"]`)),
            thScope: [...container.querySelectorAll('th')].every((th) => th.getAttribute('scope') === 'col'),
            buttonTypes: [...container.querySelectorAll('button')].every((b) => b.getAttribute('type') === 'button'),
            sections: container.querySelectorAll('.vp-panel').length
          };
          for (const bad of [null, '{not json', {}, { title: 'x', panels: 'nope' }, 42]) {
            window.__vp.renderVisual(container, bad, handlers);
            if (!container.querySelector('.vp-fallback') || !/could not|unavailable/i.test(container.textContent)) {
              checks['fallback_' + JSON.stringify(bad)] = container.textContent;
            }
          }
          return checks;
        }""")
        assert contract["titleIsText"] and contract["noXss"], contract
        assert contract["before"] == {"note": "hello", "env": "staging", "confirm": True}, contract
        assert contract["after"] == {"note": "changed", "env": "prod", "confirm": False}, contract
        assert contract["seen"] == [
            {"id": "save", "fields": {"note": "changed", "env": "prod", "confirm": False}},
            {"id": "top", "fields": {"note": "changed", "env": "prod", "confirm": False}},
        ], contract["seen"]
        assert contract["boldHasAria"] and contract["labelFor"] and contract["thScope"] and contract["buttonTypes"], contract
        assert contract["sections"] == 6, contract
        assert not [key for key in contract if key.startswith("fallback_")], contract
        print("browser renderer contract: all panel types, field collection, safe text, malformed fallback ok")

        assert not errors, errors
        browser.close()


def main():
    templates = json.loads(TEMPLATES_PATH.read_text(encoding="utf-8"))
    assert isinstance(templates, list) and len(templates) == 3, "expected 3 visual templates"
    assert [tpl["id"] for tpl in templates] == ["release-desk", "invoice-review", "commit-guard"]
    for tpl in templates:
        for key in ("id", "name", "tag", "about", "args", "source"):
            assert key in tpl, f"{tpl.get('id')}: missing {key}"
        assert tpl["args"] == "", f"{tpl['id']}: args must be empty"
        assert isinstance(tpl["name"], str) and tpl["name"].strip()
        assert isinstance(tpl["tag"], str) and tpl["tag"].strip()
        assert isinstance(tpl["about"], str) and tpl["about"].strip()
        source = tpl["source"]
        assert "(import (std json))" in source, f"{tpl['id']}: must import (std json)"
        assert "(json-encode" in source, f"{tpl['id']}: must return JSON with json-encode"
        for forbidden in ("cedron-lab/", "os/", "read-file", "write-file", "exec"):
            assert forbidden not in source, f"{tpl['id']}: host binding {forbidden}"
    print("templates:", ", ".join(f"{tpl['id']} ({tpl['name']})" for tpl in templates))

    cedr_checks(templates)

    server, base = start_server()
    try:
        print(f"server: {base}")
        browser_checks(base, templates)
    finally:
        server.shutdown()
        server.server_close()

    print("check-visual: all checks passed")


if __name__ == "__main__":
    try:
        main()
    except AssertionError as error:
        print(f"check-visual: FAILED: {error}", file=sys.stderr)
        sys.exit(1)
