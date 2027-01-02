// Why Anthropic refused a call, as a code the apps can explain. Only the status and the error's type are logged: the
// message can carry what was sent.
export type ModelErrorCode = 'ai_key' | 'ai_credit' | 'upstream';

export function modelError(fn: string, status: number | undefined, body: unknown): ModelErrorCode {
  const e = (body as { error?: { type?: unknown; message?: unknown } } | null)?.error;
  const type = typeof e?.type === 'string' ? e.type : 'none';
  console.error('model call failed', fn, status ?? 'no answer', type);
  // An empty account is a 400 with this text, or a billing error.
  if (status === 402 || type === 'billing_error' || (status === 400 && /credit balance/i.test(String(e?.message)))) return 'ai_credit';
  return status === 401 || status === 403 ? 'ai_key' : 'upstream';
}
