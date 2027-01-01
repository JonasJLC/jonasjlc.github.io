# ADR-17: Logging a meal from a photo

Status: accepted, 2027-01-01, for step 6. Builds on ADR-07 (AI usage), ADR-12 (food log) and ADR-14 (recipes as food).

## Decision

- **The AI names and weighs, the code counts.** `meal-photo` sends one photo to the vision model and gets names, grams on the plate, whether
  each food is cooked, and whether the model was sure. It never gives calories. Kcal and macros come from Frida, in the app.
- **Cooked is not raw.** Frida lists most food as raw. Rice, pasta, potatoes and a few more are matched to Frida's cooked rows. Cooked meat and
  fish are turned into raw weight (divided by 0.75), dry grains and pulses too (divided by 2.5), and porridge into oats (divided by 7). The
  factors are ordinary kitchen yields, not exact. The sheet says that meat is shown as raw weight.
- **Nothing is guessed silently.** A food that is not in the table is shown on its own with "Vælg fødevare" and does not count until a person
  picks one.
- **Confidence is never high.** It is "middel", and "lav" when the model was unsure of something, a line is missing or a number was typed.
- **The result is the ordinary editable list**, saved like any other meal with `source = photo`.

## Privacy

- The photo goes to Anthropic's API through our function and is not stored by the app. It is shrunk to 1280 px first, which also removes the
  place and time in the file. The sheet says that it is sent.
- Nothing about the person goes with it: no name, goal, weight or watch data. Data from Oura may never go into a prompt.

## Cost

It uses the same model, daily limit and monthly cap as recipe import from screenshots (`SP_AI_MODEL_VISION`). A photo is estimated at under
10 øre.

## Consequences

- Grams from a photo are rough, above all for sauces, oil and food that is hidden. They are meant to be corrected.
- Mixed dishes that Frida lacks are split into ingredients.

## How this is checked

`tests/strandparken-photo.test.ts`, `supabase/functions/meal-photo/logic.test.ts`, and `/strandparken/sundhed-demo?uge` in `astro dev`, where the
photo answer is made up. How well real photos are read can only be seen with real photos.
