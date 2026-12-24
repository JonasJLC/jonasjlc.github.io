import type { ReactNode } from 'react';
import { cycleHalf, cycleLength } from '../../lib/health/cycle';
import { bandText, formatSignal, partText, recentWorkouts, signalText } from '../../lib/health/insights';
import { bandFor, dayLabel, seriesOf, trendMetric, type TrendKey } from '../../lib/health/overview';
import {
  activeWeek, BASELINE_DAYS, BASELINE_MIN, bandOf, formatMinutes, hrvWeek, lastDays, load, readSignal, recovery, sleepPlan, strain, strainTarget, type History, type Recovery, type Signal,
} from '../../lib/health/scores';
import { cn } from '../../lib/utils';
import { bandColour, Facts, Section } from './parts';
import { Drawer } from './Drawer';
import { EnergyCard } from './EnergyCard';
import type { SheetKey } from './Hero';
import { SleepCard } from './SleepCard';
import { TrainingCard } from './TrainingCard';
import { TrendChart } from './TrendChart';
import { statusText } from './Vitals';

export type Opened = SheetKey | Signal;

const Text = ({ children }: { children: ReactNode }) => <p className="sp-body text-sp-muted">{children}</p>;

function Trend({ h, date, of, title }: { h: History; date: string; of: TrendKey; title?: string }) {
  const metric = trendMetric(of);
  const points = seriesOf(h, date, 30, metric);
  if (points.filter((p) => p.value !== null).length < 2) return null;
  return <Section title={title ?? '30 dage'}><TrendChart points={points} metric={metric} band={bandFor(h, date, metric)} /></Section>;
}

function Trend90({ h, date, of }: { h: History; date: string; of: TrendKey }) {
  const metric = trendMetric(of);
  const points = seriesOf(h, date, 90, metric);
  if (points.filter((p) => p.value !== null).length < 2) return null;
  return <Section title={`${metric.label}, 90 dage`}><TrendChart points={points} metric={metric} /></Section>;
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
  const phase = readSignal(h, date, 'hrv')?.base?.sameHalf;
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
          HRV, hvilepuls og søvn bliver holdt op mod dine egne seneste {BASELINE_DAYS} dage, ikke mod andre. En helt almindelig nat giver omkring 60.{phase ? ' Fordi din cyklus er kendt, er dit normale det fra samme halvdel af den. ' : ' '}
          Fra 67 er den høj, under 34 er den lav. Vejrtrækning og temperatur tæller kun med, når de ligger tydeligt over dit normale.
        </Text>
        <Facts items={facts} />
      </Section>
    </>
  );
}

function SleepBody({ h, date, live }: { h: History; date: string; live: boolean }) {
  const day = h.get(date);
  const s = day?.detail?.sleep_detail;
  const plan = s ? sleepPlan(h, date) : null;
  const facts = [
    ...(day?.sleep_score != null ? [{ label: 'Søvnscore', value: day.sleep_score }] : []),
    ...(s?.latency !== undefined ? [{ label: 'Tid om at falde i søvn', value: formatMinutes(s.latency) }] : []),
    ...(s?.efficiency !== undefined ? [{ label: 'Effektivitet', value: `${s.efficiency} %` }] : []),
    ...(s?.nap ? [{ label: 'Lur', value: formatMinutes(s.nap) }] : []),
  ];
  return (
    <>
      {s?.asleep !== undefined ? <SleepCard night={s} plan={plan} live={live} more={facts} /> : day?.sleep_score == null && <Text>Der er ingen målinger fra natten.</Text>}
      <Trend h={h} date={date} of="sleep_score" title="Søvnscore, 30 dage" />
      <Trend h={h} date={date} of="asleep" title="Søvnlængde, 30 dage" />
      <Section title="Sådan bliver den til">
        <Text>Søvnscoren kommer fra uret eller ringen. Søvngælden er det, du mangler i forhold til dit behov, lagt sammen over de seneste 7 nætter. Sengetiden er regnet baglæns fra det tidspunkt, du plejer at vågne på. Regelmæssighed er, hvor ens dine senge- og ståtider er over 14 dage: 100 er de samme tider hver nat.</Text>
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

const titles: Record<SheetKey, string> = {
  recovery: 'Restitution', sleep: 'Søvn', strain: 'Belastning', energy: 'Energi og stress', training: 'Træning', fitness: 'Kondition', activity: 'Skridt og aktivitet', cycle: 'Cyklus',
};
const isSignal = (k: Opened): k is Signal => k in signalText;

function SignalBody({ h, date, of }: { h: History; date: string; of: Signal }) {
  const r = readSignal(h, date, of);
  const week = of === 'hrv' ? hrvWeek(h, date) : null;
  return (
    <>
      {r && (
        <Section title={`${formatSignal(of, r.value)} ${signalText[of].unit}`} aside={statusText(r)}>
          <Text>{about[of]}</Text>
          {r.base?.sameHalf && <Text>Tallet bliver holdt op mod nætter fra samme halvdel af din cyklus, fordi det flytter sig af sig selv hen over den.</Text>}
          {week && <Facts items={[{ label: 'Snit, 7 nætter', value: `${Math.round(week.week)} ms` }, { label: 'Ugens normale', value: `${Math.round(week.low)}–${Math.round(week.high)} ms` }]} />}
        </Section>
      )}
      <Trend h={h} date={date} of={of} />
    </>
  );
}

function CycleBody({ h, date }: { h: History; date: string }) {
  const day = h.get(date)?.cycle_day;
  const half = cycleHalf(h, date);
  return (
    <Section title={day == null ? 'Ingen data' : `Dag ${day} af cirka ${cycleLength(h)}`} aside={half === null ? undefined : half === 'first' ? 'Første halvdel' : 'Anden halvdel'}>
      <Text>Efter ægløsning stiger hvilepuls og temperatur, og HRV falder. Det er helt normalt. Derfor bliver dine nætter holdt op mod nætter fra samme halvdel, så en almindelig uge ikke ligner dårlig restitution.</Text>
      <Text>Halvdelen er regnet ud fra den første dag, du selv har skrevet ind, og må ikke bruges til prævention.</Text>
    </Section>
  );
}

function FitnessBody({ h, date }: { h: History; date: string }) {
  const age = lastDays(h, date, 90).findLast((d) => d?.detail?.training?.fitness_age !== undefined)?.detail?.training?.fitness_age;
  return (
    <>
      <Trend90 h={h} date={date} of="vo2max" />
      <Trend90 h={h} date={date} of="rhr" />
      <Section title="Det betyder den">
        <Text>VO₂-max er, hvor meget ilt kroppen kan bruge under hårdt arbejde. Den flytter sig over uger, og intervaller og lange rolige ture løfter den mest. En faldende hvilepuls peger samme vej.</Text>
        <Facts items={age === undefined ? [] : [{ label: 'Konditionsalder', value: `${age} år` }]} />
      </Section>
    </>
  );
}

/** Everything behind one ring, tile or signal: the numbers, the last month and the rule that made it. */
export function DetailSheet({ of, open, onClose, history: h, date, today, returnTo }: { of: Opened; open: boolean; onClose: () => void; history: History; date: string; today: string; returnTo: () => HTMLElement | null }) {
  const detail = h.get(date)?.detail;
  const live = date === today;
  return (
    <Drawer open={open} onClose={onClose} title={isSignal(of) ? signalText[of].label : titles[of]} note={dayLabel(date, today)} returnTo={returnTo}>
      {isSignal(of) && <SignalBody h={h} date={date} of={of} />}
      {of === 'recovery' && <RecoveryBody h={h} date={date} />}
      {of === 'sleep' && <SleepBody h={h} date={date} live={live} />}
      {of === 'strain' && <StrainBody h={h} date={date} />}
      {of === 'energy' && (
        <>
          {detail?.stress && <EnergyCard stress={detail.stress} date={date} start={detail.sleep_detail?.start} wake={detail.sleep_detail?.end} workouts={detail.training?.workouts ?? []} />}
          <Trend h={h} date={date} of="stress" title="Høj stress, 30 dage" />
        </>
      )}
      {of === 'training' && (
        <>
          <TrainingCard week={seriesOf(h, date, 7, trendMetric('strain'))} load={load(h, date)} active={activeWeek(h, date)} workouts={recentWorkouts(h, date)} today={today} />
          <Trend h={h} date={date} of="strain" title="Belastning, 30 dage" />
        </>
      )}
      {of === 'activity' && (
        <>
          <Trend h={h} date={date} of="steps" title="Skridt, 30 dage" />
          <Trend h={h} date={date} of="activity" title="Dagens mål, 30 dage" />
        </>
      )}
      {of === 'fitness' && <FitnessBody h={h} date={date} />}
      {of === 'cycle' && <CycleBody h={h} date={date} />}
    </Drawer>
  );
}
