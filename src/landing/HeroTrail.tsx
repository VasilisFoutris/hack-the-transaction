import { useEffect, useRef } from 'react';

/**
 * The hero's hover trail: the grid cell under the mouse lights up in blue with its four
 * neighbours, then fades. The grid lines themselves are CSS (.cl-hero::before), drawn on the
 * same 56px cells from the section's top left corner, so the lit cells sit exactly on them.
 * Mouse only; nothing runs on touch screens or with reduced motion, and the loop stops once
 * the trail has faded.
 */
export const HERO_CELL = 56;

export function HeroTrail() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const trails = new Map<string, number>();
    let width = 0;
    let height = 0;
    let raf = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = host.clientWidth;
      height = host.clientHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      for (const [key, value] of trails) {
        const [c, r] = key.split(',').map(Number);
        ctx.fillStyle = `rgba(10, 93, 254, ${(value * 0.12).toFixed(4)})`;
        ctx.fillRect(c * HERO_CELL + 1, r * HERO_CELL + 1, HERO_CELL - 1, HERO_CELL - 1);
        ctx.strokeStyle = `rgba(10, 93, 254, ${(value * 0.34).toFixed(4)})`;
        ctx.strokeRect(c * HERO_CELL + 0.5, r * HERO_CELL + 0.5, HERO_CELL, HERO_CELL);
        const next = value * 0.92;
        if (next < 0.02) trails.delete(key);
        else trails.set(key, next);
      }
      raf = trails.size ? requestAnimationFrame(draw) : 0;
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const rect = host.getBoundingClientRect();
      const c = Math.floor((e.clientX - rect.left) / HERO_CELL);
      const r = Math.floor((e.clientY - rect.top) / HERO_CELL);
      trails.set(`${c},${r}`, 1);
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const key = `${c + dc},${r + dr}`;
        trails.set(key, Math.max(trails.get(key) ?? 0, 0.45));
      }
      if (!raf) raf = requestAnimationFrame(draw);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    host.addEventListener('pointermove', onMove);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      host.removeEventListener('pointermove', onMove);
    };
  }, []);

  return <canvas ref={canvasRef} className="cl-hero-trail" aria-hidden="true" />;
}
