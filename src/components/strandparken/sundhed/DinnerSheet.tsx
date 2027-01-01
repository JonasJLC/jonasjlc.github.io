import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { num } from '../lib/budget/form';
import { confidenceFor, mealLabel, sumItems, type Item, type Meal, type MealType, type WeekData } from '../lib/food/model';
import { dayLeft, foodMap, isMissing, isSide, itemsFrom, kcalPer100, linesFor, sidesFor, suggestPortions, type DayLeft, type Pot } from '../lib/food/recipe';
import { longDate, type IsoDate } from '../lib/madplan/dates';
import { people, possessive, type Person } from '../lib/people';
import type { Recipe } from '../lib/recipes/model';
import type { DinnerActions, Partner } from '../lib/uge/use-uge';
import { cn } from '../lib/utils';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Chip } from '../ui/chip';
import { Icon } from '../ui/icon';
import { Sheet, SheetContent, SheetHeader } from '../ui/sheet';
import { Stepper } from '../ui/stepper';
import { Labelled } from './GoalForm';
import { FoodPicker, GramInput, gramsOk, IngredientRows, MAX_ITEMS, toItem, toRow, useFoods, whole, type Row } from './Ingredients';

/** A new dish from a recipe, or one that is already logged. */
export type Dinner = { date: IsoDate; time: string; type: MealType } & ({ recipe: Recipe; servings: number; meal: null } | { meal: Meal });
type Props = { dinner: Dinner; today: IsoDate; me: Person; /** Null without a saved goal. */ week: WeekData | null; actions: DinnerActions; onClose: () => void };

/** "Fælles aftensmad": weigh the finished dish, share it by what each has left today, and log it once for both. */
export function DinnerSheet({ dinner, onClose, ...props }: Omit<Props, 'dinner'> & { dinner: Dinner | null }) {
  // The sheet still shows its dinner while it slides out.
  const last = useRef(dinner);
  if (dinner) last.current = dinner;
  return (
    <Sheet open={dinner !== null} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent aria-describedby={undefined} onInteractOutside={(e) => e.preventDefault()}>
        {last.current && <Body dinner={last.current} onClose={onClose} {...props} />}
      </SheetContent>
    </Sheet>
  );
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const input = 'sp-input h-12.5 w-full rounded-sp-pill bg-sp-bg px-5 text-sp-ink';

function Body({ dinner, today, me, week, actions, onClose }: Props) {
  const { date, type, meal } = dinner;
  const recipe = dinner.meal ? null : dinner.recipe;
  // One id for as long as the sheet is open, so a second try after a lost answer changes the same meal.
  const [id] = useState(() => meal?.id ?? crypto.randomUUID());
  const [sideId] = useState(() => crypto.randomUUID());
  const [time, setTime] = useState(dinner.time);
  const [servings, setServings] = useState(dinner.meal ? 2 : dinner.servings);
  const [rows, setRows] = useState<Row[] | null>(() => (meal ? meal.items.map(toRow) : null));
  const [sides, setSides] = useState<{ person: Person; rows: Row[] } | null>(null);
  const [left, setLeft] = useState<{ missing: string[]; ignored: string[] }>({ missing: [], ignored: [] });
  const [gross, setGross] = useState(meal ? String(meal.totalG).replace('.', ',') : '');
  const [pot, setPot] = useState<Pot | null>(null);
  const [partner, setPartner] = useState<Partner | 'loading' | 'error'>('loading');
  const [both, setBoth] = useState(true);
  const [typed, setTyped] = useState<Partial<Record<Person, string>>>(() => Object.fromEntries((meal?.portions ?? []).map((p) => [p.person, String(p.portionG).replace('.', ',')])));
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const foods = useFoods(actions.foods);

  useEffect(() => {
    let gone = false;
    actions.partner().then((p) => { if (!gone) setPartner(p); }).catch(() => { if (!gone) setPartner('error'); });
    return () => { gone = true; };
  }, [actions]);

  useEffect(() => {
    if (!recipe || rows || !Array.isArray(foods)) return;
    const lines = linesFor(recipe, servings, foodMap(foods));
    setRows(itemsFrom(lines).slice(0, MAX_ITEMS).map(toRow));
    setLeft({ missing: lines.filter(isMissing).map((l) => l.name), ignored: lines.filter((l) => !l.counted).map((l) => l.name) });
  }, [recipe, rows, servings, foods]);

  // Scaling what is there keeps what the person has corrected. What a recipe does not scale is next to nothing in kcal.
  const cookFor = (n: number) => {
    setRows((all) => all && all.map((r) => (gramsOk(num(r.grams)) ? { ...r, grams: String(round1((num(r.grams) * n) / servings)).replace('.', ',') } : r)));
    setServings(n);
  };

  const list = rows ?? [];
  const items: Item[] = list.map(toItem);
  const itemsValid = items.length > 0 && items.length <= MAX_ITEMS && items.every((i) => gramsOk(i.g));
  const kcal = sumItems(items.filter((i) => gramsOk(i.g))).kcal;
  const totalG = round1(num(gross) - (pot?.grams ?? 0));
  const weighed = gramsOk(totalG);
  const sideItems = sides?.rows.map(toItem) ?? [];
  const sideKcal = sumItems(sideItems.filter((i) => gramsOk(i.g))).kcal;

  const other: Person = me === 'jonas' ? 'camilla' : 'jonas';
  const known = typeof partner === 'object' ? partner : null;
  // A portion that is already logged stays: the database changes portions, it does not take one away.
  const fixedBoth = (meal?.portions.length ?? 0) > 1;
  const together = known?.shares === true && (fixedBoth || (both && !meal));
  const myDay = useMemo(() => (week ? dayLeft(week, date, today, meal?.id ?? null) : null), [week, date, today, meal]);
  const otherDay = useMemo(() => (known?.week ? dayLeft(known.week, date, today, meal?.id ?? null) : null), [known, date, today, meal]);
  const eaters: { person: Person; day: DayLeft | null; taken: number }[] = [
    { person: me, day: myDay, taken: sides?.person === me ? sideKcal : 0 },
    ...(together ? [{ person: other, day: otherDay, taken: sides?.person === other ? sideKcal : 0 }] : []),
  ];
  const suggested = weighed && kcal > 0 ? suggestPortions(totalG, kcal, eaters, servings) : {};
  const gramsText = (p: Person) => typed[p] ?? (suggested[p] ? String(suggested[p]) : '');
  const portions = eaters.map((e) => ({ person: e.person, portionG: num(gramsText(e.person)) }));
  const served = portions.reduce((s, p) => s + (p.portionG > 0 ? p.portionG : 0), 0);
  const tooMuch = weighed && served > totalG + 0.05;
  const valid = itemsValid && weighed && portions.every((p) => gramsOk(p.portionG)) && !tooMuch && sideItems.every((i) => gramsOk(i.g)) && time !== '' && partner !== 'loading';

  const sideRows = list.filter((r) => isSide(r.food.name));
  const tip = !meal && !sides && together && sideRows.length > 0 && sideRows.length < list.length ? sidesFor({ person: me, day: myDay }, { person: other, day: otherDay }) : null;
  const sideNames = sideRows.map((r) => r.food.name.split(',')[0].toLocaleLowerCase('da')).join(' og ');
  const giveSides = (person: Person) => {
    setSides({ person, rows: sideRows.map((r) => ({ ...r, grams: String(round1(num(r.grams) / servings)).replace('.', ',') })) });
    setRows(list.filter((r) => !sideRows.includes(r)));
  };

  const title = meal?.title ?? recipe!.title;
  const save = async () => {
    if (!valid || busy) return;
    setBusy(true);
    const shared = { date, time, type, source: meal?.source ?? ('recipe' as const), recipeId: meal?.recipeId ?? recipe?.id ?? null };
    let ok = await actions.save({ ...shared, id, title: title.slice(0, 200), confidence: left.missing.length > 0 ? 'medium' : confidenceFor('recipe', items), totalG, items, portions });
    if (ok && sides && sideItems.length > 0) {
      const g = round1(sideItems.reduce((s, i) => s + i.g, 0));
      ok = await actions.save({ ...shared, id: sideId, title: `Tilbehør til ${title}`.slice(0, 200), confidence: 'high', totalG: g, items: sideItems, portions: [{ person: sides.person, portionG: g }] });
    }
    setBusy(false);
    if (ok) onClose();
  };

  if (foods === 'error' && recipe) return (<><SheetHeader title={title} /><p role="alert" className="sp-body text-sp-danger">Fødevarelisten kunne ikke hentes. Luk, og prøv igen.</p></>);
  return (
    <>
      <SheetHeader title={`${meal ? 'Ret' : together ? 'Fælles' : 'Log'} ${mealLabel(type).toLocaleLowerCase('da')}`} eyebrow={`${title} · ${longDate(date)}`} />
      <div className="flex flex-col gap-sp-gap">
        {recipe && <Card className="flex flex-col gap-1"><span className="sp-caption text-sp-muted">Lavet til</span><Stepper value={servings} onChange={cookFor} /></Card>}

        <section className="flex flex-col gap-2" aria-labelledby="weigh">
          <h3 id="weigh" className="sp-title-group">1 · Vej den færdige ret</h3>
          <Card className="flex flex-col gap-3">
            <Labelled label={pot ? 'Gryde og mad (g)' : 'Maden (g)'}>
              <input className={input} inputMode="decimal" autoComplete="off" placeholder="3060" value={gross} onChange={(e) => setGross(e.target.value)} />
            </Labelled>
            <Pots actions={actions} pot={pot} onPot={setPot} />
            {weighed && kcal > 0
              ? <p className="sp-body-strong" aria-live="polite">Færdig ret {whole(totalG)} g · {whole(kcalPer100(items, totalG))} kcal pr. 100 g</p>
              : gross.trim() !== '' && !weighed && <p role="alert" className="sp-small text-sp-danger">{pot ? 'Vægten skal være større end gryden.' : 'Skriv vægten i gram.'}</p>}
          </Card>
        </section>

        <section className="flex flex-col gap-2" aria-labelledby="share">
          <div className="flex items-center justify-between gap-2">
            <h3 id="share" className="sp-title-group">2 · {together ? 'Portioner ud fra jeres budget' : 'Din portion'}</h3>
            {known?.shares && !meal && <Chip selected={both} onClick={() => { setBoth(!both); setSides(null); if (sides) setRows([...list, ...sides.rows.map((r) => ({ ...r, grams: String(round1(num(r.grams) * servings)).replace('.', ',') }))]); }}>{people[other].name} spiser med</Chip>}
          </div>
          {eaters.map((e) => (
            <PortionCard key={e.person} person={e.person} day={e.day} extra={e.taken} grams={gramsText(e.person)} kcal={weighed ? (kcal * num(gramsText(e.person))) / totalG : NaN} onGrams={(g) => setTyped({ ...typed, [e.person]: g })} />
          ))}
          {tooMuch && <p role="alert" className="sp-small text-sp-danger">Portionerne er større end retten.</p>}
          {weighed && !tooMuch && served > 0 && <p className="sp-body text-sp-muted">Rest {whole(totalG - served)} g</p>}
          {known && !known.shares && <p className="sp-small text-sp-muted">{people[other].name} deler ikke sin mad med dig endnu, så kun din portion logges. Det slås til på {possessive(people[other].name)} egen telefon i Sundhed › Ugen.</p>}
          {partner === 'error' && <p role="alert" className="sp-small text-sp-danger">{possessive(people[other].name)} budget kunne ikke hentes. Du kan logge din egen portion.</p>}
        </section>

        {tip && (
          <Card className="flex flex-col gap-2">
            <p className="sp-body">{sideNames.charAt(0).toUpperCase() + sideNames.slice(1)} kun på {possessive(people[tip.person].name)} tallerken? {people[tip.person].name} har {whole(tip.more)} kcal mere tilbage i dag.</p>
            <Button variant="outline" inCard className="self-start" onClick={() => giveSides(tip.person)}>Kun til {people[tip.person].name}</Button>
          </Card>
        )}
        {sides && sides.rows.length > 0 && (
          <Card className="flex flex-col gap-1">
            <h3 className="sp-title-group">Kun på {possessive(people[sides.person].name)} tallerken</h3>
            <p className="sp-caption text-sp-muted">Skal ikke med på vægten.</p>
            <IngredientRows label="Tilbehør" rows={sides.rows} onChange={(r) => setSides({ ...sides, rows: r })} />
          </Card>
        )}

        <section className="flex flex-col gap-2" aria-labelledby="in-it">
          <h3 id="in-it" className="sp-title-group">Ingredienser i retten</h3>
          {left.missing.length > 0 && <p className="sp-small text-sp-danger">Ikke regnet med: {left.missing.join(', ')}. Tilføj dem her, eller kobl dem på opskriften.</p>}
          {rows === null ? <p className="sp-body text-sp-muted">Henter…</p> : rows.length > 0 && <Card className="py-1"><IngredientRows rows={rows} onChange={setRows} /></Card>}
          {adding
            ? <FoodPicker foods={foods} label="Søg efter ingrediens" onPick={(f) => { setRows([...list, toRow({ ...f, g: 100 })]); setAdding(false); }} />
            : <Button variant="quiet" className="self-start" disabled={list.length >= MAX_ITEMS} onClick={() => setAdding(true)}><Icon icon={Plus} />Tilføj ingrediens</Button>}
          {left.ignored.length > 0 && <p className="sp-caption text-sp-muted">Uden kalorier af betydning: {left.ignored.join(', ')}.</p>}
        </section>

        <Labelled label="Klokkeslæt">
          <input className="sp-input h-12.5 w-40 rounded-sp-pill bg-sp-surface px-5 text-sp-ink" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </Labelled>
        <Button disabled={!valid || busy} onClick={() => void save()}>{meal ? 'Gem' : together ? 'Log for os begge' : 'Log måltid'}</Button>
        {meal && <Button variant="quiet" disabled={busy} onClick={() => { actions.remove(meal); onClose(); }}><Icon icon={Trash2} />{fixedBoth ? 'Slet for jer begge' : 'Slet måltidet'}</Button>}
      </div>
    </>
  );
}

function PortionCard({ person, day, extra, grams, kcal, onGrams }: { person: Person; day: DayLeft | null; extra: number; grams: string; kcal: number; onGrams: (g: string) => void }) {
  const { name, ink, fill } = people[person];
  const all = (kcal > 0 ? kcal : 0) + extra;
  const over = day !== null && all > Math.max(0, day.left);
  return (
    <Card className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className={cn('sp-body-strong', ink)}>{name}</span>
        <span className="sp-caption text-sp-muted">{day === null ? 'Intet mål endnu' : day.left >= 0 ? `Budget tilbage ${whole(day.left)}` : `${whole(-day.left)} over budget`}</span>
      </div>
      <div className="flex items-center justify-between gap-2">
        <GramInput label={`Portion til ${name}`} value={grams} invalid={grams !== '' && !gramsOk(num(grams))} onChange={onGrams} />
        <span className="sp-title-section sp-figures" aria-live="polite">{all > 0 ? `${whole(all)} kcal` : '–'}</span>
      </div>
      {day && <span aria-hidden className="block h-2 rounded-sp-pill bg-sp-track"><span className={cn('block h-full rounded-sp-pill', fill)} style={{ width: `${Math.min(all / Math.max(1, day.left), 1) * 100}%` }} /></span>}
      {over && all > 0 && <p className="sp-caption text-sp-muted">{whole(all - Math.max(0, day.left))} kcal mere end der er tilbage i dag.</p>}
    </Card>
  );
}

/** Which pot the dish was weighed in. Pots are saved once and shared by the household. */
function Pots({ actions, pot, onPot }: { actions: DinnerActions; pot: Pot | null; onPot: (p: Pot | null) => void }) {
  const [pots, setPots] = useState<Pot[]>([]);
  const [failed, setFailed] = useState(false);
  const [form, setForm] = useState<{ name: string; grams: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let gone = false;
    actions.pots().then((p) => { if (!gone) setPots(p); }).catch(() => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [actions]);

  const grams = Math.round(num(form?.grams ?? ''));
  const ok = form !== null && form.name.trim() !== '' && gramsOk(grams);
  const add = async () => {
    if (!ok || busy) return;
    setBusy(true);
    const saved = await actions.addPot({ name: form.name.trim(), grams });
    setBusy(false);
    if (saved) { setPots((p) => [...p, saved].sort((a, b) => a.name.localeCompare(b.name, 'da'))); onPot(saved); setForm(null); }
  };
  const remove = async (p: Pot) => {
    setBusy(true);
    if (await actions.removePot(p)) { setPots((all) => all.filter((x) => x.id !== p.id)); onPot(null); }
    setBusy(false);
  };
  return (
    <div className="flex flex-col gap-2">
      <div role="group" aria-label="Gryde" className="flex flex-wrap gap-2">
        {pots.map((p) => <Chip key={p.id} selected={pot?.id === p.id} className={pot?.id === p.id ? undefined : 'bg-sp-bg'} onClick={() => onPot(pot?.id === p.id ? null : p)}>{p.name} −{whole(p.grams)} g</Chip>)}
        {!form && <Button variant="quiet" onClick={() => setForm({ name: '', grams: '' })}><Icon icon={Plus} />Ny gryde</Button>}
      </div>
      {failed && <p role="alert" className="sp-small text-sp-danger">De gemte gryder kunne ikke hentes.</p>}
      {pot && <Button variant="quiet" className="self-start" disabled={busy} onClick={() => void remove(pot)}><Icon icon={Trash2} />Slet {pot.name}</Button>}
      {form && (
        <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void add(); }}>
          <div className="grid grid-cols-2 gap-2">
            <Labelled label="Navn"><input className={input} maxLength={60} autoComplete="off" placeholder="Stor gryde" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Labelled>
            <Labelled label="Vægt tom (g)"><input className={input} inputMode="numeric" autoComplete="off" placeholder="1220" value={form.grams} onChange={(e) => setForm({ ...form, grams: e.target.value })} /></Labelled>
          </div>
          <div className="flex gap-2"><Button type="submit" variant="outline" disabled={!ok || busy}>Gem gryde</Button><Button variant="quiet" onClick={() => setForm(null)}>Fortryd</Button></div>
        </form>
      )}
    </div>
  );
}
