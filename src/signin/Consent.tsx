import { useMemo, useState, type ReactNode } from 'react';
import { loginMandate } from '../../server/identity/login-mandate';
import { Failure, cosignButton, secondaryButton } from '../components/Shell';
import { signMandate } from '../lib/passkey';
import { ensureCredential, errorText } from '../steps/scene';
import { clientOf, readWallet } from './flow';

/** A page with Cosign's name on top, for the screens outside the seven steps. */
export function Plain({ brand, children }: { brand: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-[72px] max-w-[880px] items-center gap-2 px-5 text-[24px] font-bold tracking-tight text-slate-900 sm:px-10">{brand}</div>
      </header>
      <main className="mx-auto flex w-full max-w-[880px] flex-1 flex-col gap-6 px-5 pt-8 pb-10 sm:px-10 sm:pt-10">{children}</main>
    </div>
  );
}

export const CosignBrand = () => (
  <img src="/assets/logo/Cosign-Logo-blue.png" alt="Cosign" className="h-7 w-auto sm:h-8" />
);

/** Cosign's consent page: the shop's request, what the shop will get and one passkey tap. */
export function Consent() {
  const q = useMemo(() => new URLSearchParams(window.location.search), []);
  const client = clientOf(q.get('client_id'));
  const redirectUri = q.get('redirect_uri') ?? '';
  const redirectOk = (() => {
    try { const u = new URL(redirectUri); return !!client && u.origin === window.location.origin && client.redirectPaths.includes(u.pathname); } catch { return false; }
  })();
  const wallet = readWallet();
  const [phase, setPhase] = useState<{ at: 'idle' | 'signing' } | { at: 'failed'; message: string }>({ at: 'idle' });

  if (!client || !redirectOk) {
    return (
      <Plain brand={<CosignBrand />}>
        <h1 className="text-[26px] leading-[1.25] font-semibold tracking-tight text-slate-900 sm:text-[36px]">This shop is not known to Cosign</h1>
        <p className="text-xl text-slate-600">Cosign sends sign ins only to shops it knows. Nothing was shared.</p>
      </Plain>
    );
  }

  const back = (extra: Record<string, string>) => {
    const url = new URL(redirectUri);
    for (const [k, v] of Object.entries(extra)) url.searchParams.set(k, v);
    const state = q.get('state');
    if (state) url.searchParams.set('state', state);
    window.location.assign(url.toString());
  };

  const approve = async () => {
    if (!wallet) return;
    setPhase({ at: 'signing' });
    try {
      const use = await ensureCredential(wallet.passToken, wallet.passId);
      const mandate = loginMandate(wallet.passId, client.clientId, q.get('nonce') ?? '', new Date());
      const signed = await signMandate(mandate, { software: use.kind === 'software', credentialId: use.credentialId });
      const res = await fetch('/oidc/authorize', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...Object.fromEntries(q), passToken: wallet.passToken, signed }),
      });
      const body = (await res.json().catch(() => ({}))) as { redirect?: string; error_description?: string };
      if (!res.ok || !body.redirect) throw new Error(body.error_description ?? `Cosign answered ${res.status}`);
      window.location.assign(body.redirect);
    } catch (e) {
      setPhase({ at: 'failed', message: errorText(e) });
    }
  };

  return (
    <Plain brand={<CosignBrand />}>
      <h1 data-testid="consent-title" className="text-[26px] leading-[1.25] sm:text-[36px] sm:leading-[1.2] font-semibold tracking-tight text-slate-900">Sign in to {client.name} with Cosign</h1>
      <section data-testid="consent-gets" className="rounded-xl border border-slate-200 bg-white px-5 py-5 sm:px-7">
        <h2 className="mb-3 text-xl font-semibold text-slate-500">{client.name} will get</h2>
        <ul className="flex flex-col gap-2 text-lg text-slate-900 sm:text-xl">
          <li>A code for you at this shop. Other shops get other codes.</li>
          <li>That you are a verified person.</li>
          <li>That you are over 18.</li>
        </ul>
        <p className="mt-4 text-xl font-semibold text-slate-900">No name. No document number.</p>
      </section>
      {!wallet && <Failure message="There is no Human Pass on this browser. Get one in step 2 first." />}
      {phase.at === 'failed' && <Failure message={phase.message} />}
      <div className="flex flex-wrap items-center gap-4">
        <button type="button" data-testid="consent-approve" className={cosignButton} disabled={!wallet || phase.at === 'signing'} onClick={approve}>
          {phase.at === 'signing' ? 'Signing' : 'Sign in with my passkey'}
        </button>
        <button type="button" data-testid="consent-cancel" className={secondaryButton} disabled={phase.at === 'signing'} onClick={() => back({ error: 'access_denied' })}>
          Cancel
        </button>
      </div>
    </Plain>
  );
}
