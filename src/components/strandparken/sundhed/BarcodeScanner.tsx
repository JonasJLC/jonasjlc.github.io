import { useEffect, useRef, useState } from 'react';
import { isBarcode } from '../lib/food/model';
import { canScan, ScanError, startScan } from '../lib/food/scanner';
import { Button } from '../ui/button';
import { Field } from '../ui/field';

/** The camera, and the number under the barcode typed by hand for when the camera cannot. */
export function BarcodeScanner({ busy, onCode }: { busy: boolean; onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<ScanError['reason'] | null>(canScan() ? null : 'unavailable');
  const [text, setText] = useState('');
  const handler = useRef(onCode);
  handler.current = onCode;

  // The camera runs while the scanner waits for a code, and starts again if a lookup found nothing.
  useEffect(() => {
    if (busy || problem || !video.current) return;
    const stop = new AbortController();
    startScan(video.current, (code) => handler.current(code), stop.signal).catch((e) => setProblem(e instanceof ScanError ? e.reason : 'unavailable'));
    return () => stop.abort();
  }, [busy, problem]);

  const code = text.replace(/\s/g, '');
  return (
    <div className="flex flex-col gap-2">
      {problem ? (
        <p className="sp-small text-sp-muted">{problem === 'denied' ? 'Kameraet er ikke tilladt. Giv adgang i telefonens indstillinger, eller skriv tallet.' : 'Kameraet kan ikke bruges her. Skriv tallet under stregkoden.'}</p>
      ) : (
        <video ref={video} muted playsInline aria-label="Kamera: hold stregkoden foran" className="aspect-video w-full rounded-sp-card bg-sp-track object-cover" />
      )}
      <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (isBarcode(code) && !busy) onCode(code); }}>
        <Field label="Tallet under stregkoden" placeholder="Tallet under stregkoden" inputMode="numeric" autoComplete="off" className="min-w-0 flex-1" value={text} onChange={(e) => setText(e.target.value)} />
        <Button type="submit" variant="outline" disabled={!isBarcode(code) || busy}>{busy ? 'Slår op…' : 'Slå op'}</Button>
      </form>
      {code.length >= 13 && !isBarcode(code) && <p role="alert" className="sp-small text-sp-danger">Tallet passer ikke til en stregkode. Tjek cifrene.</p>}
    </div>
  );
}
