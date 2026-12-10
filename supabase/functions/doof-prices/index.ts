import { handler } from '../_shared/guard.ts';
import { Input, priceList } from './logic.ts';

Deno.serve(handler({ fn: 'doof-prices', schema: Input, run: ({ caller, input }) => priceList(caller, input) }));
