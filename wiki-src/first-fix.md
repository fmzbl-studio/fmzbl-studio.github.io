# Validate the invoice batch

An import produces a malformed amount and the current total silently sums only the entries it could parse. A Fresco Script program turns the rule you want ("one bad line rejects the whole batch") into code any machine can enforce, with no account and no model.

This chapter walks from the broken calculation to a tested fix and leaves the change staged for review.

## Compare the broken and corrected calculations

Select **Edit and run** below and use `1250 300 pending`. The first program drops the invalid line and returns a total that looks final. The corrected program rejects the batch instead of returning a partial total. For the terminal steps, install [the current Fresco Script build](fresco-script.html#install) and Git. Save [invoice-check.fres](assets/guides/invoice-check.fres) and [invoice-batch.fres](assets/guides/invoice-batch.fres) in an empty practice folder.

{{source:invoice-check.fres}}

```sh
fres --safe invoice-check.fres 1250 300 pending
fres --safe invoice-check.fres 1250 300 75
```

The first command prints a partial total; the second prints the valid total. The program never complains; it reports a number in both cases. That silence is why the bug survived. A correct implementation accepts the valid batch and rejects the malformed one, and the difference has to be visible to a script.

{{source:invoice-batch.fres}}

The corrected program validates every parsed amount before summing. A failed validation returns a message instead of a number, so the caller can tell the two outcomes apart. Save [check-invoice.sh](assets/guides/check-invoice.sh) beside the scripts and run the regression check.

```sh
bash check-invoice.sh invoice-check.fres
```

Expect a failure on the malformed batch. The script exits with status 1 so a build can catch the regression. Run it against the replacement.

```sh
bash check-invoice.sh invoice-batch.fres
```

Expect three passing rows. Add another case such as `100 0 25` with expected total `125` before changing the implementation.

## Put the fix under review

In a **new empty Git project** with the downloaded files and a configured Git identity, create a baseline and a separate change. These commands make local commits. Nothing is pushed.

```sh
git init
mkdir release
cp invoice-check.fres release/invoice-batch.fres
git add release/invoice-batch.fres
git commit -m 'chore: add the original invoice calculation'
cp invoice-batch.fres release/invoice-batch.fres
bash check-invoice.sh release/invoice-batch.fres
git add release/invoice-batch.fres check-invoice.sh
git diff --cached
```

Leave the change staged for [the review plugin](wiki-review-route.html), which reads exactly that list of changed paths. For a second opinion, [ask Scheduler to review the validation boundary](fresco-start.html#scheduler) and compare its reasoning with the test output. The model step is optional.

Reference: the [language specification](wiki-script-spec.html) and [complete reference](wiki-script-reference-complete.html) document every form and standard module used above.
