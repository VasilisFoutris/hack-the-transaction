import '@fontsource-variable/inter';
import './landing-linear-tokens.css';
import './landing-linear.css';

import { NativeLiquidGlass } from './LiquidGlass';
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { STEPS } from '../steps/steps';

/** Firecrawl-inspired hero canvas: architectural grid + flanking ASCII/dot-matrix wave + mouse-trail tiles */
function HeroGridCanvas({ pointerRef }: { pointerRef: React.RefObject<{ x: number; y: number; active: boolean }> }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const CELL = 56;
    const GLYPHS = ['·', '•', '+', '×', '◦', '▪'];
    const trails = new Map<string, number>();

    let width = 0;
    let height = 0;
    let cols = 0;
    let rows = 0;
    let rafId = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = parent.clientWidth;
      height = parent.clientHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(width / CELL) + 1;
      rows = Math.ceil(height / CELL) + 1;
    };

    resize();
    window.addEventListener('resize', resize);

    let tick = 0;
    const draw = () => {
      tick += 0.025;
      ctx.clearRect(0, 0, width, height);

      // 1. Hairline architectural grid
      ctx.strokeStyle = 'rgba(17, 19, 24, 0.05)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let c = 0; c <= cols; c++) {
        const x = c * CELL + 0.5;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      for (let r = 0; r <= rows; r++) {
        const y = r * CELL + 0.5;
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();

      // 2. Firecrawl-style flanking animated ASCII/dot-matrix wave on left & right sides
      ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const centerX = width * 0.5;
      for (let c = 0; c < cols; c++) {
        const cx = c * CELL + CELL * 0.5;
        const distFromCenter = Math.abs(cx - centerX) / Math.max(1, width * 0.5);
        // Keep the central reading column clean white; animate the left & right flanks
        if (distFromCenter < 0.36) continue;
        const edgeFade = Math.min(1, (distFromCenter - 0.36) / 0.38);

        for (let r = 0; r < rows; r++) {
          const cy = r * CELL + CELL * 0.5;
          const wave =
            Math.sin(c * 0.45 + tick * 1.4) * 0.5 +
            Math.cos(r * 0.55 - tick * 1.1) * 0.5;
          const intensity = Math.max(0, (wave + 0.35) * 0.5) * edgeFade;

          if (intensity > 0.14) {
            // Subtle blue tile shimmer
            ctx.fillStyle = `rgba(10, 93, 254, ${(intensity * 0.075).toFixed(4)})`;
            ctx.fillRect(c * CELL + 1, r * CELL + 1, CELL - 1, CELL - 1);

            // Animated glyph inside cell
            const glyphIdx = Math.floor(((wave + 1) * 0.5) * GLYPHS.length) % GLYPHS.length;
            ctx.fillStyle = `rgba(10, 93, 254, ${(intensity * 0.42).toFixed(4)})`;
            ctx.fillText(GLYPHS[glyphIdx], cx, cy);
          }
        }
      }

      // 3. Mouse-following tile + neighboring ripple trail
      const ptr = pointerRef.current;
      if (ptr && ptr.active) {
        const pc = Math.floor(ptr.x / CELL);
        const pr = Math.floor(ptr.y / CELL);
        trails.set(`${pc},${pr}`, 1);
        for (const [dc, dr] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const nk = `${pc + dc},${pr + dr}`;
          trails.set(nk, Math.max(trails.get(nk) ?? 0, 0.45));
        }
      }

      for (const [key, value] of trails.entries()) {
        const [cStr, rStr] = key.split(',');
        const c = Number(cStr);
        const r = Number(rStr);
        ctx.fillStyle = `rgba(10, 93, 254, ${(value * 0.14).toFixed(4)})`;
        ctx.fillRect(c * CELL + 1, r * CELL + 1, CELL - 1, CELL - 1);
        ctx.strokeStyle = `rgba(10, 93, 254, ${(value * 0.36).toFixed(4)})`;
        ctx.strokeRect(c * CELL + 0.5, r * CELL + 0.5, CELL, CELL);

        const next = value * 0.92;
        if (next < 0.02) trails.delete(key);
        else trails.set(key, next);
      }

      // Soft bottom fade
      const fade = ctx.createLinearGradient(0, height - 100, 0, height);
      fade.addColorStop(0, 'rgba(255, 255, 255, 0)');
      fade.addColorStop(1, 'rgba(255, 255, 255, 1)');
      ctx.fillStyle = fade;
      ctx.fillRect(0, height - 100, width, 100);

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [pointerRef]);

  return <canvas ref={canvasRef} className="cl-hero-canvas" aria-hidden="true" />;
}

interface RouteLinkProps {
  to: string;
  go: (to: string) => void;
  className?: string;
  children: ReactNode;
}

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

const SHORT_STEP_NAMES: Record<string, string> = {
  '/problem': 'Problem',
  '/pass': 'Human Pass',
  '/agent': 'AI Helper',
  '/approval': 'Approval',
  '/scalper': 'Scalper Test',
  '/transfer': 'Transfer',
  '/result': 'Result',
};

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

  // Smooth mouse-following hero grid pointer state
  const heroPointer = useRef({ x: 0, y: 0, active: false });
  const onHeroMouseMove = (e: MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    heroPointer.current = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      active: true,
    };
  };
  const onHeroMouseLeave = () => {
    heroPointer.current.active = false;
  };

  const [activeBranch, setActiveBranch] = useState<string | null>(null);

  return (
    <div className="cosign-linear-landing">
      <a href="#landing-content" className="cl-skip">Skip to content</a>
      <header className="cl-header">
        <div className="cl-wrap cl-header-inner">
          <RouteLink to="/" go={go} className="cl-logo-link">
            <img src="/assets/logo/Cosign-Logo-blue.png" alt="Cosign" className="cl-logo" />
          </RouteLink>

          <RouteLink to="/problem" go={go} className="cl-pill-btn cl-pill-primary cl-pill-btn-sm">
            Try the demo →
          </RouteLink>
        </div>
      </header>

      <main id="landing-content" tabIndex={-1}>
        {/* Hero: Full-screen Firecrawl-inspired animated grid + centered liquid-glass pill + 68-seat visual */}
        <section className="cl-hero" onMouseMove={onHeroMouseMove} onMouseLeave={onHeroMouseLeave}>
          <HeroGridCanvas pointerRef={heroPointer} />

          <div className="cl-hero-content">
            <div className="cl-glass-pill-host">
              <NativeLiquidGlass
                shape="pill"
                displacementScale={22}
                blurPx={3}
                saturation={150}
                aberration={1.5}
                elasticity={0.2}
                cornerRadius={999}
                padding="8px 18px"
              >
                <div className="cl-motto-kicker">
                  <span className="cl-motto-dot" aria-hidden="true" />
                  <span>Human Pass for ticket checkouts</span>
                </div>
              </NativeLiquidGlass>
            </div>

            <h1 className="cl-h1">
              Tickets <span className="cl-h1-accent">where they belong.</span>
            </h1>

              <p className="cl-hero-sub">
                Cosign verifies you’re one real person with your bank once — so ticket shops enforce one fair limit
                across you and your AI assistants, without ever seeing your name.
              </p>

              <div className="cl-hero-flow" aria-label="How Cosign works in three quick steps">
                <span className="cl-hero-flow-step">
                  <span className="cl-hero-flow-num">1</span>
                  Verify once with your bank
                </span>
                <span className="cl-hero-flow-sep" aria-hidden="true">→</span>
                <span className="cl-hero-flow-step">
                  <span className="cl-hero-flow-num">2</span>
                  Shop sees a private pass
                </span>
                <span className="cl-hero-flow-sep" aria-hidden="true">→</span>
                <span className="cl-hero-flow-step">
                  <span className="cl-hero-flow-num">3</span>
                  1 person = 2 tickets max
                </span>
              </div>

            <div ref={comparisonTabs} className="cl-switch" role="tablist" aria-label="Compare tickets with and without Cosign" onKeyDown={changeComparison}>
              <button
                type="button"
                role="tab"
                id="without-cosign-tab"
                aria-controls="seat-comparison"
                tabIndex={withCosign ? -1 : 0}
                aria-selected={!withCosign}
                className={`cl-switch-btn ${!withCosign ? 'is-active-bad' : ''}`}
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
                className={`cl-switch-btn ${withCosign ? 'is-active-good' : ''}`}
                onClick={() => setWithCosign(true)}
              >
                With Cosign
              </button>
            </div>

            {/* 68-seat visual stadium block */}
            <div id="seat-comparison" className="cl-stage" role="tabpanel" aria-labelledby={withCosign ? "with-cosign-tab" : "without-cosign-tab"}>
              <div className="cl-stage-top">
                <div>
                  <div className="cl-stage-event">Milan Derby · Section A (68 seats)</div>
                  <div className="cl-stage-meta">
                    {withCosign ? '34 accounts → recognized as 1 person' : '1 scalper running 34 fake accounts'}
                  </div>
                </div>
                <span className={`cl-stage-pill ${withCosign ? 'is-good' : 'is-bad'}`}>
                  {withCosign ? '66 seats saved' : 'Sold out in seconds'}
                </span>
              </div>

              <div className="cl-seat-grid" aria-hidden="true">
                {SEATS.map((seat) => {
                  const state = withCosign ? (seat < 2 ? 'is-allowed' : 'is-open') : 'is-scalper';
                  return <div key={seat} className={`cl-seat ${state}`} />;
                })}
              </div>

              <div className="cl-stage-foot">
                <span>
                  {withCosign ? (
                    <>
                      <strong>2 seats taken</strong> · 66 open for real fans
                    </>
                  ) : (
                    <>
                      <strong>68 of 68 taken</strong> · 0 left for real fans
                    </>
                  )}
                </span>
                <RouteLink to={withCosign ? '/scalper' : '/problem'} go={go} className="cl-pill-btn cl-pill-ghost cl-pill-btn-sm">
                  {withCosign ? 'Run the live scalper check →' : 'See how it happens →'}
                </RouteLink>
              </div>
            </div>

            {/* Clean 3-check row */}
            <div className="cl-checks">
              <span className="cl-check-item">
                <span className="cl-check-mark" aria-hidden="true">✓</span>
                Verify once with your bank
              </span>
              <span className="cl-check-item">
                <span className="cl-check-mark" aria-hidden="true">✓</span>
                Shops never see your name
              </span>
              <span className="cl-check-item">
                <span className="cl-check-mark" aria-hidden="true">✓</span>
                Works when AI buys for you
              </span>
            </div>

              <div className="cl-actions">
                <RouteLink to="/pass" go={go} className="cl-pill-btn cl-pill-primary">
                  Try the live demo
                </RouteLink>
                <a href="#ai-approval" className="cl-pill-btn cl-pill-ghost">
                  See AI approval ↓
                </a>
              </div>
          </div>
        </section>

        {/* Section 2: Real-world phone approval moment */}
        <section id="ai-approval" className="cl-band">
          <div className="cl-wrap cl-split">
            <div>
              <h2 className="cl-h2">Let your AI wait in line. You keep the final say.</h2>
              <p className="cl-p">
                Tell your AI assistant to grab a ticket up to €80. If the price jumps to €120, Cosign pauses the payment
                and asks you on your phone before a single cent leaves your card.
              </p>
              <RouteLink to="/approval" go={go} className="cl-pill-btn cl-pill-ghost">
                Open the approval demo →
              </RouteLink>
            </div>

            <div className="cl-phone-card" role="group" aria-label="Phone approval preview">
              <div className="cl-phone-top">
                <span className="cl-phone-app">
                  <img src="/assets/logo/Cosign-Symbol-blue.png" alt="" className="cl-phone-icon" />
                  Cosign
                </span>
                <span className="cl-phone-time">Approval preview</span>
              </div>

              <h3 className="cl-phone-title">Approve €120 derby ticket?</h3>
              <p className="cl-phone-desc">Your AI found a seat €40 above your €80 limit. Nothing has been charged.</p>

              <div className="cl-phone-ticket">
                <span>Milan Derby · 1 seat</span>
                <span className="cl-phone-price">€120</span>
              </div>

              {phoneChoice === 'pending' ? (
                <div className="cl-phone-btns">
                  <button
                    type="button"
                    className="cl-pill-btn cl-pill-primary cl-pill-btn-sm"
                    onClick={() => setPhoneChoice('approved')}
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    className="cl-pill-btn cl-pill-ghost cl-pill-btn-sm"
                    onClick={() => setPhoneChoice('declined')}
                  >
                    Decline
                  </button>
                </div>
              ) : (
                <div className={`cl-phone-outcome is-${phoneChoice}`}>
                  <span role="status">{phoneChoice === 'approved' ? 'Preview approved. No charge made.' : 'Preview declined. No charge made.'}</span>
                  <button type="button" className="cl-reset-link" onClick={() => setPhoneChoice('pending')}>
                    Reset
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Section 3: Two-Step Setup & Animated Integration Tree */}
        <section id="two-step-setup" className="cl-setup" aria-label="Ticket checkout integrations">
          <div className="cl-wrap">
            <div className="cl-setup-head">
              <span className="cl-setup-kicker">Integration examples</span>
              <h2 className="cl-h2">Bring identity checks into ticket checkout.</h2>
              <div className="cl-setup-inline">
                <span><strong>1.</strong> Verify the fan</span>
                <span className="cl-setup-sep" aria-hidden="true">·</span>
                <span><strong>2.</strong> Set the event limit</span>
                <span className="cl-setup-sep" aria-hidden="true">·</span>
                <span><strong>3.</strong> Check before charging</span>
              </div>
            </div>

            <div className="cl-tree">
              {/* Animated SVG Bezier branches + traveling blue pulses */}
              <svg className="cl-tree-svg" viewBox="0 0 980 340" preserveAspectRatio="none" aria-hidden="true">
                <path
                  id="cl-path-tl"
                  d="M 350 82 C 402 82, 412 140, 442 150"
                  className={`cl-tree-path ${activeBranch === 'storefronts' ? 'is-active' : ''}`}
                />
                <path
                  id="cl-path-bl"
                  d="M 350 258 C 402 258, 412 200, 442 190"
                  className={`cl-tree-path ${activeBranch === 'venues' ? 'is-active' : ''}`}
                />
                <path
                  id="cl-path-tr"
                  d="M 538 150 C 568 140, 578 82, 630 82"
                  className={`cl-tree-path ${activeBranch === 'payments' ? 'is-active' : ''}`}
                />
                <path
                  id="cl-path-br"
                  d="M 538 190 C 568 200, 578 258, 630 258"
                  className={`cl-tree-path ${activeBranch === 'agents' ? 'is-active' : ''}`}
                />

                <circle r="3.5" fill="#0A5DFE">
                  <animateMotion dur="2.8s" repeatCount="indefinite" begin="0s">
                    <mpath href="#cl-path-tl" />
                  </animateMotion>
                </circle>
                <circle r="3.5" fill="#0A5DFE">
                  <animateMotion dur="3.1s" repeatCount="indefinite" begin="0.9s">
                    <mpath href="#cl-path-bl" />
                  </animateMotion>
                </circle>
                <circle r="3.5" fill="#0A5DFE">
                  <animateMotion dur="2.6s" repeatCount="indefinite" begin="0.4s">
                    <mpath href="#cl-path-tr" />
                  </animateMotion>
                </circle>
                <circle r="3.5" fill="#0A5DFE">
                  <animateMotion dur="3.2s" repeatCount="indefinite" begin="1.3s">
                    <mpath href="#cl-path-br" />
                  </animateMotion>
                </circle>
              </svg>

              {/* Left Column */}
              <div className="cl-tree-col">
                <article
                  className="cl-tree-card"
                  onMouseEnter={() => setActiveBranch('storefronts')}
                  onMouseLeave={() => setActiveBranch(null)}
                >
                  <div className="cl-tree-label">Storefronts</div>
                  <p className="cl-tree-desc">Verify the buyer during online checkout.</p>
                  <div className="cl-icon-row">
                    <span className="cl-icon-tile" title="Shopify">
                      <img src="/assets/brands/shopify.svg" alt="Shopify" />
                    </span>
                    <span className="cl-icon-tile" title="WooCommerce">
                      <img src="/assets/brands/woocommerce.svg" alt="WooCommerce" />
                    </span>
                    <span className="cl-icon-tile" title="BigCommerce">
                      <img src="/assets/brands/bigcommerce.svg" alt="BigCommerce" />
                    </span>
                    <span className="cl-icon-tile" title="PrestaShop">
                      <img src="/assets/brands/prestashop.svg" alt="PrestaShop" />
                    </span>
                  </div>
                </article>

                <article
                  className="cl-tree-card"
                  onMouseEnter={() => setActiveBranch('venues')}
                  onMouseLeave={() => setActiveBranch(null)}
                >
                  <div className="cl-tree-label">Ticketing &amp; Sites</div>
                  <p className="cl-tree-desc">Apply an event cap to ticket sales.</p>
                  <div className="cl-icon-row">
                    <span className="cl-icon-tile" title="Ticketmaster">
                      <img src="/assets/brands/ticketmaster.svg" alt="Ticketmaster" />
                    </span>
                    <span className="cl-icon-tile" title="Squarespace">
                      <img src="/assets/brands/squarespace.svg" alt="Squarespace" />
                    </span>
                    <span className="cl-icon-tile" title="Wix">
                      <img src="/assets/brands/wix.svg" alt="Wix" />
                    </span>
                  </div>
                </article>
              </div>

              {/* Center Cosign Monolith */}
              <div className="cl-hub-wrap">
                <div className="cl-hub-ring" aria-hidden="true" />
                <div className={`cl-hub-core ${activeBranch ? 'is-pulsing' : ''}`}>
                  <div className="cl-hub-symbol">
                    <img src="/assets/logo/Cosign-Symbol-blue.png" alt="Cosign" />
                  </div>
                </div>
                <span className="cl-hub-name">Cosign</span>
              </div>

              {/* Right Column */}
              <div className="cl-tree-col">
                <article
                  className="cl-tree-card"
                  onMouseEnter={() => setActiveBranch('payments')}
                  onMouseLeave={() => setActiveBranch(null)}
                >
                  <div className="cl-tree-label">Payments</div>
                  <p className="cl-tree-desc">Limits checked before money moves.</p>
                  <div className="cl-icon-row">
                    <span className="cl-icon-tile" title="Stripe">
                      <img src="/assets/brands/stripe.svg" alt="Stripe" />
                    </span>
                    <span className="cl-icon-tile" title="Adyen">
                      <img src="/assets/brands/adyen.svg" alt="Adyen" />
                    </span>
                    <span className="cl-icon-tile" title="Visa">
                      <img src="/assets/brands/visa.svg" alt="Visa" />
                    </span>
                    <span className="cl-icon-tile" title="Mastercard">
                      <img src="/assets/brands/mastercard.svg" alt="Mastercard" />
                    </span>
                    <span className="cl-icon-tile" title="Apple Pay">
                      <img src="/assets/brands/applepay.svg" alt="Apple Pay" />
                    </span>
                  </div>
                </article>

                <article
                  className="cl-tree-card"
                  onMouseEnter={() => setActiveBranch('agents')}
                  onMouseLeave={() => setActiveBranch(null)}
                >
                  <div className="cl-tree-label">AI Assistants</div>
                  <p className="cl-tree-desc">Require consent for an agent purchase.</p>
                  <div className="cl-icon-row">
                    <span className="cl-icon-tile" title="Claude">
                      <img src="/assets/brands/claude.svg" alt="Claude" />
                    </span>
                    <span className="cl-icon-tile" title="Google">
                      <img src="/assets/brands/google.svg" alt="Google" />
                    </span>
                    <span className="cl-icon-tile" title="Perplexity">
                      <img src="/assets/brands/perplexity.svg" alt="Perplexity" />
                    </span>
                  </div>
                </article>
              </div>
            </div>
          </div>
        </section>

        {/* Section 4: Iconic 68 -> 2 moment + clean 7-step jumper */}
        <section className="cl-iconic">
          <div className="cl-wrap">
            <p className="cl-iconic-kicker">Same 34 accounts. One fair limit.</p>

            <div className="cl-iconic-stage" aria-label="68 tickets reduced to 2">
              <span className="cl-big-old">68</span>
              <span className="cl-big-arrow" aria-hidden="true">→</span>
              <span className="cl-big-new">2</span>
            </div>

            <p className="cl-iconic-sub">
              Whether someone buys with 1 account, 34 fake accounts, or an AI helper — one real person gets one fair
              share.
            </p>

            <div className="cl-step-pills" aria-label="Jump to any demo step">
              {STEPS.map((s) => (
                <RouteLink key={s.path} to={s.path} go={go} className="cl-step-pill">
                  <span>{s.n}</span>
                  {SHORT_STEP_NAMES[s.path] ?? s.path}
                </RouteLink>
              ))}
            </div>

            <div className="cl-actions">
              <RouteLink to="/problem" go={go} className="cl-pill-btn cl-pill-primary">
                Start the 7-step demo
              </RouteLink>
              <RouteLink to="/result" go={go} className="cl-pill-btn cl-pill-ghost">
                See final result →
              </RouteLink>
            </div>
          </div>
        </section>
      </main>

      <footer className="cl-footer">
        <div className="cl-wrap cl-footer-inner">
          <RouteLink to="/" go={go} className="cl-logo-link">
            <img src="/assets/logo/Cosign-Logo-blue.png" alt="Cosign" className="cl-logo" />
          </RouteLink>
          <p className="cl-footer-note">Fair tickets for real people.</p>
        </div>
      </footer>
    </div>
  );
}
