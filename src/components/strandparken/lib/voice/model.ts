/** Speaking instead of typing in the Forslag chat. Pure logic: no browser or Supabase imports. */

/** Long enough for a wish, short enough to read back and to keep the upload small. */
export const MAX_SECONDS = 120;

/** The formats `voice-transcribe` accepts, best first. WebM is preferred because Gemini lists it by name; older iPhones only record MP4. */
const FORMATS = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'] as const;

export type MediaType = 'audio/webm' | 'audio/mp4' | 'audio/ogg';

export const pickFormat = (supported: (type: string) => boolean): string | null => FORMATS.find((f) => supported(f)) ?? null;

/** `audio/webm;codecs=opus` as the bare type the function takes, or null for anything it does not. */
export function mediaTypeOf(type: string): MediaType | null {
  const bare = type.split(';')[0].trim().toLowerCase();
  return bare === 'audio/webm' || bare === 'audio/mp4' || bare === 'audio/ogg' ? bare : null;
}

/** Spoken words go after anything already typed. */
export const joinWords = (typed: string, spoken: string) => [typed.trim(), spoken.trim()].filter(Boolean).join(' ');

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export type VoiceErrorCode = 'denied' | 'no_microphone' | 'interrupted' | 'no_speech' | 'rate_limited' | 'budget_exceeded' | 'not_configured' | 'unauthorized' | 'forbidden' | 'bad_request';

/** Danish, user-facing message for a failed recording or transcription. Typing always works, so each points there. */
export function voiceErrorMessage(code: string | undefined): string {
  switch (code as VoiceErrorCode | undefined) {
    case 'denied': return 'Strandparken har ikke adgang til mikrofonen. Giv adgang i telefonens indstillinger, eller skriv i stedet.';
    case 'no_microphone': return 'Jeg kan ikke bruge mikrofonen lige nu. Prøv igen, eller skriv i stedet.';
    case 'interrupted': return 'Optagelsen stoppede, fordi du forlod appen. Prøv igen.';
    case 'no_speech': return 'Jeg kunne ikke høre noget. Prøv igen lidt tættere på telefonen.';
    case 'rate_limited': return 'Du har brugt dagens AI-kald. Prøv igen i morgen, eller skriv i stedet.';
    case 'budget_exceeded': return 'Månedens AI-budget er brugt. Skriv i stedet.';
    case 'not_configured': return 'Tale er ikke sat op endnu. Skriv i stedet.';
    case 'unauthorized': case 'forbidden': return 'Log ind igen og prøv igen.';
    case 'bad_request': return 'Optagelsen kan ikke bruges. Prøv igen, eller skriv i stedet.';
    default: return 'Det du sagde, blev ikke til tekst. Prøv igen, eller skriv i stedet.';
  }
}

/** Whether sending the same recording again can help. */
export const canRetry = (code: string | undefined) => code === undefined || code === 'upstream' || code === 'internal';
