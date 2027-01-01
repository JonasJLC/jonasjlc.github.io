import { handler } from '../_shared/guard.ts';
import { Input, readMeal } from './logic.ts';

Deno.serve(handler({ fn: 'meal-photo', schema: Input, run: ({ caller, input }) => readMeal(caller, input) }));
