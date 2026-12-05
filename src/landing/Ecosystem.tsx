import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useFirstView } from './useFirstView';

/**
 * Where Cosign sits between buyers and the shops, payments and banks around them.
 * Each node says whether it runs in this demo today or comes next.
 */

type Status = 'live' | 'next';
interface MapNode {
  id: string;
  side: 'left' | 'right';
  y: number;
  title: string;
  line: string;
  status: Status;
}

const NODES: MapNode[] = [
  { id: 'fans', side: 'left', y: 110, title: 'Fans', line: 'Sign with a passkey on their phone', status: 'live' },
  { id: 'agents', side: 'left', y: 270, title: 'AI agents', line: 'Buy only within a signed mandate', status: 'live' },
  { id: 'banks', side: 'left', y: 430, title: 'Banks', line: 'Open Bank Project checks the person', status: 'live' },
  { id: 'tickets', side: 'right', y: 70, title: 'Ticket shops', line: 'Add Sign in with Cosign', status: 'live' },
  { id: 'payments', side: 'right', y: 203, title: 'Payments', line: 'Stripe charges after the checks', status: 'live' },
  { id: 'eshops', side: 'right', y: 336, title: 'Online shops', line: 'A fair cap on any limited drop', status: 'next' },
  { id: 'protocols', side: 'right', y: 469, title: 'Agent payments', line: 'Carry the mandate in AP2 and ACP', status: 'next' },
];

const HUB = { x: 500, y: 270 };
const NODE_W = 290;
const NODE_H = 86;

function nodeX(n: MapNode) {
  return n.side === 'left' ? 10 : 1000 - 10 - NODE_W;
}

/** A soft curve from the node's inner edge to the hub. Left nodes flow in, right nodes flow out. */
function wire(n: MapNode) {
  const x = n.side === 'left' ? nodeX(n) + NODE_W : nodeX(n);
  const hubEdge = n.side === 'left' ? HUB.x - 74 : HUB.x + 74;
  const mid = (x + hubEdge) / 2;
  return n.side === 'left'
    ? `M ${x} ${n.y} C ${mid} ${n.y}, ${mid} ${HUB.y}, ${hubEdge} ${HUB.y}`
    : `M ${hubEdge} ${HUB.y} C ${mid} ${HUB.y}, ${mid} ${n.y}, ${x} ${n.y}`;
}

const STATUS_WORD: Record<Status, string> = { live: 'In the demo', next: 'Next' };

function EcosystemMap() {
  const [on, setOn] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const start = useCallback(() => setOn(true), []);
  useFirstView(ref, start);

  return (
    <div ref={ref} className={`cl-map ${on ? 'is-on' : ''}`}>
      <svg className="cl-map-svg" viewBox="0 0 1000 540" role="img" aria-labelledby="map-desc">
        <desc id="map-desc">
          Cosign sits between buyers and the services around a purchase. Fans, AI agents and banks connect on one side.
          Ticket shops, payments, online shops and agent payment protocols connect on the other.
        </desc>
        {NODES.map((n, i) => (
          <g key={n.id} className={`cl-wire is-${n.status}`} style={{ animationDelay: `${i * 90}ms` }}>
            <path d={wire(n)} className="cl-wire-base" />
            <path d={wire(n)} className="cl-wire-flow" />
            {n.status === 'live' && (
              <circle r="5" className="cl-packet" style={{ offsetPath: `path('${wire(n)}')`, animationDelay: `${600 + i * 380}ms` }} />
            )}
          </g>
        ))}

        <g className="cl-hub">
          <circle cx={HUB.x} cy={HUB.y} r="74" className="cl-hub-ring cl-hub-ring-1" />
          <circle cx={HUB.x} cy={HUB.y} r="74" className="cl-hub-ring cl-hub-ring-2" />
          <circle cx={HUB.x} cy={HUB.y} r="74" className="cl-hub-core" />
          <image href="/assets/logo/Cosign-Symbol-blue.png" x={HUB.x - 22} y={HUB.y - 44} width="44" height="44" />
          <text x={HUB.x} y={HUB.y + 26} textAnchor="middle" className="cl-hub-name">cosign</text>
          <text x={HUB.x} y={HUB.y + 46} textAnchor="middle" className="cl-hub-line">three checks</text>
        </g>

        {NODES.map((n, i) => (
          <g key={n.id} className="cl-node" style={{ animationDelay: `${200 + i * 90}ms` }}>
            <rect x={nodeX(n)} y={n.y - NODE_H / 2} width={NODE_W} height={NODE_H} rx="16" className={`cl-node-box is-${n.status}`} />
            <text x={nodeX(n) + 20} y={n.y - 8} className="cl-node-title">{n.title}</text>
            <text x={nodeX(n) + 20} y={n.y + 18} className="cl-node-line">{n.line}</text>
            <text x={nodeX(n) + NODE_W - 18} y={n.y - 8} textAnchor="end" className={`cl-node-status is-${n.status}`}>
              {STATUS_WORD[n.status]}
            </text>
          </g>
        ))}
      </svg>

      <ul className="cl-map-list">
        {NODES.map((n) => (
          <li key={n.id} className={`is-${n.status}`}>
            <span className="cl-map-list-title">{n.title}</span>
            <span className="cl-map-list-status">{STATUS_WORD[n.status]}</span>
            <span className="cl-map-list-line">{n.line}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* Ticket sellers and shop platforms, shuffled. A mark shows its name next to it; a wordmark is its own name. */
const PLATFORMS: { name: string; logo: string; wordmark?: boolean }[] = [
  { name: 'Ticketmaster', logo: 'ticketmaster', wordmark: true },
  { name: 'Shopify', logo: 'shopify' },
  { name: 'Eventim', logo: 'eventim', wordmark: true },
  { name: 'WooCommerce', logo: 'woocommerce', wordmark: true },
  { name: 'StubHub', logo: 'stubhub', wordmark: true },
  { name: 'Magento', logo: 'magento' },
  { name: 'TicketOne', logo: 'ticketone', wordmark: true },
  { name: 'BigCommerce', logo: 'bigcommerce' },
  { name: 'SeatGeek', logo: 'seatgeek' },
  { name: 'Wix', logo: 'wix', wordmark: true },
  { name: 'DICE', logo: 'dice', wordmark: true },
  { name: 'Salesforce', logo: 'salesforce' },
  { name: 'Eventbrite', logo: 'eventbrite', wordmark: true },
  { name: 'PrestaShop', logo: 'prestashop' },
  { name: 'AXS', logo: 'axs', wordmark: true },
  { name: 'Squarespace', logo: 'squarespace' },
  { name: 'viagogo', logo: 'viagogo', wordmark: true },
  { name: 'Shopware', logo: 'shopware' },
  { name: 'Vivid Seats', logo: 'vividseats', wordmark: true },
  { name: 'Webflow', logo: 'webflow' },
];

const RING = { cx: 500, cy: 310, rx: 438, ry: 254, hub: 70, tileW: 118, tileH: 44 };

function ringPoint(i: number) {
  const a = ((-90 + (360 / PLATFORMS.length) * i) * Math.PI) / 180;
  return { x: RING.cx + RING.rx * Math.cos(a), y: RING.cy + RING.ry * Math.sin(a) };
}

/** A line from the tile's edge to the hub's edge, tile first, so the flow runs into Cosign. */
function spoke(i: number) {
  const p = ringPoint(i);
  const dx = RING.cx - p.x;
  const dy = RING.cy - p.y;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const t = Math.min(RING.tileW / 2 / Math.max(Math.abs(ux), 1e-6), RING.tileH / 2 / Math.max(Math.abs(uy), 1e-6)) + 4;
  const x1 = p.x + ux * t;
  const y1 = p.y + uy * t;
  const x2 = RING.cx - ux * (RING.hub + 6);
  const y2 = RING.cy - uy * (RING.hub + 6);
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

function PlatformRing() {
  const { tileW: w, tileH: h } = RING;
  // Measure each name once it renders, so the icon and the name sit centred in their tile.
  const svgRef = useRef<SVGSVGElement>(null);
  const [textW, setTextW] = useState<Record<string, number>>({});
  useLayoutEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const measure = () => {
      const next: Record<string, number> = {};
      el.querySelectorAll<SVGTextElement>('.cl-ring-name').forEach((t) => {
        next[t.dataset.logo ?? ''] = t.getComputedTextLength();
      });
      setTextW(next);
    };
    measure();
    document.fonts?.ready.then(measure);
  }, []);
  return (
    <svg ref={svgRef} className="cl-ring-svg" viewBox="0 0 1000 620" role="img" aria-labelledby="ring-desc">
      <desc id="ring-desc">
        Twenty ticket sellers and shop platforms around Cosign, each expected to connect to it. None of them is connected
        yet.
      </desc>
      {PLATFORMS.map((p, i) => (
        <g key={p.logo} className="cl-spoke" style={{ animationDelay: `${i * 45}ms` }}>
          <path d={spoke(i)} className="cl-spoke-base" />
          <path d={spoke(i)} className="cl-spoke-flow" />
          <circle r="3.5" className="cl-spoke-packet" style={{ offsetPath: `path('${spoke(i)}')`, animationDelay: `${700 + ((i * 7) % 20) * 190}ms` }} />
        </g>
      ))}
      <g className="cl-hub">
        <circle cx={RING.cx} cy={RING.cy} r={RING.hub} className="cl-hub-ring cl-hub-ring-1" />
        <circle cx={RING.cx} cy={RING.cy} r={RING.hub} className="cl-hub-ring cl-hub-ring-2" />
        <circle cx={RING.cx} cy={RING.cy} r={RING.hub} className="cl-hub-core" />
        <image href="/assets/logo/Cosign-Symbol-blue.png" x={RING.cx - 20} y={RING.cy - 38} width="40" height="40" />
        <text x={RING.cx} y={RING.cy + 26} textAnchor="middle" className="cl-hub-name">cosign</text>
      </g>
      {PLATFORMS.map((p, i) => {
        const pt = ringPoint(i);
        const x = pt.x - w / 2;
        const y = pt.y - h / 2;
        return (
          <g key={p.logo} className="cl-ring-node" style={{ animationDelay: `${120 + i * 45}ms` }}>
            <title>{p.name}</title>
            <rect x={x} y={y} width={w} height={h} rx="12" className="cl-ring-tile" />
            {p.wordmark ? (
              <image href={`/assets/platforms/${p.logo}.svg`} x={x + 14} y={y + 10} width={w - 28} height={h - 20} className="cl-ring-logo" />
            ) : (
              (() => {
                const tw = textW[p.logo] ?? 70;
                const left = pt.x - (20 + 7 + tw) / 2;
                return (
                  <>
                    <image href={`/assets/platforms/${p.logo}.svg`} x={left} y={y + 12} width="20" height="20" className="cl-ring-logo" />
                    <text x={left + 27} y={pt.y + 4.5} data-logo={p.logo} className="cl-ring-name">{p.name}</text>
                  </>
                );
              })()
            )}
          </g>
        );
      })}
    </svg>
  );
}

function Platforms() {
  const [on, setOn] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const start = useCallback(() => setOn(true), []);
  useFirstView(ref, start);

  return (
    <div ref={ref} className={`cl-platforms ${on ? 'is-on' : ''}`}>
      <div className="cl-platforms-head">
        <h3 className="cl-h3">Expected to work with the ticket sellers and shops fans already use</h3>
        <p className="cl-p">
          Any ticket seller or shop platform that can add a sign-in provider and make one server call before payment
          can add Cosign. None of these integrations is built yet.
        </p>
      </div>
      <PlatformRing />
      <ul className="cl-platform-grid">
        {PLATFORMS.map((p, i) => (
          <li key={p.name} className="cl-platform" style={{ animationDelay: `${i * 60}ms` }}>
            <img src={`/assets/platforms/${p.logo}.svg`} alt="" className="cl-platform-logo" />
            <span className="cl-platform-name">{p.name}</span>
          </li>
        ))}
      </ul>
      <p className="cl-platforms-note">
        Cosign is not affiliated with or endorsed by these companies. Names and logos belong to their owners.
      </p>
    </div>
  );
}


const STACK: { area: string; items: string[] }[] = [
  { area: 'App', items: ['React 19 and TypeScript', 'Vite 8', 'Tailwind CSS 4'] },
  { area: 'Server', items: ['Netlify Functions', 'Netlify Blobs for state', 'One checkout for people and agents'] },
  { area: 'Bank check', items: ['Open Bank Project sandbox', 'DirectLogin and an account check at the bank', 'HMAC-SHA256 person keys'] },
  { area: 'Passkeys', items: ['WebAuthn through SimpleWebAuthn', 'Mandates verified on the server', 'Touch ID on the demo laptop'] },
  { area: 'Sign in with Cosign', items: ['OpenID Connect with PKCE', 'ES256 ID tokens signed with jose', 'A different subject for each shop'] },
  { area: 'Payments', items: ['Stripe in test mode', 'Card fingerprints across Passes', 'A charge only after the checks'] },
  { area: 'Agent', items: ['Claude with one tool, buy_ticket', 'Recorded answers when offline', 'The same checkout as a person'] },
  { area: 'Quality', items: ['155 Vitest tests', 'Browser flows for every step', 'Copy checked on every screen'] },
];

function Stack() {
  const [on, setOn] = useState(false);
  const ref = useRef<HTMLUListElement>(null);
  const start = useCallback(() => setOn(true), []);
  useFirstView(ref, start);

  return (
    <ul ref={ref} className={`cl-stack ${on ? 'is-on' : ''}`}>
      {STACK.map((s, i) => (
        <li key={s.area} className="cl-stack-item" style={{ animationDelay: `${i * 70}ms` }}>
          <span className="cl-stack-area">{s.area}</span>
          <ul>
            {s.items.map((it) => (
              <li key={it}>{it}</li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

export function Ecosystem() {
  return (
    <>
      <section className="cl-section" aria-labelledby="map-title">
        <div className="cl-wrap">
          <h2 id="map-title" className="cl-h2">One check between every buyer and every checkout</h2>
          <p className="cl-p cl-section-lead">
            Cosign does not replace the shop, the bank or the payment provider. It sits between them and answers one
            question before any card is charged: is this a real person within their limit?
          </p>
          <EcosystemMap />
          <Platforms />
        </div>
      </section>

      <section className="cl-section cl-section-soft" aria-labelledby="stack-title">
        <div className="cl-wrap">
          <h2 id="stack-title" className="cl-h2">What it is built with</h2>
          <p className="cl-p cl-section-lead">
            No shop runs Cosign yet. Apart from the scalper's 34 accounts, everything in this demo is real and runs in
            test mode.
          </p>
          <Stack />
        </div>
      </section>
    </>
  );
}
