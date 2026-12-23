import { Mic, Send, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { areaLabel, askChat, saveRequest, type ChatMessage, type Draft } from '../lib/forslag';
import { cn } from '../lib/utils';
import { clock, joinWords } from '../lib/voice/model';
import { useVoice } from '../lib/voice/use-voice';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Icon } from '../ui/icon';
import { Textarea } from '../ui/textarea';

const MAX = 2000;

const GREETING = 'Hvad kunne du ønske dig, at Strandparken kunne? Sig eller skriv det med dine egne ord.';

const TOO_LONG = 'Det blev lidt for langt. Kort det ned, og tryk Send.';

/**
 * The chat that turns a wish into a structured request, which is saved only after the person confirms it. A message is
 * typed or spoken; spoken words are sent as soon as they are text. `active` is false while the chat is out of sight.
 */
export function Chat({ householdId, active, onSaved }: { householdId: string | null; active: boolean; onSaved: () => void }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const voice = useVoice({ active, onText: (spoken) => void send(joinWords(text, spoken), 'voice') });
  const listening = voice.state !== 'idle';

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, draft, busy, voice.state]);

  const send = async (raw: string, by: 'keyboard' | 'voice') => {
    const content = raw.trim();
    if (!content || busy) return;
    if (content.length > MAX) {
      setText(content);
      setError(TOO_LONG);
      return;
    }
    // A typed message replaces a recording that failed, so its error goes too.
    if (by === 'keyboard') voice.cancel();
    const next: ChatMessage[] = [...messages, { role: 'user', content }];
    setMessages(next);
    setText('');
    setDraft(null);
    setError(null);
    setBusy(true);
    try {
      const reply = await askChat(next);
      if (reply.type === 'question') {
        setMessages([...next, { role: 'assistant', content: reply.text }]);
      } else {
        setMessages([...next, { role: 'assistant', content: reply.message || 'Her er dit forslag.' }]);
        setDraft(reply.request);
      }
    } catch (e) {
      // Put the person's words back so nothing is lost.
      setMessages(messages);
      setText(content);
      setError(e instanceof Error ? e.message : 'Noget gik galt. Prøv igen.');
    } finally {
      setBusy(false);
      // After speaking, focus stays on the mic button: moving it here would open the phone's keyboard.
      if (by === 'keyboard') inputRef.current?.focus();
    }
  };

  const save = async () => {
    if (!draft || !householdId || busy) return;
    setBusy(true);
    setError(null);
    try {
      await saveRequest(householdId, draft, messages);
      setMessages([]);
      setDraft(null);
      onSaved();
    } catch {
      setError('Forslaget blev ikke gemt. Prøv igen.');
    } finally {
      setBusy(false);
    }
  };

  const reset = () => { setMessages([]); setDraft(null); setError(null); setText(''); voice.cancel(); };

  return (
    <div className="flex flex-col gap-sp-gap">
      <div
        ref={logRef}
        role="log"
        aria-live="polite"
        aria-label="Samtale om dit forslag"
        className="flex max-h-104 min-h-40 flex-col gap-2.5 overflow-y-auto"
      >
        <Bubble who="assistant">{GREETING}</Bubble>
        {messages.map((m, i) => <Bubble key={i} who={m.role}>{m.content}</Bubble>)}
        {busy && <p role="status" className="sp-small px-1 text-sp-muted">Tænker …</p>}
        {voice.state === 'transcribing' && <p role="status" className="sp-small px-1 text-sp-muted">Skriver det ned …</p>}
      </div>

      {draft && (
        <Card className="flex flex-col gap-3">
          <div>
            <p className="sp-small text-sp-muted">{areaLabel('strandparken', draft.area)}</p>
            <h2 className="sp-title-group">{draft.title}</h2>
          </div>
          <p className="sp-body">{draft.summary}</p>
          {draft.why && <p className="sp-body text-sp-muted"><b className="sp-body-strong text-sp-ink">Hvorfor: </b>{draft.why}</p>}
          {draft.acceptance.length > 0 && (
            <ul className="sp-body list-disc space-y-1 pl-5 text-sp-muted">
              {draft.acceptance.map((a, i) => <li key={i}>{a}</li>)}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <Button inCard onClick={() => void save()} disabled={busy || listening || !householdId}>Gem forslag</Button>
            <Button variant="quiet" onClick={() => inputRef.current?.focus()}>Ret noget</Button>
          </div>
        </Card>
      )}

      <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); if (!listening) void send(text, 'keyboard'); }}>
        <label htmlFor="forslag-input" className="sr-only">Dit ønske eller svar</label>
        <Textarea
          id="forslag-input"
          ref={inputRef}
          value={text}
          maxLength={MAX}
          rows={3}
          placeholder={messages.length ? 'Skriv dit svar …' : 'F.eks. “Jeg vil gerne kunne se, hvem der har købt ind sidst”'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void send(text, 'keyboard'); } }}
          disabled={busy || listening}
        />
        {(error ?? voice.error) && <p role="alert" className="sp-small text-sp-danger">{error ?? voice.error}</p>}
        {voice.retry && !busy && <Button variant="outline" className="self-start" onClick={voice.retry}>Send optagelsen igen</Button>}
        <div className="flex items-center justify-between gap-2">
          {listening
            ? <Button variant="quiet" onClick={voice.cancel}>Fortryd</Button>
            : messages.length > 0
              ? <Button variant="quiet" onClick={reset} disabled={busy}>Start forfra</Button>
              : <span />}
          <div className="flex items-center gap-2">
            {voice.state === 'recording' && <RecordingClock />}
            {voice.supported && (
              // One button throughout, aria-disabled rather than disabled, so keyboard focus is never lost.
              <Button
                variant={voice.state === 'recording' ? 'primary' : 'outline'}
                inCard
                aria-disabled={busy || voice.state === 'starting' || voice.state === 'transcribing'}
                onClick={() => {
                  if (voice.state === 'recording') void voice.finish();
                  else if (voice.state === 'idle' && !busy) { setError(null); void voice.start(); }
                }}
              >
                <Icon icon={voice.state === 'recording' ? Square : Mic} size={18} />{voice.state === 'recording' ? 'Færdig' : 'Tal'}
              </Button>
            )}
            {!listening && (
              <Button type="submit" inCard disabled={busy || !text.trim()}>
                <Icon icon={Send} size={18} />Send
              </Button>
            )}
          </div>
        </div>
        {voice.supported && (
          <p className="sp-caption text-sp-muted">Når du taler, sendes optagelsen til Google for at blive til tekst. Appen gemmer den ikke.</p>
        )}
      </form>
    </div>
  );
}

/** Shows that the microphone is on. Screen readers hear "Optager" once, not every second. */
function RecordingClock() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setSeconds((Date.now() - started) / 1000), 500);
    return () => clearInterval(timer);
  }, []);
  return (
    <p className="sp-small flex items-center gap-2 whitespace-nowrap text-sp-ink">
      <span aria-hidden="true" className="size-2.5 rounded-sp-pill bg-sp-danger" />
      <span role="status">Optager</span>
      <span aria-hidden="true" className="tabular-nums text-sp-muted">{clock(seconds)}</span>
    </p>
  );
}

function Bubble({ who, children }: { who: 'user' | 'assistant'; children: React.ReactNode }) {
  return (
    <p
      className={cn(
        'sp-body max-w-[88%] rounded-sp-card px-3.5 py-2 whitespace-pre-wrap text-sp-ink',
        who === 'user' ? 'self-end bg-sp-primary-tint' : 'self-start bg-sp-surface',
      )}
    >
      <span className="sr-only">{who === 'user' ? 'Dig: ' : 'Chatten: '}</span>
      {children}
    </p>
  );
}
