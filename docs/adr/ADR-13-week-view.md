# ADR-13: Ugen and a day's details in Sundhed

Changed by ADR-21: what Sundhed opens on.

Status: accepted, 2027-01-01, for step 3. Builds on ADR-10 (Overblik), ADR-11 (weekly budget) and ADR-12 (food log). Training
from the calendar and the coach are later steps and get their places here.

## Decision

- **Sundhed opens on Ugen**: what is left of the week, seven bars, habits in percent and how the weight moves. Overblik, Vaner and
  Mål stay beside it. The food log has no tab of its own; it is opened from the week or a day.
- **A day is an address**, `#sundhed/dag/<date>/<person>`, so Back and a refresh work. It shows the night, meals, workouts from the
  watch and Madplan's dinner in the order they happen. What is planned is dashed, and the dinner goes when one is logged.
- **Filled is eaten, dashed is planned.** No red: a day over budget is simply a higher bar.
- **Extra kcal for a day** is a row in `sp_kcal_reservations`. The app suggests 400 kcal when this week's calendar, or Madplan's "Ude at
  spise", looks like a party or a dinner out. Nothing is set aside before the person says yes; "Nej tak" is stored as 0 so it is not asked
  again. The word list is in `lib/uge/model.ts`.
- **The calendar function reads seven days** instead of two, since the week needs them. Hjem and the widget still pick out today
  and tomorrow. Both functions share the cache, so they must be deployed together.
- **Sharing is a yes from each person** (`plan` in `sp_health_sharing`), asked once in Ugen and changed under Overblik. Until then the
  other person's Ugen says that it is not shared.
- **The weight tile** compares the mean of the last 7 days with the 7 before, never two single weigh-ins.

## Consequences

- Good: the numbers of a week and of its days come from the same function, so they cannot disagree.
- If a person shares food but not training, the other's phone cannot count extra activity. Ugen says so.
- A past week uses today's goal, since old goals are not kept.

## How this is checked

`tests/strandparken-uge.test.ts`, `supabase/tests/strandparken_policies.sql`, and `/strandparken/sundhed-demo?uge` (`&andre` for the other
person's) in `astro dev`.
