-- The weekly budget adjustment, step 7 of Sundhed (ADR-18). Additive only. The correction of what a person burns on an
-- ordinary day, learned from their weight, kept beside the goal it belongs to. The row's own access rules (ADR-11) apply.
alter table public.sp_weight_goals
  add column adjust_kcal smallint not null default 0 check (adjust_kcal between -400 and 400),
  add column adjust_step smallint not null default 0 check (adjust_step between -100 and 100), -- the latest change, for the coach's message
  add column adjusted_on date;
