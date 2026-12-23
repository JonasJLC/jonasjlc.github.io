import assert from 'node:assert/strict';
import test from 'node:test';
import { acceptedChanges, isQuickDish, reviewChanges, reviewItems, stripMacros, type PlannedDay } from '../src/components/strandparken/lib/kalorier/review.ts';
import type { Idea } from '../src/components/strandparken/lib/ideas/model.ts';
import type { PlanEntry } from '../src/components/strandparken/lib/madplan/model.ts';
import type { Recipe } from '../src/components/strandparken/lib/recipes/model.ts';

const TODAY = '2026-12-23';
const entry = (id: string, date: string, over: Partial<PlanEntry> = {}): PlanEntry =>
  ({ id, date, servings: 2, free_text: null, recipe_id: null, idea_id: null, household_id: 'h', calendar_event_id: null, calendar_synced_at: null, created_at: '', created_by: null, updated_at: '', ...over });
const recipes = [{ id: 'r1', title: 'Lasagne' }] as unknown as Recipe[];
const ideas = [{ id: 'i1', title: 'Pizza fra bunden' }] as unknown as Idea[];
const day = (date: string, title: string, kcal = 640): PlannedDay => ({ date, title, kcal, protein: 44, carbs: 70, fat: 18 });

test('point 3: recipes and ideas are sent with their real names, not "Opskrift" or "Aftensidé"', () => {
  const items = reviewItems([entry('a', '2026-12-23', { recipe_id: 'r1' }), entry('b', '2026-12-24', { idea_id: 'i1' })], TODAY, recipes, ideas);
  assert.deepEqual(items.map((i) => i.title), ['Lasagne', 'Pizza fra bunden']);
});

test('point 3: a free-text dinner from the app is sent without its macros', () => {
  const items = reviewItems([entry('a', '2026-12-23', { free_text: 'Kylling med ris · 640 kcal · P44 K70 F18' })], TODAY, recipes, ideas);
  assert.equal(items[0].title, 'Kylling med ris');
  assert.equal(stripMacros('Pasta · 9 kcal'), 'Pasta · 9 kcal');
});

test('point 5: Rester, Ude at spise and Takeaway are not sent and never changed', () => {
  const entries = [
    entry('a', '2026-12-23', { free_text: 'Rester' }), entry('b', '2026-12-24', { free_text: 'Ude at spise' }),
    entry('c', '2026-12-25', { free_text: ' takeaway ' }), entry('d', '2026-12-26', { free_text: 'Rester med ris' }),
    entry('e', '2026-12-27', { recipe_id: 'r1' }),
  ];
  assert.deepEqual(entries.map(isQuickDish), [true, true, true, false, false]);
  const items = reviewItems(entries, TODAY, recipes, ideas);
  assert.deepEqual(items.map((i) => i.entry.id), ['d', 'e']);
  // Even if the model answers for a quick-dish day, there is no change for it.
  assert.deepEqual(reviewChanges(items, [day('2026-12-23', 'Laks'), day('2026-12-24', 'Laks')]), []);
});

test('only the next seven days are sent', () => {
  const items = reviewItems([entry('a', '2026-12-22', { free_text: 'Pasta' }), entry('b', '2026-12-30', { free_text: 'Pasta' }), entry('c', '2026-12-29', { free_text: 'Pasta' })], TODAY, recipes, ideas);
  assert.deepEqual(items.map((i) => i.entry.id), ['c']);
});

test('point 2: a dinner the model keeps is not a change, even if the macros differ from the stored text', () => {
  const items = reviewItems([entry('a', '2026-12-23', { recipe_id: 'r1' }), entry('b', '2026-12-24', { free_text: 'Kylling med ris · 700 kcal · P40 K80 F20' })], TODAY, recipes, ideas);
  assert.deepEqual(reviewChanges(items, [day('2026-12-23', 'Lasagne'), day('2026-12-24', ' kylling  med ris ')]), []);
});

test('point 2: a changed dish is a change that carries the text, macros, and what it replaces', () => {
  const items = reviewItems([entry('a', '2026-12-23', { recipe_id: 'r1' }), entry('b', '2026-12-24', { idea_id: 'i1' }), entry('c', '2026-12-25', { free_text: 'Pasta' })], TODAY, recipes, ideas);
  const changes = reviewChanges(items, [day('2026-12-23', 'Laks og kartofler'), day('2026-12-24', 'Bagt torsk'), day('2026-12-25', 'Pasta med kylling')]);
  assert.deepEqual(changes.map((c) => [c.entryId, c.oldTitle, c.newTitle, c.replacesLink]), [
    ['a', 'Lasagne', 'Laks og kartofler', 'recipe'], ['b', 'Pizza fra bunden', 'Bagt torsk', 'idea'], ['c', 'Pasta', 'Pasta med kylling', null],
  ]);
  assert.equal(changes[0].text, 'Laks og kartofler · 640 kcal · P44 K70 F18');
});

test('point 4: only the accepted changes are written', () => {
  const items = reviewItems([entry('a', '2026-12-23', { free_text: 'Pasta' }), entry('b', '2026-12-24', { free_text: 'Suppe' })], TODAY, recipes, ideas);
  const changes = reviewChanges(items, [day('2026-12-23', 'Laks'), day('2026-12-24', 'Wok')]);
  assert.deepEqual(acceptedChanges(changes, new Set(['b'])).map((c) => c.entryId), ['b']);
  assert.deepEqual(acceptedChanges(changes, new Set()), []);
});
