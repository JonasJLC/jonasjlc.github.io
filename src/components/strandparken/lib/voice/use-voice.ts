import { useCallback, useEffect, useRef, useState } from 'react';
import { transcribe } from './client';
import { MAX_SECONDS, canRetry, voiceErrorMessage } from './model';
import { VoiceError, canRecord, startRecording, type Recording } from './recorder';

export type VoiceState = 'idle' | 'starting' | 'recording' | 'transcribing';

/**
 * Record, then turn into text: `start`, then `finish` (or `cancel`). `onText` gets the words. The microphone is released
 * when `active` turns false, when the app goes to the background and on unmount, so it never listens unseen.
 */
export function useVoice({ active, onText }: { active: boolean; onText: (text: string) => void }) {
  const [state, setState] = useState<VoiceState>('idle');
  const [error, setError] = useState<string | null>(null);
  /** A recording that could not be transcribed, kept so the person need not say it all again. */
  const [unsent, setUnsent] = useState<Blob | null>(null);
  const recording = useRef<Recording | null>(null);
  /** Goes up on every start and cancel, so an answer that arrives after a cancel is dropped. */
  const run = useRef(0);
  const onTextRef = useRef(onText);
  onTextRef.current = onText;

  const fail = useCallback((e: unknown, blob: Blob | null) => {
    const code = e instanceof VoiceError ? e.code : undefined;
    setState('idle');
    setError(voiceErrorMessage(code));
    setUnsent(blob && canRetry(code) ? blob : null);
  }, []);

  const send = useCallback(async (blob: Blob, id: number) => {
    setState('transcribing');
    setError(null);
    try {
      const text = await transcribe(blob);
      if (run.current !== id) return;
      setUnsent(null);
      setState('idle');
      onTextRef.current(text);
    } catch (e) {
      if (run.current === id) fail(e, blob);
    }
  }, [fail]);

  const finish = useCallback(async () => {
    const r = recording.current;
    if (!r) return;
    recording.current = null;
    const id = run.current;
    setState('transcribing');
    try {
      const blob = await r.finish();
      if (run.current === id) await send(blob, id);
    } catch (e) {
      if (run.current === id) fail(e, null);
    }
  }, [fail, send]);

  const start = useCallback(async () => {
    const id = ++run.current;
    setError(null);
    setUnsent(null);
    setState('starting');
    try {
      const r = await startRecording(() => void finish());
      // Cancelled while the phone was asking for permission.
      if (run.current !== id) { r.cancel(); return; }
      recording.current = r;
      setState('recording');
    } catch (e) {
      if (run.current === id) fail(e, null);
    }
  }, [fail, finish]);

  const cancel = useCallback(() => {
    run.current++;
    recording.current?.cancel();
    recording.current = null;
    setState('idle');
    setError(null);
    setUnsent(null);
  }, []);

  useEffect(() => {
    if (state !== 'recording') return;
    const limit = setTimeout(() => void finish(), MAX_SECONDS * 1000);
    const onHide = () => {
      if (!document.hidden) return;
      cancel();
      setError(voiceErrorMessage('interrupted'));
    };
    document.addEventListener('visibilitychange', onHide);
    return () => { clearTimeout(limit); document.removeEventListener('visibilitychange', onHide); };
  }, [state, finish, cancel]);

  useEffect(() => { if (!active) cancel(); }, [active, cancel]);
  useEffect(() => () => { run.current++; recording.current?.cancel(); }, []);

  const retry = unsent ? () => void send(unsent, ++run.current) : null;
  return { supported: canRecord(), state, error, start, finish, cancel, retry };
}
