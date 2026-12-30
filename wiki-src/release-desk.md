# Build a release review panel

The invoice validation fix passes its tests. The release still needs a reviewed migration note before anyone decides to ship. The question is no longer whether the code works, it is what the team can show for it.

This chapter builds that record. Fix review is a Cedron Lab plugin written in Cedron: a native desktop page with storage, typed events and one rule for every candidate build. It keeps six candidates in one project, expects evidence for four checks per candidate, reports **Blocked** while a blocker is open, and renders the whole page as a hand-off you can paste. It has one capability, `state`: no network, no shared server.

## Install Fix review

Each candidate gets its own checklist and four places for blockers. A completed checklist means someone recorded evidence. The reviewer decides whether it is convincing and whether to release.

Use the [Cedron Lab desktop build](cedron-start.html#install). Save [release-desk.cedr](assets/guides/release-desk.cedr) in your practice project. If you have a new empty folder, run `cedron-lab bundle init` there first. Keep using that folder for the commands below.

```sh
cedron-lab plugin check release-desk.cedr
cedron-lab plugin try release-desk.cedr ui open preview
```

Look for `fix-review ok` and a list beginning with `("workspace"`. The filename is release-desk.cedr. The unique plugin ID `fix-review` keeps your notes separate from the catalog’s Release Desk example.

Read the source below. The only capability, `state`, lets the plugin store its own data locally. Keep secrets out of the notes. With the source reviewed, install the plugin and choose a team name.

```sh
cedron-lab plugin install release-desk.cedr
cedron-lab plugin set fix-review team Platform
cedron-lab visual
```

Choose **Fix review** in the top strip. If you prefer the desktop installer, use **Activity → Plugins → Project → Choose .cedr file…**, confirm the ID and permission, choose **Install**, then change `team` under **Configuration → Save settings**.

## Open a build and capture evidence

Type `APP-42 rc1` into the candidate field and select **Open or create**. Use a different name for each build. The heading should read **Platform / APP-42 rc1**.

Record one line per check with **Save evidence**. Use the [failing example and test script](wiki-first-fix.html) to get real outputs. If you completed the [review plan](wiki-review-route.html), your corrected file is in the release directory.

```sh
cedr --safe invoice-check.cedr 1250 300 pending
bash check-invoice.sh release/invoice-batch.cedr
```

The old program prints a partial total of 1550. The regression suite should print three passing cases. If you saved the corrected file in the project root, pass `invoice-batch.cedr` instead.

| Field | What belongs here | Example for a practice build |
| --- | --- | --- |
| Reproduce | Input and actual failure | Malformed invoice line returned a partial total of 1550 |
| Retest | Build and observed result | rc1 passed all 3 cases in check-invoice.sh |
| Peer review | Reviewer and review reference | Rae reviewed PR 94 |
| Rollback | Owner and known good version | Sam can restore v0.9 |

The reviewer and version above are fictional. On a real build leave the field empty until you can point to the evidence. Each note accepts one line of up to 160 characters. **Replace evidence** overwrites the note. **Reopen** clears it and reduces the progress count.

The four checks are deliberately different kinds of claim. Reproduce is about the input, Retest about the build, Peer review about another person, Rollback about the person who can undo the release. A checklist becomes useful the day a reviewer can read it without having attended the work.

## Keep a blocker visible

Add `Rae to confirm the migration note` under **Open blockers**. Even with four completed checks, the status reads **Blocked**. Select **Copy handoff**. Paste the result into a blank document.

```text
Platform / APP-42 rc1
Blocked
[x] Reproduce - Malformed invoice line returned a partial total of 1550
[x] Retest - rc1 passed all 3 cases in check-invoice.sh
[x] Peer review - Rae reviewed PR 94
[x] Rollback - Sam can restore v0.9
Blocker - Rae to confirm the migration note
```

This is the team's shareable record. Copying places it on your clipboard. The plugin has no shared server, network access or deployment command.

Open `APP-42 rc2` as a new candidate. Expect zero recorded checks. Switch back to rc1 using **Candidate** and confirm the blocker is still there. Close and reopen the page to check that the notes persist.

After confirming the migration note, select **Resolve** beside the blocker. The status becomes **Ready for decision** when all four checks have evidence. Select **Reopen** on Retest. The status should fall to **Needs evidence**. Rerun the test and save the fresh result.

## Trace a click through the program

The page sends an event and a value to the `ui` hook. The first candidate gets slot `a`. Saving Retest sends `a-tests` and the typed line. The hook validates the input and stores the note under `a/tests`. It then renders the entire page from the saved facts.

This is the reusable shape of a Cedron Lab page: state stays in the project, the hook turns state and event into the next state and the next page, and the same hook answers from a terminal.

Try this in a second terminal in the same project, with the first practice build selected and before clearing any records. These commands read the page, replace the Retest note and read it again.

```sh
cedron-lab plugin run fix-review ui open preview
cedron-lab plugin run fix-review ui a-tests "rc1 passed all 3 cases in check-invoice.sh"
cedron-lab plugin run fix-review ui open preview
```

Look for `[x] Retest` in the copy widget. Refresh the desktop page after a terminal change. For a different candidate, read the event name in its input widget first. Clearing a slot changes the event prefix when you reuse it so stale drafts cannot write into a fresh review.

## Adapt the checklist

The team name is a setting shared across all candidates. Change it any time with `cedron-lab plugin set fix-review team Engineering`. To change the checks themselves, make a separate practice copy named `release-review.cedr`. Give it a new identity and strip label by replacing the first five declarations.

```cedr
(plugin "release-review"
  (version "0.1.0")
  (setting team "Platform")
  (capability state)
  (page "Release review" ui)
```

In the `checks` list insert this row immediately before the rollback row.

```cedr
("migration" "Migration note" "Owner, target version and rollback steps")
```

Each row supplies a storage key, a label and an input hint. Pick short unique keys. Leave the existing keys in place if you later update an installation. The progress calculation and handoff both read this list, so adding a row updates them together.

```sh
cedron-lab plugin check release-review.cedr
cedron-lab plugin try release-review.cedr ui new "APP-42 rc3"
cedron-lab plugin install release-review.cedr
```

The trial should include `0 of 5 checks recorded` and a Migration note card. Trials discard their data. Create the candidate again in **Release review** to keep it. See the [plugin API](wiki-plugin-api.html) for controls and event handling.

## Clear a practice build

Copy the handoff first. Select the candidate, expand **Clear this review**, enter its exact name including case and press **Clear review**. A mismatch preserves the record. A match clears its notes and blockers and frees a slot. Repeat for each practice build you want to remove. There is no undo.

To remove only the extra practice installation, run `cedron-lab plugin remove release-review`. Keep the original panel to review the next build. With your evidence saved, [turn the commits into release notes](wiki-release-notes.html).

## Complete source

[Download release-desk.cedr](assets/guides/release-desk.cedr) or save the code below under that filename. The [CLI checks](tools/check-fix-review.sh) use a temporary project and cover switching builds, reopening evidence, blocking, capacity limits and typed reset. For the panel vocabulary behind it, see the [plugin API](wiki-plugin-api.html) and [UI reference](wiki-plugin-ui-reference.html).

{{source:release-desk.cedr}}
