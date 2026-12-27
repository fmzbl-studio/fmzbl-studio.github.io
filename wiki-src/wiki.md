# Field guide

Fresco and Fresco Script share a project from the first failing test to the release notes. Follow one change through both tools, or look up a command, hook or library.

[Run six live examples](wiki-recipes.html) · [Customize a review plugin](wiki-review-route.html#make-it-yours) · [Open the handbook](handbook.html)

## Choose your starting point

<div class="cards">
<a class="card" href="fresco-start.html"><img src="assets/fresco.svg" width="56" alt=""><small>Workspace</small><h3>Fresco</h3><p>A project workspace for agents, review decisions and local tools.</p></a>
<a class="card" href="fresco-script.html#play"><img src="assets/fresco-script.svg" width="56" alt=""><small>Language</small><h3>Fresco Script</h3><p>A language for turning a calculation into a command or a desktop panel.</p></a>
</div>

## Follow one fix

A venue has four tables and six chairs at each. Its booking tool accepts 25 guests. Nobody notices the missing chair until the room is set up.

1. **[Reproduce the booking error](wiki-first-fix.html).** Compare the broken calculation with a corrected one. Keep the tests.
2. **[Turn the diff into a review plan](wiki-review-route.html).** Give Fresco a new command that assigns a check to every changed file.
3. **[Build a release panel](wiki-release-desk.html).** Record the test evidence, keep track of blockers and decide what still needs attention.
4. **[Draft release notes from Git](wiki-release-notes.html).** Group commits into a Markdown draft that a reviewer can edit.

Use **Edit and run** beside a supported example to change its code or inputs. The first two calculations work in your browser. Each project includes sample inputs. You can start at any chapter. Work in a practice folder first. These examples run locally without a model once you have [the tools](versions.html).

## Find a working example

| What you want to do | Try this | What you keep |
| --- | --- | --- |
| Check a change title | [Plugin workshop](plugins.html) | A rule for commit messages |
| Find code affected by a change | [Change Impact](wiki-example-change-impact.html) | A dependency trace and a Cargo helper |
| Split tests across workers | [Test Shards](wiki-example-test-shards.html) | A command for dividing a test run |
| Keep a record of open issues | [Incident Desk](wiki-example-incident-desk.html) | A reusable plugin with a local interface |
| Check a plugin before installing | [Plugin triage](inspect.html) | Static manifest, capability and bundle review |
| Clean a registration list | [Run the sign-up example](fresco-script.html?example=clean#play) | A script for trimming and deduplicating addresses |

Browse the [plugin catalog](wiki-catalog.html) for all 30 examples. For a quick command lookup, open the [handbook](handbook.html). Press **/** to search pages, headings and code.
