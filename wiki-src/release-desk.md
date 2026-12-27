# Build a release review panel

The booking fix passes its tests. The venue still needs to verify the printable seating chart. Give your team a record of both facts before anyone decides to ship.

## Install Fix review

This desktop plugin stores up to six candidate builds in one project. Each has its own checklist and four places for blockers. A completed checklist means someone recorded evidence. The reviewer decides whether it is convincing and whether to release.

Use the [Fresco desktop build](fresco-start.html#install). Save [release-desk.fres](assets/guides/release-desk.fres) in your practice project. If you have a new empty folder, run `fresco bundle init` there first. Keep using that folder for the commands below.

```sh
fresco plugin check release-desk.fres
fresco plugin try release-desk.fres ui open preview
```

Look for `fix-review ok` and a list beginning with `("workspace"`. The filename is release-desk.fres. The unique plugin ID `fix-review` keeps your notes separate from the catalog’s Release Desk example.

Read the source below. The only capability, `state`, lets the plugin store its own data locally. Keep secrets out of the notes. With the source reviewed, install the plugin and choose a team name.

```sh
fresco plugin install release-desk.fres
fresco plugin set fix-review team Booking
fresco visual
```

Choose **Fix review** in the top strip. If you prefer the desktop installer, use **Activity → Plugins → Project → Choose .fres file…**, confirm the ID and permission, choose **Install**, then change `team` under **Configuration → Save settings**.

## Open a build and capture evidence

Type `APP-42 rc1` into the candidate field and select **Open or create**. Use a different name for each build. The heading should read **Booking / APP-42 rc1**.

Record one line per check with **Save evidence**. Use the [failing example and test script](wiki-first-fix.html) to get real outputs. If you completed the [review plan](wiki-review-route.html), your corrected file is in the booking directory.

```sh
fres --safe estimate.fres 25 6
bash check-seats.sh booking/tables.fres
```

The old program prints 4. The regression suite should print five passing cases. If you saved the corrected file in the project root, pass `tables.fres` instead.

| Field | What belongs here | Example for a practice build |
| --- | --- | --- |
| Reproduce | Input and actual failure | 25 guests at 6 seats returned 4 tables |
| Retest | Build and observed result | rc1 passed all 5 cases in check-seats.sh |
| Peer review | Reviewer and review reference | Rae reviewed PR 94 |
| Rollback | Owner and known good version | Sam can restore v0.9 |

The reviewer and version above are fictional. On a real build leave the field empty until you can point to the evidence. Each note accepts one line of up to 160 characters. **Replace evidence** overwrites the note. **Reopen** clears it and reduces the progress count.

## Keep a blocker visible

Add `Rae to verify the printed seating chart` under **Open blockers**. Even with four completed checks, the status reads **Blocked**. Select **Copy handoff**. Paste the result into a blank document.

```text
Booking / APP-42 rc1
Blocked
[x] Reproduce - 25 guests at 6 seats returned 4 tables
[x] Retest - rc1 passed all 5 cases in check-seats.sh
[x] Peer review - Rae reviewed PR 94
[x] Rollback - Sam can restore v0.9
Blocker - Rae to verify the printed seating chart
```

This is the team's shareable record. Copying places it on your clipboard. The plugin has no shared server, network access or deployment command.

Open `APP-42 rc2` as a new candidate. Expect zero recorded checks. Switch back to rc1 using **Candidate** and confirm the blocker is still there. Close and reopen the page to check that the notes persist.

After checking the printed chart, select **Resolve** beside the blocker. The status becomes **Ready for decision** when all four checks have evidence. Select **Reopen** on Retest. The status should fall to **Needs evidence**. Rerun the test and save the fresh result.

## Trace a click through the program

The page sends an event and a value to the `ui` hook. The first candidate gets slot `a`. Saving Retest sends `a-tests` and the typed line. The hook validates the input and stores the note under `a/tests`. It then renders the entire page from the saved facts.

Try this in a second terminal in the same project, with the first practice build selected and before clearing any records. These commands read the page, replace the Retest note and read it again.

```sh
fresco plugin run fix-review ui open preview
fresco plugin run fix-review ui a-tests "rc1 passed all 5 cases in check-seats.sh"
fresco plugin run fix-review ui open preview
```

Look for `[x] Retest` in the copy widget. Refresh the desktop page after a terminal change. For a different candidate, read the event name in its input widget first. Clearing a slot changes the event prefix when you reuse it so stale drafts cannot write into a fresh review.

## Adapt the checklist

The team name is a setting shared across all candidates. Change it any time with `fresco plugin set fix-review team Platform`. To change the checks themselves, make a separate practice copy named `booking-review.fres`. Give it a new identity and strip label by replacing the first five declarations.

```scheme
(plugin "booking-review"
  (version "0.1.0")
  (setting team "Booking")
  (capability state)
  (page "Booking review" ui)
```

In the `checks` list insert this row immediately before the rollback row.

```scheme
("print" "Printed plan" "Venue, date and confirmed seat count")
```

Each row supplies a storage key, a label and an input hint. Pick short unique keys. Leave the existing keys in place if you later update an installation. The progress calculation and handoff both read this list, so adding a row updates them together.

```sh
fresco plugin check booking-review.fres
fresco plugin try booking-review.fres ui new "APP-42 rc3"
fresco plugin install booking-review.fres
```

The trial should include `0 of 5 checks recorded` and a Printed plan card. Trials discard their data. Create the candidate again in **Booking review** to keep it. See the [plugin API](wiki-plugin-api.html) for controls and event handling.

## Clear a practice build

Copy the handoff first. Select the candidate, expand **Clear this review**, enter its exact name including case and press **Clear review**. A mismatch preserves the record. A match clears its notes and blockers and frees a slot. Repeat for each practice build you want to remove. There is no undo.

To remove only the extra practice installation, run `fresco plugin remove booking-review`. Keep the original panel to review the next build. With your evidence saved, [turn the commits into release notes](wiki-release-notes.html).

## Complete source

[Download release-desk.fres](assets/guides/release-desk.fres) or save the code below under that filename. The [CLI checks](tools/check-fix-review.sh) use a temporary project and cover switching builds, reopening evidence, blocking, capacity limits and typed reset.

{{source:release-desk.fres}}
