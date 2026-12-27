# Draft release notes from Git history

A release candidate is ready to ship. Before tagging it, someone has to find the changes that need a migration note, collect the fixes and catch commits that slipped past the naming convention. This script does that reading for you.

The whole program is one .fres file of about 45 lines that reads commit subjects from standard input. It groups each subject under a heading, moves breaking changes to the top, drops empty sections and prints Markdown. It needs the terminal capability and nothing else: no network, no dependencies, no model. Git runs in the shell and hands the script plain lines; nothing in a commit message is ever executed.

## Try a four-commit release

Save the complete program below as `release-notes.fres`. Open Bash or zsh in that folder. You need Git and the standalone `fres` command. The browser playground cannot read a shell pipeline.

```sh
printf '%s\n' 'fix(api): validate invoice batches' 'docs: document retry limits' 'feat(api)!: rename invoice status' 'Review the rollout plan' |
  fres --allow terminal release-notes.fres v1.4.1
```

The title comes from the command arguments. The breaking change moves to the top even though the fix arrived first. Empty groups disappear.

```markdown
# v1.4.1

## Breaking changes

- feat(api)!: rename invoice status

## Fixes

- fix(api): validate invoice batches

## Documentation

- docs: document retry limits

## Review manually

- Review the rollout plan
```

The script needs the terminal capability only to read standard input. Fresco Script receives plain lines and returns one Markdown string. It never runs commands from the history.

## Select what actually ships

Run these commands in your project. Start with the last deployed tag, which might differ from the most recent tag. Replace `v1.4.0` with that tag and update the new release title. Adjust the path to the script if you saved it elsewhere.

```sh
git tag --list
base=v1.4.0
git log --no-merges --format='%s (%h)' "$base..HEAD"
```

Check the range before writing a draft. Git includes commits reachable from HEAD that the previous release did not contain. It leaves out uncommitted changes. The short hash lets a reviewer inspect each change later.

```sh
set -o pipefail
git log --no-merges --format='%s (%h)' "$base..HEAD" |
  fres --allow terminal release-notes.fres v1.4.1
```

Check for errors from either command. An invalid tag can give Git an error while the script sees an empty stream. When the preview looks right, append `> release-draft.md` to the final command to save it. Use a fresh filename because shell redirection replaces existing contents.

If your team writes the release summary on merge commits, try `git log --first-parent --format='%s (%h)' "$base..HEAD"` instead. Compare the two lists before choosing which to publish.

## Read the complete program

The table at the top controls both order and membership. Each subject gets one heading. Within each group the script keeps Git’s input order. A scope such as `(api)` stays in the bullet for context. The classifier uses only the first colon followed by a space, so later punctuation survives.

{{source:release-notes.fres}}

## Adapt the groups to your repository

Suppose the team uses `hotfix:` for urgent patches and `ops:` for deployment changes. Inside `groups`, replace the single Fixes row with these two rows.

```fres
("Fixes" "fix" "revert" "hotfix")
("Deployment" "ops" "deploy")
```

Use lowercase type names. The first matching row wins, so move an existing type out of its previous group if you reassign it. Keep the headings unique. The special names `Breaking changes` and `Review manually` are also used in `classify`.

```sh
printf '%s\n' 'ops: restart workers' 'hotfix(ui): restore retry limit' 'ops!: replace queue format' |
  fres --allow terminal release-notes.fres
```

With no title argument, expect `Unreleased`. The queue change should appear first under Breaking changes. The retry-limit fix belongs under Fixes and the worker restart under Deployment.

## Check the boundaries

Try an empty range. This is a valid Git query with no changes.

```sh
git log --format='%s' HEAD..HEAD |
  fres --allow terminal release-notes.fres
```

Expect the heading `Unreleased` and the sentence `No commits in this range.` Then test two fixes, a blank line and an unfamiliar type.

```sh
printf '%s\n' 'fix: preserve names' '' 'FIX(ui): label: retry count' 'release: confirm signing' |
  fres --allow terminal release-notes.fres
```

The two fixes should stay in order, including the second colon. The blank line disappears. The release item goes under Review manually. In the website repository, run `python3 tools/check-release-notes.py` against the original script to check all seven groups using a temporary Git history.

## Edit the draft for readers

The classifier recognizes a breaking marker in a subject like `feat(api)!:`. It cannot see a `BREAKING CHANGE:` footer in the commit body. Inspect those separately before publishing.

```sh
git log --format='%h %s%n%b' --grep='BREAKING[ -]CHANGE:' "$base..HEAD"
```

Read the full diff for each migration, resolve reverts, check Markdown links and remove internal details. Rewrite technical labels into observable outcomes. For the validation change, a useful release note is “An invoice batch containing an invalid line is now rejected as a whole instead of returning a partial total.” For the API change, show callers exactly which field to rename and when the old one stops working.

The grouped draft is the raw material; the reader-facing edit is the release. The [complete reference](wiki-script-reference-complete.html) lists `std/string` and `std/regex`, the two modules that do the classification, and the [language guide](fresco-script.html) has the full playground.
