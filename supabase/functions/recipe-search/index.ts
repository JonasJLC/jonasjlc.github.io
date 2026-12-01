import { handler } from '../_shared/guard.ts';
import { Input, searchRecipes } from './logic.ts';

Deno.serve(handler({ fn: 'recipe-search', schema: Input, run: ({ caller, input }) => searchRecipes(caller, input) }));
