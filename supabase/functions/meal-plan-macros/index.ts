import { handler } from '../_shared/guard.ts';
import { Input, planMacros } from './logic.ts';

Deno.serve(handler({ fn: 'meal-plan-macros', schema: Input, run: ({ caller, input }) => planMacros(caller, input) }));
