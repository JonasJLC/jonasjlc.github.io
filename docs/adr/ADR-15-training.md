# ADR-15: Training against the week's goals

Status: accepted, 2027-01-01, for step 5. Builds on ADR-10 (watch data), ADR-11 (goals) and ADR-13 (Ugen). The widget part of step 5 is not
in here: ticking habits from the widget waits for a decision on what it may show. No AI is used.

## Decision

- **A calendar title is asked about once.** Words like spinning, styrke, yoga and løb make the app ask "Er … træning?" with its best guess first.
  The answer is kept per person and title in `sp_training_titles`, also "Ikke træning". Until it is answered the event counts as nothing.
- **Titles stay private.** They can come from a private calendar, so the other person never sees the answers or what is booked, only what was done.
- **Done comes from the watch.** A workout of the same type on the same day marks the calendar's training as done. A watch that only says
  "other" confirms the event it overlaps, give or take 30 minutes. Walks, golf and workouts under 10 minutes do not count.
- **Without the watch, a person ticks it** on the day (`sp_workouts`), one of a type a day. Ticked and recorded is one workout, not two.
- **Shared by the training switch**, the same one as the watch's workouts.
- **Never linked to food.** Training is shown against the training goal only.
- **Habits**: a daily step goal of 10.000 is now the suggestion, and Kreatin and Vitaminer can be picked with one tap. Ticking, automatic steps and
  the week's percentage were there already.

## Consequences

- The calendar function gives events from today on, so a booked workout from earlier in the week is shown only if the watch has it or it was ticked.
- Two ticked sessions of the same type on one day count as one.
- A new calendar title, such as a class with another name, is asked about again.

## How this is checked

`tests/strandparken-training.test.ts`, `supabase/tests/strandparken_policies.sql`, and `/strandparken/sundhed-demo?uge` in `astro dev`.
