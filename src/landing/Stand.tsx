/**
 * Section A of the derby drawn as a curved stand above the pitch: 68 seats in four rows.
 * Each seat is a backrest and a cushion, rotated to face the pitch.
 */

import type { CSSProperties } from 'react';

export type SeatState = 'open' | 'scalper' | 'maria' | 'fan';

const ROWS = [15, 16, 18, 19]; // front row first
const CX = 500;
const CY = 1000;
const SPACING = 37;

export interface SeatPos {
  x: number;
  y: number;
  angle: number;
  scale: number;
  row: number;
}

export const SEAT_POS: SeatPos[] = ROWS.flatMap((count, row) => {
  const r = 560 + row * 60;
  const step = SPACING / r;
  const start = -((count - 1) * step) / 2;
  return Array.from({ length: count }, (_, k) => {
    const t = start + k * step;
    return { x: CX + r * Math.sin(t), y: CY - r * Math.cos(t), angle: (t * 180) / Math.PI, scale: 1 - row * 0.05, row };
  });
});

export const SEAT_COUNT = SEAT_POS.length; // 68

/** The order the scalper's bots grab seats in: a fixed shuffle, so every visit looks the same. */
export const BUY_ORDER = Array.from({ length: SEAT_COUNT }, (_, k) => (k * 37) % SEAT_COUNT);
export const RANK: number[] = (() => {
  const rank = new Array<number>(SEAT_COUNT);
  BUY_ORDER.forEach((seat, k) => (rank[seat] = k));
  return rank;
})();

/** Maria's two seats: front row, middle. */
export const MARIA_SEATS = new Set([7, 8]);

export function Stand({ states, delays }: { states: SeatState[]; delays?: number[] }) {
  return (
    <svg className="cl-stand" viewBox="150 232 700 290" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id="cl-pitch-clip">
          <rect x="150" y="232" width="700" height="290" />
        </clipPath>
      </defs>
      <g clipPath="url(#cl-pitch-clip)">
        <circle cx={CX} cy={CY} r={534} className="cl-hoarding" />
        <circle cx={CX} cy={CY} r={522} className="cl-pitch" />
        <circle cx={CX} cy={CY} r={496} className="cl-pitch-stripe" />
        <circle cx={CX} cy={CY} r={474} className="cl-pitch" />
        <circle cx={CX} cy={CY} r={452} className="cl-pitch-stripe" />
        <circle cx={CX} cy={CY} r={507} className="cl-touchline" />
      </g>
      {SEAT_POS.map((p, i) => (
        <g
          key={i}
          transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${p.angle.toFixed(2)}) scale(${p.scale})`}
        >
          <g className={`cl-seat is-${states[i]}`} style={delays ? ({ '--d': `${delays[i]}ms` } as CSSProperties) : undefined}>
            <rect x={-13} y={-27} width={26} height={20} rx={6} className="cl-seat-back" />
            <rect x={-14} y={-9} width={28} height={9} rx={3} className="cl-seat-cushion" />
          </g>
        </g>
      ))}
    </svg>
  );
}
