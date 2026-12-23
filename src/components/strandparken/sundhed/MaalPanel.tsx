import { Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { calculate, activityLevels, validate, toInput, type Activity, type GoalInput, type Sex } from '../lib/kalorier/model';
import { PlanError, applyChanges, generateWeek, loadGoal, proposeReview, saveGoal } from '../lib/kalorier/repo';
import { acceptedChanges, type ReviewChange } from '../lib/kalorier/review';
import { useIdeas } from '../lib/ideas/use-ideas';
import { addDays, longDate, todayIso } from '../lib/madplan/dates';
import type { Person } from '../lib/people';
import { useProfiles } from '../lib/profile/use-profiles';
import { useRecipes } from '../lib/recipes/use-recipes';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Checkbox } from '../ui/checkbox';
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
  const recipesState = useRecipes();
  const { state: ideasState, ideas } = useIdeas();
  const [busy, setBusy] = useState<'save' | 'generate' | 'review' | 'apply' | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The AI's suggested changes wait here until the person accepts some; nothing is written before that.
  const [changes, setChanges] = useState<ReviewChange[] | null>(null);
  const [accepted, setAccepted] = useState<Set<string>>(new Set());
  const dataReady = recipesState.state.status === 'ready' && ideasState.status === 'ready';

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

  const context = () => ({
    today, target: { kcal: targets!.dinner.kcal, ...targets!.dinner.macros },
    dislikes: [...new Set([...dislikes.map((d) => d.word)])].slice(0, 50),
    preferences: [profiles[person].preferences].filter(Boolean).slice(0, 2),
  });

  const plan = async (mode: 'generate' | 'review') => {
    if (!targets || (mode === 'review' && recipesState.state.status !== 'ready')) return;
    setBusy(mode);
    setError(null);
    setChanges(null);
    try {
      if (dirty) await saveGoal(householdId, person, goal).then(() => setSaved(goal));
      if (mode === 'generate') {
        const n = await generateWeek(householdId, context());
        notify(n === 0 ? 'Alle de næste 7 dage har allerede en aftensmad.' : `${n} aftensretter med makroer er lagt i Madplan.`);
        return;
      }
      if (recipesState.state.status !== 'ready') return;
      const { items, changes: found } = await proposeReview({ ...context(), recipes: recipesState.state.recipes, ideas });
      if (items.length === 0) notify('Der er ingen aftensmad at gennemgå de næste 7 dage.');
      else if (found.length === 0) notify('AI’en synes, at aftensretterne passer fint til dine tal. Intet er ændret.');
      else {
        setChanges(found);
        // Free-text dinners are ticked; a change that removes a recipe or idea has to be ticked on purpose.
        setAccepted(new Set(found.filter((c) => !c.replacesLink).map((c) => c.entryId)));
      }
    } catch (e) {
      setError(e instanceof PlanError ? e.message : 'Det lykkedes ikke lige nu. Prøv igen.');
    } finally {
      setBusy(null);
    }
  };

  const apply = async () => {
    if (!changes) return;
    const chosen = acceptedChanges(changes, accepted);
    if (chosen.length === 0) return;
    setBusy('apply');
    setError(null);
    try {
      const n = await applyChanges(chosen);
      setChanges(null);
      notify(`${n} ${n === 1 ? 'aftensret er' : 'aftensretter er'} justeret i Madplan.`);
    } catch {
      setError('Det lykkedes ikke at gemme alle ændringerne. Tjek Madplan og prøv igen.');
      setChanges(null);
    } finally {
      setBusy(null);
    }
  };

  const toggle = (id: string, on: boolean) => setAccepted((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });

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
          <p className="sp-body">Eller lad en AI gennemgå ugens aftensretter og foreslå ændringer til dine tal. Du vælger selv, hvilke ændringer der gemmes. Rester, Ude at spise og Takeaway bliver ikke rørt.</p>
          <Button variant="outline" inCard disabled={busy !== null || !dataReady} onClick={() => void plan('review')}><Icon icon={Sparkles} />{busy === 'review' ? 'Gennemgår…' : !dataReady ? 'Henter opskrifter…' : 'Gennemgå og juster med AI'}</Button>
          {(recipesState.state.status === 'error' || ideasState.status === 'error') && <p role="alert" className="sp-caption text-sp-danger">Opskrifterne kunne ikke hentes, så gennemgangen er slået fra. Genindlæs siden og prøv igen.</p>}
          {error && <p role="alert" className="sp-caption text-sp-danger">{error}</p>}
          <p className="sp-caption text-sp-muted">Makroerne er AI's bedste bud, ikke en næringsberegning. Tallene er vejledende og ikke lægeråd.</p>
        </Card>
      )}

      {changes && (
        <Card className="flex flex-col gap-3" aria-live="polite">
          <h2 className="sp-title-group">Foreslåede ændringer</h2>
          <p className="sp-caption text-sp-muted">Intet er gemt endnu. Vælg de ændringer, du vil have i Madplan.</p>
          <ul className="flex flex-col gap-3">
            {changes.map((c) => (
              <li key={c.entryId} className="flex items-start gap-2">
                <Checkbox
                  aria-labelledby={`maal-change-${c.entryId}`}
                  checked={accepted.has(c.entryId)}
                  onCheckedChange={(v) => toggle(c.entryId, v === true)}
                  disabled={busy !== null}
                />
                <div id={`maal-change-${c.entryId}`} className="flex flex-col gap-0.5">
                  <span className="sp-caption text-sp-muted">{longDate(c.date)}</span>
                  <span className="sp-body">{c.oldTitle} → {c.newTitle}</span>
                  <span className="sp-caption text-sp-muted">{Math.round(c.kcal)} kcal · P{Math.round(c.macros.protein)} K{Math.round(c.macros.carbs)} F{Math.round(c.macros.fat)}</span>
                  {c.replacesLink && (
                    <span className="sp-caption text-sp-danger">
                      {c.replacesLink === 'recipe' ? 'Erstatter en opskrift: opskriftens link fjernes fra dagen.' : 'Erstatter en aftensidé: linket til idéen fjernes fra dagen.'}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <Button inCard disabled={busy !== null || accepted.size === 0} onClick={() => void apply()}>
            {busy === 'apply' ? 'Gemmer…' : `Gem ${accepted.size} ${accepted.size === 1 ? 'ændring' : 'ændringer'}`}
          </Button>
          <Button variant="outline" inCard disabled={busy !== null} onClick={() => setChanges(null)}>Forkast forslag</Button>
        </Card>
      )}
    </div>
  );
}
