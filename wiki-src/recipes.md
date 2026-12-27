# Short references

Four concise references: two Fresco Script files and two Fresco plugin files. These are static examples. Copy a file and run the commands locally, or open [Fresco Lite](agent.html) to work on files with a local agent.

## Fresco Script · Typed AI workflow

Define a typed review workflow with `p"..."` prompts and `->` branches, check it offline, then run a deterministic local gate.

{{source:release-ai-gate.fres}}

Run `fres --safe release-ai-gate.fres 40` to get `workflow=valid total=42`.

## Fresco Script · Visual app document

Use `(std json)` to return a visual interface document. Fresco Lite renders it as metrics, panels and actions.

{{source:visual-app.fres}}

Run `fres --safe visual-app.fres` to print the JSON document. Open [Fresco Lite](agent.html) to preview and edit it as an app.

## Fresco · Commit title hook

A plugin hook with one setting: titles start with `APP-` and stay within the configured limit.

{{source:commit-hook.fres}}

Run `fresco plugin check commit-hook.fres`, then `fresco plugin try commit-hook.fres check "APP-42 Fix login"` to get `OK`.

## Fresco · Panel hook

A native page with one input and a verdict card. Save as `panel-hook.fres`, check it, then try the event locally.

{{source:panel-hook.fres}}

Run `fresco plugin check panel-hook.fres` and `fresco plugin try panel-hook.fres ui check "APP-42 Fix login"`.

Browse the [plugin catalog](wiki-catalog.html) or open the [handbook](handbook.html) for command details.
