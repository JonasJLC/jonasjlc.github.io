# ADR-12: Logging food in Sundhed

Status: accepted, 2027-01-01, for step 2 (manual logging). Photos, shared dinners from Opskrifter and the coach come in later
steps and use the same tables. Builds on ADR-11 (weekly budget).

## Context

The weekly budget needs to know what was eaten. Logging must be quick, work in Danish, and handle both a lunch for one and a
dinner shared by two.

## Decision

**A meal and a portion are two things.** `sp_meals` is what was put together: ingredients, grams and the weight of the finished
dish. `sp_meal_portions` is how much of it one person ate. A lunch alone is a meal with one portion; a shared dinner will be one
with two. Both are written by `sp_save_meal`, in one transaction, and the database works out kcal and macros from the ingredients.
Nobody can write the two tables around it.

**An ingredient is a copy, not a link.** Each one keeps its name, grams and values per 100 g as they were, with `ref` saying where
they came from (`frida:<id>`, `off:<barcode>`, or nothing for typed numbers). A new version of a source never changes an old day.

**Danish foods are a file, not a table.** `lib/food/frida.json` holds the 1,390 foods of Frida 6.1, about 72 KB, fetched the first
time the sheet opens. Search then runs on the phone with no network. They are the same for everybody and change about once a
year, so a table would only add a second thing to keep in step. `scripts/frida-import.py` makes the file from DTU's dataset.

**Labelling values.** Frida has two sets of energy and carbohydrate numbers. We use the "deklaration" set, worked out the way a
package states them, so Frida foods and scanned goods can be added together. For 86 foods the two sets differ noticeably.

**Packaged goods come from Open Food Facts**, looked up by barcode straight from the phone when someone scans. The
service gets the barcode and the phone's IP address, nothing about the person. Its data is not copied into the Frida file.

**The barcode is read on the phone** by `zxing-wasm` (MIT), about 1 MB, fetched from our own site the first time someone scans,
never from a CDN. One reader for all phones instead of the browser's own `BarcodeDetector`, which is not available in every browser.
No picture leaves the phone. The number can always be typed instead.

**Confidence** is "høj" for looked-up foods with entered grams, "middel" when an ingredient has typed numbers, and at most "middel"
for a photo later.

**Who sees what.** A portion is its owner's; the other member sees it only when the owner shares `plan` (ADR-11), and can log one for
them only then. Favourites are private.

## Licences

- Frida: "Den Danske Fødevaredatabase (http://fcdb.fooddata.dk), version 6.1, maj 2026, Fødevareinstituttet, Danmarks Tekniske
  Universitet", https://doi.org/10.11583/DTU.32312844, CC BY 4.0. Changed: four values per food, rounded to one decimal.
- Open Food Facts: database under ODbL, contents under DbCL. Limit: 15 product reads a minute per IP address.

Both are credited at the bottom of the log sheet.

## Consequences

- Good: one path for every way of logging, and a later step only has to produce a list of ingredients.
- Logging needs a connection; nothing is queued offline yet.
- Open Food Facts is filled in by volunteers. The numbers are shown before saving and the grams can be changed; wrong numbers must
  be replaced with typed ones.

## How this is checked

`tests/strandparken-food.test.ts`, `supabase/tests/strandparken_policies.sql`, and `/strandparken/sundhed-demo?uge` in `astro dev`.
