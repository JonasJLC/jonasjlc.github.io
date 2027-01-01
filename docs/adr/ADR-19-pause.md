# ADR-19: Pause and holiday mode

Status: accepted, 2027-01-01, for step 8. Builds on ADR-11 (budget), ADR-13 (Ugen), ADR-15 (training) and ADR-18 (coach).

## Decisions

- **A pause is a period with a reason** (`sp_pauses`: first day, last day, Ferie, Sygdom or Andet). It can be set ahead, or start up to 29 days
  back, since illness is often noted late. "Slut nu" makes today an ordinary day.
- **In a pause** there is no budget, no training goal and no coach. Food, weight, training and habits can still be logged.
- **A pause splits the week.** The days before and after it each have a budget of their own: seven days' budget becomes the number of days in that
  part. So the first day back starts afresh, also in the middle of a calendar week, and what was eaten in the pause is not counted anywhere.
- **Training goals** follow the unpaused days of the week, rounded: 2 times a week is 1 in a week with four days. **Habits** missed in a pause do
  not count in the week's percentage.
- **The weekly adjustment** leaves out weigh-ins and meals in a pause. What is left must still be enough by ADR-18's own limits, so a pause of a
  week normally means no adjustment for about three weeks. None is made in a pause or on the first day back.
- **Welcome back** is the coach's only message on the first day. Monday's recap is skipped for a week with a pause in it.
- **Seen by the other person** only when the plan is shared, the reason included. It is written only by its owner.
- **The shared dinner** gives someone in a pause an ordinary portion of the dish, as for someone without a goal.
- **The widget** shows "Pause" and only suggests habits. `widget-today` has its own copy of the rule, compared with the app's in a test.

## Consequences

- Opening the app on the second day back, the welcome is gone. Messages are not stored (ADR-18).
- "Uger i træk" on a habit is not bridged over a pause.
- A widget with the old script says "Sæt et mål i appen" in a pause, until the new one is pasted.

## How this is checked

`tests/strandparken-pause.test.ts`, `tests/strandparken-coach.test.ts`, `tests/strandparken-widget.test.mjs`, the policy file, and
`/strandparken/sundhed-demo?uge&pause=2026-12-23,2026-12-25` in `astro dev`.
