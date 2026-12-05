import { useEffect, useState } from 'react';
import { OIDC_CLIENTS } from '../../shared/types';
import { Failure, primaryButton, secondaryButton } from '../components/Shell';
import { errorText } from '../steps/scene';
import { Plain } from './Consent';
import { clientOf, finishSignIn, readShopView, startSignIn, type ShopView } from './flow';

// One finish per callback URL: React's double mount in development must not spend the code twice.
const inflight = new Map<string, Promise<ShopView>>();

function Row({ label, value, testId, muted }: { label: string; value: string; testId?: string; muted?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-6 border-b border-slate-100 py-3 last:border-0">
      <span className="text-lg text-slate-600">{label}</span>
      <span data-testid={testId} className={`min-w-0 text-right text-xl font-semibold break-all sm:text-2xl ${muted ? 'text-slate-400' : 'font-mono text-slate-900'}`}>{value}</span>
    </div>
  );
}

function Seen({ shop, view, testId }: { shop: string; view: ShopView; testId: string }) {
  return (
    <section data-testid={testId} className="rounded-xl border border-slate-200 bg-white px-5 py-5 sm:px-7">
      <h2 className="mb-1 text-xl font-semibold text-slate-500">What {shop} sees</h2>
      <Row label="Your code at this shop" value={view.sub} testId={`${testId}-sub`} />
      <Row label="Verified person" value={view.human_verified ? 'Yes' : 'No'} testId={`${testId}-verified`} />
      {view.over_18 !== undefined && <Row label="Over 18" value={view.over_18 ? 'Yes' : 'No'} />}
      <Row label="Name" value="Never shared" muted />
      <p className="pt-3 text-base text-slate-500">Fields in the ID token: {view.claimNames.join(', ')}. Signed by Cosign and checked against its public key.</p>
    </section>
  );
}

/** The shop's page after Cosign sends the person back: the code goes to the shop's backend, the verified claims come back. */
export function ShopCallback({ path, go }: { path: string; go: (to: string) => void }) {
  const clientId = /^\/shop\/([a-z-]+)\/callback$/.exec(path)?.[1] ?? '';
  const client = clientOf(clientId);
  const [state, setState] = useState<{ at: 'loading' } | { at: 'done'; view: ShopView } | { at: 'failed'; message: string }>({ at: 'loading' });

  useEffect(() => {
    let live = true;
    const key = window.location.href;
    let p = inflight.get(key);
    if (!p) { p = finishSignIn(clientId, new URLSearchParams(window.location.search)); inflight.set(key, p); }
    p.then((view) => live && setState({ at: 'done', view }), (e: unknown) => live && setState({ at: 'failed', message: errorText(e) }));
    return () => { live = false; };
  }, [clientId]);

  const other = clientId === 'inter-tickets' ? OIDC_CLIENTS['milan-store'] : OIDC_CLIENTS['inter-tickets'];
  const otherView = readShopView(other.clientId);
  const done = state.at === 'done' ? state.view : null;

  return (
    <Plain brand={<span>{client?.name ?? 'Shop'}</span>}>
      <h1 data-testid="shop-title" className="text-[26px] leading-[1.25] sm:text-[36px] sm:leading-[1.2] font-medium tracking-tight text-slate-900">
        {done ? `Signed in to ${client?.name} with Cosign` : state.at === 'loading' ? 'Signing you in' : 'Not signed in'}
      </h1>
      {state.at === 'failed' && <Failure message={state.message} />}
      {done && client && <Seen shop={client.name} view={done} testId="shop-view" />}
      {done && otherView && otherView.sub !== done.sub && (
        <>
          <Seen shop={other.name} view={otherView} testId="shop-other" />
          <p data-testid="shop-compare" className="text-lg font-semibold sm:text-xl text-slate-900">The same person gets two codes at two shops, so the shops cannot link them.</p>
        </>
      )}
      <div className="flex flex-wrap items-center gap-4">
        {done && !otherView && (
          <button type="button" data-testid="shop-other-signin" className={primaryButton} onClick={() => startSignIn(other.clientId)}>
            Sign in to {other.name} too
          </button>
        )}
        <button type="button" data-testid="shop-back" className={secondaryButton} onClick={() => go('/pass')}>
          Back to step 2
        </button>
      </div>
    </Plain>
  );
}
