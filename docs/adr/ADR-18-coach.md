# ADR-18: The coach and the weekly adjustment

Status: accepted, 2027-01-01, for step 7. Builds on ADR-11 (budget), ADR-13 (Ugen), ADR-14 (recipes as food) and ADR-15 (training).

## The coach

- **Fixed words in code, no AI.** The specification lets a model phrase the messages. Oura's terms do not allow their data in a prompt, and most
  messages use steps, readiness or training, so the words are written in `lib/coach/model.ts`.
- **One message at a time.** The rules are tried in this order and the first that fits is shown: a changed budget, Monday's recap (until 12),
  the morning (until 11), the portion for dinner (16.30 to 20.30), over the budget, much left with only dinner to go, steps behind, habits
  missing (both from 14), and training that is missing and not booked (from Wednesday). When none fits, there is no card.
- **Tone.** At most two sentences, something to do, a number. No praise. Training is suggested from the training goal alone, and being over the
  budget is never answered with exercise. Tests hold this.
- **Steps** are compared with an even day from 8 to 21 and mentioned from 2.000 behind. They are as new as the watch's last sync.
- **The portion** uses the same rule as the dinner sheet, in portions, since the weight of the finished dish is not known yet. If an ingredient's
  calories are not known, the message asks the person to weigh the dish instead.
- **On the day page** the morning's message and the one now are part of the timeline. Earlier messages are not stored.
- It is shown only to the person it is about.

## The weekly adjustment

- **What is compared.** The mean weight of the week before this Monday against the week two weeks earlier, and what the food log and the watch say
  should have happened in the 14 days between. The specification compares with the pace of the goal. That would lower the budget for someone who ate
  more than planned, so the log is used instead: only the estimate of what the person burns is corrected.
- **When.** From Monday, the first time the person opens Ugen. It takes 3 weigh-ins in each of the two weeks, 10 logged days of the 14, and a
  difference of at least 0.25 kg a week. At most once every two weeks.
- **How much.** Half of the difference, at most 100 kcal a day in one step and 400 in all. The minimum always holds.
- **Where.** `adjust_kcal`, `adjust_step` and `adjusted_on` on `sp_weight_goals`. Mål shows the sum. Choosing another activity level sets it to 0.
- The widget's copy of the budget reads the same column.

These limits are our own choices, set to be careful with a rough measure.

## Consequences

- Someone who weighs in or logs rarely never gets an adjustment.
- The first adjustment can come after three weeks of use.

## How this is checked

`tests/strandparken-coach.test.ts`, `tests/strandparken-widget.test.mjs`, and `/strandparken/sundhed-demo?uge&kl=16:45` in `astro dev`.
