const KINDS = {
  simulated: { word: 'Simulated', hint: 'Made up for this demo', cls: 'border-amber-600 bg-amber-50 text-amber-900' },
  replayed: { word: 'Replayed', hint: 'Answered from a saved recording', cls: 'border-slate-500 bg-slate-100 text-slate-800' },
} as const;

export function SimulatedBadge({ kind }: { kind: 'simulated' | 'replayed' }) {
  const { word, hint, cls } = KINDS[kind];
  return (
    <span data-testid={`badge-${kind}`} title={hint} className={`inline-flex items-center rounded-full border px-3 py-1 text-base font-semibold ${cls}`}>
      {word}
    </span>
  );
}

/** The badge of an answer: Simulated for a seed written by hand, Replayed for a recording a live call wrote. */
export function AnswerBadge({ replayed, seed }: { replayed: boolean; seed: boolean }) {
  if (seed) return <SimulatedBadge kind="simulated" />;
  return replayed ? <SimulatedBadge kind="replayed" /> : null;
}
