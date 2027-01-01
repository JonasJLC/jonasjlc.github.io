import { getClient } from '../auth';
import { shrinkImage, toBase64 } from '../recipes/repo';
import { photoErrorMessage, type PhotoMeal } from './photo';

export class PhotoError extends Error {}
const EDGE = 1280;

/** Sends one photo to `meal-photo`. It is shrunk first, which also drops the place and time stored in the file. */
export async function readMealPhoto(file: File): Promise<PhotoMeal> {
  let data: string;
  try {
    data = await toBase64(await shrinkImage(file, EDGE));
  } catch {
    throw new PhotoError(photoErrorMessage('bad_request'));
  }
  const c = await getClient();
  const res = await c.functions.invoke('meal-photo', { body: { image: { mediaType: 'image/jpeg', data } } });
  if (!res.error) return res.data as PhotoMeal;
  let code: string | undefined;
  try {
    code = ((await (res.error as { context?: Response }).context?.json()) as { error?: string } | undefined)?.error;
  } catch {
    /* no readable body: a network failure or a crashed function */
  }
  throw new PhotoError(photoErrorMessage(code), { cause: code });
}
