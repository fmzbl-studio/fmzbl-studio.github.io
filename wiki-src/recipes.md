# Live examples

These programs run in this page. Select **Edit and run** beside a listing to change its input, edit its source or save your version as a `.fres` file. Each run starts fresh. Double quotes keep spaces inside an argument.

## Normalize guest contacts

A workshop has registrations from two forms. Some names are repeated with different capitalization. The program trims whitespace, folds case and keeps the first occurrence of each address.

{{source:clean.fres}}

Try `" Sky@example.org " sky@example.org " "`. You should get one address. To keep the case of each entry, replace `(string-downcase (trim address))` with `(trim address)`. Now the same two entries are distinct. Decide which behavior fits your list.

## Plan the room

The number of whole tables is only part of the answer. The last guest may still need a table. The two inputs are guest count and capacity.

{{source:tables.fres}}

Use `24 6` and `25 6`. If you need a spare table for equipment, add one to the result of the quotient inside the valid branch. Check what should happen for zero bookings. [Keep these checks in a project](wiki-first-fix.html).

## Reserve enough materials

The venue has 17 notebooks and needs 40. Packs contain six. The last pack means an extra notebook will be left over.

{{source:restock.fres}}

Change the first argument to `"Name badges"`, followed by `40 55 10`. A good order covers all 55 people and leaves five badges. For a smaller order, try `40 50 10`.

## Fit the agenda

The first number is the meeting length in minutes. The remaining numbers are the sessions in their planned order. The result names the first session that no longer fits and the total time over budget.

{{source:agenda.fres}}

The original plan is ten minutes too long. Move the last five minutes to a follow-up email. You still need to save another five. Try `45 5 10 15 15` to see the exact fit.

## Check the delivery

A courier returns three scans for three parcels. The counts match, but do the IDs? Put expected IDs before the slash and actual scans after it.

{{source:dispatch.fres}}

Use `A17 B03 C21 / C21 A17 B03` to confirm that order is irrelevant. Now replace the last ID with `C21`. The duplicate conceals a missing parcel.

## Total the invoice

Each input is an amount in cents. When one entry cannot be parsed, the program rejects the whole batch so that a partial total cannot be mistaken for a final amount.

{{source:total.fres}}

Try `1250 300 75` and then `1250 pending 75`. To run a saved copy locally, use `fres --safe total.fres 1250 300 75`. For larger imports, see [the CSV examples](wiki-cookbook.html#csv-with-stdcsv).
