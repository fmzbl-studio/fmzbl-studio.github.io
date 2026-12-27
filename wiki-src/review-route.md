# Turn a diff into a review plan

Fresco can apply a hook to every line of input. Feed it a list of changed paths and it can prepare a review checklist for your pull request.

## Make it yours

Give the rule a folder and a task. The browser runs the matching expression in Fresco Script on the paths below. No repository access is needed. The exported file adds a Fresco hook around the same rule. It works independently of the longer example later on this page.

<div id="route-builder"></div>

Save the generated file in a practice folder. Use the current Fresco CLI to check the manifest and call it on a path. Change the sample path to match your own rule.

```sh
fresco plugin check my-review.fres
fresco plugin try my-review.fres run booking/tables.fres
```

To review a staged diff with this version, install it with `fresco plugin install my-review.fres` in a project where the name is available. Run `git diff --cached --name-only | fresco plugin pipe my-review run`. A file outside the rule receives a general review task. You can uninstall it with `fresco plugin remove my-review`.

## Try a single path

Download [review-route.fres](assets/guides/review-route.fres). Run these commands in the folder where you saved it. The path at the end is sample text. The plugin never opens that file.

```sh
fresco plugin check review-route.fres
fresco plugin try review-route.fres run booking/tables.fres
```

Expect the following output.

```text
review-route ok
- [ ] Test guest counts 24, 25 and 26 — booking/tables.fres
```

## Read the rule

{{source:review-route.fres}}

The outer `let` defines a small prefix checker. It compares the lengths first so a one-character path is safe to test. The first matching branch wins. The last branch asks for a human decision on unfamiliar files. Only blank lines disappear.

## Connect it to Git

Check the project registry with `fresco plugin list`. If another plugin already uses this name, try this in a fresh project. Install from the repository root where you want to run the command.

```sh
fresco plugin install review-route.fres
printf '%s\n' booking/tables.fres docs/setup.md check-seats.sh | fresco plugin pipe review-route run
```

The preview should give you three tasks. Now run it on the actual staged change from [the booking exercise](wiki-first-fix.html).

```sh
git diff --cached --name-only | fresco plugin pipe review-route run
```

Copy the output into your review description. If it’s empty, run `git status --short`. The command only sees staged changes. To review the last commit instead, use `git diff --name-only HEAD~1 HEAD` on a branch with at least two commits.

This is a line-based review aid. Git may quote unusual paths. A rename, generated file or path containing a newline deserves a look at the full diff. No task is executed automatically.

## Add your own rule

Suppose the booking team adds a payment service. Put these clauses before the general booking rule. The more specific prefix must come first.

```fres
((starts? "booking/payments/") "Check duplicate charges and failed refunds")
((starts? "design/") "Check keyboard navigation and narrow screens")
```

Bump the manifest version to `0.2.0`. Test both the new case and a neighboring file before updating the installed copy.

```sh
fresco plugin try review-route.fres run booking/payments/refund.fres
fresco plugin try review-route.fres run booking/tables.fres
fresco plugin update review-route.fres
```

The first case should mention refunds and the second should still mention guest counts. To remove this project installation, run `fresco plugin remove review-route`.

## Save the evidence

After inspecting the staged diff and running the checks in the practice repository, commit the two staged files with a short subject such as `fix: reserve a table for the last guest`. Keep the test output. The [release panel](wiki-release-desk.html) gives you a place to record what passed and what is still open.
