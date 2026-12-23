// Speech to text for the Forslag chat in /strandparken/. The browser sends one short recording and gets the words back;
// the words then go through feature-chat like typed ones. The recording is never stored or logged here, and `store: false`
// stops Google keeping the request (its default is 55 days on the paid tier).
//
// Claude takes no audio, so this is the one model call outside _shared/anthropic.ts. It uses the same daily limit,
// monthly cap and usage log (ADR-07).
// Secret: supabase secrets set GEMINI_API_KEY=...   The key's project must have billing on: Google's terms require the
// paid tier for apps used in the EEA, and only there is the audio kept out of product improvement.
import type { Caller } from '../_shared/guard.ts';
import { HttpError } from '../_shared/http.ts';
import { z } from '../_shared/schema.ts';
import { assertWithinLimits, estimateCostDkk, limitsFromEnv, type AiLimits } from '../_shared/usage.ts';

export const MODEL = 'gemini-transcribe-1';
const URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';

/** About 3 MB of audio. The browser stops at two minutes and asks for 32 kbit/s (about 0.5 MB), but a phone may ignore the bitrate. */
const MAX_AUDIO_BASE64 = 4_000_000;

/** What the browser records, and the name Gemini lists for it. Safari's `audio/mp4` is the same container as M4A. */
const GEMINI_MIME = { 'audio/webm': 'audio/webm', 'audio/mp4': 'audio/m4a', 'audio/ogg': 'audio/ogg' } as const;

/** Names a Danish transcript would otherwise get wrong. */
const VOCABULARY = ['Strandparken', 'Camilla', 'Jonas', 'Madplan', 'Lister', 'Opskrifter', 'Sundhed', 'Vaner', 'Jeres dag', 'Oura', 'Garmin'];

export const Input = z.object({
  mediaType: z.enum(['audio/webm', 'audio/mp4', 'audio/ogg']),
  data: z.string().min(100).max(MAX_AUDIO_BASE64),
});
export type TranscribeInput = z.infer<typeof Input>;

const Reply = z.object({
  status: z.string(),
  steps: z.array(z.object({
    type: z.string(),
    content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
  })).optional(),
  usage: z.object({ total_input_tokens: z.number().optional(), total_output_tokens: z.number().optional() }).optional(),
});

export interface TranscribeDeps {
  fetch?: typeof fetch;
  apiKey?: string;
  limits?: AiLimits;
}

export async function transcribe(caller: Caller, input: TranscribeInput, deps: TranscribeDeps = {}): Promise<{ text: string }> {
  const limits = deps.limits ?? limitsFromEnv();
  await assertWithinLimits(caller.usage, caller, limits);
  const apiKey = deps.apiKey ?? Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) throw new HttpError(503, 'not_configured');

  const log = (tokens: { input: number; output: number }, error?: string) =>
    caller.usage.log({
      household_id: caller.householdId,
      user_id: caller.userId,
      person: caller.person,
      function: 'voice-transcribe',
      model: MODEL,
      input_tokens: tokens.input,
      output_tokens: tokens.output,
      cost_dkk: estimateCostDkk(MODEL, tokens.input, tokens.output, limits.usdToDkk),
      ok: !error,
      ...(error ? { error } : {}),
    });

  let reply: z.infer<typeof Reply>;
  try {
    const res = await (deps.fetch ?? fetch)(URL, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        store: false,
        input: [{ type: 'audio', data: input.data, mime_type: GEMINI_MIME[input.mediaType] }],
        // Verbatim is the default. Smart mode would also obey spoken editing commands, so it could rewrite a wish.
        generation_config: { transcription_config: { language_codes: ['da-DK'], custom_vocabulary: VOCABULARY } },
      }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) {
      // The status alone tells a bad key (401, 403) from a bad recording (400). The body could echo the request.
      console.error('voice-transcribe upstream', res.status);
      throw new Error('upstream');
    }
    reply = Reply.parse(await res.json());
    if (reply.status !== 'completed') throw new Error('upstream');
  } catch {
    await log({ input: 0, output: 0 }, 'upstream');
    throw new HttpError(502, 'upstream');
  }

  const text = (reply.steps ?? [])
    .filter((s) => s.type === 'model_output')
    .flatMap((s) => s.content ?? [])
    .map((c) => (c.type === 'text' ? c.text ?? '' : ''))
    .join('')
    .trim();
  // Without a count, assume two full minutes (25 tokens a second), so the monthly cap still moves.
  const tokens = {
    input: reply.usage?.total_input_tokens ?? 3000,
    output: reply.usage?.total_output_tokens ?? Math.ceil(text.length / 2),
  };
  if (!text) {
    await log(tokens, 'no_speech');
    throw new HttpError(422, 'no_speech');
  }
  await log(tokens);
  return { text };
}
