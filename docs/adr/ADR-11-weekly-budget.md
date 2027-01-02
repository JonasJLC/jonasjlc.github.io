# ADR-11: A weekly kcal budget in Sundhed

Changed by ADR-21: how a day gets its budget, the ceiling and the credit for active kcal.

Status: accepted, 2027-01-01, for step 1 (profile, goal, weigh-ins, budget engine). Later steps add meals, the week view, shared
dinners, training, and the coach. Builds on ADR-06 (health data), ADR-07 (AI) and ADR-10 (insights).

## Context

Mål turned "lose 4 kg before 17 February" into one fixed number of kcal a day. A week does not work that way: one day over
should be spread over the days that are left, and a party should be planned for. The budget is the base for everything that follows.

## Options

1. **Keep a fixed daily number.** Simple, but one dinner out breaks the day and says nothing about the week.
2. **A weekly budget, shared between the days that are left** (chosen).
3. **Let a model set the numbers.** Cannot be tested, and Oura's agreement (§4(d)) does not allow its API data in a prompt.

## Decision

`src/components/strandparken/lib/budget/model.ts` holds the engine as pure functions.

- **Normal day** = Mifflin-St Jeor × activity factor, moved by the pace at 7,700 kcal a kg. **Week** = seven of those, Monday to
  Sunday. Nothing carries over to the next week.
- **A day** = (week − eaten on earlier days − reservations still to come) / days left, plus the day's own reservation. What is
  eaten today lowers what is left today, not today's budget.
- **A past day with no log counts as a normal day.** Counted as zero it would hand its whole budget to the rest of the week. This
  also covers starting in the middle of a week.
- **Minimum:** 1,200 kcal for women and 1,500 for men, the low end of the 1,200–1,500 and 1,500–1,800 kcal in the AHA/ACC/TOS guideline [1].
  A person can set a higher minimum, never a lower one; the database holds the same limit.
- **Pace:** at most 0.65 kg a week down, which is about 715 kcal a day and inside the guideline's 500–750 [1]. At most 0.5 kg a
  week up (our judgement).
- **Target weight:** not under BMI 18.5, the bottom of the healthy range [2].
- **Ceiling:** 25 % over a normal day, adjustable. A reservation goes on top, since the person chose it.
- **Active kcal:** the activity factor already contains ordinary activity, so adding half of everything the watch measures would
  count it twice. Only what lies beyond the expected (BMR × (factor − 1.2)) counts, summed over the week so quiet days weigh against
  active ones, and half of it by default. A quiet week never lowers the budget.
- **Weight:** the mean of the last 7 days' weigh-ins.

**Data.** `sp_health_profiles`, `sp_weight_goals` and `sp_weights`, one row per person (and day). Only the owner writes. The other
member can read them only when the owner has turned on `plan` in `sp_health_sharing`; the switch gets its place in the app together
with the week view. `sp_calorie_goals` is no longer written: its row fills in the new form once, and nothing is stored until the
person saves.

**AI.** The dinner plan from Mål gets the plain daily target. The credit from active kcal comes from the watch and must never be
part of a prompt.

## Consequences

- Good: every number can be explained and is unit tested, and the minimum holds in both the app and the database.
- A day where only breakfast was logged looks like a light day and gives the rest of the week too much. The ceiling limits the harm.
- If a watch group is not shared, the other person's phone cannot work out the activity credit. The week view must say so.

## How this is checked

`tests/strandparken-budget.test.ts` for the numbers, `supabase/tests/strandparken_policies.sql` for who may read and write, and
`/strandparken/sundhed-demo?maal` in `astro dev` for the cards.

## Sources

1. 2013 AHA/ACC/TOS guideline, recommendation 3a, as summarised in PMC5819889, table 4.
2. NHLBI, Healthy Eating Plan: https://www.nhlbi.nih.gov/health/educational/lose_wt/eat/calories
