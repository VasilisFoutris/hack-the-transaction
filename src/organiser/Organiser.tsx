import { useEffect, useState } from 'react';
import type { Bill, EventRecord, Organiser as OrganiserRecord } from '../../shared/types';
import { Big, Failure, Panel, primaryButton, secondaryButton } from '../components/Shell';
import { SimulatedBadge } from '../components/SimulatedBadge';
import { feeCents } from '../../server/billing/fee';
import { DEMO, DEMO_ORGANISER } from '../../shared/types';
import { api } from '../lib/api';
import { errorText, type ScalperSummary } from '../steps/scene';

type State = { organiser: OrganiserRecord; event: EventRecord; bill: Bill | null; scalper: ScalperSummary | null };

const euro = (cents: number) => `€${(cents / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Demo numbers for a full sale, from the demo's own rules: the 68-seat section of the scalper run and a 75,000-seat stadium. */
const SECTION_SEATS = 68;
const SCALPER_BLOCKED = 66;
const STADIUM_SEATS = 75_000;
const fee = (faceCents: number) => feeCents(faceCents, DEMO_ORGANISER.terms);
const DEMO_ROWS = [
  {
    what: 'Section A, 68 seats at €60',
    detail: `${SECTION_SEATS} fair tickets at ${euro(fee(DEMO.faceCents))}. The scalper's other ${SCALPER_BLOCKED} attempts were blocked and not billed.`,
    totalCents: SECTION_SEATS * fee(DEMO.faceCents),
  },
  {
    what: 'A full stadium, 75,000 seats at €60',
    detail: `${euro(fee(DEMO.faceCents))} a ticket. Fans and shops still pay nothing.`,
    totalCents: STADIUM_SEATS * fee(DEMO.faceCents),
  },
  {
    what: 'The same stadium at €120 a seat',
    detail: `${euro(fee(12_000))} a ticket, since 1% of the face value is more than €0.30.`,
    totalCents: STADIUM_SEATS * fee(12_000),
  },
];
const brandName = (brand: string) => (brand === 'visa' ? 'Visa' : brand.charAt(0).toUpperCase() + brand.slice(1));
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** "2 fair tickets at €0.60 each, €1.20 in total." One line per face value when they differ. */
function billSentence(bill: Bill): string {
  if (bill.tickets === 0) return 'No fair tickets were sold, so nothing is due.';
  const parts = bill.lines.map((l, i) => `${i === 0 ? plural(l.tickets, 'fair ticket', 'fair tickets') : l.tickets} at ${euro(l.feeCents)}${bill.lines.length === 1 ? ' each' : ''}`);
  const lines = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  return `The bill is ${euro(bill.totalCents)} for ${lines}.`;
}

function blockedSentence(n: number): string {
  if (n === 0) return '';
  return `The ${plural(n, 'blocked attempt is', 'blocked attempts are')} not on it.`;
}

function chargeSentence(bill: Bill): string {
  if (bill.status === 'nothing_due') return '';
  if (bill.status === 'not_charged_yet') return 'The card has not been charged yet. Close the derby again to retry.';
  return bill.card ? `Cosign charged it to the ${brandName(bill.card.brand)} ending ${bill.card.last4}.` : 'Cosign charged it to the saved card.';
}

/** The organiser: registers with a test card, then closes the derby and is billed once for the fair tickets. */
export function Organiser({ go }: { go: (path: string) => void }) {
  const [state, setState] = useState<State | null>(null);
  const [replayed, setReplayed] = useState(false);
  const [name, setName] = useState('Derby Events Milano');
  const [busy, setBusy] = useState<'register' | 'close' | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    api<State>('/api/organiser').then((r) => { setState(r.data); setName(r.data.organiser.name); }, (e: unknown) => setFailure(errorText(e)));
  }, []);

  const post = (action: 'register' | 'close') => {
    setBusy(action);
    setFailure(null);
    api<State>('/api/organiser', { method: 'POST', body: JSON.stringify({ action, name }) })
      .then((r) => { setState(r.data); setReplayed(r.replayed); }, (e: unknown) => setFailure(errorText(e)))
      .finally(() => setBusy(null));
  };

  const card = state?.organiser.card;
  const bill = state?.bill ?? null;
  const scalper = state?.scalper;
  const stopped = scalper?.off !== undefined && scalper.on !== undefined ? scalper.off - scalper.on : null;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-6 px-5 py-4 sm:px-10">
          <a href="/" onClick={(e) => { e.preventDefault(); go('/'); }} className="shrink-0" aria-label="Cosign home">
            <img src="/assets/logo/cosign-wordmark-blue.png" alt="cosign" className="h-7 w-auto sm:h-8" />
          </a>
          <button type="button" data-testid="organiser-back" onClick={() => go('/result')} className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-base font-medium text-slate-700 hover:bg-slate-50">
            Back to the result
          </button>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-5 px-5 pt-6 pb-10 sm:px-10 sm:pt-8">
        <div className="flex flex-col-reverse items-start gap-3 sm:flex-row sm:justify-between sm:gap-8">
          <div className="flex max-w-[980px] flex-col gap-3">
            <h1 className="text-[26px] leading-[1.25] font-medium tracking-tight text-slate-900 sm:text-[36px] sm:leading-[1.2]">The organiser pays Cosign a small fee for each fair ticket</h1>
            <p className="text-lg text-slate-600 sm:text-xl">Fans and shops pay nothing. The fee is €0.30 a ticket, or 1% of the face value when that is more.</p>
          </div>
          {replayed && <div className="shrink-0 sm:pt-2"><SimulatedBadge kind="replayed" /></div>}
        </div>

        <Panel title="Register as the organiser" testId="organiser-register-panel">
          {card ? (
            <p data-testid="organiser-card" className="text-xl text-slate-900 sm:text-2xl">
              {state?.organiser.name} is registered with the card ending {card.last4}. Nothing is charged until the bill.
            </p>
          ) : (
            <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); post('register'); }}>
              <label className="flex max-w-[480px] flex-col gap-2">
                <span className="text-base text-slate-600">Organiser's name</span>
                <input
                  data-testid="organiser-name"
                  value={name}
                  maxLength={80}
                  onChange={(e) => setName(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-3 text-lg text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                />
              </label>
              <p className="text-base text-slate-500">The card is Stripe's test Visa, so there is nothing to type and no real money moves.</p>
              <button type="submit" data-testid="organiser-register" disabled={!state || busy !== null || !name.trim()} className={primaryButton}>
                {busy === 'register' ? 'Saving the card…' : 'Register and save a test card'}
              </button>
            </form>
          )}
        </Panel>

        <Panel title="The bill for the derby" testId="organiser-bill-panel">
          {bill ? (
            <div className="flex flex-col gap-4">
              <Big testId="bill-total" size={64}>{euro(bill.totalCents)}</Big>
              <p data-testid="bill-line" className="max-w-[900px] text-xl leading-snug text-slate-900 sm:text-2xl">
                {[billSentence(bill), blockedSentence(bill.blocked), chargeSentence(bill)].filter(Boolean).join(" ")}
              </p>
              <p className="text-base text-slate-500">
                The bill covers every sale up to {when(bill.period.to)}. It holds counts and amounts only, never who bought a ticket. Closing the derby again shows the same bill and charges nothing more.
              </p>
            </div>
          ) : (
            <p className="text-lg text-slate-600">{card ? 'When the derby is over, one bill covers every fair ticket sold through Cosign at both shops.' : 'Register first, so the bill has a card to charge.'}</p>
          )}
          {stopped !== null && (
            <div data-testid="bill-simulated" className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
              <SimulatedBadge kind="simulated" />
              <span className="text-base text-slate-600">In the scalper's simulated run, Cosign stopped {stopped} of {scalper?.off} tickets. They are not on the bill.</span>
            </div>
          )}
        </Panel>

        <Panel title="A sold-out derby, with demo numbers" testId="organiser-demo-panel">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <SimulatedBadge kind="simulated" />
              <span className="text-base text-slate-600">The same fee rule applied to a full sale. These numbers come from the demo's rules, not from a real sale.</span>
            </div>
            <ul className="divide-y divide-slate-100">
              {DEMO_ROWS.map((row) => (
                <li key={row.what} data-testid="demo-bill-row" className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-[minmax(0,300px)_minmax(0,1fr)_auto] sm:items-baseline sm:gap-x-8">
                  <span className="text-lg text-slate-900">{row.what}</span>
                  <span className="text-base text-slate-600">{row.detail}</span>
                  <span className="text-2xl font-medium tabular-nums text-slate-900 sm:text-right">{euro(row.totalCents)}</span>
                </li>
              ))}
            </ul>
          </div>
        </Panel>

        {failure && <Failure message={failure} />}
        {!bill || bill.status === 'not_charged_yet' ? (
          <button type="button" data-testid="organiser-close" disabled={!card || busy !== null} onClick={() => post('close')} className={primaryButton}>
            {busy === 'close' ? 'Billing…' : 'Close the derby and bill'}
          </button>
        ) : (
          <button type="button" data-testid="organiser-close-again" disabled={busy !== null} onClick={() => post('close')} className={`self-start ${secondaryButton}`}>
            Close the derby again
          </button>
        )}
      </main>
    </div>
  );
}
