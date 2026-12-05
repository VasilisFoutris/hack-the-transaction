import type { ReactNode } from 'react';
import { STEPS, type Step } from '../steps/steps';

/** The page frame: the logo, a thin bar with one segment per step, and back or next for the presenter (arrow keys do the same). */
export function Shell({ step, go, children }: { step: Step; go: (path: string) => void; children: ReactNode }) {
  const prev = STEPS[step.n - 2];
  const next = STEPS[step.n];
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-8 gap-y-3 px-5 py-4 sm:px-10">
          <a href="/" onClick={(e) => { e.preventDefault(); go('/'); }} className="shrink-0" aria-label="Cosign home">
            <img src="/assets/logo/Cosign-Logo-blue.png" alt="Cosign" className="h-7 w-auto sm:h-8" />
          </a>
          <div className="order-3 flex w-full flex-col gap-1.5 sm:order-none sm:w-auto sm:flex-1">
            <nav data-testid="step-nav" aria-label="Demo steps" className="flex items-center gap-1.5">
              {STEPS.map((s) => (
                <a
                  key={s.n}
                  href={s.path}
                  onClick={(e) => { e.preventDefault(); go(s.path); }}
                  aria-current={s.n === step.n ? 'step' : undefined}
                  aria-label={`Step ${s.n}, ${s.name}`}
                  title={s.name}
                  className="group flex flex-1 items-center py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  <span className={`h-1 w-full rounded-full ${s.n <= step.n ? 'bg-brand' : 'bg-slate-200 group-hover:bg-slate-300'}`} />
                </a>
              ))}
            </nav>
            <p className="text-sm text-slate-500"><span className="sr-only">Step {step.n} of 7: </span><span aria-hidden className="tabular-nums">{step.n}/7 </span>{step.name}</p>
          </div>
          <div className="ml-auto flex items-center gap-2 sm:ml-0">
            <button type="button" data-testid="nav-prev" disabled={!prev} onClick={() => prev && go(prev.path)} aria-label="Previous step" className={navButton}>
              Back
            </button>
            <button type="button" data-testid="nav-next" disabled={!next} onClick={() => next && go(next.path)} aria-label="Next step" className={navButton}>
              Next
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-5 pt-6 pb-10 sm:px-10 sm:pt-8">{children}</main>
    </div>
  );
}

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand';

const navButton =
  `rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-base font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 ${focusRing}`;

/** One step: its sentence as the heading, the badge top right, then the content in one column. */
export function StepFrame({ step, badge, children }: { step: Step; badge?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-col-reverse items-start gap-3 sm:flex-row sm:justify-between sm:gap-8">
        <h1 className="max-w-[980px] text-[26px] leading-[1.25] font-semibold tracking-tight text-slate-900 sm:text-[36px] sm:leading-[1.2]">{step.say}</h1>
        {badge && <div className="shrink-0 sm:pt-2">{badge}</div>}
      </div>
      {children}
    </section>
  );
}

export function Panel({ title, testId, children, aside, brand }: { title: string; testId?: string; children: ReactNode; aside?: ReactNode; brand?: boolean }) {
  return (
    <section data-testid={testId} className={`${brand ? 'border-brand-line' : ''} rounded-xl border border-slate-200 bg-white px-5 py-5 sm:px-7`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="text-lg font-semibold text-slate-500 sm:text-xl">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** A number read from the back of the room: 48 px, or 64 px on the result. Smaller on a phone. */
export function Big({ testId, children, size = 48, tone = 'ink' }: { testId?: string; children: ReactNode; size?: 48 | 64; tone?: 'ink' | 'accent' | 'muted' }) {
  const color = tone === 'accent' ? 'text-brand-ink' : tone === 'muted' ? 'text-slate-400' : 'text-slate-900';
  return (
    <span data-testid={testId} className={`font-semibold tabular-nums leading-none tracking-tight ${color} ${size === 64 ? 'text-[44px] sm:text-[64px]' : 'text-[36px] sm:text-[48px]'}`}>
      {children}
    </span>
  );
}

export function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      {children}
      <span className="text-base text-slate-600 sm:text-lg">{label}</span>
    </div>
  );
}

export function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-base text-slate-500">{label}</span>
      <span className="text-lg font-medium text-slate-900 sm:text-xl">{value}</span>
    </div>
  );
}

export function Chip({ children, tone = 'slate', testId }: { children: ReactNode; tone?: 'slate' | 'accent' | 'alert' | 'good'; testId?: string }) {
  const cls = {
    slate: 'border-slate-300 bg-slate-50 text-slate-800',
    accent: 'border-brand-line bg-brand-tint text-brand-ink',
    alert: 'border-rose-300 bg-rose-50 text-rose-800',
    good: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  }[tone];
  return <span data-testid={testId} className={`inline-flex items-center rounded-full border px-3 py-1 text-base font-semibold whitespace-nowrap ${cls}`}>{children}</span>;
}

/** The next thing to do: black. Blue is kept for the moments the person co-signs. */
export const primaryButton =
  `self-start rounded-lg bg-slate-900 px-6 py-3 text-lg font-semibold text-white hover:bg-slate-700 disabled:opacity-50 sm:px-7 sm:py-3.5 sm:text-xl ${focusRing}`;

/** The person co-signs here: check with the bank, sign with the passkey, approve, accept. At most one per screen. */
export const cosignButton =
  `self-start rounded-lg bg-brand px-6 py-3 text-lg font-semibold text-white hover:bg-brand-deep disabled:opacity-50 sm:px-7 sm:py-3.5 sm:text-xl ${focusRing}`;

export const secondaryButton =
  `rounded-lg border border-slate-300 bg-white px-5 py-3 text-lg font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 sm:px-6 ${focusRing}`;

export function Failure({ message }: { message: string }) {
  return (
    <p role="alert" className="rounded-lg border border-rose-300 bg-rose-50 px-5 py-3 text-lg text-rose-900">
      {message}
    </p>
  );
}
