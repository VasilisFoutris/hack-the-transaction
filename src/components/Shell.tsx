import type { ReactNode } from 'react';
import { STEPS, type Step } from '../steps/steps';

/** The page frame: the name, the seven steps and next or previous for the presenter (arrow keys do the same). */
export function Shell({ step, go, children }: { step: Step; go: (path: string) => void; children: ReactNode }) {
  const prev = STEPS[step.n - 2];
  const next = STEPS[step.n];
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-[72px] max-w-[1200px] items-center gap-8 px-10">
          <a href="/problem" onClick={(e) => { e.preventDefault(); go('/problem'); }} className="flex items-center gap-2 text-[26px] font-bold tracking-tight text-slate-900">
            <span aria-hidden className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-700 text-lg text-white">C</span>
            Cosign
          </a>
          <nav data-testid="step-nav" aria-label="Demo steps" className="flex flex-1 items-center justify-center gap-1">
            {STEPS.map((s) => (
              <a
                key={s.n}
                href={s.path}
                onClick={(e) => { e.preventDefault(); go(s.path); }}
                aria-current={s.n === step.n ? 'step' : undefined}
                className={`rounded-full px-3 py-1.5 text-base font-medium whitespace-nowrap ${s.n === step.n ? 'bg-indigo-700 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}
              >
                <span className="tabular-nums">{s.n}</span> {s.name}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <button type="button" data-testid="nav-prev" disabled={!prev} onClick={() => prev && go(prev.path)} aria-label="Previous step" className={navButton}>
              ‹ Back
            </button>
            <button type="button" data-testid="nav-next" disabled={!next} onClick={() => next && go(next.path)} aria-label="Next step" className={navButton}>
              Next ›
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-10 pt-6 pb-10">{children}</main>
    </div>
  );
}

const navButton =
  'rounded-md border border-slate-300 bg-white px-3 py-1.5 text-base font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700';

/** One step: its number, its sentence as the heading, the badge top right, then the content in one column. */
export function StepFrame({ step, badge, children }: { step: Step; badge?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-5">
      <div className="flex items-start justify-between gap-8">
        <div className="flex flex-col gap-2">
          <p className="text-lg font-semibold text-indigo-700">Step {step.n} of 7</p>
          <h1 className="max-w-[980px] text-[36px] leading-[1.2] font-semibold tracking-tight text-slate-900">{step.say}</h1>
        </div>
        <div className="shrink-0 pt-1">{badge}</div>
      </div>
      {children}
    </section>
  );
}

export function Panel({ title, testId, children, aside }: { title: string; testId?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section data-testid={testId} className="rounded-xl border border-slate-200 bg-white px-7 py-5 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-4">
        <h2 className="text-xl font-semibold text-slate-500">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** A number read from the back of the room: 48 px, or 64 px on the result. */
export function Big({ testId, children, size = 48, tone = 'ink' }: { testId?: string; children: ReactNode; size?: 48 | 64; tone?: 'ink' | 'accent' | 'muted' }) {
  const color = tone === 'accent' ? 'text-indigo-700' : tone === 'muted' ? 'text-slate-400' : 'text-slate-900';
  return (
    <span data-testid={testId} className={`font-semibold tabular-nums leading-none tracking-tight ${color} ${size === 64 ? 'text-[64px]' : 'text-[48px]'}`}>
      {children}
    </span>
  );
}

export function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      {children}
      <span className="text-lg text-slate-600">{label}</span>
    </div>
  );
}

export function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-base text-slate-500">{label}</span>
      <span className="text-xl font-medium text-slate-900">{value}</span>
    </div>
  );
}

export function Chip({ children, tone = 'slate', testId }: { children: ReactNode; tone?: 'slate' | 'accent' | 'alert' | 'good'; testId?: string }) {
  const cls = {
    slate: 'border-slate-300 bg-slate-50 text-slate-800',
    accent: 'border-indigo-300 bg-indigo-50 text-indigo-800',
    alert: 'border-rose-300 bg-rose-50 text-rose-800',
    good: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  }[tone];
  return <span data-testid={testId} className={`inline-flex items-center rounded-full border px-3 py-1 text-base font-semibold ${cls}`}>{children}</span>;
}

export const primaryButton =
  'self-start rounded-lg bg-indigo-700 px-7 py-3.5 text-xl font-semibold text-white shadow-sm hover:bg-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:opacity-50';

export const secondaryButton =
  'rounded-lg border border-slate-300 bg-white px-6 py-3 text-lg font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:opacity-50';

export function Failure({ message }: { message: string }) {
  return (
    <p role="alert" className="rounded-lg border border-rose-300 bg-rose-50 px-5 py-3 text-lg text-rose-900">
      {message}
    </p>
  );
}
