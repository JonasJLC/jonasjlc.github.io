# ADR-21: The day first, and go-to meals

Status: accepted, 2027-01-02. Changes ADR-11 (budget) and ADR-13 (what Sundhed opens on). Builds on ADR-12 (food log) and ADR-16 (widget).

## Context

ADR-11 shared what was left of the week between the days that were left. In use, a day with only 39 kcal logged gave the rest to the weekend, so a
goal of 1,800 kcal showed about 2,240. The number in the food log no longer looked like the goal, and the week's total was too much at once.

## Decision

- **Every day has the goal's number.** What was eaten or burned on other days does not move it. The ceiling and the credit for active kcal are gone from
  the budget and from Mål. The columns stay, and the weekly adjustment (ADR-18) still counts half of extra active kcal as burned.
- **Only a choice moves kcal.** What a person sets aside for one day is taken equally from the other days, never below the minimum. The day says so.
- **Sundhed opens on today**: the date, the seven days as rings with today named and the chosen day filled, what is left, logging, and the day itself. The
  week is one tap away and shows the mean of the finished days that have a log.
- **A go-to meal is a favourite**: one portion with known kcal, in `sp_food_favorites`, so there is no new table. It is made from a recipe, from the log
  sheet, or by typing one portion's numbers under Opskrifter › Go-to. It is logged with one tap from the day, or as ½, 1, 1½ or 2 portions. The weight is needed
  because foods are stored per 100 g. Each person has their own.
- **AI errors say why.** An empty account (`ai_credit`) and a dead key (`ai_key`) get their own text in the apps. Only the status and the error's type are logged.

## Consequences

- A dinner out without kcal set aside is no longer evened out over the week. The week's mean and Fremskridt show it.
- The widget has its own copy of the budget, so it must be deployed with the app.

## How this is checked

`tests/strandparken-budget.test.ts`, `tests/strandparken-goto.test.ts`, the comparison of the widget and the app in `tests/strandparken-widget.test.mjs`,
`supabase/functions/_shared/anthropic.test.ts`, and `/strandparken/sundhed-demo?uge&goto` in `astro dev`.
