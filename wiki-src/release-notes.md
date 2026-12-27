# Draft release notes from Git history

A seating fix is ready to ship. Before tagging the release, find the changes that need a migration note, collect the fixes and catch any commits that slipped past your naming convention. This Fresco Script command turns Git subjects into a Markdown draft for review.

## Try a four-commit release

Save the complete program below as `release-notes.fres`. Open Bash or zsh in that folder. You need Git and the standalone `fres` command. The browser playground cannot read a shell pipeline.

```sh
printf '%s\n' 'fix(seating): count a partial table' 'docs: explain guest limits' 'feat(api)!: rename seats to capacity' 'Review the sample venue' |
  fres --allow terminal release-notes.fres v1.4.1
```

The title comes from the command arguments. The breaking change moves to the top even though the fix arrived first. Empty groups disappear.

```markdown
# v1.4.1

## Breaking changes

- feat(api)!: rename seats to capacity

## Fixes

- fix(seating): count a partial table

## Documentation

- docs: explain guest limits

## Review manually

- Review the sample venue
```

The script only needs the terminal capability to read standard input. Git runs in the shell. Fresco Script receives plain lines and returns one Markdown string. It never runs commands from the history.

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

The table at the top controls both order and membership. Each subject gets one heading. Within each group the script keeps Git’s input order. A scope such as `(seating)` stays in the bullet for context. The classifier uses only the first colon followed by a space, so later punctuation survives.

{{source:release-notes.fres}}

## Adapt the groups to your repository

Suppose the team uses `hotfix:` for urgent patches and `ops:` for deployment changes. Inside `groups`, replace the single Fixes row with these two rows.

```scheme
("Fixes" "fix" "revert" "hotfix")
("Deployment" "ops" "deploy")
```

Use lowercase type names. The first matching row wins, so move an existing type out of its previous group if you reassign it. Keep the headings unique. The special names `Breaking changes` and `Review manually` are also used in `classify`.

```sh
printf '%s\n' 'ops: restart workers' 'hotfix(ui): restore the guest field' 'ops!: replace queue format' |
  fres --allow terminal release-notes.fres
```

With no title argument, expect `Unreleased`. The queue change should appear first under Breaking changes. The guest field belongs under Fixes and the worker restart under Deployment.

## Check the boundaries

Try an empty range. This is a valid Git query with no changes.

```sh
git log --format='%s' HEAD..HEAD |
  fres --allow terminal release-notes.fres
```

Expect the heading `Unreleased` and the sentence `No commits in this range.` Then test two fixes, a blank line and an unfamiliar type.

```sh
printf '%s\n' 'fix: preserve names' '' 'FIX(ui): label: guest count' 'venue: confirm access' |
  fres --allow terminal release-notes.fres
```

The two fixes should stay in order, including the second colon. The blank line disappears. The venue item goes under Review manually. In the website repository, run `python3 tools/check-release-notes.py` against the original script to check all seven groups using a temporary Git history.

## Edit the draft for readers

The classifier recognizes a breaking marker in a subject like `feat(api)!:`. It cannot see a `BREAKING CHANGE:` footer in the commit body. Inspect those separately before publishing.

```sh
git log --format='%h %s%n%b' --grep='BREAKING[ -]CHANGE:' "$base..HEAD"
```

Read the full diff for each migration, resolve reverts, check Markdown links and remove internal details. Rewrite technical labels into observable outcomes. For the seating fix, a useful release note is “With six seats per table, a booking for 25 guests now reserves five tables.” For the API change, show callers exactly which field to rename and when the old one stops working.
