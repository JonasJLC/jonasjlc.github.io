# ADR-16: Health on the Home Screen

Status: accepted, 2027-01-01, for the widget part of step 5. Changes the rule that the iPhone widget never shows health data. Builds on
ADR-11 (budget), ADR-13 (Ugen) and ADR-15 (training). No AI is used.

## Decision

- **The same script, a second widget.** Writing `sundhed` under Parameter gives kcal left today, steps, today's habits and the next thing to
  do. Without the parameter the widget is as before, and the server is not asked for health data.
- **Only the key owner's own numbers.** The function skips row-level security, so every query filters on the key's household and person. The
  other person's numbers are never sent, also when they are shared in the app.
- **Not on the Lock Screen.** A Lock Screen widget with the parameter shows the plain one.
- **A tap opens the app** on the day, the week or the habits, and habits are ticked there. The key stays read only.
- **The next action** is the first that fits: training within three hours, the meal of the hour if it is not logged, a habit that is not
  ticked, and from 15.00 the steps that are missing. Training appears only for calendar titles the person has confirmed.
- **The budget is a copy.** Edge functions cannot import from `src/`, so `widget-today/health.ts` has today's part of the budget engine. A test
  compares it with the app's engine on 400 made-up weeks.

## Consequences

- Anyone who sees the Home Screen sees the numbers. The setup text says so.
- iOS decides when a widget refreshes, usually every 20 to 60 minutes, and steps are only as new as the watch's last sync.
- Each phone must paste the new script. A phone with the old script keeps working.
- A change to the budget engine must also be made in `health.ts`; the test fails until it is.

## How this is checked

`tests/strandparken-widget.test.mjs` and `supabase/functions/widget-today/logic.test.ts`. On a real iPhone: `docs/strandparken-manual-checks.md`.
