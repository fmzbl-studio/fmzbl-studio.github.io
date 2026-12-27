# Short references

Four small files, one per section, each a complete Fresco Script program: two for the standalone `fres` runner and two plugins for the Fresco desktop workspace. Between them they cover a typed AI workflow, a document that draws an interface, a commit hook and a native page.

Copy a file, run the command under it and compare the output. Then change one thing: a prompt, a branch, a prefix. All four run offline, with no account, key or model. To edit them with a local agent instead, open [Fresco Lite](agent.html).

## Fresco Script · Typed AI workflow

A review workflow of typed branches. Check it offline, then run a deterministic gate that needs no model.

{{source:release-ai-gate.fres}}

Run `fres --safe release-ai-gate.fres 40` to get `workflow=valid total=42`. On a workflow file, `fres --safe --typecheck` reports how many model calls the program will fire before any of them run; this gate is a plain program with a deterministic answer. See [Typed workflows](wiki-workflows.html).

## Fresco Script · Visual app document

One program describes a whole interface as JSON: metrics, panels and actions. Fresco Lite renders it, and every action comes back to the program as data.

{{source:visual-app.fres}}

Run `fres --safe visual-app.fres` to print the JSON document. Open [Fresco Lite](agent.html) to preview and edit it as an app.

## Fresco · Commit title hook

One setting and one hook. Titles must start with `APP-` and stay within the limit, checked from the terminal, the UI or Scheduler.

{{source:commit-hook.fres}}

Run `fresco plugin check commit-hook.fres`, then `fresco plugin try commit-hook.fres check "APP-42 Fix login"` to get `OK`.

## Fresco · Panel hook

A native Fresco page: one input, one verdict card, events typed as data. Save as `panel-hook.fres`, check it, then try the event locally.

{{source:panel-hook.fres}}

Run `fresco plugin check panel-hook.fres` and `fresco plugin try panel-hook.fres ui check "APP-42 Fix login"`.

Browse the [plugin catalog](wiki-catalog.html) for thirty more examples, the [language specification](wiki-script-spec.html) for the grammar, or open the [handbook](handbook.html) for command details.
