import type { ReactNode } from 'react';
import { defaults, trainingTypes } from '../lib/budget/model';
import type { PlanForm } from '../lib/budget/form';
import { activityLevels } from '../lib/kalorier/model';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { SegmentedControl } from '../ui/segmented-control';

const input = 'sp-input h-12.5 w-full rounded-sp-pill bg-sp-bg px-5 text-sp-ink';

export function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col justify-end gap-1">
      <span className="sp-caption text-sp-muted">{label}</span>
      {children}
    </label>
  );
}

type Props = {
  form: PlanForm;
  onChange: (form: PlanForm) => void;
  /** Hidden once there are weigh-ins: the weight then has its own card. */
  askWeight: boolean;
  error: string | null;
  canSave: boolean;
  saving: boolean;
  onSave: () => void;
};

const counts = Array.from({ length: 8 }, (_, n) => n);

/** Body profile, weight goal with a weekly pace, training goals and the fine-tuning of the budget. */
export function GoalForm({ form, onChange, askWeight, error, canSave, saving, onSave }: Props) {
  const set = <K extends keyof PlanForm>(k: K, v: PlanForm[K]) => onChange({ ...form, [k]: v });
  const field = (k: 'birthYear' | 'height' | 'weight' | 'target' | 'pace' | 'minKcal' | 'ceilingPct' | 'activePct', label: string, placeholder?: string) => (
    <Labelled label={label}>
      <input className={input} inputMode={k === 'birthYear' ? 'numeric' : 'decimal'} autoComplete="off" placeholder={placeholder} value={form[k]} onChange={(e) => set(k, e.target.value)} />
    </Labelled>
  );
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="sp-title-group">Dit mål</h2>
      <SegmentedControl aria-label="Køn" options={[{ value: 'female', label: 'Kvinde' }, { value: 'male', label: 'Mand' }]} value={form.sex} onValueChange={(v) => set('sex', v === 'male' ? 'male' : 'female')} />
      <div className="grid grid-cols-2 gap-2">
        {field('birthYear', 'Fødselsår', '1990')}
        {field('height', 'Højde (cm)')}
        {askWeight && field('weight', 'Vægt nu (kg)')}
        {field('target', 'Målvægt (kg)')}
        {field('pace', 'Tempo (kg om ugen)')}
      </div>
      <Labelled label="Aktivitet">
        <select className={input} value={form.activity} onChange={(e) => set('activity', activityLevels.find((a) => a.value === e.target.value)?.value ?? 'light')}>
          {activityLevels.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
        </select>
      </Labelled>
      <fieldset className="flex flex-col gap-2">
        <legend className="sp-body-strong mb-2">Træning om ugen</legend>
        <div className="grid grid-cols-3 gap-2">
          {trainingTypes.map((t) => (
            <Labelled key={t.value} label={t.label}>
              <select className={input} value={form.training[t.value]} onChange={(e) => set('training', { ...form.training, [t.value]: Number(e.target.value) })}>
                {counts.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </Labelled>
          ))}
        </div>
      </fieldset>
      <details>
        <summary className="sp-body-strong min-h-sp-target cursor-pointer content-center">Finjustér budgettet</summary>
        <div className="flex flex-col gap-2 pt-1">
          {field('minKcal', 'Mindst om dagen (kcal)', String(defaults.minKcal[form.sex]))}
          {field('ceilingPct', 'Højst over en normal dag (%)')}
          {field('activePct', 'Andel af ekstra aktiv forbrænding, der tæller med (%)')}
          <p className="sp-caption text-sp-muted">Ure måler ofte for højt, så kun en del tæller med. Dit aktivitetsniveau er allerede regnet ind.</p>
        </div>
      </details>
      {error && <p role="status" className="sp-caption text-sp-danger">{error}</p>}
      <Button variant="outline" inCard disabled={!canSave} onClick={onSave}>{saving ? 'Gemmer…' : 'Gem mål'}</Button>
    </Card>
  );
}
