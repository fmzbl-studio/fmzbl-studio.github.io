# Short references

Four small files, one per section, each a complete Cedron program: two for the standalone `cedr` runner and two plugins for the Cedron Lab desktop workspace. Between them they cover a typed AI workflow, a document that draws an interface, a commit hook and a native page.

Copy a file, run the command under it and compare the output. Then change one thing: a prompt, a branch, a prefix. All four run offline, with no account, key or model. To edit them with a local agent instead, open [Cedron Lab Lite](agent.html).

## Cedron · Typed AI workflow

A review workflow of typed branches. Check it offline, then run a deterministic gate that needs no model.

{{source:release-ai-gate.cedr}}

Run `cedr --safe release-ai-gate.cedr 40` to get `workflow=valid total=42`. On a workflow file, `cedr --safe --typecheck` reports how many model calls the program will fire before any of them run; this gate is a plain program with a deterministic answer. See [Typed workflows](wiki-workflows.html).

## Cedron · Visual app document

One program describes a whole interface as JSON: metrics, panels and actions. Cedron Lab Lite renders it, and every action comes back to the program as data.

{{source:visual-app.cedr}}

Run `cedr --safe visual-app.cedr` to print the JSON document. Open [Cedron Lab Lite](agent.html) to preview and edit it as an app.

## Cedron Lab · Commit title hook

One setting and one hook. Titles must start with `APP-` and stay within the limit, checked from the terminal, the UI or Scheduler.

{{source:commit-hook.cedr}}

Run `cedron-lab plugin check commit-hook.cedr`, then `cedron-lab plugin try commit-hook.cedr check "APP-42 Fix login"` to get `OK`.

## Cedron Lab · Panel hook

A native Cedron Lab page: one input, one verdict card, events typed as data. Save as `panel-hook.cedr`, check it, then try the event locally.

{{source:panel-hook.cedr}}

Run `cedron-lab plugin check panel-hook.cedr` and `cedron-lab plugin try panel-hook.cedr ui check "APP-42 Fix login"`.

Browse the [plugin catalog](wiki-catalog.html) for thirty more examples, the [language specification](wiki-script-spec.html) for the grammar, or open the [handbook](handbook.html) for command details.
