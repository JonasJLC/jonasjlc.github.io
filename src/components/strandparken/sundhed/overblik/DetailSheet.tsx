import type { ReactNode } from 'react';
import { bandText, formatSignal, partText, signalText } from '../../lib/health/insights';
import { bandFor, clockText, dayLabel, seriesOf, trendMetric, type TrendKey } from '../../lib/health/overview';
import {
  BASELINE_DAYS, BASELINE_MIN, bandOf, formatMinutes, readSignal, recovery, sleepPlan, strain, strainTarget, type History, type Recovery, type Signal,
} from '../../lib/health/scores';
import { SheetContent, SheetHeader } from '../../ui/sheet';
import { cn } from '../../lib/utils';
import { bandColour, Facts, Section } from './parts';
import type { SheetKey } from './ScoreRings';
import { debtText, Stages } from './SleepCard';
import { TrendChart } from './TrendChart';

export type Opened = SheetKey | Signal;

const Text = ({ children }: { children: ReactNode }) => <p className="sp-body text-sp-muted">{children}</p>;

function Trend({ h, date, of, title }: { h: History; date: string; of: TrendKey; title?: string }) {
  const metric = trendMetric(of);
  const points = seriesOf(h, date, 30, metric);
  if (points.filter((p) => p.value !== null).length < 2) return null;
  return <Section title={title ?? '30 dage'}><TrendChart points={points} metric={metric} band={bandFor(h, date, metric)} /></Section>;
}

function PartBars({ h, date, rec }: { h: History; date: string; rec: Recovery }) {
  const valueOf = (key: Recovery['parts'][number]['key']) => {
    if (key === 'sleep') return `score ${h.get(date)?.sleep_score}`;
    const r = readSignal(h, date, key);
    return r?.base ? `${formatSignal(key, r.value)} ${signalText[key].unit}, normalt ${formatSignal(key, r.base.mean)}` : '';
  };
  return (
    <ul className="flex flex-col gap-3.5">
      {rec.parts.map((p) => (
        <li key={p.key} className="flex flex-col gap-1.5">
          <span className="flex items-baseline justify-between gap-3">
            <span className="sp-body-strong">{partText[p.key].label}</span>
            <span className="sp-small sp-figures text-sp-muted">tæller {Math.round(p.weight * 100)} %</span>
          </span>
          <span aria-hidden="true" className="h-2 rounded-sp-pill bg-sp-track"><span className={cn('block h-full rounded-sp-pill', bandColour[bandOf(p.score)].bg)} style={{ width: `${p.score}%` }} /></span>
          <span className="sp-small sp-figures text-sp-muted">{p.score} af 100 · {valueOf(p.key)}</span>
        </li>
      ))}
    </ul>
  );
}

function RecoveryBody({ h, date }: { h: History; date: string }) {
  const rec = recovery(h, date);
  const r = h.get(date)?.detail?.recovery;
  const facts = [
    ...(r?.battery_wake !== undefined ? [{ label: 'Body Battery ved opvågning', value: r.battery_wake }] : []),
    ...(r?.readiness !== undefined ? [{ label: 'Readiness fra Oura', value: r.readiness }] : []),
  ];
  return (
    <>
      {rec && !rec.provisional && <Section title={`${rec.score} af 100`} aside={bandText[rec.band]}><PartBars h={h} date={date} rec={rec} /></Section>}
      {rec?.provisional && (
        <Section title={`${rec.score} af 100`} aside="Foreløbig">
          <Text>Tallet er {rec.provisional === 'battery' ? 'Garmins Body Battery, da du vågnede' : 'Ouras egen Readiness'}. Efter {BASELINE_MIN} nætter med HRV og hvilepuls regner appen det ud fra dit eget normale.</Text>
        </Section>
      )}
      {!rec && <Text>Der er ingen målinger fra natten.</Text>}
      <Trend h={h} date={date} of="recovery" />
      <Section title="Sådan bliver den til">
        <Text>
          HRV, hvilepuls og søvn bliver holdt op mod dine egne seneste {BASELINE_DAYS} dage, ikke mod andre. En helt almindelig nat giver omkring 60.
          Fra 67 er den høj, under 34 er den lav. Vejrtrækning og temperatur tæller kun med, når de ligger tydeligt over dit normale.
        </Text>
        <Facts items={facts} />
      </Section>
    </>
  );
}

function SleepBody({ h, date }: { h: History; date: string }) {
  const day = h.get(date);
  const s = day?.detail?.sleep_detail;
  const plan = s ? sleepPlan(h, date) : null;
  const from = clockText(s?.start);
  const to = clockText(s?.end);
  const facts = [
    ...(from && to ? [{ label: 'Tidsrum', value: `${from}–${to}` }] : []),
    ...(plan ? [{ label: 'Behov', value: formatMinutes(s?.need ?? plan.need) }, { label: 'Søvngæld, 7 nætter', value: debtText(plan) }] : []),
    ...(s?.latency !== undefined ? [{ label: 'Tid om at falde i søvn', value: formatMinutes(s.latency) }] : []),
    ...(s?.efficiency !== undefined ? [{ label: 'Effektivitet', value: `${s.efficiency} %` }] : []),
    ...(s?.nap ? [{ label: 'Lur', value: formatMinutes(s.nap) }] : []),
  ];
  return (
    <>
      {s?.asleep !== undefined && <Section title={formatMinutes(s.asleep)} aside={day?.sleep_score == null ? undefined : `Søvnscore ${day.sleep_score}`}><Stages night={s} /><Facts items={facts} /></Section>}
      <Trend h={h} date={date} of="sleep_score" title="Søvnscore, 30 dage" />
      <Trend h={h} date={date} of="asleep" title="Søvnlængde, 30 dage" />
      <Section title="Sådan bliver den til">
        <Text>Søvnscoren kommer fra uret eller ringen. Søvngælden er det, du mangler i forhold til dit behov, lagt sammen over de seneste 7 nætter. Sengetiden er regnet baglæns fra det tidspunkt, du plejer at vågne på.</Text>
      </Section>
    </>
  );
}

function StrainBody({ h, date }: { h: History; date: string }) {
  const s = strain(h, date);
  const day = h.get(date);
  const t = day?.detail?.training;
  const target = strainTarget(h, date, recovery(h, date));
  const facts = [
    ...(t?.moderate !== undefined ? [{ label: 'Moderat aktivitet', value: formatMinutes(t.moderate) }] : []),
    ...(t?.vigorous !== undefined ? [{ label: 'Hård aktivitet', value: formatMinutes(t.vigorous) }] : []),
    ...(day?.steps != null ? [{ label: 'Skridt', value: trendMetric('steps').format(day.steps) }] : []),
    ...(t?.active_kcal !== undefined ? [{ label: 'Aktive kalorier', value: `${trendMetric('steps').format(t.active_kcal)} kcal` }] : []),
    ...(t?.floors !== undefined ? [{ label: 'Etager', value: t.floors }] : []),
  ];
  return (
    <>
      <Section title={s ? `${s.score} af 100` : 'Ingen data'} aside={target ? `Mål ${target.low}–${target.high}` : undefined}>
        {s && <Text>{Math.round(s.active * 100)} % kommer fra aktive minutter og resten fra skridt.</Text>}
        <Facts items={facts} />
      </Section>
      <Trend h={h} date={date} of="strain" />
      <Section title="Sådan bliver den til">
        <Text>Et moderat minut giver 1 point, et hårdt minut 2 og hver 500 skridt 1. Pointene bliver lagt på en kurve, så den første halve time flytter meget og den tredje time lidt. Dagens mål er din sædvanlige belastning, flyttet op eller ned efter restitutionen.</Text>
      </Section>
    </>
  );
}

const about: Record<Signal, string> = {
  hrv: 'Variationen mellem hjerteslag, målt mens du sover. Højere end dit normale betyder som regel, at kroppen er udhvilet. Alkohol, hård træning, stress og sygdom trækker den ned.',
  rhr: 'Pulsen i hvile. Den falder over måneder med bedre kondition og stiger i dage med for lidt søvn, alkohol, varme eller en begyndende infektion.',
  resp: 'Åndedrag i minuttet, mens du sover. Den er meget stabil fra nat til nat, så en tydelig stigning er værd at lægge mærke til.',
  spo2: 'Iltmætningen i blodet, mens du sover. Den ligger normalt mellem 94 og 99 procent. Målt på håndled eller finger kan enkelte nætter være upræcise.',
  temp: 'Hudens temperatur i forhold til dit eget gennemsnit. Den stiger ved feber, i varme rum og i anden halvdel af en menstruationscyklus.',
};

const titles: Record<SheetKey, string> = { recovery: 'Restitution', sleep: 'Søvn', strain: 'Belastning' };
const isSignal = (k: Opened): k is Signal => k in signalText;

/** How one number came to be: its parts, its last month and the rule behind it. */
export function DetailSheet({ of, history, date, today, returnTo }: { of: Opened; history: History; date: string; today: string; returnTo: () => HTMLElement | null }) {
  const reading = isSignal(of) ? readSignal(history, date, of) : null;
  return (
    <SheetContent onCloseAutoFocus={(e) => { e.preventDefault(); returnTo()?.focus(); }}>
      <SheetHeader title={isSignal(of) ? signalText[of].label : titles[of]} eyebrow={dayLabel(date, today)} />
      <div className="flex flex-col gap-sp-gap">
        {of === 'recovery' && <RecoveryBody h={history} date={date} />}
        {of === 'sleep' && <SleepBody h={history} date={date} />}
        {of === 'strain' && <StrainBody h={history} date={date} />}
        {isSignal(of) && (
          <>
            {reading && (
              <Section title={`${formatSignal(of, reading.value)} ${signalText[of].unit}`} aside={reading.base ? { normal: 'Normal', high: 'Over dit normale', low: 'Under dit normale', calibrating: '' }[reading.status] : `${Math.min(reading.n + 1, BASELINE_MIN)} af ${BASELINE_MIN} nætter`}>
                <Text>{about[of]}</Text>
              </Section>
            )}
            <Trend h={history} date={date} of={of} />
          </>
        )}
      </div>
    </SheetContent>
  );
}
