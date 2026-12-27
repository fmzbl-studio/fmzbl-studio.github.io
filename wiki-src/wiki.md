# Field guide

Fresco and Fresco Script share a project from the first failing test to the release notes. Follow one change through both tools, or look up a command, hook or library.

[Run six live examples](wiki-recipes.html) · [Customize a review plugin](wiki-review-route.html#make-it-yours) · [Open the handbook](handbook.html)

## Choose your starting point

<div class="cards">
<a class="card" href="fresco-start.html"><img src="assets/fresco.svg" width="56" alt=""><small>Workspace</small><h3>Fresco</h3><p>A project workspace for agents, review decisions and local tools.</p></a>
<a class="card" href="fresco-script.html#play"><img src="assets/fresco-script.svg" width="56" alt=""><small>Language</small><h3>Fresco Script</h3><p>A scripting language for calculations, commands and desktop panels.</p></a>
</div>

## Follow one fix

A regression reaches a release candidate: one check fails while the rest of the suite passes. Work through the change from reproduction to release notes.

1. **[Validate the invoice batch](wiki-first-fix.html).** Compare the broken program with a corrected version and keep a repeatable check.
2. **[Turn the diff into a review plan](wiki-review-route.html).** Give Fresco a command that assigns a verification step to every changed file.
3. **[Build a release panel](wiki-release-desk.html).** Record test evidence, track blockers and decide what still needs attention.
4. **[Draft release notes from Git](wiki-release-notes.html).** Group commits into a Markdown draft that a reviewer can edit.

Use **Edit and run** beside a supported example to change its code or inputs. The first two calculations work in your browser. Each project includes sample inputs. You can start at any chapter. Work in a scratch directory first. These examples run locally without a model once you have [the tools](versions.html).

## Find a working example

| What you want to do | Try this | What you keep |
| --- | --- | --- |
| Validate an invoice batch | [Live example](wiki-recipes.html#validate-an-invoice-batch) | A total that rejects malformed entries |
| Summarize CSV metrics | [Live example](wiki-recipes.html#summarize-csv-metrics) | Row, sum, mean and median from a CSV export |
| Gate a release with a typed AI workflow | [Live example](wiki-recipes.html#gate-a-release-with-a-typed-ai-workflow) | A checked prompt workflow and a local gate |
| Check a commit title | [Live example](wiki-recipes.html#check-a-commit-title) | An `APP-` prefix and length rule for commit subjects |
| Reconcile shipment scans | [Live example](wiki-recipes.html#reconcile-shipment-scans) | Missing, unexpected and repeated scan counts |
| Forecast service recovery | [Live example](wiki-recipes.html#forecast-service-recovery) | State shares after a chosen number of steps |
| Check a change title in a plugin | [Plugin workshop](plugins.html) | A rule for commit messages |
| Find code affected by a change | [Change Impact](wiki-example-change-impact.html) | A dependency trace and a Cargo helper |
| Split tests across workers | [Test Shards](wiki-example-test-shards.html) | A command for dividing a test run |
| Keep a record of open issues | [Incident Desk](wiki-example-incident-desk.html) | A reusable plugin with a local interface |
| Check a plugin before installing | [Plugin triage](inspect.html) | Static manifest, capability and bundle review |

Browse the [plugin catalog](wiki-catalog.html) for all 30 examples. For a quick command lookup, open the [handbook](handbook.html). Press **/** to search pages, headings and code.
