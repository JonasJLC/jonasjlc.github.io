import { handler } from '../_shared/guard.ts';
import { Input, transcribe } from './logic.ts';

Deno.serve(handler({ fn: 'voice-transcribe', schema: Input, run: ({ caller, input }) => transcribe(caller, input) }));
