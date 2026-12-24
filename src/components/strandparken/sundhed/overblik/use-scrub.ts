import { useState, type KeyboardEvent, type PointerEvent } from 'react';

/**
 * Reading a chart with a finger, a mouse or the arrow keys: the nearest point to the pointer is `active`. `xs` holds each
 * point's place in percent from the left. Spread `props` on the plot area; it becomes a slider that says each value aloud.
 */
export function useScrub(xs: readonly number[], label: string, textOf: (i: number) => string) {
  const [active, setActive] = useState<number | null>(null);
  const last = xs.length - 1;
  const shown = active === null || active > last ? null : active;

  const toPointer = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 100;
    let best = 0;
    xs.forEach((v, i) => { if (Math.abs(v - x) < Math.abs(xs[best] - x)) best = i; });
    setActive(best);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const at = shown ?? last;
    const next = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, PageDown: at - 7, PageUp: at + 7, Home: 0, End: last }[e.key];
    if (next === undefined) {
      if (e.key === 'Escape' && shown !== null) { e.stopPropagation(); setActive(null); }
      return;
    }
    e.preventDefault();
    setActive(Math.min(last, Math.max(0, next)));
  };

  return {
    active: shown,
    props: {
      // Inside a drawer, a sideways finger reads the chart instead of moving the drawer.
      'data-vaul-no-drag': '',
      role: 'slider', tabIndex: 0, 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': last, 'aria-valuenow': shown ?? last,
      'aria-valuetext': textOf(shown ?? last),
      onPointerDown: toPointer, onPointerMove: toPointer,
      // A finger lifts and the value stays readable; a mouse that leaves is done.
      onPointerLeave: (e: PointerEvent<HTMLElement>) => { if (e.pointerType === 'mouse') setActive(null); },
      onBlur: () => setActive(null), onKeyDown,
    } as const,
  };
}
