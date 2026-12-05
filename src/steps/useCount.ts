import { useEffect, useState } from 'react';

/** Counts up from 0 to target over ms, one whole number at a time, so a counter visibly climbs. */
export function useCount(target: number | null, ms = 1600): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (target === null) { setValue(0); return; }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      setValue(Math.round(target * (1 - (1 - t) ** 2)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, ms]);
  return value;
}
