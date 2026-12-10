import { getClient } from '../auth';
import { cacheKey, parsePriceResult, type DoofItem, type PriceOptions, type PriceResult } from './model.ts';

export type { DoofItem, PriceOptions, PriceResult } from './model.ts';

export class PriceError extends Error {
  constructor(message = 'Priserne kunne ikke hentes lige nu. Prøv igen om lidt.') {
    super(message);
    this.name = 'PriceError';
  }
}

const generic = 'Priserne kunne ikke hentes lige nu. Prøv igen om lidt.';
const timeoutMessage = 'Prisopslaget tog for lang tid. Prøv igen om lidt, eller med færre varer.';
const looksLikeTimeout = (e: unknown) => {
  const text = `${(e as { name?: string })?.name ?? ''} ${(e as { message?: string })?.message ?? ''} ${(e as { context?: { status?: number } })?.context?.status ?? ''}`;
  return /timeout|timed out|abort|\b(504|408|546)\b/i.test(text);
};

const done = new Map<string, PriceResult>();
const inFlight = new Map<string, Promise<PriceResult>>();

export function clearPriceCache() {
  done.clear();
  inFlight.clear();
}

/** Prices for the items (edge function `doof-prices`). Same request on the same day is answered from memory. */
export function priceItems(items: readonly DoofItem[], opts: PriceOptions): Promise<PriceResult> {
  const key = cacheKey(items, opts);
  const cached = done.get(key);
  if (cached) return Promise.resolve(cached);
  const running = inFlight.get(key);
  if (running) return running;
  const request = (async () => {
    try {
      const c = await getClient();
      const body: Record<string, unknown> = { items, mode: opts.mode };
      if (opts.chain) body.chain = opts.chain;
      if (opts.chains?.length) body.chains = opts.chains;
      const { data, error } = await c.functions.invoke('doof-prices', { body });
      if (error) throw new PriceError(looksLikeTimeout(error) ? timeoutMessage : generic);
      const result = parsePriceResult(data);
      if (!result) throw new PriceError(generic);
      done.set(key, result);
      return result;
    } catch (e) {
      if (e instanceof PriceError) throw e;
      throw new PriceError(looksLikeTimeout(e) ? timeoutMessage : generic);
    } finally {
      inFlight.delete(key);
    }
  })();
  inFlight.set(key, request);
  return request;
}
