import { Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { emptyForm, isFilled, readForm, toForm, type PlanForm } from '../lib/budget/form';
import { currentWeight, targetsFor, validate, type Goal, type Weight } from '../lib/budget/model';
import { loadPlan, loadWeights, savePlan, saveWeight } from '../lib/budget/repo';
import { PlanError, applyChanges, generateWeek, proposeReview } from '../lib/kalorier/repo';
import { acceptedChanges, type ReviewChange } from '../lib/kalorier/review';
import { useIdeas } from '../lib/ideas/use-ideas';
import { longDate, todayIso } from '../lib/madplan/dates';
import { pauseOn, type Pause } from '../lib/pause/model';
import { deletePause, loadPauses, savePause } from '../lib/pause/repo';
import type { Person } from '../lib/people';
import { useProfiles } from '../lib/profile/use-profiles';
import { useRecipes } from '../lib/recipes/use-recipes';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Checkbox } from '../ui/checkbox';
import { Icon } from '../ui/icon';
import { notify } from '../ui/toast';
import { BudgetCard } from './BudgetCard';
import { GoalForm } from './GoalForm';
import { PauseCard } from './PauseCard';
import { WeightCard } from './WeightCard';

/**
 * Sundhed "Mål" (Forslag #59, ADR-11): the signed-in person's body data, weight goal and weigh-ins, the week's kcal worked out
 * from them, and a dinner plan with macros that is written into Madplan. A model can also review the week's dinners.
 */
export function MaalPanel({ householdId, person }: { householdId: string | null; person: Person }) {
  const today = todayIso();
  const { profiles, dislikes } = useProfiles(householdId);
  const [loaded, setLoaded] = useState<'loading' | 'ready' | 'error'>('loading');
  const [savedGoal, setSavedGoal] = useState<Goal | null>(null);
  const [savedForm, setSavedForm] = useState<PlanForm | null>(null);
  const [form, setForm] = useState<PlanForm>(emptyForm);
  const [weights, setWeights] = useState<Weight[]>([]);
  const [pauses, setPauses] = useState<Pause[]>([]);
  const recipesState = useRecipes();
  const { state: ideasState, ideas } = useIdeas();
  const [busy, setBusy] = useState<'save' | 'weight' | 'generate' | 'review' | 'apply' | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The AI's suggested changes wait here until the person accepts some; nothing is written before that.
  const [changes, setChanges] = useState<ReviewChange[] | null>(null);
  const [accepted, setAccepted] = useState<Set<string>>(new Set());
  const dataReady = recipesState.state.status === 'ready' && ideasState.status === 'ready';

  useEffect(() => {
    let gone = false;
    setLoaded('loading');
    Promise.all([loadPlan(person, today), loadWeights(person, today), loadPauses(person, today)]).then(([plan, w, p]) => {
      if (gone) return;
      setPauses(p);
      setWeights(w);
      if (plan) {
        const f = toForm(plan.profile, plan.goal, currentWeight(w, plan.goal, today));
        setForm(f);
        // A goal from before the budget is filled in, but it still has to be saved.
        if (plan.saved) { setSavedGoal(plan.goal); setSavedForm(f); }
      }
      setLoaded('ready');
    }).catch(() => { if (!gone) setLoaded('error'); });
    return () => { gone = true; };
  }, [person, today]);

  const read = readForm(form, savedGoal, today);
  const { profile } = read;
  // The correction was learned for one activity level, so another level starts without it.
  const goal = { ...read.goal, adjustKcal: savedForm?.activity === form.activity ? savedGoal?.adjustKcal ?? 0 : 0 };
  const check = validate(profile, goal, today);
  const weightKg = currentWeight(weights, goal, today);
  const targets = check.ok ? targetsFor(profile, goal, weightKg, today) : null;
  const dirty = JSON.stringify(savedForm) !== JSON.stringify(form);

  if (!householdId) return <p className="sp-body text-sp-muted">Log ind for at sætte et mål.</p>;
  // An empty form here could be saved over a goal that is there, so a failed load shows no form.
  if (loaded === 'error') return <p role="alert" className="sp-body text-sp-danger">Kunne ikke hente dit mål. Genindlæs siden og prøv igen.</p>;
  if (loaded === 'loading') return <div aria-busy="true" aria-label="Henter mål" className="h-60 rounded-sp-card bg-sp-surface" />;

  /** Stores the form and, the first time, today's weight. Throws when it fails. */
  const store = async () => {
    await savePlan(householdId, person, profile, goal);
    if (weights.length === 0) {
      const first = { date: today, kg: goal.startKg };
      await saveWeight(householdId, person, first);
      setWeights([first]);
    }
    setSavedGoal(goal);
    setSavedForm(form);
  };

  const save = async () => {
    if (!check.ok) return;
    setBusy('save');
    try {
      await store();
      notify('Målet er gemt.');
    } catch {
      notify('Det lykkedes ikke. Prøv igen.');
    } finally {
      setBusy(null);
    }
  };

  /** Changes a pause and reads the list again. */
  const changePause = async (work: () => Promise<void>, done: string): Promise<boolean> => {
    try {
      await work();
      setPauses(await loadPauses(person, today));
      notify(done);
      return true;
    } catch {
      notify('Det lykkedes ikke. Prøv igen.');
      return false;
    }
  };
  const pauseCard = (
    <PauseCard pauses={pauses} today={today} onSave={(p) => changePause(() => savePause(householdId, person, p), p.to < today ? 'Pausen er slut.' : 'Pausen er gemt.')} onDelete={(p) => changePause(() => deletePause(p.id), 'Pausen er slettet.')} />
  );
  const paused = pauseOn(pauses, today) !== null;

  const weigh = async (kg: number): Promise<boolean> => {
    setBusy('weight');
    try {
      const entry = { date: today, kg };
      await saveWeight(householdId, person, entry);
      const next = [...weights.filter((w) => w.date !== today), entry];
      setWeights(next);
      // A new target starts from the weight now, so the hidden field follows the weigh-ins.
      const weight = String(Math.round(currentWeight(next, goal, today) * 10) / 10).replace('.', ',');
      setForm((f) => ({ ...f, weight }));
      setSavedForm((f) => f && { ...f, weight });
      notify('Vægten er gemt.');
      return true;
    } catch {
      notify('Det lykkedes ikke. Prøv igen.');
      return false;
    } finally {
      setBusy(null);
    }
  };

  const context = () => ({
    today, target: targets!.dinner,
    dislikes: [...new Set([...dislikes.map((d) => d.word)])].slice(0, 50),
    preferences: [profiles[person].preferences].filter(Boolean).slice(0, 2),
  });

  const plan = async (mode: 'generate' | 'review') => {
    if (!targets || (mode === 'review' && recipesState.state.status !== 'ready')) return;
    setBusy(mode);
    setError(null);
    setChanges(null);
    try {
      if (dirty) await store();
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
      {paused ? pauseCard : targets && <BudgetCard targets={targets} adjusted={goal.adjustKcal} />}
      {weights.length > 0 && <WeightCard weights={weights} current={weightKg} today={today} busy={busy !== null} onSave={weigh} />}
      <GoalForm
        form={form} onChange={setForm} askWeight={weights.length === 0}
        error={!check.ok && isFilled(form) ? check.error : null}
        canSave={check.ok && dirty && busy === null} saving={busy === 'save'} onSave={() => void save()}
      />
      {!paused && pauseCard}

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
