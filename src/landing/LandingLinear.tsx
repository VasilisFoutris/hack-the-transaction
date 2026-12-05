import '@fontsource-variable/inter';
import './landing-linear-tokens.css';
import './landing-linear.css';

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { MARIA_SEATS, RANK, SEAT_COUNT, Stand, type SeatState } from './Stand';

interface RouteLinkProps {
  to: string;
  go: (to: string) => void;
  className?: string;
  children: ReactNode;
}

/** A real link (open in new tab still works) that moves inside the app through `go`. */
function RouteLink({ to, go, className, children }: RouteLinkProps) {
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    go(to);
  };
  return (
    <a href={to} onClick={onClick} className={className}>
      {children}
    </a>
  );
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** Runs `fn` once, the first time `ref` scrolls into view. */
function useFirstView(ref: RefObject<HTMLElement | null>, fn: () => void) {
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

/* ---------- The stand: the scalper empties section A, then Cosign gives it back ---------- */

type Phase = 'idle' | 'buying' | 'cosign';
const BUY_MS = 30;

function seatStates(phase: Phase, sold: number): SeatState[] {
  return Array.from({ length: SEAT_COUNT }, (_, i) => {
    if (phase === 'idle') return 'open';
    if (phase === 'buying') return RANK[i] < sold ? 'scalper' : 'open';
    if (MARIA_SEATS.has(i)) return 'maria';
    return RANK[i] < 2 ? 'scalper' : 'fan';
  });
}

function StandStage() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [sold, setSold] = useState(0);
  const timers = useRef<number[]>([]);
  const frame = useRef(0);
  const tabs = useRef<HTMLDivElement>(null);

  const stop = useCallback(() => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    cancelAnimationFrame(frame.current);
  }, []);

  const play = useCallback(() => {
    stop();
    if (prefersReducedMotion()) {
      setPhase('buying');
      setSold(SEAT_COUNT);
      return;
    }
    setPhase('idle');
    setSold(0);
    timers.current.push(
      window.setTimeout(() => {
        setPhase('buying');
        const start = performance.now();
        const tick = (now: number) => {
          const n = Math.min(SEAT_COUNT, Math.floor((now - start) / BUY_MS));
          setSold(n);
          if (n < SEAT_COUNT) frame.current = requestAnimationFrame(tick);
          else timers.current.push(window.setTimeout(() => setPhase('cosign'), 1600));
        };
        frame.current = requestAnimationFrame(tick);
      }, 500),
    );
  }, [stop]);

  useEffect(() => {
    play();
    return stop;
  }, [play, stop]);

  function show(withCosign: boolean) {
    stop();
    setSold(SEAT_COUNT);
    setPhase(withCosign ? 'cosign' : 'buying');
  }

  function onTabKey(event: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? false : event.key === 'End' ? true : phase !== 'cosign';
    show(next);
    tabs.current?.querySelectorAll('button')[Number(next)]?.focus();
  }

  const withCosign = phase === 'cosign';
  const states = seatStates(phase, sold);
  const delays = withCosign ? RANK.map((r) => r * 14) : undefined;

  return (
    <div className="cl-stage">
      <div className="cl-stage-bar">
        <div ref={tabs} className="cl-switch" role="tablist" aria-label="The derby sale with and without Cosign" onKeyDown={onTabKey}>
          <button
            type="button"
            role="tab"
            id="without-cosign-tab"
            aria-controls="stand-panel"
            aria-selected={!withCosign}
            tabIndex={withCosign ? -1 : 0}
            className="cl-switch-btn"
            onClick={() => show(false)}
          >
            Without Cosign
          </button>
          <button
            type="button"
            role="tab"
            id="with-cosign-tab"
            aria-controls="stand-panel"
            aria-selected={withCosign}
            tabIndex={withCosign ? 0 : -1}
            className="cl-switch-btn"
            onClick={() => show(true)}
          >
            With Cosign
          </button>
        </div>
        <button type="button" className="cl-replay" onClick={play}>
          Watch the sale again
        </button>
      </div>

      <div id="stand-panel" role="tabpanel" aria-labelledby={withCosign ? 'with-cosign-tab' : 'without-cosign-tab'}>
        <Stand states={states} delays={delays} />
        <div className="cl-stand-caption">
          {withCosign ? (
            <p className="cl-stand-line">
              <span className="cl-stand-big is-good">2</span>
              <span>
                seats go to the scalper. The other 66 go to fans. Two of them are Maria's. His 34 accounts belong to one
                person, so they share one cap.
              </span>
            </p>
          ) : (
            <p className="cl-stand-line">
              <span className="cl-stand-big is-bad">{phase === 'idle' ? 0 : sold}</span>
              <span>
                of 68 seats sold to one scalper in 2 seconds. He runs 34 accounts with 2 tickets each. Every shop sees 34
                different buyers.
              </span>
            </p>
          )}
          <ul className="cl-legend" aria-hidden="true">
            <li><span className="cl-dot is-scalper" />Scalper</li>
            <li><span className="cl-dot is-maria" />Maria</li>
            <li><span className="cl-dot is-fan" />Fans</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

/* ---------- One checkout, three checks ---------- */

type Mark = 'pass' | 'fail' | 'skip';
type Verdict = 'allowed' | 'ask' | 'refused';

interface Scenario {
  id: string;
  label: string;
  request: string;
  checks: [Mark, string][];
  verdict: Verdict;
  outcome: string;
}

const CHECK_NAMES = ['A real person', 'Within the signed limit', 'Within 2 tickets per person'];

const SCENARIOS: Scenario[] = [
  {
    id: 'agent-60',
    label: "Maria's agent, €60 seat",
    request: 'Her agent asks Inter Tickets for 1 derby seat at €60.',
    checks: [
      ['pass', 'Maria has a Human Pass from her bank check.'],
      ['pass', '€60 is within the €80 limit she signed with her passkey.'],
      ['pass', 'This is her ticket 2 of 2.'],
    ],
    verdict: 'allowed',
    outcome: 'Only now is the card charged, in Stripe test mode.',
  },
  {
    id: 'agent-120',
    label: "Maria's agent, €120 seat",
    request: 'Her agent asks Inter Tickets for 1 derby seat at €120.',
    checks: [
      ['pass', 'Maria has a Human Pass from her bank check.'],
      ['fail', '€120 is €40 over the €80 limit she signed.'],
      ['skip', 'Not checked.'],
    ],
    verdict: 'ask',
    outcome: "The request goes to Maria's phone. Nothing is charged unless she approves.",
  },
  {
    id: 'scalper',
    label: 'Scalper, a third ticket',
    request: 'One of his 34 accounts asks Milan Store for 1 more derby seat at €60.',
    checks: [
      ['pass', 'Yes. One person is behind all 34 accounts.'],
      ['skip', 'He buys for himself, so no agent limit applies.'],
      ['fail', 'He already holds 2 of 2 for this match, at any shop.'],
    ],
    verdict: 'refused',
    outcome: 'The card is never touched.',
  },
  {
    id: 'bot',
    label: 'A bot with no Pass',
    request: 'A script asks Inter Tickets for 10 derby seats at €60.',
    checks: [
      ['fail', 'No Human Pass, so no real person is behind it.'],
      ['skip', 'Not checked.'],
      ['skip', 'Not checked.'],
    ],
    verdict: 'refused',
    outcome: 'A bot without a Pass never reaches the card.',
  },
];

const VERDICT_WORD: Record<Verdict, string> = { allowed: 'Allowed', ask: 'Maria decides', refused: 'Refused' };
const STEP_MS = 520;

function CheckoutDemo() {
  const [active, setActive] = useState(0);
  const [shown, setShown] = useState(0); // checks resolved so far; 4 means the verdict is out
  const [runId, setRunId] = useState(0);
  const timers = useRef<number[]>([]);
  const box = useRef<HTMLDivElement>(null);

  const run = useCallback((index: number) => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    setActive(index);
    setRunId((n) => n + 1);
    if (prefersReducedMotion()) {
      setShown(4);
      return;
    }
    setShown(0);
    for (let k = 1; k <= 4; k++) timers.current.push(window.setTimeout(() => setShown(k), k * STEP_MS));
  }, []);

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  const firstRun = useCallback(() => run(0), [run]);
  useFirstView(box, firstRun);

  const s = SCENARIOS[active];

  return (
    <div ref={box} className="cl-checkout">
      <div className="cl-scenarios" role="group" aria-label="Pick who is buying">
        {SCENARIOS.map((sc, i) => (
          <button key={sc.id} type="button" aria-pressed={i === active} className="cl-scenario" onClick={() => run(i)}>
            {sc.label}
          </button>
        ))}
      </div>

      <div className="cl-run" key={runId}>
        <p className="cl-request">{s.request}</p>
        <ol className="cl-checks">
          {s.checks.map(([mark, why], i) => {
            const state = shown > i ? mark : shown === i ? 'running' : 'waiting';
            return (
              <li key={i} className={`cl-check is-${state}`}>
                <span className="cl-check-icon" aria-hidden="true">
                  {state === 'pass' && <svg viewBox="0 0 20 20"><path d="M5 10.5l3.2 3.2L15 7" /></svg>}
                  {state === 'fail' && <svg viewBox="0 0 20 20"><path d="M6 6l8 8M14 6l-8 8" /></svg>}
                  {state === 'skip' && <svg viewBox="0 0 20 20"><path d="M6 10h8" /></svg>}
                </span>
                <span className="cl-check-text">
                  <span className="cl-check-name">{CHECK_NAMES[i]}</span>
                  <span className="cl-check-why">{shown > i ? why : state === 'running' ? 'Checking' : ' '}</span>
                </span>
              </li>
            );
          })}
        </ol>
        <div className={`cl-verdict is-${s.verdict} ${shown >= 4 ? 'is-in' : ''}`} role="status">
          {shown >= 4 && (
            <>
              <span className="cl-verdict-word">{VERDICT_WORD[s.verdict]}</span>
              <span className="cl-verdict-why">{s.outcome}</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- Maria's phone ---------- */

function Phone({ go }: { go: (to: string) => void }) {
  const [arrived, setArrived] = useState(false);
  const [choice, setChoice] = useState<'pending' | 'approved' | 'declined'>('pending');
  const ref = useRef<HTMLDivElement>(null);
  const arrive = useCallback(() => setArrived(true), []);
  useFirstView(ref, arrive);

  return (
    <div className="cl-phone-col">
      <div ref={ref} className="cl-phone" role="group" aria-label="Approval request on Maria's phone">
        <div className="cl-phone-screen">
          <p className="cl-phone-time" aria-hidden="true">20:41</p>
          <div className={`cl-notice ${arrived ? 'is-in' : ''}`}>
            <div className="cl-notice-top">
              <img src="/assets/logo/Cosign-Symbol-blue.png" alt="" className="cl-notice-icon" />
              <span>Cosign</span>
            </div>
            <p className="cl-notice-title">Approve a €120 derby ticket?</p>
            <p className="cl-notice-desc">Your agent found a seat €40 over your €80 limit. Nothing has been charged.</p>
            <div className="cl-notice-ticket">
              <span>Milan derby, 1 seat</span>
              <span className="cl-notice-price">€120</span>
            </div>
            {choice === 'pending' ? (
              <div className="cl-notice-btns">
                <button type="button" className="cl-btn cl-btn-blue cl-btn-sm" onClick={() => setChoice('approved')}>
                  Approve
                </button>
                <button type="button" className="cl-btn cl-btn-ghost cl-btn-sm" onClick={() => setChoice('declined')}>
                  Decline
                </button>
              </div>
            ) : (
              <div className="cl-notice-done" role="status">
                <span className={`cl-notice-tick ${choice === 'approved' ? 'is-yes' : 'is-no'}`} aria-hidden="true">
                  <svg viewBox="0 0 20 20">
                    {choice === 'approved' ? <path d="M5 10.5l3.2 3.2L15 7" /> : <path d="M6 6l8 8M14 6l-8 8" />}
                  </svg>
                </span>
                <span>{choice === 'approved' ? 'Approved. The ticket is yours.' : 'Declined. Nothing is charged.'}</span>
                <button type="button" className="cl-reset" onClick={() => setChoice('pending')}>
                  Reset
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
      <RouteLink to="/approval" go={go} className="cl-text-link">
        Open the approval step
      </RouteLink>
    </div>
  );
}

/* ---------- Page ---------- */

const STORY: { path: string; name: string; line: string }[] = [
  { path: '/problem', name: 'The problem', line: 'One scalper with 34 accounts buys all 68 derby tickets.' },
  { path: '/pass', name: 'Human Pass', line: 'Maria checks once with her bank. The shop sees a code, never her name.' },
  { path: '/agent', name: 'Her agent', line: 'Maria signs an €80 limit with her passkey. Her agent buys her second ticket within it.' },
  { path: '/approval', name: 'Approval', line: 'The agent finds a €120 ticket. That is over her limit, so it comes back to Maria.' },
  { path: '/scalper', name: 'The scalper again', line: 'The same 34 accounts, now with Cosign on. They stop at 2 tickets.' },
  { path: '/transfer', name: 'Transfer', line: "Maria gives a ticket to a friend at face value. It counts toward the friend's cap." },
  { path: '/result', name: 'Result', line: 'The scalper drops from 68 tickets to 2. Maria has 2 of 2. Every decision is in the audit log.' },
];

const REAL: { what: string; how: string }[] = [
  { what: 'Bank check', how: 'A real call to the Open Bank Project sandbox. Maria logs in to her bank once.' },
  { what: 'Passkey', how: 'Maria signs her limit with Touch ID on this laptop, through WebAuthn.' },
  { what: 'Payments', how: 'Stripe in test mode. A card is charged only after all three checks pass.' },
  { what: 'Sign in with Cosign', how: 'An OpenID Connect provider. Each shop gets its own code for the same person.' },
];

export function LandingLinear({ go }: { go: (to: string) => void }) {
  return (
    <div className="cosign-linear-landing">
      <a href="#landing-content" className="cl-skip">Skip to content</a>
      <header className="cl-header">
        <div className="cl-wrap cl-header-inner">
          <RouteLink to="/" go={go} className="cl-logo-link">
            <img src="/assets/logo/Cosign-Logo-blue.png" alt="Cosign" className="cl-logo" />
          </RouteLink>
          <RouteLink to="/problem" go={go} className="cl-btn cl-btn-dark cl-btn-sm">
            Start the demo
          </RouteLink>
        </div>
      </header>

      <main id="landing-content" tabIndex={-1}>
        <section className="cl-hero">
          <div className="cl-wrap">
            <div className="cl-hero-grid">
              <h1 className="cl-h1">
                <span className="cl-h1-line">Agents shop.</span>
                <span className="cl-h1-line">Humans sign.</span>
              </h1>
              <div className="cl-hero-side">
                <p className="cl-lead">
                  Cosign checks once with your bank that you are one real person. Every ticket shop then sees a code
                  instead of your name and holds you to 2 tickets per match. Your AI agent buys within a limit you
                  signed. Anything above it comes back to you.
                </p>
                <div className="cl-actions">
                  <RouteLink to="/problem" go={go} className="cl-btn cl-btn-dark">
                    Start the demo
                  </RouteLink>
                  <RouteLink to="/scalper" go={go} className="cl-text-link">
                    Skip to the scalper
                  </RouteLink>
                </div>
              </div>
            </div>
            <StandStage />
          </div>
        </section>

        <section className="cl-section cl-section-ink" aria-labelledby="checkout-title">
          <div className="cl-wrap cl-split">
            <div className="cl-split-text">
              <h2 id="checkout-title" className="cl-h2">Three checks before any card is charged</h2>
              <p className="cl-p">
                People and agents go through the same checkout. Pick a buyer and watch Cosign decide.
              </p>
            </div>
            <CheckoutDemo />
          </div>
        </section>

        <section className="cl-section" aria-labelledby="approval-title">
          <div className="cl-wrap cl-split">
            <div className="cl-split-text">
              <h2 id="approval-title" className="cl-h2">Her agent shops. Maria signs.</h2>
              <p className="cl-p">
                Maria tells her agent to find a derby ticket up to €80. She signs that limit with her passkey. The agent
                finds a seat at €120. It cannot buy it alone, so the request lands on her phone.
              </p>
            </div>
            <Phone go={go} />
          </div>
        </section>

        <section className="cl-section cl-section-soft" aria-labelledby="story-title">
          <div className="cl-wrap">
            <h2 id="story-title" className="cl-h2">The demo follows Maria to the derby</h2>
            <p className="cl-p cl-section-lead">Seven short steps. Each one opens on its own, so you can start anywhere.</p>
            <ol className="cl-story">
              {STORY.map((s, i) => (
                <li key={s.path}>
                  <RouteLink to={s.path} go={go} className="cl-story-row">
                    <span className="cl-story-n">{i + 1}</span>
                    <span className="cl-story-name">{s.name}</span>
                    <span className="cl-story-line">{s.line}</span>
                  </RouteLink>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="cl-section" aria-labelledby="real-title">
          <div className="cl-wrap cl-split cl-split-top">
            <div className="cl-split-text">
              <h2 id="real-title" className="cl-h2">What runs for real</h2>
              <p className="cl-p">
                No shop runs Cosign today. In this demo the bank check, the payments and the sign-in run on real test
                services. The passkey is real too. Only the scalper's 34 accounts are simulated.
              </p>
            </div>
            <dl className="cl-fits">
              {REAL.map((r) => (
                <div key={r.what} className="cl-fit">
                  <dt>{r.what}</dt>
                  <dd>{r.how}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      </main>

      <footer className="cl-footer">
        <div className="cl-wrap cl-footer-inner">
          <img src="/assets/logo/Cosign-Logo-blue.png" alt="Cosign" className="cl-logo" />
          <p className="cl-footer-note">
            A hackathon demo for Hack The Transaction, Milan, 5 December 2026. Payments run in Stripe test mode. The
            bank check runs on the Open Bank Project sandbox. No money moves.
          </p>
        </div>
      </footer>
    </div>
  );
}
