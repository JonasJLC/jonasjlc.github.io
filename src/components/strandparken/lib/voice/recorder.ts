import { pickFormat } from './model';

/** A failed recording or transcription. `code` picks the message (`voiceErrorMessage`). */
export class VoiceError extends Error {
  constructor(public code?: string) {
    super(code ?? 'voice');
  }
}

export interface Recording {
  /** Stops and returns the sound. The microphone is released either way. */
  finish(): Promise<Blob>;
  /** Stops and throws the sound away. */
  cancel(): void;
}

export const canRecord = () =>
  typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && pickFormat((t) => MediaRecorder.isTypeSupported(t)) !== null;

/** iOS home-screen apps have been reported to never fire `stop`, so waiting for it must end. */
const STOP_TIMEOUT_MS = 5000;

/** Asks for the microphone and starts. `onStopped` runs if the phone ends the recording itself (a call, a removed headset). */
export async function startRecording(onStopped: () => void): Promise<Recording> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch (e) {
    throw new VoiceError(e instanceof DOMException && e.name === 'NotAllowedError' ? 'denied' : 'no_microphone');
  }
  const release = () => stream.getTracks().forEach((t) => t.stop());

  const chunks: Blob[] = [];
  let recorder: MediaRecorder;
  let asked = false;
  let stopped: Promise<void>;
  try {
    const mimeType = pickFormat((t) => MediaRecorder.isTypeSupported(t)) ?? undefined;
    recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 });
    recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
    stopped = new Promise((resolve) => {
      recorder.onstop = () => {
        release();
        resolve();
        if (!asked) onStopped();
      };
    });
    recorder.start();
  } catch {
    release();
    throw new VoiceError('no_microphone');
  }

  const stop = () => {
    asked = true;
    if (recorder.state !== 'inactive') recorder.stop();
  };

  return {
    async finish() {
      stop();
      await Promise.race([stopped, new Promise((r) => setTimeout(r, STOP_TIMEOUT_MS))]);
      release();
      const blob = new Blob(chunks, { type: recorder.mimeType });
      if (blob.size === 0) throw new VoiceError('no_microphone');
      return blob;
    },
    cancel() {
      stop();
      release();
    },
  };
}
