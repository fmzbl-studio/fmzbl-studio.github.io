# FMZBL Lab

[FMZBL Lab](https://fmzbl-studio.github.io/) is operated by BUSYCAPY SAS in Montevideo, Uruguay.

## Learning paths

- [The missing seat](fresco-start.html) follows a booking bug from reproduction through handoff.
- [Learn Fresco Script](fresco-script.html) combines ten editable programs with a local terminal course.
- [Meeting notes](plugins.html) and [lunar signals](signal.html) exercise the plugin host.
- [Handbook](handbook.html) and [releases](versions.html) cover commands, troubleshooting and platform selection.

## Browser runtime

The playground reads examples from the latter page.
`play.js` creates one module worker per run. The worker loads the generated
bindings and WebAssembly from `assets/play/`.

Preview over HTTP with `python3 -m http.server 8000 --bind 127.0.0.1` and visit
`http://127.0.0.1:8000/fresco-script.html#play`. Opening a file directly
won’t load a module worker. GitHub Pages serves the checked-in runtime.
For the interpreter source, pinned dependencies and rebuild instructions,
see [Fresco Script for browsers](https://github.com/fmzbl-studio/fresco-script/tree/main/browser).

## Licensing

The original website source code (HTML markup, CSS, JavaScript and scripts)
is available under [AGPL-3.0-only](LICENSE). Commercial use is permitted
under the AGPL. Personal writing, artwork, photographs, logos and fonts are
outside this grant. Third-party materials retain their own licenses.

For this code, Fresco, Fresco Script or Fresco Plugins, you can
[request a proprietary commercial license from BUSYCAPY SAS](mailto:hello@fmzbl.com).
Only a separate written agreement grants proprietary rights, limited to
material BUSYCAPY SAS owns or has authority to sublicense.

## Browser checks

With Python Playwright and Chromium installed, run
`python3 tools/check-site.py` and `python3 tools/check-playground.py` against the local preview. Pass a site
URL as the first argument to check a deployment.
