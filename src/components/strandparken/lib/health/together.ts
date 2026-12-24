// "Begge": what the two people's days mean side by side. Only from numbers each may see of the other; never a contest.
import { people, type Person } from '../people.ts';
import { formatClock, recovery, sleepPlan, type History } from './scores.ts';

export interface Side { person: Person; history: History; date: string }

const first = (p: Person) => people[p].name;

/** At most two sentences, the most useful first. Empty when there is not enough to compare. */
export function together(a: Side, b: Side, live: boolean): string[] {
  const out: string[] = [];
  const [ra, rb] = [a, b].map((s) => recovery(s.history, s.date));
  if (ra && rb) {
    if (ra.band === 'low' && rb.band === 'low') out.push(live ? 'I er begge slidte. Gør aftenen nem: hurtig mad og tidligt i seng.' : 'I var begge slidte.');
    else if (ra.band === 'high' && rb.band === 'high') out.push(live ? 'I er begge friske. En god dag til at lave noget aktivt sammen.' : 'I var begge friske.');
    else if (ra.band !== rb.band && (ra.band === 'low' || rb.band === 'low')) {
      const [tired, fresh] = ra.band === 'low' ? [a, b] : [b, a];
      out.push(live ? `${first(fresh.person)} har mest overskud i dag, så ${first(tired.person)} kan få en rolig aften.` : `${first(fresh.person)} havde mest overskud.`);
    }
  }
  if (live) {
    const [pa, pb] = [a, b].map((s) => sleepPlan(s.history, s.date));
    if (pa?.bedtime != null && pb?.bedtime != null) {
      const early = Math.min(pa.bedtime, pb.bedtime);
      const apart = Math.abs(pa.bedtime - pb.bedtime);
      out.push(apart <= 30 ? `Lyset ud kl. ${formatClock(early)} passer jer begge.` : `${first((pa.bedtime < pb.bedtime ? a : b).person)} skal i seng først i aften, kl. ${formatClock(early)}.`);
    }
  }
  return out;
}
