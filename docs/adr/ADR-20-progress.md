# ADR-20: Fremskridt

Status: proposed, 2027-01-01, for section 2.6 of the specification. Builds on ADR-11 (budget), ADR-13 (Ugen), ADR-15 (training) and ADR-19 (pauses).

## Decisions

- **A page under Ugen**, `#sundhed/fremskridt/<person>`, opened with "Se fremskridt". A fifth tab would not fit beside the four on a phone.
- **Twelve weeks.** They are loaded when the page opens, so Ugen stays as quick as before. No new tables.
- **The weight** is the mean of the 7 days ending on each day, the same as the budget uses, as a line with the weigh-ins as dots behind it. After 7
  days without a weigh-in the line has a gap.
- **Only finished weeks**, newest first, back to the first with anything in it. The current week is Ugen's.
- **Budget kept** means at most 3 % over the week's budget. For someone who wants to gain it means at most 3 % under. It takes 5 logged days of 7,
  fewer in a week with a pause; otherwise the week says "For få dage logget". A day without a log counts as an ordinary day, as in Ugen.
- **Training** comes from the watch and what was ticked. An unnamed workout that Ugen matches with the calendar is not counted, since old calendar
  events are not kept.
- **Sharing** is the same as in Ugen: nothing without the plan, and no workouts from the watch when training is not shared.

The 3 % and the 5 days are our own choices.

## Consequences

- Earlier goals are not stored, so past weeks are worked out from the goal as it is now, with the weight of that week. The page says so.

## How this is checked

`tests/strandparken-fremskridt.test.ts`, and "Se fremskridt" in `/strandparken/sundhed-demo?uge` in `astro dev`.
