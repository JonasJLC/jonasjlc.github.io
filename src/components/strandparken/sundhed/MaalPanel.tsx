import { Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { calculate, activityLevels, validate, toInput, type Activity, type GoalInput, type Sex } from '../lib/kalorier/model';
import { PlanError, loadGoal, planWeek, saveGoal } from '../lib/kalorier/repo';
import { addDays, todayIso } from '../lib/madplan/dates';
import { dishOf } from '../lib/madplan/model';
import type { Person } from '../lib/people';
import { useProfiles } from '../lib/profile/use-profiles';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Icon } from '../ui/icon';
import { SegmentedControl } from '../ui/segmented-control';
import { notify } from '../ui/toast';

type Form = { sex: Sex; age: string; height: string; weight: string; activity: Activity; loseKg: string; targetDate: string };
const num = (s: string) => Number(s.replace(',', '.'));
const input = 'sp-input h-12.5 w-full rounded-sp-pill bg-sp-surface px-5 text-sp-ink';

function Labelled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="sp-caption text-sp-muted">{label}</span>
      {children}
    </label>
  );
}

/**
 * Sundhed "Mål" (Forslag #59): the signed-in person's body data and weight goal, the daily kcal and macros worked out from
 * them, and a dinner plan with macros that is written into Madplan. A model can also review the week's dinners.
 */
export function MaalPanel({ householdId, person }: { householdId: string | null; person: Person }) {
  const today = todayIso();
  const { profiles, dislikes } = useProfiles(householdId);
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState<GoalInput | null>(null);
  const [form, setForm] = useState<Form>({ sex: 'female', age: '', height: '', weight: '', activity: 'light', loseKg: '', targetDate: addDays(today, 56) });
  const [busy, setBusy] = useState<'save' | 'generate' | 'review' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let gone = false;
    loadGoal(person).then((row) => {
      if (gone) return;
      if (row) {
        const g = toInput(row);
        setSaved(g);
        setForm({ sex: g.sex, age: String(g.age), height: String(g.heightCm), weight: String(g.weightKg), activity: g.activity, loseKg: String(g.loseKg), targetDate: g.targetDate });
      }
      setLoaded(true);
    }).catch(() => { if (!gone) { setLoaded(true); setError('Kunne ikke hente dit mål.'); } });
    return () => { gone = true; };
  }, [person]);

  const goal: GoalInput = { sex: form.sex, age: num(form.age), heightCm: num(form.height), weightKg: num(form.weight), activity: form.activity, loseKg: num(form.loseKg || '0'), targetDate: form.targetDate };
  const check = validate(goal, today);
  const targets = useMemo(() => (check.ok ? calculate(goal, today) : null), [form, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const dirty = JSON.stringify(saved) !== JSON.stringify(goal);

  if (!householdId) return <p className="sp-body text-sp-muted">Log ind for at sætte et mål.</p>;
  if (!loaded) return <div aria-busy="true" aria-label="Henter mål" className="h-60 rounded-sp-card bg-sp-surface" />;

  const save = async () => {
    if (!check.ok) return;
    setBusy('save');
    try {
      await saveGoal(householdId, person, goal);
      setSaved(goal);
      notify('Målet er gemt.');
    } catch {
      notify('Det lykkedes ikke. Prøv igen.');
    } finally {
      setBusy(null);
    }
  };

  const plan = async (mode: 'generate' | 'review') => {
    if (!targets) return;
    setBusy(mode);
    setError(null);
    try {
      if (dirty) await saveGoal(householdId, person, goal).then(() => setSaved(goal));
      const n = await planWeek(mode, householdId, {
        today, target: { kcal: targets.dinner.kcal, ...targets.dinner.macros },
        dislikes: [...new Set([...dislikes.map((d) => d.word)])].slice(0, 50),
        preferences: [profiles[person].preferences].filter(Boolean).slice(0, 2),
        titleOf: (e) => dishOf(e, [], []).title,
      });
      notify(n === 0 ? (mode === 'generate' ? 'Alle de næste 7 dage har allerede en aftensmad.' : 'Der er ingen aftensmad at gennemgå de næste 7 dage.')
        : mode === 'generate' ? `${n} aftensretter med makroer er lagt i Madplan.` : `${n} aftensretter er justeret i Madplan.`);
    } catch (e) {
      setError(e instanceof PlanError ? e.message : 'Det lykkedes ikke lige nu. Prøv igen.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-sp-gap">
      <Card className="flex flex-col gap-3">
        <h2 className="sp-title-group">Dit mål</h2>
        <SegmentedControl aria-label="Køn" options={[{ value: 'female', label: 'Kvinde' }, { value: 'male', label: 'Mand' }]} value={form.sex} onValueChange={(v) => set('sex', v === 'male' ? 'male' : 'female')} />
        <div className="grid grid-cols-3 gap-2">
          <Labelled label="Alder"><input className={input} inputMode="numeric" value={form.age} onChange={(e) => set('age', e.target.value)} /></Labelled>
          <Labelled label="Højde (cm)"><input className={input} inputMode="decimal" value={form.height} onChange={(e) => set('height', e.target.value)} /></Labelled>
          <Labelled label="Vægt (kg)"><input className={input} inputMode="decimal" value={form.weight} onChange={(e) => set('weight', e.target.value)} /></Labelled>
        </div>
        <Labelled label="Aktivitet">
          <select className={input} value={form.activity} onChange={(e) => set('activity', activityLevels.find((a) => a.value === e.target.value)?.value ?? 'light')}>
            {activityLevels.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
          </select>
        </Labelled>
        <div className="grid grid-cols-2 gap-2">
          <Labelled label="Tab (kg), minus for at tage på"><input className={input} inputMode="decimal" placeholder="0" value={form.loseKg} onChange={(e) => set('loseKg', e.target.value)} /></Labelled>
          <Labelled label="Inden"><input className={input} type="date" min={addDays(today, 7)} value={form.targetDate} onChange={(e) => set('targetDate', e.target.value)} /></Labelled>
        </div>
        {!check.ok && form.age !== '' && form.height !== '' && form.weight !== '' && <p role="status" className="sp-caption text-sp-danger">{check.error}</p>}
        <Button variant="outline" inCard disabled={!check.ok || !dirty || busy !== null} onClick={() => void save()}>Gem mål</Button>
      </Card>

      {targets && (
        <Card className="flex flex-col gap-2" aria-live="polite">
          <h2 className="sp-title-group">Dit behov om dagen</h2>
          <p className="sp-title-page">{targets.kcal} kcal</p>
          <p className="sp-body">Protein {targets.macros.protein} g · Kulhydrat {targets.macros.carbs} g · Fedt {targets.macros.fat} g</p>
          <p className="sp-caption text-sp-muted">
            Uden mål brænder du ca. {targets.maintenance} kcal. Aftensmaden får ca. {targets.dinner.kcal} kcal (P{targets.dinner.macros.protein} K{targets.dinner.macros.carbs} F{targets.dinner.macros.fat}).
            {targets.days > 0 && ` Det er ${targets.days} dage til målet.`}
          </p>
          {targets.limited && <p className="sp-caption text-sp-danger">Målet kræver mindre, end der er sundt at spise. Med {targets.kcal} kcal om dagen når du ca. {targets.achievableKg} kg inden datoen. Vælg en senere dato eller et mindre mål.</p>}
        </Card>
      )}

      {targets && (
        <Card className="flex flex-col gap-2">
          <h2 className="sp-title-group">Madplan</h2>
          <p className="sp-body">Lav aftensmad med makroer til de næste 7 dage. Dage, der allerede har en ret, bliver ikke rørt. Retterne lægges i Madplan.</p>
          <Button inCard disabled={busy !== null} onClick={() => void plan('generate')}><Icon icon={Sparkles} />{busy === 'generate' ? 'Laver madplan…' : 'Lav madplan'}</Button>
          <p className="sp-body">Eller lad en AI gennemgå ugens aftensretter og justere dem til dine tal. Justerede retter erstattes i Madplan.</p>
          <Button variant="outline" inCard disabled={busy !== null} onClick={() => void plan('review')}><Icon icon={Sparkles} />{busy === 'review' ? 'Gennemgår…' : 'Gennemgå og juster med AI'}</Button>
          {error && <p role="alert" className="sp-caption text-sp-danger">{error}</p>}
          <p className="sp-caption text-sp-muted">Makroerne er AI's bedste bud, ikke en næringsberegning. Tallene er vejledende og ikke lægeråd.</p>
        </Card>
      )}
    </div>
  );
}
