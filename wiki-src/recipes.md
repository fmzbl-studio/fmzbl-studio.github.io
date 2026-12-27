# Live examples

These programs run in this page. Select **Edit and run** beside a listing to change its input, edit its source or save your version as a `.fres` file. Each run starts fresh. Double quotes keep spaces inside an argument.

## Validate an invoice batch

Each argument is an amount in cents. The program parses every entry before summing and rejects the whole batch when an entry is not a nonnegative whole number, so a malformed import never produces a final-looking partial total.

{{source:total.fres}}

Run `1250 300 75` to get `1625`. Change the middle amount to `pending` (`1250 pending 75`) to see the validation message. To run a saved copy locally, use `fres --safe total.fres 1250 300 75`. For larger imports, see [the CSV examples](wiki-cookbook.html#csv-with-stdcsv).

## Summarize CSV metrics

The program reads a CSV document with a numeric `score` column and reports the row count, sum, mean and median using the standard CSV and statistics modules. With no arguments it uses a built-in sample.

{{source:csv_summary.fres}}

With no arguments it prints `rows=2 sum=12 mean=6 median=6`. To check a larger export, replace the sample rows `"name,score\nana,4\nbo,8\n"` with `"name,score\nana,4\nbo,8\ncy,6\n"` to get `rows=3 sum=18 mean=6 median=6`.

## Gate a release with a typed AI workflow

The workflow describes a review prompt with two branches, checks that it typechecks, then runs a deterministic local expression on the supplied integer. No model is called.

{{source:release-ai-gate.fres}}

Run it with `40` to get `workflow=valid total=42`. Change `40` to `10` to get `workflow=valid total=12`.

## Check a commit title

The rule requires an `APP-` prefix and a title of at most 20 characters. It returns `OK`, `Start with APP-`, or the number of characters over the limit. Arguments are joined with spaces, so quoted and unquoted titles both work.

{{source:commit-title.fres}}

Run `APP-142 add invoice` (19 characters) to get `OK`. Change the argument to `APP-142 add invoice validation` to get `Over limit by 10`.

## Reconcile shipment scans

Expected parcel IDs and received scans are separated by `/`. The program reports expected IDs that were never scanned, scans that are not in the expected list, and the number of repeat scans.

{{source:dispatch.fres}}

Run `A17 B03 C21 / A17 A17 D09` to get `((missing "B03" "C21") (unexpected "D09") (repeat-scans 1))`. Replace the scans after `/` with `C21 A17 B03` to confirm order does not matter: `((missing) (unexpected) (repeat-scans 0))`.

## Forecast service recovery

Rows of the transition matrix give the next-state shares for healthy, degraded and offline service. The argument is the number of steps; the program advances the starting healthy row by matrix exponentiation.

{{source:forecast.fres}}

Run it with `2` to get `(0.9469 0.05009999999999999 0.003)`. Change `2` to `24` to see the longer-horizon distribution `(0.8928624670284188 0.08928251596332754 0.017855017008253152)`.
