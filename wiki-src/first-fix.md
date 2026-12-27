# Reproduce the missing seat

The bug report says “Four tables for 25 guests.” Your first job is to give the next person a reliable way to see it.

## Prepare a practice project

Select **Edit and run** below and compare 24 and 25 guests with six seats. For the terminal steps, use [the current Fresco Script build](fresco-script.html#install) and Git. Create an empty folder for this exercise. The shell examples use Bash. Save [estimate.fres](assets/guides/estimate.fres) in the folder and open a terminal there.

{{source:estimate.fres}}

The inputs arrive as text. The first two lines turn them into numbers. Integer division gives the number of *full* tables. It discards the one person left over.

```sh
fres --safe estimate.fres 24 6
fres --safe estimate.fres 25 6
```

Both commands return 4. Write down the expected result for 25 before changing anything. A change that always adds one table would break the first test.

## Keep a failing case

Save [tables.fres](assets/guides/tables.fres) next to the original. The corrected program adds one less than the capacity before it divides. With six seats, 24 becomes 29 and still needs four tables. 25 becomes 30 and needs five.

{{source:tables.fres}}

A small check makes this reusable. Download [check-seats.sh](assets/guides/check-seats.sh) to the same folder.

{{source:check-seats.sh}}

```sh
bash check-seats.sh estimate.fres
```

Expect a failure for 25. The script exits with status 1 so a build can catch the regression. Run it again with the replacement.

```sh
bash check-seats.sh tables.fres
```

Expect five passing rows. Try a table size of eight by adding the cases 16, 17 and 18 with expected counts 2, 3 and 3. The script takes these cases one at a time. Give a zero seat count to the corrected program separately and read its validation message.

## Put the fix under review

In a **new empty Git project** with the downloaded files and a configured Git identity, create a baseline and a separate change. These commands make local commits. Nothing is pushed.

```sh
git init
mkdir booking
cp estimate.fres booking/tables.fres
git add booking/tables.fres
git commit -m 'chore: add the original booking calculation'
cp tables.fres booking/tables.fres
bash check-seats.sh booking/tables.fres
git add booking/tables.fres check-seats.sh
git diff --cached
```

Leave the change staged for [the review plugin](wiki-review-route.html). For a second opinion, [ask Scheduler to review the boundary](fresco-start.html#scheduler) and compare its reasoning with the test output. The model step is optional.
