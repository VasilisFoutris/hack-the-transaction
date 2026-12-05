import { useCallback, useRef, useState } from 'react';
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
  { id: 'banks', side: 'left', y: 430, title: 'Banks', line: 'Confirm once that a person is real', status: 'live' },
  { id: 'tickets', side: 'right', y: 70, title: 'Ticket shops', line: 'Add Sign in with Cosign', status: 'live' },
  { id: 'payments', side: 'right', y: 203, title: 'Payments', line: 'Charge only after the checks pass', status: 'live' },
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
          <text x={HUB.x} y={HUB.y + 26} textAnchor="middle" className="cl-hub-name">Cosign</text>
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

const STACK: { area: string; items: string[] }[] = [
  { area: 'App', items: ['React 19 and TypeScript', 'Vite 8', 'Tailwind CSS 4'] },
  { area: 'Server', items: ['Netlify Functions', 'Netlify Blobs for state', 'One checkout for people and agents'] },
  { area: 'Bank check', items: ['Open Bank Project sandbox', 'OAuth login at the bank', 'HMAC-SHA256 person keys'] },
  { area: 'Passkeys', items: ['WebAuthn through SimpleWebAuthn', 'Mandates verified on the server', 'Touch ID on the demo laptop'] },
  { area: 'Sign in with Cosign', items: ['OpenID Connect with PKCE', 'ES256 ID tokens signed with jose', 'A different subject for each shop'] },
  { area: 'Payments', items: ['Stripe in test mode', 'Card fingerprints across Passes', 'A charge only after the checks'] },
  { area: 'Agent', items: ['Claude with one tool, buy_ticket', 'Recorded answers when offline', 'The same checkout as a person'] },
  { area: 'Quality', items: ['138 Vitest tests', 'Browser flows for every step', 'Copy checked on every screen'] },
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
