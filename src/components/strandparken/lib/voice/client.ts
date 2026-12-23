import { getClient } from '../auth';
import { mediaTypeOf } from './model';
import { VoiceError } from './recorder';

const base64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new VoiceError());
    reader.readAsDataURL(blob);
  });

/** The words in a recording. The function passes the sound to Google Gemini and stores nothing. */
export async function transcribe(recording: Blob): Promise<string> {
  const mediaType = mediaTypeOf(recording.type);
  if (!mediaType) throw new VoiceError('bad_request');
  const body = { mediaType, data: await base64(recording) };
  const c = await getClient();
  const { data, error } = await c.functions.invoke('voice-transcribe', { body });
  if (error) {
    let code: string | undefined;
    try {
      code = ((await (error as { context?: Response }).context?.json()) as { error?: string } | undefined)?.error;
    } catch {
      /* no readable body: a network failure or a crashed function */
    }
    throw new VoiceError(code);
  }
  const text = (data as { text?: unknown } | null)?.text;
  if (typeof text !== 'string' || !text.trim()) throw new VoiceError('no_speech');
  return text;
}
