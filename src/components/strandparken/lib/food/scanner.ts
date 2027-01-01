import type { ReadResult } from 'zxing-wasm/reader';
import { isBarcode } from './model';

export const canScan = () => Boolean(navigator.mediaDevices?.getUserMedia);

/** The reader is about 1 MB, so it is fetched from our own site the first time someone scans. Never from a CDN. */
async function loadReader(): Promise<(image: ImageData) => Promise<ReadResult[]>> {
  const [{ prepareZXingModule, readBarcodes }, wasm] = await Promise.all([import('zxing-wasm/reader'), import('zxing-wasm/reader/zxing_reader.wasm?url')]);
  await prepareZXingModule({ overrides: { locateFile: () => wasm.default }, fireImmediately: true });
  return (image) => readBarcodes(image, { formats: ['EAN13', 'EAN8', 'UPCA'], maxNumberOfSymbols: 1 });
}

export class ScanError extends Error {
  constructor(public reason: 'denied' | 'unavailable') { super(reason); }
}

const PAUSE_MS = 150;
const MAX_WIDTH = 1280;

/**
 * Shows the back camera in `video` and calls `onCode` once with the first code whose check digit is right. The returned
 * function stops the camera; aborting `signal` does the same while it is still starting.
 */
export async function startScan(video: HTMLVideoElement, onCode: (code: string) => void, signal: AbortSignal): Promise<void> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: MAX_WIDTH } } });
  } catch (e) {
    throw new ScanError(e instanceof DOMException && e.name === 'NotAllowedError' ? 'denied' : 'unavailable');
  }
  const release = () => { stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; };
  if (signal.aborted) return release();
  signal.addEventListener('abort', release, { once: true });
  try {
    video.srcObject = stream;
    const [read] = await Promise.all([loadReader(), video.play()]);
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new ScanError('unavailable');
    while (!signal.aborted) {
      if (video.videoWidth > 0) {
        const scale = Math.min(1, MAX_WIDTH / video.videoWidth);
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const code = (await read(context.getImageData(0, 0, canvas.width, canvas.height))).map((r) => r.text).find(isBarcode);
        if (signal.aborted) return;
        if (code) {
          release();
          onCode(code);
          return;
        }
      }
      await new Promise((r) => setTimeout(r, PAUSE_MS));
    }
  } catch (e) {
    release();
    if (signal.aborted) return;
    throw e instanceof ScanError ? e : new ScanError('unavailable');
  }
}
