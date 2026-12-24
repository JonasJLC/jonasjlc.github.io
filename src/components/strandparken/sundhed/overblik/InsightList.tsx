import { Activity, BatteryMedium, HeartPulse, Moon, Thermometer, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import type { Insight, Tone, Topic } from '../../lib/health/insights';
import { Button } from '../../ui/button';
import { CardRow } from '../../ui/card';
import { bandColour, IconDisc, Section } from './parts';

const icons: Record<Topic, LucideIcon> = { recovery: HeartPulse, sleep: Moon, strain: Activity, signals: Thermometer, energy: BatteryMedium };
const tones: Record<Tone, { disc: string; word: string }> = {
  good: { disc: bandColour.high.disc, word: 'Godt' },
  watch: { disc: bandColour.mid.disc, word: 'Hold øje' },
  info: { disc: 'bg-sp-primary-tint text-sp-primary', word: 'Værd at vide' },
};
const FIRST = 3;

/** What the numbers say, most important first. Three at a time, so the list never becomes a report. */
export function InsightList({ items }: { items: readonly Insight[] }) {
  const [all, setAll] = useState(false);
  if (items.length === 0) return null;
  return (
    <Section title="Værd at lægge mærke til" className="gap-1">
      <ul>
        {(all ? items : items.slice(0, FIRST)).map((i) => (
          <CardRow key={i.id} className="py-3 first:pt-2 last:pb-0">
            <li className="flex gap-3">
              <IconDisc icon={icons[i.topic]} className={tones[i.tone].disc} />
              <div className="min-w-0">
                <h3 className="sp-body-strong"><span className="sr-only">{tones[i.tone].word}: </span>{i.title}</h3>
                <p className="sp-small text-sp-muted">{i.text}</p>
              </div>
            </li>
          </CardRow>
        ))}
      </ul>
      {items.length > FIRST && (
        <Button type="button" variant="quiet" className="-mb-2 -ml-2 self-start" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Vis færre' : `Vis alle ${items.length}`}
        </Button>
      )}
    </Section>
  );
}
