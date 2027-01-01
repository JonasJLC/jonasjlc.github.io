# ADR-14: Recipes as food, and one dinner for two

Status: accepted, 2027-01-01, for step 4. Builds on ADR-12 (food log) and ADR-13 (Ugen). No AI is used in this step.

## Decision

- **An ingredient is linked to Frida by name.** `lib/food/ingredient-foods.ts` is a hand-made table from recipe words to Frida foods with the
  weight of a piece, a clove, a can or a decilitre. `lib/food/recipe.ts` reads the name ("2 håndfulde frisk koriander") and turns the amount into
  grams. The table is code, so a correction reaches every recipe at once and nothing has to be recalculated in the database.
- **A person's choice wins.** It is stored as `food_ref` on the ingredient (`frida:<id>` or `none`) and goes for every ingredient of that name in the
  household. `food_g` is what this one line weighs. Editing the name drops both; editing the amount drops the weight.
- **Nothing is guessed silently.** What has no food or no weight is named as missing. Salt, water and dry spices are left out by a fixed list.
- **The finished dish is weighed.** Kcal per 100 g is the energy of the raw ingredients over the finished weight, so water that boils off or is
  soaked up does not matter. Pots with their own weight are in `sp_pots`, shared by the household.
- **The portion comes from what is left today**: 75 % of it, never under 20 % of the day's budget, in whole 10 g. The rest is room for sides and
  the evening. If the dish is too small, both get the same part of theirs. Someone without a goal gets an equal share. Both can be changed.
- **One meal, two portions.** `sp_save_meal` writes both. The other person's portion needs their yes to sharing (ADR-13); without it only
  one's own is logged, and the sheet says so.
- **Sides on one plate.** When one person has at least 200 kcal more left, and the recipe has cheese, bread, nuts or the like, the sheet offers to give
  them to that person only. They become a second small meal, and are not weighed with the dish.

## Consequences

- Frida has no fresh tortellini, sourdough, duck confit and a few more. They stay missing until someone picks a food.
- Some foods are stand-ins with about the same energy: halloumi is 45+ mozzarella, coconut milk is 18 % cream.
- Fat that stays in the pan and bones that are weighed with the meat are counted, so a recipe's number is an estimate.
- A logged portion can be changed but not taken away from one person; deleting the meal deletes it for both.

## How this is checked

`tests/strandparken-recipe-food.test.ts`, `supabase/tests/strandparken_policies.sql`, and `/strandparken/sundhed-demo?uge#sundhed/dag/2026-12-24/jonas`
in `astro dev` (`&alene`: the other does not share; `&opskrift`: a recipe's nutrition).
