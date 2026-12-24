import { animate, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';

/** A whole number that counts to its new value. With reduced motion it is simply there. */
export function useTicker(value: number | null): number | null {
  const still = useReducedMotion();
  const [shown, setShown] = useState(value === null || still ? value : 0);
  const from = useRef(shown ?? 0);
  useEffect(() => {
    if (value === null || still) { setShown(value); from.current = value ?? 0; return; }
    const run = animate(from.current, value, { duration: 0.8, ease: [0.22, 1, 0.36, 1], onUpdate: (v) => { from.current = v; setShown(Math.round(v)); } });
    return () => run.stop();
  }, [value, still]);
  return shown;
}
