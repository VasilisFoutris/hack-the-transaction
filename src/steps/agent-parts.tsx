import type { ReactNode } from 'react';
import type { SignedMandate } from '../../shared/types';
import { Field } from '../components/Shell';
import { SimulatedBadge } from '../components/SimulatedBadge';
import { euros } from './scene';

/** The mandate Maria signs: shop, event, quantity, top price and expiry, then how it was signed. */
export function MandateView({ maxPriceCents, signed, valid, holding }: { maxPriceCents: number; signed: SignedMandate | null; valid: boolean | null; holding?: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-5">
        <Field label="Shop" value="Inter Tickets" />
        <Field label="Event" value="Derby, 13 Dec" />
        <Field label="Tickets" value="Up to 1" />
        <Field label="Price" value={`Up to ${euros(maxPriceCents)}`} />
        <Field label="Expires" value="In 1 hour" />
      </div>
      <div data-testid="signature" className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-2 border-t border-slate-100 pt-4 text-lg text-slate-700 sm:text-xl">
        {signed ? (
          <>
            <span>Signed with her <strong className="font-semibold text-slate-900">{signed.kind === 'software' ? 'software key' : 'passkey'}</strong>.</span>
            {valid !== null && <span className={valid ? '' : 'font-semibold text-rose-700'}>{valid ? 'Signature checked.' : 'Signature not valid.'}</span>}
            {valid && holding !== undefined && <span className={holding ? 'font-semibold text-slate-900' : 'font-semibold text-rose-700'}>{holding ? '1 ticket held from her cap' : 'No room left in her cap'}</span>}
            {signed.kind === 'software' && <span className="flex items-center gap-2 text-base text-slate-500"><SimulatedBadge kind="simulated" />No passkey in this browser.</span>}
          </>
        ) : (
          <span className="text-slate-400">Not signed yet</span>
        )}
      </div>
    </div>
  );
}

/** Maria's line and the agent's answer, as two bubbles. */
export function Chat({ prompt, reply }: { prompt: string; reply: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="max-w-[88%] self-end rounded-2xl rounded-br-md bg-brand-tint px-5 py-3 text-lg text-slate-900 sm:max-w-[70%] sm:text-xl">
        <span className="block text-sm font-semibold text-brand-ink">Maria</span>
        {prompt}
      </div>
      <div data-testid="agent-reply" className="min-h-[76px] max-w-[88%] self-start rounded-2xl rounded-bl-md bg-slate-100 px-5 py-3 text-lg text-slate-900 sm:max-w-[70%] sm:text-xl">
        <span className="block text-sm font-semibold text-slate-500">Her agent</span>
        {reply}
      </div>
    </div>
  );
}
