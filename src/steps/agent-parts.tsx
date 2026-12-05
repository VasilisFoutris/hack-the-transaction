import type { ReactNode } from 'react';
import type { SignedMandate } from '../../shared/types';
import { Chip, Field } from '../components/Shell';
import { SimulatedBadge } from '../components/SimulatedBadge';
import { euros } from './scene';

/** The mandate Maria signs: shop, event, quantity, top price and expiry, then how it was signed. */
export function MandateView({ maxPriceCents, signed, valid, holding }: { maxPriceCents: number; signed: SignedMandate | null; valid: boolean | null; holding?: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-5 gap-6">
        <Field label="Shop" value="Inter tickets" />
        <Field label="Event" value="Derby, 13 Dec" />
        <Field label="Tickets" value="Up to 1" />
        <Field label="Price" value={`Up to ${euros(maxPriceCents)}`} />
        <Field label="Expires" value="In 1 hour" />
      </div>
      <div data-testid="signature" className="flex min-h-9 items-center gap-3 text-xl text-slate-700">
        {signed ? (
          <>
            <span>Signed with her <strong className="font-semibold text-slate-900">passkey</strong></span>
            {signed.kind === 'software' && <SimulatedBadge kind="simulated" />}
            {valid !== null && <Chip tone={valid ? 'accent' : 'alert'}>{valid ? 'Signature valid' : 'Signature not valid'}</Chip>}
            {valid && holding !== undefined && <Chip tone={holding ? 'accent' : 'alert'}>{holding ? '1 ticket held from her cap' : 'No room left in her cap'}</Chip>}
            {signed.kind === 'software' && <span className="text-base text-slate-500">No passkey in this browser: a software key signed.</span>}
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
      <div className="max-w-[70%] self-end rounded-2xl rounded-br-md bg-indigo-700 px-5 py-3 text-xl text-white">
        <span className="block text-sm font-semibold text-indigo-200">Maria</span>
        {prompt}
      </div>
      <div data-testid="agent-reply" className="min-h-[76px] max-w-[70%] self-start rounded-2xl rounded-bl-md bg-slate-100 px-5 py-3 text-xl text-slate-900">
        <span className="block text-sm font-semibold text-slate-500">Her agent</span>
        {reply}
      </div>
    </div>
  );
}
