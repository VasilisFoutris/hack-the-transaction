import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { Decision } from '../../../shared/types';
import { DEMO } from '../../../shared/types';
import { Big, Failure, Panel, StepFrame, cosignButton } from '../../components/Shell';
import { AnswerBadge, SimulatedBadge } from '../../components/SimulatedBadge';
import { STEPS } from '../steps';
import { FRIEND_NAME, OUTCOME_WORDS, REASON_WORDS, errorText, euros, post, signAcceptance, useScene } from '../scene';

/** Step 6: Maria passes one ticket to Luca at face value. It counts against Luca's cap. */
export function Step6() {
  const scene = useScene(6);
  const [run, setRun] = useState<{ phase: 'idle' | 'running' } | { phase: 'done'; decision: Decision; replayed: boolean; seed: boolean } | { phase: 'failed'; message: string }>({ phase: 'idle' });
  const ready = scene.phase === 'ready' ? scene.scene : null;
  const maria = ready?.maria;
  const friend = ready?.friend;
  const decision = run.phase === 'done' ? run.decision : null;
  const moved = decision?.outcome === 'allowed';

  const go = async () => {
    if (!maria || !friend || maria.ticketIds.length === 0) return;
    setRun({ phase: 'running' });
    try {
      const ticketId = maria.ticketIds[0];
      // Luca takes the ticket only with his own signature, so nobody is handed a ticket they did not ask for.
      const accept = await signAcceptance(friend.passToken, friend.passId, ticketId, DEMO.faceCents);
      const { data, replayed, seed } = await post<Decision>('/api/transfer', { ticketId, fromPassToken: maria.passToken, toPassToken: friend.passToken, priceCents: DEMO.faceCents, accept });
      setRun({ phase: 'done', decision: data, replayed, seed });
    } catch (e) { setRun({ phase: 'failed', message: errorText(e) }); }
  };

  // The ticket QR exists only once the move went through: it names the ticket and Luca's pseudonym, never a name.
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    if (!moved || !decision?.ticketId) { setQr(null); return; }
    let live = true;
    QRCode.toDataURL(`cosign:ticket:${decision.ticketId}:${decision.pseudonym}`, { margin: 1, width: 320, color: { dark: '#0f172a', light: '#ffffff' } })
      .then((url) => live && setQr(url), () => live && setQr(null));
    return () => { live = false; };
  }, [moved, decision?.ticketId, decision?.pseudonym]);

  const mariaUsed = maria ? maria.used - (moved ? 1 : 0) : 2;
  const friendUsed = decision ? decision.used : friend?.used ?? 0;
  const seed = (scene.phase === 'ready' && scene.seed) || (run.phase === 'done' && run.seed);
  const replayed = (scene.phase === 'ready' && scene.replayed) || (run.phase === 'done' && run.replayed);

  return (
    <StepFrame step={STEPS[5]} badge={<AnswerBadge replayed={replayed} seed={seed} />}>
      <Panel title="A derby ticket moves only from Pass to Pass">
        <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-[1fr_auto_1fr] sm:gap-10">
          <div className="flex flex-col gap-3 rounded-xl bg-slate-50 px-6 py-5">
            <span className="text-xl font-semibold text-slate-900">Maria</span>
            <Big>{`${mariaUsed} of ${maria?.cap ?? 2}`}</Big>
            <span className="text-lg text-slate-600">tickets held for the derby</span>
          </div>
          <div className="flex flex-col items-center gap-2 text-center">
            <span className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-lg font-semibold text-slate-900 sm:text-xl">1 ticket, {euros(DEMO.faceCents)}</span>
            <span className="rotate-90 text-3xl leading-none text-slate-400 sm:rotate-0" aria-hidden>→</span>
            <span className="text-base text-slate-500">face value, no markup</span>
          </div>
          <div className="flex flex-col gap-3 rounded-xl bg-slate-50 px-6 py-5">
            <span className="text-xl font-semibold text-slate-900">{FRIEND_NAME}, her friend</span>
            <Big testId="friend-cap" tone={moved ? 'accent' : 'ink'}>{`${friendUsed} of ${friend?.cap ?? 2}`}</Big>
            <span className="text-lg text-slate-600">tickets held for the derby</span>
          </div>
        </div>
        <p className="mt-6 text-lg text-slate-600 sm:text-xl">
          {decision
            ? moved ? `${OUTCOME_WORDS.allowed}. The ticket now sits on ${FRIEND_NAME}'s Pass and counts against his cap. A price above face value is refused.` : `${OUTCOME_WORDS[decision.outcome]}: ${REASON_WORDS[decision.reason]}.`
            : `${FRIEND_NAME} has his own Human Pass. Caps follow whoever holds the tickets, so a ticket passed on still counts once.`}
        </p>
      </Panel>
      {moved && decision && (
        <Panel title={`${FRIEND_NAME}'s ticket, after he signed to accept it`}>
          <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center sm:gap-10">
            {qr ? <img data-testid="ticket-qr" src={qr} alt={`QR code of ticket ${decision.ticketId}`} className="h-40 w-40 rounded-lg border border-slate-200" /> : <div className="h-40 w-40 rounded-lg bg-slate-100" />}
            <div className="flex min-w-0 flex-col gap-3 text-lg text-slate-700 sm:text-xl">
              <span className="break-all">Ticket <span className="font-mono text-slate-900">{decision.ticketId}</span></span>
              <span className="break-all">Holder <span className="font-mono text-slate-900">{decision.pseudonym}</span></span>
              <span className="flex flex-wrap items-center gap-3">Signed on {FRIEND_NAME}'s phone with a software key <SimulatedBadge kind="simulated" /></span>
            </div>
          </div>
        </Panel>
      )}
      {scene.phase === 'failed' && <Failure message={scene.message} />}
      {run.phase === 'failed' && <Failure message={run.message} />}
      {run.phase !== 'done' && <button type="button" data-testid="transfer-run" className={cosignButton} disabled={!maria || !friend || run.phase === 'running'} onClick={go}>
        {run.phase === 'running' ? 'Passing the ticket' : `Pass one ticket to ${FRIEND_NAME} for ${euros(DEMO.faceCents)}`}
      </button>}
    </StepFrame>
  );
}
