# ADR-10: Scores and insights in Sundhed

Status: accepted, 2026-12-24. Builds on ADR-06 (where the data comes from).

## Context

Sundhed showed four numbers and two bar charts. The two people want what Whoop and Bevel give: is my body ready, did I sleep
enough, how much should I do today, and what helps. Garmin and Oura measure what is needed but score it differently, and Oura's
API agreement (§4) does not allow its data in an AI model.

## Options

1. **Show the vendors' own scores** (Body Battery, Readiness). Simple, but the two people cannot be read the same way, and a score cannot explain itself.
2. **Let a language model write the insights.** Not allowed for Oura data, costs money, and cannot be tested.
3. **Our own scores from fixed rules, in the browser** (chosen).

## Decision

Option 3. `src/components/strandparken/lib/health/` holds pure functions over the stored days: `scores.ts`, `cycle.ts`, `insights.ts`,
`plan.ts`, `patterns.ts`, `together.ts` and `overview.ts`. Nothing is sent anywhere, and no score is stored.

- **Own normal.** Every body signal is compared with the person's own last 60 days (at least 7 nights), as distance from the mean in standard deviations, with a smallest spread per signal so a steady person is not alarmed by one beat. HRV is compared on a log scale, because it is skewed.
- **Only measured nights.** A watch that is off at night still reports a resting pulse, from the waking hours and higher. Such days give no restitution and are not part of the normal; the day strip then shows belastning.
- **The cycle.** After ovulation resting pulse and temperature rise and HRV falls without anything being wrong [1]. When the day of the cycle is known, a night is compared with nights from the same half (120 days back, at least 7 nights). A viewer who may not see the cycle gets scores worked out without it, so the same day can score a little differently for the two people. The page never hints at why.
- **Tegn på pres:** all the night's signals weighed together into none, small or clear signs. Several small shifts the same way count, one alone does not. The text says that something has moved, not why. Needs three signals with a baseline.
- **HRV over the week:** the 7-day mean against 60 days, half a standard deviation each way, as in HRV-guided training. Not shown when the cycle is known, since the week then drifts by itself.
- **Restitution** (0–100): HRV 45 %, sleep score 30 %, resting pulse 25 %, put on a curve where an ordinary night is about 62. Breathing and temperature join only when they are more than one spread above normal, and can only pull down. High from 67, low under 34. Before there is a baseline, Body Battery on waking or Readiness stands in, marked "Foreløbig".
- **Belastning** (0–100): moderate minutes ×1, hard minutes ×2, 500 steps = 1, on a curve that flattens (`1 − e^(−points/65)`). Both vendors measure all three. The target is the person's usual day, moved by today's restitution. The week is compared with the month (7 against 28 days), as a description only: the ratio does not predict injury [2], so no text says so. Active minutes are held up against the WHO's 150 a week.
- **Resten af dagen:** what is missing to today's target, turned into minutes of the workouts this person does most, at their own measured pace. On a poor recovery it suggests a walk or rest.
- **Søvn:** the vendor's own score. Need comes from Garmin, or is 8 hours. Debt is what is missing over 7 nights. Bedtime is counted back from the usual wake time, working days and weekends apart. Regularity is the Sleep Regularity Index from bed and wake times over 14 days; it says more about health than length does [3]. Debt is not added on top of Garmin's need, which already looks back.
- **Insights** are rules with a priority, one piece of advice each at most. Earlier days get no advice for "tonight".
- **Det hænger sammen** compares days with and without a factor (steps, workouts, bedtime, own habits) on the night after. It needs 8 days on each side, Welch's t of at least 2.5 and a difference worth having. In a test with 200 random habits at most 5 % slip through. The text always says it is not proof of a cause, and a lower HRV after a hard day is shown as normal, not as bad.
- **Begge:** the two side by side from what each shares: rings, one or two sentences about the evening, bedtimes and 14 days of sleep. No winner and no totals.
- **Components:** ring, day strip, card row, tiles and drawer follow patterns known from shadcn/ui, Aceternity, 21st.dev and Watermelon UI, but are written here with the packages the app already has (Radix, `motion`, `vaul`) and its own tokens. Those libraries are copy-in React and Tailwind as well, so taking their code would bring other people's styling and, for some, an unclear licence, without a new ability.
- **Privacy:** a group that is not shared never reaches the other person's browser (ADR-06), and its scores and sentences are then absent. Habits are only used on the person's own page.
- **Not medical advice**, and the page says so.

## Consequences

- Good: every number can be explained in its sheet, works the same for both people, costs nothing and is unit tested.
- The weights are judgement, not science from a study of these two people. They should be compared with how the days felt after a month.
- The first week is thin: baselines need 7 nights, patterns 16. The 180-day history from the vendors fills this at once where they have it.
- Restitution computes over up to 180 days in the browser: about 35 ms for the patterns on a laptop.

## How this is checked

`tests/strandparken-insights.test.ts` covers the scores, the sentences, false patterns and missing or hidden data on made-up days
(`src/dev/strandparken/health-fixture.ts`). `/strandparken/sundhed-demo` in `astro dev` shows the page with the same days
(`?kilde=oura`, `?dage=3`, `?begge`, `?andre`).

## Sources

1. Nightly heart rate, HRV and skin temperature over the menstrual cycle: PMC9005074.
2. Impellizzeri et al. 2020, on the flaws of the acute:chronic workload ratio: PMC7534938.
3. Windred et al. 2024, sleep regularity and mortality (median index 81): PMC10782501.
4. Products looked at for what to show first: Whoop, Bevel, Oura, Apple Vitals, Athlytic, Gentler Streak.
