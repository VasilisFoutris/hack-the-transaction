import '@fontsource-variable/inter';
import './landing-linear-tokens.css';
import './landing-linear.css';

import { useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';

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

const SEATS = Array.from({ length: 68 }, (_, i) => i);

/** The seven demo steps as Maria's story. Paths match src/steps/steps.ts. */
const STORY: { path: string; name: string; line: string }[] = [
  { path: '/problem', name: 'The problem', line: 'One scalper with 34 accounts buys all 68 derby tickets.' },
  { path: '/pass', name: 'Human Pass', line: 'Maria checks once with her bank. The shop sees a code, never her name.' },
  { path: '/agent', name: 'Her agent', line: 'Maria signs an €80 limit with her passkey. Her agent buys her second ticket inside it.' },
  { path: '/approval', name: 'Approval', line: 'The agent finds a €120 ticket. That is over her limit, so it comes back to Maria.' },
  { path: '/scalper', name: 'The scalper again', line: 'Same 34 accounts with Cosign on. They stop at 2 tickets.' },
  { path: '/transfer', name: 'Transfer', line: "Maria gives a ticket to a friend at face value. It counts toward the friend's cap." },
  { path: '/result', name: 'Result', line: 'Scalper 68 to 2. Maria 2 of 2. Every decision is in the audit log.' },
];

const FITS: { where: string; what: string }[] = [
  {
    where: 'Ticket shops',
    what: 'A shop adds Sign in with Cosign. Each shop gets a different code for the same person. Two shops cannot match their customer lists.',
  },
  {
    where: 'AI agents',
    what: 'An agent buys through the same checkout as a person. It can spend only inside the mandate the person signed.',
  },
  {
    where: 'Payments',
    what: 'The cap and the mandate are checked before the card is charged. One card behind many Passes gets flagged.',
  },
];

export function LandingLinear({ go }: { go: (to: string) => void }) {
  const [withCosign, setWithCosign] = useState(false);
  const comparisonTabs = useRef<HTMLDivElement>(null);
  const [phoneChoice, setPhoneChoice] = useState<'pending' | 'approved' | 'declined'>('pending');

  function changeComparison(event: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? false : event.key === 'End' ? true : !withCosign;
    setWithCosign(next);
    comparisonTabs.current?.querySelectorAll('button')[Number(next)]?.focus();
  }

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
          <div className="cl-wrap cl-hero-grid">
            <div className="cl-hero-text">
              <p className="cl-eyebrow">Fair tickets when AI agents buy</p>
              <h1 className="cl-h1">Agents shop. Humans sign.</h1>
              <p className="cl-lead">
                Cosign checks once with your bank that you are one real person. Every ticket shop then sees a code
                instead of your name and holds you to the same cap of 2 tickets per event. Your AI agent buys inside a limit you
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

            <div className="cl-stage">
              <div
                ref={comparisonTabs}
                className="cl-switch"
                role="tablist"
                aria-label="Compare the derby sale with and without Cosign"
                onKeyDown={changeComparison}
              >
                <button
                  type="button"
                  role="tab"
                  id="without-cosign-tab"
                  aria-controls="seat-comparison"
                  tabIndex={withCosign ? -1 : 0}
                  aria-selected={!withCosign}
                  className="cl-switch-btn"
                  onClick={() => setWithCosign(false)}
                >
                  Without Cosign
                </button>
                <button
                  type="button"
                  role="tab"
                  id="with-cosign-tab"
                  aria-controls="seat-comparison"
                  tabIndex={withCosign ? 0 : -1}
                  aria-selected={withCosign}
                  className="cl-switch-btn"
                  onClick={() => setWithCosign(true)}
                >
                  With Cosign
                </button>
              </div>

              <div
                id="seat-comparison"
                role="tabpanel"
                aria-labelledby={withCosign ? 'with-cosign-tab' : 'without-cosign-tab'}
              >
                <p className="cl-stage-event">Milan derby, section A, 68 seats</p>
                <p className="cl-stage-meta">
                  {withCosign
                    ? 'The same 34 accounts belong to one person. That person gets 2.'
                    : 'One scalper runs 34 accounts with 2 tickets each.'}
                </p>

                <div className="cl-seat-grid" aria-hidden="true">
                  {SEATS.map((seat) => {
                    const state = withCosign ? (seat < 2 ? 'is-taken' : 'is-open') : 'is-scalper';
                    return <span key={seat} className={`cl-seat ${state}`} />;
                  })}
                </div>

                <p className={`cl-stage-count ${withCosign ? 'is-good' : 'is-bad'}`}>
                  {withCosign ? '2 sold to the scalper. 66 left for fans.' : '68 sold to the scalper. None left for fans.'}
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="cl-section" aria-labelledby="story-title">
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

        <section id="ai-approval" className="cl-section cl-section-soft" aria-labelledby="approval-title">
          <div className="cl-wrap cl-split">
            <div>
              <h2 id="approval-title" className="cl-h2">Her agent shops. Maria signs.</h2>
              <p className="cl-p">
                Maria tells her agent to find a derby ticket up to €80. She signs that limit with her passkey. The
                agent finds a seat at €120. It cannot buy it alone, so the request lands on her phone. Nothing is
                charged until she says yes.
              </p>
              <RouteLink to="/approval" go={go} className="cl-text-link">
                Open the approval step
              </RouteLink>
            </div>

            <div className="cl-phone-card" role="group" aria-label="Approval request preview">
              <div className="cl-phone-top">
                <img src="/assets/logo/Cosign-Symbol-blue.png" alt="Cosign" className="cl-phone-icon" />
                <span className="cl-phone-note">Preview</span>
              </div>
              <p className="cl-phone-title">Approve a €120 derby ticket?</p>
              <p className="cl-phone-desc">Your agent found a seat €40 over your €80 limit. Nothing has been charged.</p>
              <div className="cl-phone-ticket">
                <span>Milan derby, 1 seat</span>
                <span className="cl-phone-price">€120</span>
              </div>

              {phoneChoice === 'pending' ? (
                <div className="cl-phone-btns">
                  <button type="button" className="cl-btn cl-btn-blue cl-btn-sm" onClick={() => setPhoneChoice('approved')}>
                    Approve
                  </button>
                  <button type="button" className="cl-btn cl-btn-ghost cl-btn-sm" onClick={() => setPhoneChoice('declined')}>
                    Decline
                  </button>
                </div>
              ) : (
                <div className="cl-phone-outcome">
                  <span role="status">
                    {phoneChoice === 'approved' ? 'Approved in the preview. No charge made.' : 'Declined in the preview. No charge made.'}
                  </span>
                  <button type="button" className="cl-reset" onClick={() => setPhoneChoice('pending')}>
                    Reset
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="cl-section" aria-labelledby="fits-title">
          <div className="cl-wrap cl-split cl-split-top">
            <div>
              <h2 id="fits-title" className="cl-h2">Where Cosign would fit</h2>
              <p className="cl-p">No shop runs Cosign today. These are the three places it would plug in.</p>
            </div>
            <dl className="cl-fits">
              {FITS.map((f) => (
                <div key={f.where} className="cl-fit">
                  <dt>{f.where}</dt>
                  <dd>{f.what}</dd>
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
            A hackathon demo for Hack The Transaction, Milan, 5 December 2026. Payments run on Stripe test mode. The
            bank check runs on the Open Bank Project sandbox. No money moves.
          </p>
        </div>
      </footer>
    </div>
  );
}
