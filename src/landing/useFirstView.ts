import { useEffect, useRef, type RefObject } from 'react';

/** Runs `fn` once, the first time `ref` scrolls into view. */
export function useFirstView(ref: RefObject<HTMLElement | null>, fn: () => void) {
  const done = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || done.current) return;
    if (typeof IntersectionObserver === 'undefined') {
      done.current = true;
      fn();
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !done.current) {
          done.current = true;
          io.disconnect();
          fn();
        }
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, fn]);
}
